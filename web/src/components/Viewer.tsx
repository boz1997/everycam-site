import { useEffect, useRef, useState } from 'react';
import type { MediaDoc } from '../types';
import { IconHeart, IconPlay, IconTrash, Spinner } from './Brand';
import { SaveButton } from './SaveButton';
import { useViewerGestures } from './viewerGestures';

interface Props {
  media: MediaDoc[];
  /** Açık karenin KİMLİĞİ. Sırası tutulursa yeni bir kare gelince başka fotoğraf açılıyordu. */
  id: string;
  onShow: (id: string) => void;
  onClose: () => void;
  eventName: string;
  canSave: boolean;
  t: (k: string) => string;
  /** Sayfalı albümde bütün karelerin sayısı. */
  total?: number;
  /** Sayfalı albümde sona yaklaşıldı: sıradaki sayfa gelsin. */
  onNearEnd?: () => void;
  onLike?: (m: MediaDoc) => void; // yoksa beğeni yok (fotoğrafçı etkinliği)
  /** Silinebilir karede (misafirin kendi karesi) silme işi, ötekilerde undefined. */
  remover?: (m: MediaDoc) => (() => Promise<void>) | undefined;
}

const NEAR_END = 6;

export function Viewer({ media, id, onShow, onClose, eventName, canSave, t, total, onNearEnd, onLike, remover }: Props) {
  const index = media.findIndex((m) => m.id === id);
  const item = media[index];
  const stage = useRef<HTMLDivElement>(null);
  const rail = useRef<HTMLDivElement>(null);
  // Komşular açık kare indikten sonra iner: yavaş ağda hattı paylaşmasınlar.
  const [loaded, setLoaded] = useState('');

  // GERİ TUŞU fotoğrafı kapatır, sayfadan çıkarmaz. Kapatmanın tek yolu da geri gitmek;
  // yoksa geçmişte fazladan bir adım kalır.
  const closed = useRef(onClose);
  closed.current = onClose;
  useEffect(() => {
    if (!history.state?.scViewer) history.pushState({ scViewer: 1 }, '');
    const onPop = () => closed.current();
    window.addEventListener('popstate', onPop);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('popstate', onPop);
      document.body.style.overflow = '';
    };
  }, []);
  const close = () => history.back();

  const canStep = (dir: -1 | 1) => !!media[index + dir];
  const step = (dir: -1 | 1) => {
    const to = media[index + dir];
    if (to) onShow(to.id);
  };
  useViewerGestures(stage, rail, id, { canStep, step, tapOutside: close });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
      if (e.key === 'ArrowRight') step(1);
      if (e.key === 'ArrowLeft') step(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // Açık kare albümden silindi: yerine gelene geç, hiç kalmadıysa kapan.
  const lastIndex = useRef(0);
  if (index >= 0) lastIndex.current = index;
  const gone = index < 0;
  useEffect(() => {
    if (!gone) return;
    const heir = media[Math.min(lastIndex.current, media.length - 1)];
    if (heir) onShow(heir.id);
    else close();
    // Yalnız kare kaybolduğu an.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gone]);

  const nearEnd = index >= media.length - NEAR_END;
  useEffect(() => {
    if (nearEnd) onNearEnd?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nearEnd, media.length]);

  const remove = item && remover?.(item);

  return (
    <div className="viewer" role="dialog" aria-modal="true">
      <div className="viewer-bar">
        <button className="icon-btn" onClick={close} autoFocus>
          {t('close')}
        </button>
        <span className="viewer-owner">{item?.ownerName}</span>
        <span className="viewer-count">
          {index + 1} / {Math.max(total ?? 0, media.length)}
        </span>
      </div>

      <div className="viewer-stage" ref={stage}>
        <div className="viewer-rail" ref={rail}>
          {item &&
            [-1, 0, 1].map((d) => {
              const m = media[index + d];
              return m && <Slide key={m.id} item={m} place={d} full={d === 0 || loaded === id} onLoaded={() => setLoaded(id)} t={t} />;
            })}
        </div>
        {/* Bilgisayarda oklar; dokunmatikte kaydırma var. */}
        {canStep(-1) && (
          <button className="viewer-nav prev" aria-label={t('prev')} onClick={() => step(-1)}>
            ‹
          </button>
        )}
        {canStep(1) && (
          <button className="viewer-nav next" aria-label={t('next')} onClick={() => step(1)}>
            ›
          </button>
        )}
      </div>

      <div className="viewer-bar">
        {item && (
          <>
            {onLike && (
              <button className={`icon-btn${item.likedByMe ? ' on' : ''}`} onClick={() => onLike(item)} aria-pressed={item.likedByMe}>
                <IconHeart filled={item.likedByMe} />
                {item.likeCount > 0 ? item.likeCount : ''}
              </button>
            )}
            {remove && <RemoveButton key={`del-${item.id}`} remove={remove} t={t} />}
            <span className="viewer-gap" />
            {canSave && <SaveButton key={item.id} item={item} shown={loaded === id} eventName={eventName} t={t} />}
          </>
        )}
      </div>
    </div>
  );
}

interface SlideProps {
  item: MediaDoc;
  /** -1 önceki, 0 açık kare, 1 sonraki. */
  place: number;
  /** Küçük kare yetmez, büyüğü de insin. */
  full: boolean;
  onLoaded: () => void;
  t: (k: string) => string;
}

function Slide({ item, place, full, onLoaded, t }: SlideProps) {
  const [state, setState] = useState<'loading' | 'ready' | 'broken'>('loading');
  const [attempt, setAttempt] = useState(0);
  const current = place === 0;
  const video = item.kind === 'video';

  const settled = video || state !== 'loading';
  useEffect(() => {
    if (current && settled) onLoaded();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current, settled]);

  const retry = () => {
    setAttempt((n) => n + 1);
    setState('loading');
  };

  return (
    <div className="viewer-slide" style={{ left: `${place * 100}%` }} data-current={current ? '' : undefined} aria-hidden={!current}>
      {video && current && state !== 'broken' ? (
        <video key={attempt} src={item.uri} poster={item.thumbUri} controls autoPlay playsInline onError={() => setState('broken')} />
      ) : (
        <div className="viewer-zoom">
          {item.thumbUri && (video || state !== 'ready') && <img src={item.thumbUri} alt="" draggable={false} />}
          {!video && full && state !== 'broken' && (
            <img
              key={attempt}
              // "Kaydet" aynı dosyayı bir daha indirmesin: kaydetme isteği CORS'lu, önbelleği
              // ancak fotoğraf da öyle istenmişse kullanabiliyor. `src`ten ÖNCE durmalı.
              crossOrigin={attempt === 0 ? 'anonymous' : undefined}
              src={item.uri}
              alt={t('photoAlt')}
              draggable={false}
              // Küçük kare altta dururken yarısı inmiş büyük kare görünmesin.
              style={item.thumbUri && state === 'loading' ? { opacity: 0 } : undefined}
              onLoad={() => setState('ready')}
              onError={() => (attempt === 0 ? setAttempt(1) : setState('broken'))}
            />
          )}
        </div>
      )}
      {video && !current && (
        <span className="tile-video">
          <IconPlay />
        </span>
      )}
      {!video && current && state === 'loading' && <Spinner />}
      {current && state === 'broken' && (
        <div className="viewer-broken">
          <p>{t('cantOpen')}</p>
          <button className="icon-btn" onClick={retry}>
            {t('retry')}
          </button>
        </div>
      )}
    </div>
  );
}

/** Sil → "Albümden silinsin mi?" → Vazgeç / Sil. Tarayıcının kendi soru kutusu uygulama içi tarayıcılarda açılmıyor. */
function RemoveButton({ remove, t }: { remove: () => Promise<void>; t: (k: string) => string }) {
  const [state, setState] = useState<'idle' | 'asking' | 'working'>('idle');
  if (state === 'idle') {
    return (
      <button className="icon-btn" onClick={() => setState('asking')} aria-label={t('del')}>
        <IconTrash />
      </button>
    );
  }
  return (
    <div className="viewer-ask" role="alertdialog">
      <p>{t('delAsk')}</p>
      <button className="icon-btn" disabled={state === 'working'} onClick={() => setState('idle')}>
        {t('cancel')}
      </button>
      <button
        className="icon-btn danger"
        disabled={state === 'working'}
        onClick={() => {
          setState('working');
          remove().catch(() => setState('idle'));
        }}
      >
        {t('del')}
      </button>
    </div>
  );
}
