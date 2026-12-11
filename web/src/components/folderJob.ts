import { useEffect, useState, useSyncExternalStore } from 'react';
import { backend } from '../backend/active';
import type { ArchiveKind } from './ArchiveParts';

// ALBÜMÜ KLASÖRE İNDİR (11 Ara 2026) — çiftin albüm sayfası (AlbumApp.tsx) ve panelin
// İndirmeler sekmesi (Downloads.tsx). Sunucu dosya listesini verir (listAlbumFiles,
// functions/src/archive.ts); burası seçilen klasöre dosya dosya yazar. ZIP kurulmadığı
// için albümün boyutu sorun olmaz (100-300 GB'lık RAW albümler bunun için var).
//
// YARIDA KALABİLİR: createWritable() geçici dosyaya yazar, dosya ancak close() olunca
// gerçek adına geçer. Yani klasörde adı ve boyutu tutan dosya TAM inmiş demektir;
// yeniden başlatınca atlanır. Bağlantı koparsa dosya kaldığı bayttan sürer (Range).
//
// İş SAYFANINDIR, bileşenin değil: panelde başka sekmeye geçince de sürsün diye durum
// modülde tutulur. Aynı anda tek iş.
//
// Yalnız Chrome ve Edge (bilgisayar) klasöre yazabilir; ötekiler ZIP parçalarını alır.

export interface AlbumFile { name: string; path: string; bytes: number; token: string }
export interface AlbumList { event: string; base: string; total: number; bytes: number; files: AlbumFile[] }
export type ListCall = (req: { eventId: string; kind: ArchiveKind }) => Promise<{ data: AlbumList }>;

type Permission = { mode: 'readwrite' };
type Dir = FileSystemDirectoryHandle & {
  queryPermission?: (p: Permission) => Promise<PermissionState>;
  requestPermission?: (p: Permission) => Promise<PermissionState>;
};
type Picker = (o: { id: string; mode: 'readwrite'; startIn: 'pictures' }) => Promise<Dir>;
const picker = () => (window as unknown as { showDirectoryPicker?: Picker }).showDirectoryPicker;

export const onPhone = () => /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
export const canSaveToFolder = () => typeof picker() === 'function' && !onPhone();

/** Dosya sisteminde güvenli klasör adı. 2048px kopyalar ayrı klasöre: adlar aynı. */
function folderName(event: string, kind: ArchiveKind): string {
  const clean = event.normalize('NFC').replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').replace(/^[.\s]+|[.\s]+$/g, '').slice(0, 80);
  return (clean || 'Sharecam') + (kind === 'display' ? ' (2048px)' : '');
}

// ---------------------------------------------------------------- tek dosya

/** Klasörün kendisi sorunlu: iş durur, kullanıcı düzeltip devam eder. */
class FolderProblem extends Error {
  constructor(readonly kind: 'full' | 'folder') {
    super(kind);
  }
}
class HttpError extends Error {
  constructor(readonly status: number) {
    super(`http ${status}`);
  }
}
/** Klasörün kendisi gitti: izin kalktı ya da disk çıkarıldı. */
const FOLDER_LOST = new Set(['NotAllowedError', 'SecurityError', 'NotFoundError']);
/** Diske dokunan her çağrı bundan geçer: hatası ağ hatasıyla karışmasın. Klasörü ilgilendirmeyen
 *  hata (dosya başka programda açık, antivirüs ya da bulut eşitlemesi tutuyor) HttpError(0) olur:
 *  o dosya atlanır, iş sürer. */
async function disk<T>(op: Promise<T>): Promise<T> {
  try {
    return await op;
  } catch (e) {
    const name = (e as Error)?.name ?? '';
    if (name === 'QuotaExceededError') throw new FolderProblem('full');
    if (FOLDER_LOST.has(name)) throw new FolderProblem('folder');
    throw new HttpError(0);
  }
}

interface Meter { received: number; lastByteAt: number; waiting: boolean }

const STALL_MS = 60_000;
/** Arka arkaya bu kadar dosya diske yazılamazsa sorun dosyalarda değil klasördedir. */
const MAX_UNWRITABLE = 25;

const pause = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const end = () => {
      clearTimeout(id);
      window.removeEventListener('online', end);
      signal.removeEventListener('abort', end);
      resolve();
    };
    const id = setTimeout(end, ms);
    window.addEventListener('online', end);
    signal.addEventListener('abort', end);
  });

async function isSaved(dir: Dir, f: AlbumFile): Promise<boolean> {
  try {
    return (await (await dir.getFileHandle(f.name)).getFile()).size === f.bytes;
  } catch {
    return false; // yok ya da okunamıyor: yazarken gerçek sebep çıkar
  }
}

