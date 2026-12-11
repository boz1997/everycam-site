import {
  collection,
  doc,
  deleteDoc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  startAfter,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import { getDownloadURL, ref as storageRef, uploadBytesResumable } from 'firebase/storage';
import { backend } from './backend/active';
import { auth, authPhases, db, ensureAnon, storage } from './firebase';
import { keepsOriginals, ORIGINAL_TYPES, originalExt, videoMaxSeconds } from './mediaRules';
import { errorCode, logError } from './errorLog';
import type { EventDoc, MediaDoc, MediaKind } from './types';

// Veri katmanı. Mobil uygulamanın src/services/firebase/* karşılığı —
// AYNI koleksiyonlar, AYNI alan adları.
//
// Kritik: buradaki hiçbir kontrol güvenlik değildir. Kota, ban, gizli mod ve
// duraklatma firestore.rules tarafından zorlanıyor; bu dosyadaki kontroller
// yalnız kullanıcıya DÜZGÜN MESAJ göstermek için. Sunucu her hâlükârda son sözü
// söylüyor, o yüzden reddedilen yazımları da yakalayıp anlamlı hataya çeviriyoruz.

const MAX_EDGE = 2048; // native mediaService ile aynı: 12MP HEIC → ~700KB JPEG
// Video BOYUT tavanı yok (16 Eki 2026); SÜRE tavanı pakete göre (mediaRules.ts).

export function normalizeCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
}

function toEvent(id: string, d: Record<string, unknown>): EventDoc {
  return {
    id,
    code: String(d.code ?? ''),
    name: String(d.name ?? ''),
    date: (d.date as string | null) ?? null,
    coverUri: (d.coverUri as string | null) ?? null,
    mode: d.mode === 'private' ? 'private' : 'open',
    joinPaused: d.joinPaused === true,
    guestCanDownload: d.guestCanDownload !== false,
    aiPeopleEnabled: d.aiPeopleEnabled === true,
    hostId: String(d.hostId ?? ''),
    activeGuestCount: Number(d.activeGuestCount ?? 0),
    photoCount: Number(d.photoCount ?? 0),
    videoCount: Number(d.videoCount ?? 0),
    planId: String(d.planId ?? 'spark'),
    // Sunucu yazar (redeemEventPlan). Yoksa eski kayıt → herkes yükler.
    // Paket bilgisi web'de YOK (src/plans.ts uygulamada); pro* paket adı yedek.
    uploadPolicy: d.uploadPolicy === 'host' || (d.uploadPolicy === undefined && String(d.planId ?? '').startsWith('pro')) ? 'host' : 'all',
  };
}

/** Etkinlik dokümanı kodla bulunabilsin diye herkese açık okunur (kural: allow read: if true). */
export async function getByCode(code: string): Promise<EventDoc | null> {
  const snap = await getDocs(query(collection(db, 'events'), where('code', '==', normalizeCode(code)), limit(1)));
  if (snap.empty) return null;
  const d = snap.docs[0];
  return toEvent(d.id, d.data());
}

export type JoinResult = 'ok' | 'banned' | 'full' | 'paused' | 'error';

/**
 * Misafir kotaları — YALNIZ MESAJ SEÇMEK İÇİN. Kapının kendisi firestore.rules'ta;
 * buradaki sayı yanlış olsa bile kimse fazladan içeri giremez.
 *
 * DİKKAT, bu tablonun DÖRDÜNCÜ kopyasıdır: everycam/src/plans.ts,
 * everycam/functions/src/plans.ts ve everycam/firestore.rules > planLimits().
 * O üçü planSync.test.ts ile birbirine bağlı; bu dosya AYRI DEPODA olduğu için
 * o teste giremiyor. Paket limiti değişirse burayı da elle güncelle — sapması
 * hâlinde tek kaybedilen şey mesajın doğruluğudur, güvenlik değil.
 */
const GUEST_LIMITS: Record<string, number> = {
  spark: 10,
  mini: 25,
  party: 50,
  wedding: 100,
  unlimited: -1,
  // Fotoğrafçı paketleri: misafir sınırı YOK (herkes selfie ile kendini bulur).
  pro500: -1,
  pro1000: -1,
  pro2000: -1,
  pro5000: -1,
  proUnlimited: -1,
};

