// Misafirin tek bir dosyasını yüklemesi: hazırla → Storage → medya dokümanı.
// Kuyruk ve ekran components/Uploader.tsx'te.
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { deleteObject, getDownloadURL, ref, uploadBytesResumable, type UploadMetadata } from 'firebase/storage';
import { db, storage } from './firebase';
import { ensureAnon, isBanned } from './events';
import { errorCode, logError } from './errorLog';
import { fileSeed } from './intake';
import { keepsOriginals, ORIGINAL_TYPES, originalExt, videoMaxSeconds } from './mediaRules';
import { photoCopies, UnreadableError } from './photo';
import { videoExt, videoMeta, videoPoster } from './video';
import type { EventDoc } from './types';

/** too-long: video paketin süresini aşıyor · unreadable: dosya bu cihazda açılamadı ·
 *  quota: albüm dolu · banned: misafir çıkarıldı · network: diğer her şey (yeniden denenir). */
export type UploadFailure = 'too-long' | 'unreadable' | 'quota' | 'banned' | 'network';

export class UploadError extends Error {
  constructor(readonly reason: UploadFailure) {
    super(reason);
  }
}

/** Aynı misafirin aynı dosyası hep aynı kimliği alır: iki kez yüklenmez. */
export async function contentId(file: File, uid: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(fileSeed(file)));
  const hex = Array.from(new Uint8Array(digest))
    .slice(0, 8)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `${hex}_${uid}`;
}

// Dosya hiç değişmez (adı içeriğinden türer): tarayıcı bir kez indirip saklasın.
const CACHE = 'private, max-age=31536000, immutable';

export async function uploadOne(event: EventDoc, uid: string, ownerName: string, file: File, onProgress: (p: number) => void): Promise<void> {
  const isVideo = file.type.startsWith('video/');
  const folder = `events/${event.id}/${uid}`;
  const saved: string[] = [];
  let stage = 'prepare';

  const put = async (path: string, body: Blob, meta: UploadMetadata, onPart?: (p: number) => void) => {
    const task = uploadBytesResumable(ref(storage, path), body, { cacheControl: CACHE, ...meta });
    if (onPart) task.on('state_changed', (s) => s.totalBytes > 0 && onPart(s.bytesTransferred / s.totalBytes));
    await task;
    saved.push(path);
  };
  const link = (path: string) => getDownloadURL(ref(storage, path));

  try {
    const id = await contentId(file, uid);
    const payload: Record<string, unknown> = {
      eventId: event.id,
      ownerId: uid,
      ownerName,
      kind: isVideo ? 'video' : 'photo',
      takenAt: file.lastModified || Date.now(),
      hidden: false,
    };

    let body: Blob = file;
    let thumb: Promise<Blob | null>;
    let path: string;
    if (isVideo) {
      const meta = await videoMeta(file);
      // SÜRE tavanı pakete göre (120 sn; Pro Unlimited süresiz). Ölçülemeyen süre 0 gelir ve geçer.
      const max = videoMaxSeconds(event.planId);
      if (max !== null && meta.durationSec > max) throw new UploadError('too-long');
      Object.assign(payload, meta);
      thumb = videoPoster(file);
      path = `${folder}/${id}.${videoExt(file)}`;
    } else {
      const copies = await photoCopies(file);
      payload.width = copies.width;
      payload.height = copies.height;
      body = copies.blob;
      thumb = Promise.resolve(copies.thumb);
      path = `${folder}/${id}.jpg`;
    }
    onProgress(0.05);

    stage = 'file';
    await put(path, body, { contentType: body.type || file.type }, (p) => onProgress(0.05 + 0.85 * p));
    payload.path = path;
    payload.uri = await link(path);

    // ASIL (Unlimited, 16 Eki 2026): 2048px kopyanın yanına dosyanın kendisi, orig/
    // altına, appOriginal=1 ile (sunucu türetmez; dokümanı burası yazar).
    const original = async () => {
      if (isVideo || !keepsOriginals(event.planId)) return;
      const ext = originalExt(file.name);
      const at = `${folder}/orig/${id}.${ext}`;
      await put(at, file, {
        contentType: ORIGINAL_TYPES[ext] ?? file.type ?? 'image/jpeg',
        customMetadata: { appOriginal: '1', origName: file.name.slice(0, 200) },
      });
      Object.assign(payload, { origPath: at, origBytes: file.size, origName: file.name.slice(0, 200) });
    };
    const gridTile = async () => {
      const blob = await thumb;
      if (!blob) return;
      const at = `${folder}/${id}_thumb.jpg`;
      await put(at, blob, { contentType: 'image/jpeg' });
      payload.thumbUri = await link(at);
      payload.thumbPath = at;
    };
    // İkisi de EN İYİ ÇABA: düşerse kare yine albüme girer.
    await Promise.all([original().catch(() => undefined), gridTile().catch(() => undefined)]);
    onProgress(0.95);

    stage = 'record';
    payload.uploadedAt = Date.now();
    await record(event.id, id, payload, uid);
  } catch (e) {
    const reason: UploadFailure = e instanceof UploadError ? e.reason : e instanceof UnreadableError ? 'unreadable' : 'network';
    // Albüme girmeyen kare sunucuda yer tutmasın.
    if (reason === 'quota' || reason === 'banned') {
      await Promise.all(saved.map((p) => deleteObject(ref(storage, p)).catch(() => undefined)));
    }
    if (reason === 'unreadable' || reason === 'network') {
      void logError('upload.failed', e, { stage, reason, eventId: event.id, type: file.type, bytes: file.size, online: navigator.onLine });
    }
    throw e instanceof UploadError ? e : new UploadError(reason);
  }
}

async function record(eventId: string, id: string, payload: Record<string, unknown>, uid: string): Promise<void> {
  const at = doc(db, 'events', eventId, 'media', id);
  try {
    await setDoc(at, payload);
  } catch (first) {
    if (errorCode(first) !== 'permission-denied') throw first;
    // Kural reddetti. En sık sebep paketin sınırı AMA katılımda görüldüğü gibi (bkz.
    // joinEvent) ölmüş bir oturum da aynı reddi üretiyor; "albüm dolu" demek o durumda
    // yalan olur. Önce oturumu ispatlayıp bir kez daha dene; o da düşerse sebebi sor.
    const live = await ensureAnon().catch(() => uid);
    // Oturum takas edilmiş: dosya yolu ESKİ uid'yi taşıyor, ikinci deneme kesin düşer.
    if (live !== uid) throw first;
    try {
      await setDoc(at, payload);
    } catch (second) {
      if (errorCode(second) !== 'permission-denied') throw second;
      const denied = await whyDenied(eventId, uid);
      if (denied === 'network') throw second;
      throw new UploadError(denied);
    }
  }
}

async function whyDenied(eventId: string, uid: string): Promise<UploadFailure> {
  if (await isBanned(eventId, uid)) return 'banned';
  const guest = await getDoc(doc(db, 'events', eventId, 'guests', uid)).catch(() => null);
  return guest?.exists() ? 'quota' : 'network';
}