async function saveFile(dir: Dir, f: AlbumFile, url: string, meter: Meter, signal: AbortSignal): Promise<void> {
  const handle = await disk(dir.getFileHandle(f.name, { create: true }));
  const out = await disk(handle.createWritable());
  let off = 0;
  let tries = 0;
  try {
    for (;;) {
      const request = new AbortController();
      const cut = () => request.abort();
      signal.addEventListener('abort', cut);
      let stall = setTimeout(cut, STALL_MS);
      try {
        const res = await fetch(url, { signal: request.signal, cache: 'no-store', headers: off ? { Range: `bytes=${off}-` } : undefined });
        if (!res.ok || !res.body) throw new HttpError(res.status);
        if (off && res.status !== 206) {
          await disk(out.truncate(0));
          await disk(out.seek(0));
          meter.received -= off;
          off = 0;
        }
        const reader = res.body.getReader();
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          clearTimeout(stall);
          stall = setTimeout(cut, STALL_MS);
          await disk(out.write(value));
          off += value.byteLength;
          meter.received += value.byteLength;
          meter.lastByteAt = Date.now();
          meter.waiting = false;
          tries = 0;
        }
        if (off >= f.bytes) break;
        throw new Error('short');
      } catch (e) {
        if (signal.aborted || e instanceof FolderProblem) throw e;
        tries += 1;
        if (e instanceof HttpError) {
          if (e.status < 500 && e.status !== 429) throw e; // silinmiş ya da gizlenmiş kare
          if (tries >= 8) throw e;
        } else {
          // Öteki dosyalar akıyorsa sorun bu dosyada; hiçbiri akmıyorsa bağlantı yok — beklenir.
          const othersFlow = Date.now() - meter.lastByteAt < STALL_MS;
          if (navigator.onLine && tries >= (othersFlow ? 6 : 60)) throw e;
          if (!othersFlow || !navigator.onLine) meter.waiting = true;
        }
        await pause(Math.min(30_000, 500 * 2 ** tries), signal);
        if (signal.aborted) throw e;
      } finally {
        clearTimeout(stall);
        signal.removeEventListener('abort', cut);
      }
    }
    await disk(out.close());
  } catch (e) {
    await out.abort().catch(() => undefined);
    meter.received -= off;
    // Yarım kalan dosyanın boş yer tutucusu klasörde kalmasın.
    await handle
      .getFile()
      .then((x) => (x.size === 0 && f.bytes > 0 ? dir.removeEntry(f.name) : undefined))
      .catch(() => undefined);
    throw e;
  }
}

// ---------------------------------------------------------------- iş

export interface FolderJob {
  eventId: string;
  kind: ArchiveKind;
  status: 'listing' | 'saving' | 'stopped' | 'done' | 'error';
  problem: '' | 'full' | 'folder' | 'server';
  /** 'server' sorununda sunucunun cümlesi; sayfa kendi metnine çevirir. */
  message: string;
  folder: string;
  done: number;
  total: number;
  bytes: number;
  totalBytes: number;
  /** Kalan süre (sn); henüz bilinmiyorsa null. */
  left: number | null;
  waiting: boolean;
  failed: number;
}

let job: FolderJob | null = null;
let abort: AbortController | null = null;
const listeners = new Set<() => void>();
const set = (next: FolderJob | null) => {
  job = next;
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};
export const useFolderJob = (): FolderJob | null => useSyncExternalStore(subscribe, () => job);
export const isRunning = (j: FolderJob | null) => j?.status === 'listing' || j?.status === 'saving';
export const stopFolderJob = () => abort?.abort();

const warnBeforeLeaving = (e: BeforeUnloadEvent) => {
  e.preventDefault();
  e.returnValue = '';
};

async function run(dir: Dir, list: AlbumList, base: FolderJob, ctl: AbortController): Promise<void> {
  const meter: Meter = { received: 0, lastByteAt: Date.now(), waiting: false };
  const small = list.bytes / Math.max(1, list.total) < 3_000_000;
  const failedNames: string[] = [];
  let problem: FolderProblem | null = null;
  let next = 0;
  let done = 0;
  let kept = 0;
  let unwritable = 0;

  const marks: { at: number; bytes: number }[] = [{ at: Date.now(), bytes: 0 }];
  const draw = () => {
    const now = Date.now();
    marks.push({ at: now, bytes: meter.received });
    while (marks.length > 2 && now - marks[0].at > 30_000) marks.shift();
    const rate = (meter.received - marks[0].bytes) / Math.max(1, (now - marks[0].at) / 1000);
    const bytes = kept + meter.received;
    set({
      ...base, status: 'saving', done, total: list.total, bytes, totalBytes: list.bytes, waiting: meter.waiting, failed: failedNames.length,
      left: rate > 1000 && now - marks[0].at > 4_000 ? Math.max(0, (list.bytes - bytes) / rate) : null,
    });
  };
  const timer = setInterval(draw, 700);
  window.addEventListener('beforeunload', warnBeforeLeaving);
  let lock: WakeLockSentinel | null = null;
  const keepAwake = () => {
    if (document.visibilityState === 'visible') navigator.wakeLock?.request('screen').then((l) => { if (ctl.signal.aborted) void l.release(); else lock = l; }).catch(() => undefined);
  };
  keepAwake();
  document.addEventListener('visibilitychange', keepAwake);
  draw();

  const worker = async () => {
    while (next < list.files.length && !ctl.signal.aborted) {
      const f = list.files[next++];
      try {
        if (await isSaved(dir, f)) kept += f.bytes;
        else await saveFile(dir, f, backend.mediaUrl(`${list.base}${encodeURIComponent(f.path)}?alt=media&token=${f.token}`), meter, ctl.signal);
        done += 1;
        unwritable = 0;
      } catch (e) {
        if (ctl.signal.aborted) return;
        unwritable = e instanceof HttpError && e.status === 0 ? unwritable + 1 : 0;
        if (e instanceof FolderProblem || unwritable >= MAX_UNWRITABLE) {
          problem = e instanceof FolderProblem ? e : new FolderProblem('folder');
          ctl.abort();
          return;
        }
        failedNames.push(f.name);
      }
    }
  };
  await Promise.all(Array.from({ length: small ? 12 : 6 }, worker));

  clearInterval(timer);
  window.removeEventListener('beforeunload', warnBeforeLeaving);
  document.removeEventListener('visibilitychange', keepAwake);
  void (lock as WakeLockSentinel | null)?.release().catch(() => undefined);
  const end = problem as FolderProblem | null;
  const status = end ? 'error' : ctl.signal.aborted ? 'stopped' : 'done';
  if (status === 'done' && failedNames.length === 0) await forgetFolder(base.eventId, base.kind);
  set({
    ...base, status, problem: end ? end.kind : '', done, total: list.total, bytes: kept + meter.received, totalBytes: list.bytes,
    left: null, waiting: false, failed: failedNames.length,
  });
}

