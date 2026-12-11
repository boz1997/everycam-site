// FOTOĞRAFI CİHAZA KAYDETMEK.
//
// `<a href={uri} download>` çapraz kaynakta yok sayılıyor (dosya Firebase'de, sayfa
// sharecam.app'te): tarayıcı kaydetmek yerine görseli açıyor. O yüzden dosya önce
// indirilir, sonra:
//   · iPhone / iPad → paylaşım sayfası ("Fotoğrafı Kaydet" orada). Başka yolu yok.
//   · Android ve bilgisayar → indirme. Android'in paylaşım sayfasında "kaydet" YOK.
import type { MediaDoc } from './types';

const ua = navigator.userAgent;
// iPadOS kendini Mac diye tanıtıyor; dokunmatik Mac yok.
export const isIOS = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
export const isAndroid = /Android/.test(ua);
/** Instagram, Facebook… içindeki tarayıcı: indirme çalışmıyor. */
const inApp = /FBAN|FBAV|Instagram|Line\/|; wv\)/.test(ua);

const canShareFiles = (): boolean => {
  try {
    return !!navigator.canShare?.({ files: [new File([new Blob(['x'])], 'a.jpg', { type: 'image/jpeg' })] });
  } catch {
    return false;
  }
};

/** share: paylaşım sayfası · download: indirme · hold: yalnız fotoğrafa basılı tutarak. */
export const saveWay: 'share' | 'download' | 'hold' = isIOS ? (canShareFiles() ? 'share' : 'hold') : isAndroid && inApp ? 'hold' : 'download';

/** Sayfa dosyayı belleğe alıyor: bundan büyüğü telefonda sekmeyi öldürür. */
export const MEMORY_BYTES = 120 * 1024 * 1024;

/**
 * Dosya belleğe sığmaz. Adresi `clickLink`e verilir, tarayıcının kendi indiricisi alır
 * (sunucu videoya indirme başlığı koyuyor: functions/src/counters.ts).
 */
export class TooBigError extends Error {}

/** Dosyayı indirir. XHR: `fetch` ilerlemeyi ancak bütün videoyu belleğe alarak söyler. */
export function fetchBlob(url: string, onProgress?: (p: number) => void, stop?: AbortSignal): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open('GET', url);
    x.responseType = 'blob';
    x.onprogress = (e) => {
      if (!e.lengthComputable) return;
      if (e.total <= MEMORY_BYTES) return onProgress?.(e.loaded / e.total);
      reject(new TooBigError());
      x.abort();
    };
    x.onload = () => (x.status === 200 ? resolve(x.response as Blob) : reject(new Error(`http-${x.status}`)));
    x.onerror = () => reject(new Error('network'));
    x.onabort = () => reject(new DOMException('', 'AbortError'));
    stop?.addEventListener('abort', () => x.abort());
    x.send();
  });
}

const EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'video/mp4': 'mp4',
  'video/quicktime': 'mov',
  'video/webm': 'webm',
  'video/3gpp': '3gp',
};

/** Düğün-3f2a91bc.jpg — uzantı dosyanın gerçek türünden (videoların çoğu .mov). */
export function asFile(blob: Blob, item: MediaDoc, eventName: string): File {
  const type = blob.type || (item.kind === 'video' ? 'video/mp4' : 'image/jpeg');
  const ext = EXT[type] ?? (item.kind === 'video' ? 'mp4' : 'jpg');
  const name = `${eventName || 'ShareCam'}-${item.id.slice(0, 8)}.${ext}`.replace(/[/\\?%*:|"<>]/g, '-');
  return new File([blob], name, { type });
}

export function download(file: File): void {
  const url = URL.createObjectURL(file);
  clickLink(url, file.name);
  // Hemen bırakılırsa indirme başlamadan iptal oluyor.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export function clickLink(href: string, name = ''): void {
  const a = document.createElement('a');
  a.href = href;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

/**
 * Paylaşım sayfasını açar. 'tap': tarayıcı bunu ancak yeni bir dokunuşla açar (uzun
 * indirme dokunuşu eskitti); dosya hazır, kullanıcı bir kez daha basacak.
 */
export async function share(files: File[]): Promise<'done' | 'closed' | 'tap'> {
  try {
    await navigator.share({ files });
    return 'done';
  } catch (e) {
    const name = (e as DOMException | null)?.name;
    if (name === 'AbortError') return 'closed';
    if (name === 'NotAllowedError') return 'tap';
    throw e;
  }
}
