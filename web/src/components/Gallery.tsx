import { useState } from 'react';
import type { EventDoc, MediaDoc } from '../types';
import { IconCheck, IconHeart, IconPlay, IconStack } from './Brand';
import { SaveMany } from './SaveMany';

interface Props {
  event: EventDoc;
  uid: string;
  /** null: henüz gelmedi (iskelet çizilir). */
  media: MediaDoc[] | null;
  t: (k: string) => string;
  onOpen: (id: string) => void;
  /** Seçip topluca kaydetme. */
  canSave?: boolean;
  /** Sayfalı albümde gelecek sayfa var: "tümünü seç" yalnız inenleri seçerdi. */
  more?: boolean;
}

/**
 * Kare ızgarası. Gizli modda listede zaten YALNIZ kendi karelerimiz var
 * (sorgu öyle kuruldu, çünkü kural başkasınınkini okutmuyor) — bu yüzden
 * "YOU" rozeti yalnız açık galeride anlam taşıyor ve orada gösteriliyor.
 */
export function Gallery({ event, uid, media, t, onOpen, canSave = false, more = false }: Props) {
  // null: seçim kipinde değil.
  const [picked, setPicked] = useState<Set<string> | null>(null);

  if (media === null) {
    return (
      <div className="grid" aria-busy="true">
        {Array.from({ length: 12 }, (_, i) => (
          <span key={i} className="tile waiting" />
        ))}
      </div>
    );
  }

  if (media.length === 0) {
    const open = event.mode === 'open';
    return (
      <div className="empty">
        <div className="chip" style={{ marginBottom: 12 }}>
          <IconStack />
        </div>
        {/* Fotoğrafçı etkinliğinde "ilk sen yükle" YANLIŞ olurdu: misafir yüklemez. */}
        <h3>{t(event.uploadPolicy === 'host' ? 'emptyProTitle' : open ? 'emptyOpenTitle' : 'emptyPrivateTitle')}</h3>
        <p>{t(event.uploadPolicy === 'host' ? 'emptyProBody' : open ? 'emptyOpenBody' : 'emptyPrivateBody')}</p>
      </div>
    );
  }

  const tap = (id: string) => {
    if (!picked) return onOpen(id);
    const next = new Set(picked);
    if (!next.delete(id)) next.add(id);
    setPicked(next);
  };
  const chosen = picked ? media.filter((m) => picked.has(m.id)) : [];

  return (
    <>
      {canSave && media.length > 1 && !picked && (
        <div className="grid-tools">
          <button className="chip" onClick={() => setPicked(new Set())}>
            {t('select')}
          </button>
        </div>
      )}
      <div className="grid">
        {media.map((m) => (
          <button
            key={m.id}
            className={`tile${picked?.has(m.id) ? ' picked' : ''}`}
            onClick={() => tap(m.id)}
            aria-label={m.ownerName || t('photoAlt')}
            aria-pressed={picked ? picked.has(m.id) : undefined}
          >
            {/* IZGARA ASLI ÇEKMEZ (2026-08-24).
                Eskiden fotoğraf hücresi 2048px'lik aslın kendisini (~700 KB) indiriyordu
                ve video hücresi `preload="metadata"` ile mp4'e uzanıyordu. Yeni yüklemeler
                artık ~40 KB'lık bir ızgara karesi (`thumbUri`) taşıyor.
                ESKİ dokümanlarda bu alan YOK: fotoğraf eskisi gibi asla düşer (hiçbir kare
                kaybolmaz), video ise placeholder'da kalır — video için asla asla düşmüyoruz,
                çünkü kazanç bir önizleme, kayıp onlarca megabayt. */}
            {m.thumbUri ? (
              <img src={m.thumbUri} alt="" loading="lazy" />
            ) : m.kind === 'video' ? null : (
              <img src={m.uri} alt="" loading="lazy" />
            )}
            {m.kind === 'video' && (
              <span className="tile-video">
                <IconPlay />
              </span>
            )}
            {uid !== '' && event.mode === 'open' && m.ownerId === uid && <span className="tile-badge">{t('you')}</span>}
            {m.likeCount > 0 && (
              <span className="tile-likes">
                <IconHeart filled /> {m.likeCount}
              </span>
            )}
            {picked && <span className="tile-check">{picked.has(m.id) && <IconCheck />}</span>}
          </button>
        ))}
      </div>
      {picked && (
        <div className="dock picking">
          <div className="dock-inner">
            <div className="picking-row">
              <button className="chip" onClick={() => setPicked(null)}>
                {t('cancel')}
              </button>
              <span>{t('selectedN').replace('{n}', String(chosen.length))}</span>
              {more ? (
                <span />
              ) : (
                <button className="chip" onClick={() => setPicked(new Set(media.map((m) => m.id)))}>
                  {t('selectAll')}
                </button>
              )}
            </div>
            <SaveMany items={chosen} event={event} label={t('saveN').replace('{n}', String(chosen.length))} t={t} onDone={() => setPicked(null)} />
          </div>
        </div>
      )}
    </>
  );
}