/** Klasör seçtirir (ya da yarım kalan klasörü açar), listeyi alır, indirir. */
export async function startFolderJob(
  eventId: string,
  kind: ArchiveKind,
  list: ListCall,
  opts: { resume: boolean; onError?: (e: unknown) => void },
): Promise<void> {
  if (isRunning(job)) return;
  const saved = opts.resume ? handles.get(key(eventId, kind)) : undefined;
  let picked: Dir;
  try {
    if (saved) {
      picked = saved;
      if ((await saved.queryPermission?.({ mode: 'readwrite' })) !== 'granted' && (await saved.requestPermission?.({ mode: 'readwrite' })) !== 'granted') return;
    } else {
      picked = await picker()!({ id: 'sharecam-album', mode: 'readwrite', startIn: 'pictures' });
    }
  } catch {
    return; // vazgeçti
  }
  const ctl = new AbortController();
  abort = ctl;
  const base: FolderJob = {
    eventId, kind, status: 'listing', problem: '', message: '', folder: saved ? picked.name : '',
    done: 0, total: 0, bytes: 0, totalBytes: 0, left: null, waiting: false, failed: 0,
  };
  set(base);
  let data: AlbumList;
  try {
    data = (await list({ eventId, kind })).data;
  } catch (e) {
    opts.onError?.(e);
    set({ ...base, status: 'error', problem: 'server', message: String((e as { message?: string })?.message ?? '') });
    return;
  }
  let dir = picked;
  const name = folderName(data.event, kind);
  try {
    if (!saved && picked.name !== name) dir = await picked.getDirectoryHandle(name, { create: true });
  } catch {
    set({ ...base, status: 'error', problem: 'folder', folder: picked.name });
    return;
  }
  await rememberFolder(eventId, kind, dir);
  await run(dir, data, { ...base, folder: dir.name }, ctl);
}

// ---------------------------------------------------------------- yarım kalan klasörler
//
// Klasörün tutamacı IndexedDB'de saklanır: sayfa kapanıp açılınca klasörü yeniden
// aramadan "Devam et" denir (tarayıcı yalnız izin sorar).

const handles = new Map<string, Dir>();
const key = (eventId: string, kind: ArchiveKind) => `${eventId}:${kind}`;

function withStore<T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('sharecam-folders', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('folders');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction('folders', mode);
      const req = work(tx.objectStore('folders'));
      tx.oncomplete = () => {
        open.result.close();
        resolve(req.result);
      };
      tx.onerror = () => reject(tx.error);
    };
  });
}

async function rememberFolder(eventId: string, kind: ArchiveKind, dir: Dir): Promise<void> {
  handles.set(key(eventId, kind), dir);
  await withStore('readwrite', (s) => s.put(dir, key(eventId, kind))).catch(() => undefined);
}
async function forgetFolder(eventId: string, kind: ArchiveKind): Promise<void> {
  handles.delete(key(eventId, kind));
  await withStore('readwrite', (s) => s.delete(key(eventId, kind))).catch(() => undefined);
}

/** Bu etkinlikte yarım kalmış indirmenin klasör adı ('' = yok). */
export function useUnfinishedFolder(eventId: string, kind: ArchiveKind): string {
  const current = useFolderJob();
  const [name, setName] = useState('');
  useEffect(() => {
    let alive = true;
    withStore<Dir | undefined>('readonly', (s) => s.get(key(eventId, kind)) as IDBRequest<Dir | undefined>)
      .then((dir) => {
        if (!alive) return;
        if (dir) handles.set(key(eventId, kind), dir);
        setName(dir?.name ?? '');
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [eventId, kind, current?.status]);
  return name;
}