function guestLimitReached(d: Record<string, unknown>): boolean {
  const limit = GUEST_LIMITS[String(d.planId ?? 'spark')] ?? 10;
  return limit >= 0 && Number(d.activeGuestCount ?? 0) >= limit;
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Misafir kaydı. Doküman id'si uid'dir; `uid` alanı AYRICA yazılır çünkü hesap
 * silme (Cloud Functions) misafir kayıtlarını koleksiyon GRUBU sorgusuyla buluyor
 * ve o sorgu ancak alan üzerinden yapılabilir.
 *
 * UID'Yİ ÇAĞIRANDAN ALMIYOR (Berk, 2026-08-23). Eskiden App.tsx sayfa açılışında
 * uid'yi state'e koyuyor, bu yazma dakikalar sonra o DONMUŞ uid ile gidiyordu;
 * oysa Firestore token'ı her istekte canlı currentUser'dan okuyor. İkisi
 * ayrıştığında ya da oturum hiç ispatlanmamışken yazma permission-denied alıyordu.
 *
 * REDDİ KOTA SANMA. Eski hâl catch'e düşen HER hatayı 'full'a çeviriyordu, üstelik
 * `catch {` ile hata nesnesini bağlamadan — yani "misafir limiti doldu" bir teşhis
 * değil, bilginin yokluğuydu. Şimdi: gerçek sebep etkinliğin taze hâlinden
 * doğrulanıyor, kota gerçekten dolu değilse oturum yeniden ispatlanıp SESSİZCE
 * bir kez daha deneniyor (kullanıcının elle yaptığı "sayfayı yenile"nin kod hâli),
 * ve hâlâ olmuyorsa dürüstçe 'error' dönülüyor — hata kodu hem ekrana hem
 * errorLogs'a yazılıyor.
 */
export async function joinEvent(
  event: EventDoc,
  name: string,
): Promise<{ result: JoinResult; uid: string; code?: string }> {
  // joinEvent ASLA fırlatmaz. Buradaki tek korumasız await ekranı sonsuza kadar
  // "Albüme katılıyorsun…" spinner'ında kilitliyordu: confirmName'de try/catch yok
  // ve o fazda çıkış düğmesi de yok, tek kurtuluş sayfayı yenilemek oluyordu.
  // YAVAŞ KATILIM KAYDA GEÇER. Sahada "1-2 dakika döndü" bildirildi ama
  // geliştirme makinesinde 999 ms; hangi adımın asıldığını ancak KULLANICININ
  // cihazından öğrenebiliriz. Eşiği aşan her katılım faz süreleriyle loglanır.
  const joinStart = performance.now();
  const elapsed = () => Math.round(performance.now() - joinStart);

  let uid: string;
  try {
    uid = await ensureAnon();
  } catch (e) {
    void logError('join.auth_failed', e, { ms: elapsed(), phases: authPhases() });
    return { result: 'error', uid: '', code: errorCode(e) };
  }
  const afterAuth = elapsed();
  // İLK KESİN CEVAP kazanır: olağan yol Firestore, susarsa sunucu (bkz. joinByServer).
  const direct = joinByFirestore(event, name, uid).then((a) => ({ ...a, via: 'firestore' }));
  let settled = false;
  const settle = () => {
    settled = true;
  };
  direct.then(settle, settle);
  const backup = wait(BACKUP_AFTER_MS).then(async () => {
    const result = settled ? null : await joinByServer(event.id, name);
    return result ? { result, uid: auth.currentUser?.uid ?? uid, via: 'server' } : direct;
  });
  const { via, ...answer } = await Promise.race([direct, backup]);
  reportIfSlow(answer.uid, afterAuth, elapsed(), via);
  return answer;
}

/**
 * SUSAN BAĞLANTININ YEDEĞİ (11 Ara 2026). Sahadaki 10 yavaş katılımın hepsinde oturum
 * hazır, Firestore'un cevabı ~30 sn geç. Baş sebebi Safari (bkz. firebase.ts); mekânın
 * ağında ölen bağlantıda da aynı olur. Aynı kaydı sunucu açar (functions/src/join.ts) —
 * adresi farklı, yani tarayıcı yeni bağlantı kurar. Olağan yol arkada sürer; bağlantı
 * dönünce aynı kaydı bir kez daha yazması zararsızdır.
 */
const BACKUP_AFTER_MS = 4000;
async function joinByServer(eventId: string, name: string): Promise<JoinResult | null> {
  try {
    const token = await auth.currentUser?.getIdToken();
    if (!token) return null;
    const res = await fetch(backend.callableUrl('joinEvent'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ data: { eventId, name } }),
    });
    if (!res.ok) return null;
    const result = ((await res.json()) as { result?: { result?: unknown } }).result?.result;
    return result === 'ok' || result === 'banned' || result === 'paused' || result === 'full' ? result : null;
  } catch {
    return null;
  }
}

