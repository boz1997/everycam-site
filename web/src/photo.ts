// Yüklenecek dosyayı hazırlamak — tarayıcıda, yüklemeden ÖNCE. Düğün wifi'ında farkı
// yaratan şey bu: 12 MP'lik bir kare 2048 px'e inip ~700 KB'lık JPEG oluyor (uygulamayla aynı).
import { draw, jpeg, THUMB_EDGE } from './canvas';
import HeicWorker from './heic.worker?worker';

const MAX_EDGE = 2048;

/** Dosya bu tarayıcıda açılamıyor (bozuk ya da tanınmayan biçim) — ağ hatası değil. */
export class UnreadableError extends Error {}

interface Source {
  image: CanvasImageSource;
  width: number;
  height: number;
  close(): void;
}

export interface PhotoCopies {
  blob: Blob;
  width: number;
  height: number;
  /** Izgara karesi; üretilemezse ızgara kopyanın kendisini gösterir. */
  thumb: Blob | null;
}

// Fotoğraflar TEK TEK açılır. 48 MP'lik bir kare bellekte ~190 MB; üçü birden açılınca
// telefonun sekmesi ölüyor. Yüklemeler yine aynı anda sürer.
let turn: Promise<unknown> = Promise.resolve();
export function photoCopies(file: File): Promise<PhotoCopies> {
  const mine = turn.then(() => makeCopies(file));
  turn = mine.catch(() => undefined);
  return mine;
}

async function makeCopies(file: File): Promise<PhotoCopies> {
  const source = await openImage(file);
  try {
    const big = draw(source.image, source.width, source.height, MAX_EDGE);
    const small = draw(big, big.width, big.height, THUMB_EDGE);
    const [blob, thumb] = await Promise.all([jpeg(big, 0.85), jpeg(small, 0.7).catch(() => null)]);
    const { width, height } = big;
    // iOS tuvalin belleğini ancak böyle bırakıyor.
    big.width = small.width = 0;
    return { blob, width, height, thumb };
  } finally {
    source.close();
  }
}

async function openImage(file: File): Promise<Source> {
  try {
    return fromBitmap(await createImageBitmap(file));
  } catch {
    /* tarayıcı bu biçimi açamıyor */
  }
  try {
    if (await isHeic(file)) return fromBitmap(await heicToBitmap(file));
  } catch (e) {
    throw new UnreadableError(`heic: ${String((e as Error)?.message ?? e)}`);
  }
  throw new UnreadableError(file.type || 'no-type');
}

const fromBitmap = (b: ImageBitmap): Source => ({ image: b, width: b.width, height: b.height, close: () => b.close() });

/** Dosyanın adı ya da MIME'ı değil, ilk baytları: bazı telefonlar HEIC'e `.jpg` diyor. */
async function isHeic(file: File): Promise<boolean> {
  const head = new TextDecoder('latin1').decode(await file.slice(4, 12).arrayBuffer());
  return /^ftyp(heic|heix|hevc|hevx|heim|heis|mif1|msf1|heif)/.test(head);
}

/**
 * HEIC'i yalnız Safari kendisi açıyor; Android'de (bazı Samsung'lar) ve bilgisayarda
 * çözücü (libheif, ~700 KB) ancak böyle bir dosya seçilince iner.
 */
function heicToBitmap(file: File): Promise<ImageBitmap> {
  return new Promise((resolve, reject) => {
    const worker = new HeicWorker();
    const timer = setTimeout(() => done(() => reject(new Error('timeout'))), 60_000);
    const done = (then: () => void) => {
      clearTimeout(timer);
      worker.terminate();
      then();
    };
    worker.onerror = (e) => done(() => reject(new Error(e.message || 'worker')));
    worker.onmessage = (e: MessageEvent<{ width: number; height: number; data: ArrayBuffer } | { error: string }>) => {
      const out = e.data;
      if ('error' in out) return done(() => reject(new Error(out.error)));
      const pixels = new ImageData(new Uint8ClampedArray(out.data), out.width, out.height);
      done(() => createImageBitmap(pixels).then(resolve, reject));
    };
    file.arrayBuffer().then((bytes) => worker.postMessage(bytes, [bytes]), (e) => done(() => reject(e as Error)));
  });
}
