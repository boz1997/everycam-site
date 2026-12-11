import { useEffect, useRef, useState } from 'react';
import { takesVideo } from '../eventDoc';
import { collectDrop, hasFiles } from '../intake';
import { videoMaxSeconds } from '../mediaRules';
import { isAndroid } from '../save';
import { useUploads } from '../uploads';
import type { EventDoc } from '../types';
import { IconCamera, IconCheck, IconPlus, IconVideo } from './Brand';

interface Props {
  event: EventDoc;
  uid: string;
  name: string;
  has: (mediaId: string) => boolean;
  t: (k: string) => string;
}

// Klasör seçici yalnız masaüstünde: dokunmatik cihazda ya açılmaz ya da sıradan
// dosya seçiciye düşer — ikisi de "çalışmıyor" gibi görünür.
const DESKTOP = window.matchMedia('(hover: hover) and (pointer: fine)').matches;

/**
 * Alt yükleme çubuğu. Galeriden seçme (her cihaz), kamera (Android: oradaki fotoğraf
 * seçicide kamera yok), klasör ve sayfanın tamamına sürükle-bırak (masaüstü).
 */
export function Uploader({ event, uid, name, has, t }: Props) {
  const up = useUploads({ event, uid, name, has });
  const [dragging, setDragging] = useState(false);
  const pick = useRef<HTMLInputElement>(null);
  const folder = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const recorder = useRef<HTMLInputElement>(null);
  const video = takesVideo(event);

  const onPick = (input: HTMLInputElement) => {
    void up.add(Array.from(input.files ?? []));
    input.value = '';
  };

  // Sürükle-bırak SAYFANIN TAMAMINDA: misafir dosyayı dock'a değil galeriye
  // bırakıyor. Derinlik sayacı şart — çocuk öğeler arasında geçerken
  // dragleave/dragenter çifti ateşleniyor, tek bayrak titrerdi.
  const add = useRef(up.add);
  add.current = up.add;
  useEffect(() => {
    let depth = 0;
    const onEnter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth += 1;
      setDragging(true);
    };
    const onOver = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault(); // bırakmaya izin — bu olmadan drop hiç gelmez
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
    };
    const onLeave = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth = Math.max(0, depth - 1);
      if (depth === 0) setDragging(false);
    };
    const onDrop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth = 0;
      setDragging(false);
      if (!e.dataTransfer) return;
      void collectDrop(e.dataTransfer).then((files) => add.current(files));
    };
    window.addEventListener('dragenter', onEnter);
    window.addEventListener('dragover', onOver);
    window.addEventListener('dragleave', onLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragenter', onEnter);
      window.removeEventListener('dragover', onOver);
      window.removeEventListener('dragleave', onLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, []);

  const failure = (reason: 'network' | 'unreadable' | 'too-long') => {
    const n = up.failed.get(reason);
    if (!n) return null;
    const text =
      reason === 'too-long'
        ? `${t('videoTooLong').replace('{min}', String((videoMaxSeconds(event.planId) ?? 0) / 60))}${n > 1 ? ` (${n})` : ''}`
        : t(reason === 'network' ? 'netFailed' : 'fileUnreadable').replace('{n}', String(n));
    return (
      <div className="dock-failed" role="alert">
        <span>{text}</span>
        {reason === 'network' && (
          <button className="chip" onClick={up.retry}>
            {t('retry')}
          </button>
        )}
        <button className="chip" onClick={() => up.dismiss(reason)} aria-label={t('close')}>
          ✕
        </button>
      </div>
    );
  };

  return (
    <>
      {dragging && (
        <div className="dropzone" aria-hidden>
          <div>{t('dropHere')}</div>
        </div>
      )}
      <div className="dock">
        <div className="dock-inner">
          {up.active && (
            <div className="dock-progress" role="status">
              <span className="bar">
                <i style={{ width: `${Math.round(up.progress * 100)}%` }} />
              </span>
              <p>
                <strong>{t('uploadedCount').replace('{done}', String(up.done)).replace('{total}', String(up.total))}</strong>
                {t(up.online ? 'keepOpen' : 'netDown')}
              </p>
            </div>
          )}
          {!up.active && up.finished > 0 && (
            <p className="dock-note ok" role="status">
              <IconCheck /> {t('uploadedOk').replace('{n}', String(up.finished))}
            </p>
          )}
          {up.notice && (
            <p className="dock-note" role="alert">
              {t(up.notice)}
            </p>
          )}
          {failure('network')}
          {failure('unreadable')}
          {failure('too-long')}

          <input ref={pick} type="file" accept={video ? 'image/*,video/*' : 'image/*'} multiple hidden onChange={(e) => onPick(e.currentTarget)} />
          {DESKTOP && (
            // webkitdirectory React tiplerinde yok; öznitelik olarak basılıyor.
            // accept burada YOK SAYILIR — eleme asMedia'da.
            <input ref={folder} type="file" multiple hidden {...({ webkitdirectory: '' } as Record<string, string>)} onChange={(e) => onPick(e.currentTarget)} />
          )}
          {isAndroid && <input ref={camera} type="file" accept="image/*" capture="environment" hidden onChange={(e) => onPick(e.currentTarget)} />}
          {isAndroid && video && <input ref={recorder} type="file" accept="video/*" capture="environment" hidden onChange={(e) => onPick(e.currentTarget)} />}

          <div className="dock-actions">
            {isAndroid && (
              <button className="btn ghost square" onClick={() => camera.current?.click()} aria-label={t('takePhoto')}>
                <IconCamera />
              </button>
            )}
            {isAndroid && video && (
              <button className="btn ghost square" onClick={() => recorder.current?.click()} aria-label={t('takeVideo')}>
                <IconVideo />
              </button>
            )}
            <button className="btn" onClick={() => pick.current?.click()}>
              <IconPlus /> {t(isAndroid ? 'fromGallery' : video ? 'addPhotos' : 'addPhotosOnly')}
            </button>
            {DESKTOP && (
              <button className="btn ghost" onClick={() => folder.current?.click()}>
                {t('addFolder')}
              </button>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