async function joinByFirestore(
  event: EventDoc,
  name: string,
  signedInAs: string,
): Promise<{ result: JoinResult; uid: string; code?: string }> {
  let uid = signedInAs;
  const guestRef = () => doc(db, 'events', event.id, 'guests', uid);
  const write = () => setDoc(guestRef(), { uid, name, joinedAt: Date.now(), banned: false });

  const existing = await getDoc(guestRef()).catch(() => null);
  if (existing?.exists()) {
    const data = existing.data();
    if (data.banned === true) return { result: 'banned', uid };
    // Ad güncellemesi katılımı bloke ETMEMELİ: düşerse misafir yine içeride.
    if (name && data.name !== name) await updateDoc(guestRef(), { name }).catch(() => undefined);
    return { result: 'ok', uid };
  }

  if (event.joinPaused) return { result: 'paused', uid };

  try {
    await write();
    return { result: 'ok', uid };
  } catch (first) {
    // Etkinlik dokümanı herkese açık okunur (kural: allow read: if true), yani
    // bu okuma kimlik sorunundan bağımsız olarak çalışır.
    const fresh = await getDoc(doc(db, 'events', event.id)).catch(() => null);
    const d = fresh?.exists() ? (fresh.data() as Record<string, unknown>) : null;

    if (d?.joinPaused === true) return { result: 'paused', uid };
    if (d && guestLimitReached(d)) {
      void logError('join.full', first, { uid, planId: d.planId, activeGuestCount: d.activeGuestCount });
      return { result: 'full', uid };
    }

    // Kota DOLU DEĞİL. Kalan en olası sebep oturumdur: yeniden ispatla ve bir kez
    // daha dene. ensureAnon token'ı tazeler, ölmüş oturumun yerine yenisini açar —
    // uid değişmişse yazma da yeni uid ile gider.
    await wait(400);
    uid = await ensureAnon().catch(() => uid);
    try {
      await write();
      // Sessiz kurtarma da kayda geçer: kullanıcı bir şey görmese de bu arızanın
      // sahada ne sıklıkta olduğunu ancak böyle öğreniriz.
      void logError('join.recovered', first, { uid, firstCode: errorCode(first) });
      return { result: 'ok', uid };
    } catch (second) {
      void logError('join.failed', second, {
        uid,
        firstCode: errorCode(first),
        secondCode: errorCode(second),
        eventId: event.id,
        activeGuestCount: d?.activeGuestCount ?? null,
        planId: d?.planId ?? null,
      });
      // Kod EKRANA da çıkar: errorLogs yazımı kural gereği kimlik istiyor, yani
      // arıza tam da "kimlik yok" olduğunda günlük de yazılamaz. Ekrandaki kod
      // o durumda elimizdeki TEK kanıt.
      return { result: 'error', uid, code: errorCode(second) };
    }
  }
}

export async function isBanned(eventId: string, uid: string): Promise<boolean> {
  const snap = await getDoc(doc(db, 'events', eventId, 'guests', uid)).catch(() => null);
  return !!snap?.exists() && snap.data().banned === true;
}

/**
 * Galeri akışı. GİZLİ MODDA sorgu KENDİ karelerimizle sınırlanır — bu bir
 * nezaket değil zorunluluk: kural gizli modda başkasının dokümanını okumayı
 * reddediyor ve koleksiyonun tamamını istersek sorgunun TAMAMI reddedilir.
 *
 * Beğeni sayıları likes alt koleksiyonundan derleniyor (media dokümanında
 * sayaç tutulmuyor: bir misafir başkasının media dokümanını güncelleyemez).
 */
