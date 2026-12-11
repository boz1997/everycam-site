// Yüklenecek videonun süresi, ölçüsü ve kapak karesi — hepsi YEREL dosyadan.
import { draw, jpeg, THUMB_EDGE } from './canvas';

export interface VideoMeta {
  width: number;
  height: number;
  /** 0 = ölçülemedi. */
  durationSec: number;
}

export const videoExt = (file: File): string => file.name.split('.').pop()?.toLowerCase() || 'mp4';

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

export function videoMeta(file: File): Promise<VideoMeta> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const v = document.createElement('video');
    let settled = false;
    const finish = (meta: VideoMeta) => {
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

const POSTER_TIMEOUT_MS = 8000;

/**
 * Videonun poster karesi. YEREL dosyadan okunur — uzaktaki mp4'e hiç dokunulmaz.
 * Üretilemezse null: video posterle değil, oynat işaretiyle görünür.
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
export function videoPoster(file: File): Promise<Blob | null> {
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
        if (!v.videoWidth) return finish(null);
        // Kareyi DOĞRUDAN elemandan çiz — createImageBitmap(video) Safari'de düşüyor.
        jpeg(draw(v, v.videoWidth, v.videoHeight, THUMB_EDGE), 0.7).then(finish, () => finish(null));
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
