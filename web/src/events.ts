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
  type DocumentData,
  type QueryDocumentSnapshot,
  type Unsubscribe,
} from 'firebase/firestore';
import { backend } from './backend/active';
import { auth, authPhases, db, ensureAnon } from './firebase';
import { toEvent } from './eventDoc';
import { errorCode, logError } from './errorLog';
import type { EventDoc, MediaDoc } from './types';

export { ensureAnon } from './firebase';

// Veri katmanı. Mobil uygulamanın src/services/firebase/* karşılığı —
// AYNI koleksiyonlar, AYNI alan adları. Kodla etkinlik bulmak eventLookup.ts'te,
// yükleme guestUpload.ts'te.
//
// Kritik: buradaki hiçbir kontrol güvenlik değildir. Kota, ban, gizli mod ve
// duraklatma firestore.rules tarafından zorlanıyor; bu dosyadaki kontroller
// yalnız kullanıcıya DÜZGÜN MESAJ göstermek için. Sunucu her hâlükârda son sözü
// söylüyor, o yüzden reddedilen yazımları da yakalayıp anlamlı hataya çeviriyoruz.

export type JoinResult = 'ok' | 'banned' | 'full' | 'paused' | 'error';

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
    const now = d && toEvent(event.id, d);

    if (now?.joinPaused) return { result: 'paused', uid };
    if (d && now && now.limits.guests >= 0 && now.activeGuestCount >= now.limits.guests) {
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

/** Misafirin adını düzeltmesi: yeni yükledikleri bu adla görünür. */
export const renameGuest = (eventId: string, uid: string, name: string): Promise<void> =>
  updateDoc(doc(db, 'events', eventId, 'guests', uid), { name });

/** Etkinliğin şu anki hâli; silinmişse null. */
export async function readEvent(eventId: string): Promise<EventDoc | null> {
  const snap = await getDoc(doc(db, 'events', eventId));
  return snap.exists() ? toEvent(snap.id, snap.data()) : null;
}

/** Etkinliğin canlı hâli: gizlilik, indirme izni, sayaçlar. null = etkinlik silindi. */
export function subscribeEvent(eventId: string, onData: (e: EventDoc | null) => void): Unsubscribe {
  return onSnapshot(
    doc(db, 'events', eventId),
    { includeMetadataChanges: true },
    (snap) => {
      if (snap.exists()) onData(toEvent(snap.id, snap.data()));
      // Bağlantı yokken önbellek "yok" der; silindiğini yalnız sunucu söyleyebilir.
      else if (!snap.metadata.fromCache) onData(null);
    },
    () => undefined,
  );
}

function toMedia(d: QueryDocumentSnapshot<DocumentData>): MediaDoc {
  const x = d.data();
  return {
    id: d.id,
    ownerId: String(x.ownerId ?? ''),
    ownerName: String(x.ownerName ?? ''),
    kind: x.kind === 'video' ? 'video' : 'photo',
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
  };
}

export type PageCursor = QueryDocumentSnapshot<DocumentData>;

/**
 * SAYFALI galeri — fotoğrafçı etkinliğinde misafir ve albüm sahibi (21 Eyl 2026).
 * 10k karelik albümde tam koleksiyona abone olmak misafir başına 10k okuma;
 * misafir önce selfie ile kendini bulur, tam albümü isterse 60'ar açar.
 * Sıra ÇEKİM SAATİ: yükleme sırası fotoğrafçının klasör sırasıydı, gün karışıyordu.
 * İmleç dokümanın kendisi: saat değerini imleç yapınca aynı saniyede çekilmiş
 * kareler sayfa sınırında kayboluyordu.
 */
export async function listMediaPage(eventId: string, after: PageCursor | null, pageSize = 60): Promise<{ items: MediaDoc[]; next: PageCursor | null }> {
  const ordered = query(collection(db, 'events', eventId, 'media'), orderBy('takenAt'));
  const items: MediaDoc[] = [];
  let next = after;
  // Sayfanın tamamı gizlenmişse sonrakine geçilir: boş sayfa galeriyi uzatmaz, galeri de
  // bir daha sayfa istemezdi.
  do {
    const snap = await getDocs(query(ordered, ...(next ? [startAfter(next)] : []), limit(pageSize)));
    items.push(...snap.docs.map(toMedia).filter((m) => !m.hidden));
    next = snap.docs.length < pageSize ? null : snap.docs[snap.docs.length - 1];
  } while (next && items.length === 0);
  return { items, next };
}

/**
 * Galeri akışı. GİZLİ MODDA sorgu KENDİ karelerimizle sınırlanır — bu bir
 * nezaket değil zorunluluk: kural gizli modda başkasının dokümanını okumayı
 * reddediyor ve koleksiyonun tamamını istersek sorgunun TAMAMI reddedilir.
 */
export function subscribeMedia(
  event: Pick<EventDoc, 'id' | 'mode'>,
  uid: string,
  onData: (rows: MediaDoc[]) => void,
  onError: (e: unknown) => void,
): Unsubscribe {
  const col = collection(db, 'events', event.id, 'media');
  let shown = false;
  return onSnapshot(
    event.mode === 'open' ? query(col) : query(col, where('ownerId', '==', uid)),
    { includeMetadataChanges: true },
    (snap) => {
      // Bağlantı kurulamayınca SDK önce "boş" der: dolu albümde "İlk sen ol" yazıyordu.
      if (snap.empty && snap.metadata.fromCache && !shown) return;
      if (shown && snap.docChanges().length === 0) return;
      shown = true;
      onData(
        snap.docs
          .map(toMedia)
          .filter((m) => !m.hidden || m.ownerId === uid)
          .sort((a, b) => b.uploadedAt - a.uploadedAt),
      );
    },
    onError,
  );
}

export interface Likes {
  count: Map<string, number>;
  mine: Set<string>;
}

/**
 * Beğeniler, kendi dinleyicisiyle: media dokümanında sayaç tutulmuyor (bir misafir
 * başkasının dokümanını güncelleyemez). Eskiden her yeni karede bütün beğeniler
 * baştan okunuyordu.
 */
export function subscribeLikes(eventId: string, uid: string, onData: (likes: Likes) => void): Unsubscribe {
  return onSnapshot(
    collection(db, 'events', eventId, 'likes'),
    (snap) => {
      const count = new Map<string, number>();
      const mine = new Set<string>();
      snap.forEach((l) => {
        const { mediaId, uid: by } = l.data();
        const id = String(mediaId);
        count.set(id, (count.get(id) ?? 0) + 1);
        if (by === uid) mine.add(id);
      });
      onData({ count, mine });
    },
    () => undefined,
  );
}

export async function toggleLike(eventId: string, mediaId: string, uid: string, liked: boolean): Promise<void> {
  const ref = doc(db, 'events', eventId, 'likes', `${mediaId}~${uid}`);
  if (liked) await deleteDoc(ref);
  else await setDoc(ref, { mediaId, uid });
}

/** Misafirin kendi karesi. Dosyaları ve beğenileri sunucu siler (counters.ts > onMediaDeleted). */
export const deleteMedia = (eventId: string, mediaId: string): Promise<void> =>
  deleteDoc(doc(db, 'events', eventId, 'media', mediaId));

/**
 * Seçilen kareler tek ZIP'te (sunucuda; en fazla 500 kare). `part` her parçayı kendi dosyasına
 * yazdırır. Büyük videolar sığmazsa arşive listenin ilk `taken` karesi girer.
 */
export async function zipOf(eventId: string, mediaIds: string[], part: number): Promise<{ url: string; taken: number }> {
  const { getFunctions, httpsCallable } = await import('firebase/functions');
  const call = httpsCallable<
    { eventId: string; mediaIds: string[]; part: number; split: true },
    { url: string; taken?: number }
  >(getFunctions(db.app, 'europe-west3'), 'createMyPhotosZip', { timeout: 540_000 });
  const { url, taken } = (await call({ eventId, mediaIds, part, split: true })).data;
  return { url: backend.mediaUrl(url), taken: taken || mediaIds.length };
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