/**
 * SAYFALI galeri — fotoğrafçı etkinliğinde misafir ve albüm sahibi (21 Eyl 2026).
 * 10k karelik albümde tam koleksiyona abone olmak misafir başına 10k okuma;
 * misafir önce selfie ile kendini bulur, tam albümü isterse 60'ar açar.
 * Beğeni derlenmez (pro'da beğeni yok). Yalnız açık galeride kullanılır.
 */
export async function listMediaPage(eventId: string, after: number | null, pageSize = 60): Promise<{ items: MediaDoc[]; next: number | null }> {
  const col = collection(db, 'events', eventId, 'media');
  const q = after === null
    ? query(col, orderBy('uploadedAt', 'desc'), limit(pageSize))
    : query(col, orderBy('uploadedAt', 'desc'), startAfter(after), limit(pageSize));
  const snap = await getDocs(q);
  const items = snap.docs
    .map((d) => {
      const x = d.data();
      return {
        id: d.id,
        ownerId: String(x.ownerId ?? ''),
        ownerName: String(x.ownerName ?? ''),
        kind: (x.kind === 'video' ? 'video' : 'photo') as MediaKind,
        uri: String(x.uri ?? ''),
        thumbUri: x.thumbUri === undefined ? undefined : String(x.thumbUri),
        width: Number(x.width ?? 0),
        height: Number(x.height ?? 0),
        takenAt: Number(x.takenAt ?? 0),
        uploadedAt: Number(x.uploadedAt ?? 0),
        hidden: x.hidden === true,
        durationSec: typeof x.durationSec === 'number' ? x.durationSec : undefined,
        likeCount: 0,
        likedByMe: false,
      } as MediaDoc;
    })
    .filter((m) => !m.hidden);
  const last = snap.docs[snap.docs.length - 1];
  const next = snap.docs.length < pageSize || !last ? null : Number(last.data().uploadedAt ?? 0);
  return { items, next };
}

export function subscribeMedia(
  event: EventDoc,
  uid: string,
  onData: (rows: MediaDoc[]) => void,
  onError: (e: unknown) => void,
): Unsubscribe {
  const col = collection(db, 'events', event.id, 'media');
  const q = event.mode === 'open' ? query(col) : query(col, where('ownerId', '==', uid));

  return onSnapshot(
    q,
    async (snap) => {
      const likeCounts = new Map<string, number>();
      const mine = new Set<string>();
      try {
        const likes = await getDocs(collection(db, 'events', event.id, 'likes'));
        likes.forEach((l) => {
          const data = l.data();
          const mid = String(data.mediaId);
          likeCounts.set(mid, (likeCounts.get(mid) ?? 0) + 1);
          if (data.uid === uid) mine.add(mid);
        });
      } catch {
        // beğeniler okunamadıysa galeri yine de gösterilsin
      }

      const rows: MediaDoc[] = snap.docs
        .map((d) => {
          const x = d.data();
          return {
            id: d.id,
            ownerId: String(x.ownerId ?? ''),
            ownerName: String(x.ownerName ?? ''),
            kind: (x.kind === 'video' ? 'video' : 'photo') as MediaKind,
            uri: String(x.uri ?? ''),
            thumbUri: x.thumbUri === undefined ? undefined : String(x.thumbUri),
            width: Number(x.width ?? 0),
            height: Number(x.height ?? 0),
            takenAt: Number(x.takenAt ?? 0),
            uploadedAt: Number(x.uploadedAt ?? 0),
            hidden: x.hidden === true,
            durationSec: typeof x.durationSec === 'number' ? x.durationSec : undefined,
            likeCount: likeCounts.get(d.id) ?? 0,
            likedByMe: mine.has(d.id),
          };
        })
        .filter((m) => !m.hidden || m.ownerId === uid)
        .sort((a, b) => b.uploadedAt - a.uploadedAt);

      onData(rows);
    },
    onError,
  );
}

export async function toggleLike(eventId: string, mediaId: string, uid: string, liked: boolean): Promise<void> {
  const ref = doc(db, 'events', eventId, 'likes', `${mediaId}~${uid}`);
  if (liked) await deleteDoc(ref);
  else await setDoc(ref, { mediaId, uid });
}

/**
 * Dosyanın oturum içi imzası. Uploader aynı imzayı kuyruğa İKİNCİ kez almaz —
 * bir klasörü iki kez bırakmak (sürükle-bırak ile kolay) baytları yeniden
 * yüklerdi; kayıt aynı kimliğe yazıldığı için galeri değil, egress şişerdi.
 */
