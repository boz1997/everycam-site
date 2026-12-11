// Açık fotoğrafın parmak hareketleri: yana kaydırınca önceki/sonraki, iki parmakla ya da
// çift dokunuşla büyütme, büyükken gezdirme. Olaylar doğrudan DOM'a bağlı ve konum doğrudan
// stile yazılıyor: her parmak kımıldayışında React'i çalıştırmak telefonda takılıyor.
import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';

interface Moves {
  canStep(dir: -1 | 1): boolean;
  step(dir: -1 | 1): void;
  /** Fotoğrafın dışındaki boşluğa dokunuldu. */
  tapOutside(): void;
}

interface Zoom {
  s: number;
  x: number;
  y: number;
}

const NONE: Zoom = { s: 1, x: 0, y: 0 };
const MAX_ZOOM = 5;
const TAP_ZOOM = 2.5;
// Dokunma ile sürüklemeyi ayıran eşik.
const SLOP_PX = 8;
// Videonun alt şeridi oynatıcının kendi düğmeleri: oradan başlayan hareket bizim değil.
const VIDEO_CONTROLS_PX = 80;

/** `current`: açık karenin kimliği; değişince ray ortaya döner, büyütme sıfırlanır. */
export function useViewerGestures(stage: RefObject<HTMLElement>, rail: RefObject<HTMLElement>, current: string, moves: Moves): void {
  const api = useRef(moves);
  api.current = moves;
  // Parmak kalktığında rayın bulunduğu yer: yeni kare oradan ortaya kayar.
  const carry = useRef(0);
  const unzoom = useRef(() => {});

  useLayoutEffect(() => {
    unzoom.current();
    const el = rail.current;
    if (!el || !carry.current) return;
    el.style.transition = 'none';
    el.style.transform = `translate3d(${carry.current}px,0,0)`;
    carry.current = 0;
    el.getBoundingClientRect();
    el.style.transition = 'transform .22s ease-out';
    el.style.transform = '';
  }, [current, rail]);

  useEffect(() => {
    const box = stage.current;
    const track = rail.current;
    if (!box || !track) return;

    const fingers = new Map<number, { x: number; y: number }>();
    let mode: 'idle' | 'press' | 'swipe' | 'pan' | 'pinch' | 'dead' = 'idle';
    let start = { x: 0, y: 0, t: 0 };
    let base = NONE;
    let zoom = NONE;
    let grip0 = { x: 0, y: 0, d: 1 };
    let lastTap: { x: number; y: number; t: number } | null = null;

    const picture = () => track.querySelector<HTMLImageElement>('[data-current] .viewer-zoom > img:last-child');

    /** Fotoğrafın ekranda kapladığı yer (kutunun kalanı boşluk). */
    const shown = () => {
      const img = picture();
      const W = box.clientWidth;
      const H = box.clientHeight;
      if (!img?.naturalWidth) return null;
      const k = Math.min(W / img.naturalWidth, H / img.naturalHeight);
      return { w: img.naturalWidth * k, h: img.naturalHeight * k, W, H };
    };

    const setZoom = (z: Zoom, animate = false) => {
      const el = picture()?.parentElement;
      const size = shown();
      if (!el || !size) return;
      const limX = Math.max(0, (size.w * z.s - size.W) / 2);
      const limY = Math.max(0, (size.h * z.s - size.H) / 2);
      zoom = z.s <= 1 ? NONE : { s: z.s, x: clamp(z.x, -limX, limX), y: clamp(z.y, -limY, limY) };
      el.style.transition = animate ? 'transform .2s ease-out' : 'none';
      el.style.transform = zoom === NONE ? '' : `translate3d(${zoom.x}px,${zoom.y}px,0) scale(${zoom.s})`;
    };
    unzoom.current = () => {
      zoom = NONE;
      track.querySelectorAll<HTMLElement>('.viewer-zoom').forEach((el) => (el.style.transform = ''));
    };

    /** Ekrandaki noktanın kutu ortasına göre yeri. */
    const fromCenter = (x: number, y: number) => {
      const b = box.getBoundingClientRect();
      return { x: x - b.left - b.width / 2, y: y - b.top - b.height / 2 };
    };
    const grip = () => {
      const [a, b] = [...fingers.values()];
      return { ...fromCenter((a.x + b.x) / 2, (a.y + b.y) / 2), d: Math.hypot(a.x - b.x, a.y - b.y) || 1 };
    };
    const slide = (px: number, animate: boolean) => {
      track.style.transition = animate ? 'transform .2s ease-out' : 'none';
      track.style.transform = px ? `translate3d(${px}px,0,0)` : '';
    };

    const onDown = (e: PointerEvent) => {
      const el = e.target as Element;
      if ((e.pointerType === 'mouse' && e.button !== 0) || el.closest('button')) return;
      const video = el.closest('video');
      if (video && e.clientY > video.getBoundingClientRect().bottom - VIDEO_CONTROLS_PX) return;
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (fingers.size === 1) {
        mode = 'press';
        start = { x: e.clientX, y: e.clientY, t: e.timeStamp };
        base = zoom;
      } else if (fingers.size === 2 && shown()) {
        mode = 'pinch';
        slide(0, false);
        base = zoom;
        grip0 = grip();
      } else {
        mode = 'dead';
      }
    };

    const onMove = (e: PointerEvent) => {
      if (!fingers.has(e.pointerId)) return;
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const dx = e.clientX - start.x;
      const dy = e.clientY - start.y;
      if (mode === 'press') {
        if (Math.hypot(dx, dy) < SLOP_PX) return;
        mode = zoom.s > 1 ? 'pan' : Math.abs(dx) > Math.abs(dy) ? 'swipe' : 'dead';
        if (mode !== 'dead') box.setPointerCapture(e.pointerId);
      }
      if (mode === 'swipe') slide(api.current.canStep(dx < 0 ? 1 : -1) ? dx : dx / 3, false);
      else if (mode === 'pan') setZoom({ s: zoom.s, x: base.x + dx, y: base.y + dy });
      else if (mode === 'pinch' && fingers.size === 2) {
        const g = grip();
        const s = clamp((base.s * g.d) / grip0.d, 1, MAX_ZOOM);
        const k = s / base.s;
        setZoom({ s, x: g.x - (grip0.x - base.x) * k, y: g.y - (grip0.y - base.y) * k });
      }
    };

    const onUp = (e: PointerEvent) => {
      if (!fingers.delete(e.pointerId)) return;
      const dx = e.clientX - start.x;
      const took = e.timeStamp - start.t;
      if (fingers.size === 1 && mode === 'pinch') {
        // Kalan parmak büyük fotoğrafı gezdirmeye devam eder.
        const [left] = [...fingers.values()];
        start = { ...left, t: e.timeStamp };
        base = zoom;
        mode = zoom.s > 1 ? 'pan' : 'dead';
        return;
      }
      if (fingers.size) return;
      if (mode === 'swipe') {
        const dir = dx < 0 ? 1 : -1;
        const far = Math.abs(dx) > box.clientWidth / 4 || (Math.abs(dx) > 30 && Math.abs(dx) / took > 0.4);
        if (far && e.type === 'pointerup' && api.current.canStep(dir)) {
          carry.current = dx + dir * box.clientWidth;
          api.current.step(dir);
        } else {
          slide(0, true);
        }
      } else if (mode === 'press' && e.type === 'pointerup' && took < 400) {
        tap(e);
      }
      mode = 'idle';
    };

    const tap = (e: PointerEvent) => {
      const size = shown();
      const p = fromCenter(e.clientX, e.clientY);
      if (size && zoom.s === 1 && (Math.abs(p.x) > size.w / 2 || Math.abs(p.y) > size.h / 2)) {
        api.current.tapOutside();
        return;
      }
      const twice = lastTap && e.timeStamp - lastTap.t < 320 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 40;
      lastTap = twice ? null : { x: e.clientX, y: e.clientY, t: e.timeStamp };
      if (twice) setZoom(zoom.s > 1 ? NONE : { s: TAP_ZOOM, x: p.x * (1 - TAP_ZOOM), y: p.y * (1 - TAP_ZOOM) }, true);
    };

    box.addEventListener('pointerdown', onDown);
    box.addEventListener('pointermove', onMove);
    box.addEventListener('pointerup', onUp);
    box.addEventListener('pointercancel', onUp);
    return () => {
      box.removeEventListener('pointerdown', onDown);
      box.removeEventListener('pointermove', onMove);
      box.removeEventListener('pointerup', onUp);
      box.removeEventListener('pointercancel', onUp);
    };
  }, [stage, rail]);
}

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