export function fileSeed(file: File): string {
  return `${file.name}|${file.size}|${file.lastModified}`;
}

/** Kaynak imzasından türetilen kimlik — aynı dosyayı iki kez seçmek tek kayıt üretir. */
export async function contentId(file: File, uid: string): Promise<string> {
  const bytes = new TextEncoder().encode(fileSeed(file));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  const hex = Array.from(new Uint8Array(digest))
    .slice(0, 8)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `${hex}_${uid}`;
}

interface Prepared {
  blob: Blob;
  ext: string;
  width: number;
  height: number;
  durationSec?: number;
}

/**
 * Fotoğrafı yüklemeden ÖNCE tarayıcıda küçültür (uzun kenar 2048px, JPEG).
 * Düğün wifi'ında farkı yaratan şey bu — native tarafta da aynı eşik var.
 * Video olduğu gibi gider; yalnız süresi ve boyutu okunur.
 */
export async function prepare(file: File): Promise<Prepared> {
  if (file.type.startsWith('video/')) {
    const meta = await readVideoMeta(file);
    return { blob: file, ext: file.name.split('.').pop()?.toLowerCase() || 'mp4', ...meta };
  }

  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  const w = Math.round(bitmap.width * scale);
  const h = Math.round(bitmap.height * scale);

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas-unavailable');
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();

  const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/jpeg', 0.85));
  if (!blob) throw new Error('encode-failed');
  return { blob, ext: 'jpg', width: w, height: h };
}

// SAFARI BİR .mov İÇİN HİÇBİR ŞEY SÖYLEMEZ (Berk, 2026-08-24: web'de video yükleme
// %0'da donuyordu). Çözemediği bir blob için ne `loadedmetadata` ne `error`
// tetikleniyor; söz hiç sonuçlanmıyor, üstteki await hiç dönmüyor ve yükleme
// sonsuza kadar %0'da kalıyor — üstelik hiçbir şey fırlatılmadığı için çevredeki
// try/catch de hiçbir şey görmüyor. Kardeş üründe (GuestCam ba7bfe7) aynı sessizlik
// iki aylık misafir videosunu yutmuştu.
//
// Süre sınırı o sessizliği sıradan bir sonuca çeviriyor: ölçüler sıfır kalır,
// yükleme normal şekilde devam eder. Sıfır ölçü zaten kabul edilen bir durum —
// `onerror` dalı da bugüne kadar aynısını yapıyordu.
const VIDEO_META_TIMEOUT_MS = 4000;

function readVideoMeta(file: File): Promise<{ width: number; height: number; durationSec: number }> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const v = document.createElement('video');
    let settled = false;
    const finish = (meta: { width: number; height: number; durationSec: number }) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      v.removeAttribute('src');
      URL.revokeObjectURL(url);
      resolve(meta);
    };
    const timer = setTimeout(() => finish({ width: 0, height: 0, durationSec: 0 }), VIDEO_META_TIMEOUT_MS);

    v.preload = 'metadata';
    v.muted = true;
    v.playsInline = true;
    v.onloadedmetadata = () =>
      finish({
        width: v.videoWidth,
        height: v.videoHeight,
        durationSec: Number.isFinite(v.duration) ? Math.round(v.duration) : 0,
      });
    v.onerror = () => finish({ width: 0, height: 0, durationSec: 0 });
    v.src = url;
  });
}

export class UploadError extends Error {}

const THUMB_EDGE = 480;
const POSTER_TIMEOUT_MS = 8000;

/**
 * Izgara karesi. Fotoğrafta dosyanın kendisinden, videoda İLK KAREDEN üretilir —
 * ikisi de TARAYICIDA, yükleme öncesi. Üretilemezse null döner ve yükleme
 * etkilenmez; doküman thumbUri'siz yazılır, ızgara eski davranışına döner.
 */
export async function makeThumb(file: File): Promise<Blob | null> {
  if (file.type.startsWith('video/')) return videoPoster(file);
  try {
    const bitmap = await createImageBitmap(file);
    const canvas = scaledCanvas(bitmap.width, bitmap.height);
    canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    return await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/jpeg', 0.7));
  } catch {
    return null;
  }
}

function scaledCanvas(w: number, h: number): HTMLCanvasElement {
  const scale = Math.min(1, THUMB_EDGE / Math.max(w, h)) || 1;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w * scale));
  canvas.height = Math.max(1, Math.round(h * scale));
  return canvas;
}

/**
 * Videonun poster karesi. YEREL dosyadan okunur — uzaktaki mp4'e hiç dokunulmaz.
 *
 * iOS Safari burada üç yerde nazlı, üçü de sahada görüldü (Berk, 2026-08-24:
 * yüklenen videoların kapağı gelmedi):
 *   • `createImageBitmap(videoElement)` güvenilir değil — kareyi canvas'a DOĞRUDAN
 *     çizmek gerekiyor (GuestCam'de çalışan hâli de bu).
 *   • Eleman DOM'da değilse ve hiç oynatılmadıysa kare çözülmeyebiliyor; bu yüzden
 *     ekran dışına eklenip sessizce play/pause ediliyor.
 *   • `preload="metadata"` seek için yetmiyor, `auto` gerekiyor.
 * Yine de bazı .mov'lar hiç çözülmüyor — o zaman poster'siz devam edilir.
 */
function videoPoster(file: File): Promise<Blob | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const v = document.createElement('video');
    let settled = false;
    const finish = (out: Blob | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      v.pause();
      v.removeAttribute('src');
      v.remove();
      URL.revokeObjectURL(url);
      resolve(out);
    };
    const timer = setTimeout(() => finish(null), POSTER_TIMEOUT_MS);

    v.muted = true;
    v.playsInline = true;
    v.preload = 'auto';
    v.setAttribute('muted', '');
    v.setAttribute('playsinline', '');
    v.style.cssText = 'position:fixed;left:-9999px;top:0;width:1px;height:1px;opacity:0';
    document.body.appendChild(v);

    const grab = () => {
      try {
        const canvas = scaledCanvas(v.videoWidth, v.videoHeight);
        const ctx = canvas.getContext('2d');
        if (!ctx || !v.videoWidth) return finish(null);
        // Kareyi DOĞRUDAN elemandan çiz — createImageBitmap(video) Safari'de düşüyor.
        ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
        canvas.toBlob((b) => finish(b), 'image/jpeg', 0.7);
      } catch {
        finish(null);
      }
    };

    v.onseeked = grab;
    v.onloadeddata = () => {
      // 0. saniye çoğu kodekte siyah kare veriyor; yarım saniye güvenli.
      const t = Math.min(0.5, (v.duration || 1) / 2);
      // play() iOS'ta çözücüyü uyandırıyor; seek zaten kareyi getirecek.
      void v.play().catch(() => undefined);
      try {
        v.currentTime = t;
      } catch {
        grab();
      }
    };
    v.onerror = () => finish(null);
    v.src = url;
  });
}

export async function uploadOne(
  event: EventDoc,
  uid: string,
  ownerName: string,
  file: File,
  onProgress: (p: number) => void,
): Promise<void> {
  const isVideo = file.type.startsWith('video/');
  const id = await contentId(file, uid);
  const prepared = await prepare(file);
  // SÜRE tavanı pakete göre (120 sn; Pro Unlimited süresiz). Ölçülemeyen süre
  // (Safari .mov sessizliği) 0 gelir ve geçer — eskiden de öyleydi.
  const maxSec = videoMaxSeconds(event.planId);
  if (isVideo && maxSec !== null && (prepared.durationSec ?? 0) > maxSec) {
    throw new UploadError('video-too-long');
  }
  onProgress(0.1);

  const path = `events/${event.id}/${uid}/${id}.${prepared.ext}`;
  const task = uploadBytesResumable(storageRef(storage, path), prepared.blob, {
    contentType: prepared.blob.type || file.type,
  });

  await new Promise<void>((resolve, reject) => {
    task.on(
      'state_changed',
      (snap) => {
        if (snap.totalBytes > 0) onProgress(0.1 + 0.8 * (snap.bytesTransferred / snap.totalBytes));
      },
      reject,
      () => resolve(),
    );
  });

  const uri = await getDownloadURL(task.snapshot.ref);
  onProgress(0.92);

  // ASIL (Unlimited, 16 Eki 2026): 2048px kopyanın yanına dosyanın kendisi, orig/
  // altına, appOriginal=1 ile (sunucu türetmez; dokümanı burası yazar). Düşerse
  // ana yükleme etkilenmez.
  let origPath: string | null = null;
  if (!isVideo && keepsOriginals(event.planId)) {
    try {
      const ext = originalExt(file.name);
      const candidate = `events/${event.id}/${uid}/orig/${id}.${ext}`;
      await uploadBytesResumable(storageRef(storage, candidate), file, {
        contentType: ORIGINAL_TYPES[ext] ?? file.type ?? 'image/jpeg',
        customMetadata: { appOriginal: '1', origName: file.name.slice(0, 200) },
      });
      origPath = candidate;
    } catch {
      origPath = null;
    }
  }

  // EN İYİ ÇABA: poster üretimi ya da yüklemesi düşerse ana yükleme etkilenmez.
  let thumbUri: string | null = null;
  let thumbPath: string | null = null;
  try {
    const blob = await makeThumb(file);
    if (blob) {
      thumbPath = `events/${event.id}/${uid}/${id}_thumb.jpg`;
      const tRef = storageRef(storage, thumbPath);
      await uploadBytesResumable(tRef, blob, { contentType: 'image/jpeg' });
      thumbUri = await getDownloadURL(tRef);
    }
  } catch {
    thumbUri = null;
    thumbPath = null;
  }
  onProgress(0.95);

  const payload: Record<string, unknown> = {
    eventId: event.id,
    ownerId: uid,
    ownerName,
    kind: file.type.startsWith('video/') ? 'video' : 'photo',
    uri,
    path,
    width: prepared.width,
    height: prepared.height,
    takenAt: file.lastModified || Date.now(),
    uploadedAt: Date.now(),
    hidden: false,
  };
  if (prepared.durationSec !== undefined) payload.durationSec = prepared.durationSec;
  if (thumbUri && thumbPath) {
    payload.thumbUri = thumbUri;
    payload.thumbPath = thumbPath;
  }
  if (origPath) {
    payload.origPath = origPath;
    payload.origBytes = file.size;
    payload.origName = file.name.slice(0, 200);
  }

  const mediaRef = doc(db, 'events', event.id, 'media', id);
  try {
    await setDoc(mediaRef, payload);
  } catch (first) {
    // Kural reddetti. En sık sebep paket kotasının sert tavanı AMA katılımda
    // görüldüğü gibi (bkz. joinEvent) ölmüş bir oturum da aynı reddi üretiyor ve
    // "albüm dolu" demek o durumda düpedüz yalan oluyor. Önce oturumu yeniden
    // ispatlayıp bir kez daha dene; ancak o da düşerse kota de.
    const live = await ensureAnon().catch(() => uid);
    if (live !== uid) {
      // Oturum takas edildi: ownerId ve Storage yolu ESKİ uid'yi taşıyor, yani
      // ikinci deneme kural gereği kesin reddedilir (ownerId == auth.uid şartı ve
      // yeni uid'in guests kaydı yok). Denemek yerine dürüst ol — "albüm dolu"
      // demek burada düpedüz yalan olurdu.
      void logError('upload.session-changed', first, { uid, live, eventId: event.id });
      throw new UploadError('failed');
    }
    try {
      await setDoc(mediaRef, payload);
    } catch (second) {
      void logError('upload.failed', second, {
        firstCode: errorCode(first),
        secondCode: errorCode(second),
        eventId: event.id,
        kind: payload.kind,
      });
      throw new UploadError('quota-reached');
    }
  }
}


/** Katılım EŞİĞİ AŞTIYSA kaydet — başarılı da olsa. Yavaşlık sessiz kalmamalı. */
const SLOW_JOIN_MS = 6000;
function reportIfSlow(uid: string, afterAuthMs: number, totalMs: number, via: string): void {
  if (totalMs < SLOW_JOIN_MS && via !== 'server') return;
  void logError('join.slow', new Error(`join took ${totalMs}ms`), {
    uid,
    totalMs,
    afterAuthMs,
    // Kaydı kim açtı: olağan yol mu, susan bağlantının yedeği mi.
    via,
    // Faz kırılımı: asılan adım authStateReady mi (Safari/IndexedDB şüphesi),
    // token tazeleme mi, yoksa Firestore yazması mı — kanıt burada.
    phases: authPhases(),
    ua: navigator.userAgent.slice(0, 180),
    online: navigator.onLine,
  });
}
