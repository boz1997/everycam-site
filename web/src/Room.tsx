// ALBÜMÜN İÇİ — misafir katıldıktan sonra gördüğü her şey. Firebase'in tamamı bu
// parçayla gelir (App.tsx onu misafir adını yazarken arkadan indirir).
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useAlbumPages } from './albumPages';
import { eventDay } from './eventDoc';
import {
  deleteMedia, ensureAnon, isBanned, joinEvent, readEvent, renameGuest, subscribeEvent, subscribeLikes, subscribeMedia, toggleLike, type Likes,
} from './events';
import type { Lang } from './i18n';
import type { EventDoc, MediaDoc } from './types';
import { Brand, IconSelfie, IconStack } from './components/Brand';
import { Gallery } from './components/Gallery';
import { SaveMany } from './components/SaveMany';
import { Uploader } from './components/Uploader';
import { Viewer } from './components/Viewer';

export { ensureAnon, joinEvent };

const selfiePage = (event: EventDoc) => `../face/?code=${encodeURIComponent(event.code)}`;

interface RoomProps {
  event: EventDoc;
  uid: string;
  name: string;
  lang: Lang;
  t: (k: string) => string;
  /** Üst çubuktaki dil seçici. */
  picker: ReactNode;
  footer: ReactNode;
  onRename: (name: string) => void;
  /** Misafir çıkarıldı ya da etkinlik silindi. */
  onOut: (why: 'banned' | 'ended') => void;
}

export function Room({ event: start, uid, name, lang, t, picker, footer, onRename, onOut }: RoomProps) {
  const [event, setEvent] = useState(start);
  const [openId, setOpenId] = useState<string | null>(null);
  // FOTOĞRAFÇI ETKİNLİĞİ: misafir yüklemez; önce selfie ile kendini bulur, bütün albüm sayfa sayfa.
  const pro = event.uploadPolicy === 'host';
  const [whole, setWhole] = useState(!start.aiPeopleEnabled);
  const pages = useAlbumPages(pro ? event.id : null);
  const live = useLiveGallery(event, uid, !pro, () => onOut('banned'));
  const media = pro ? pages.items : live;
  const ids = useMemo(() => new Set(media?.map((m) => m.id)), [media]);

  const empty = useRef(false);
  empty.current = pro && media?.length === 0;

  // Host'un ayarları (gizlilik, indirme, sayaçlar) canlı. Fotoğrafçı etkinliğinde
  // dinlenmez: her yüklenen kare bütün misafirlere bir okuma yazardı.
  useEffect(() => {
    const take = (e: EventDoc | null) => (e ? setEvent(e) : onOut('ended'));
    if (!pro) return subscribeEvent(start.id, take);
    const refresh = () => {
      if (document.visibilityState !== 'visible') return;
      void readEvent(start.id).then(take, () => undefined);
      if (empty.current) pages.restart();
    };
    document.addEventListener('visibilitychange', refresh);
    return () => document.removeEventListener('visibilitychange', refresh);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [start.id, pro]);

  const day = eventDay(event.date, lang);
  const all = event.photoCount + event.videoCount;

  return (
    <>
      <header className="topbar">
        <Brand small />
        <span style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>
          {/* Sayaç fotoğrafçı etkinliğinde anlamsız (misafir yüklemez, galeri sayfalı). */}
          {!pro && media && (
            <span className="chip">
              <IconStack /> {media.length}
            </span>
          )}
          {picker}
        </span>
      </header>

      {event.coverUri && (
        <div className="cover">
          <img src={event.coverUri} alt="" />
        </div>
      )}

      <div className="hero">
        {pro && <p className="pro-kicker">{t('proKicker')}</p>}
        <h1>{event.name}</h1>
        {day && <p className="date">{day}</p>}
      </div>

      {!pro && <div className={`banner${event.mode === 'private' ? ' private' : ''}`}>{t(event.mode === 'open' ? 'openBanner' : 'privateBanner')}</div>}

      <div className="wrap">
        {/* YÜZ EŞLEŞTİRME GİRİŞİ — yalnız host o etkinlikte AÇTIYSA görünür.
            Ayrı bir sayfaya (/face/) gidiyor çünkü coğrafi kapı ve rıza akışı
            orada; buraya gömmek rızayı galeriye gömmek olurdu (BIPA §15(b)
            rızanın başka bir şeye iliştirilmesini yasaklıyor). */}
        {pro && !whole ? (
          // FOTOĞRAFÇI ETKİNLİĞİ (Berk 23 Eyl 2026): ana eylem SELFIE ile kendini bulmak.
          // Albüm HİÇBİR ZAMAN selfie'ye bağlı değil (reddetmenin bedeli yok).
          <div className="pro-landing">
            <a className="btn pro-primary" href={selfiePage(event)}>
              <IconSelfie /> {t('findMyPhotos')}
            </a>
            <p className="pro-sub">{t(media?.length === 0 ? 'emptyProBody' : 'proFindSub')}</p>
            {media && media.length > 0 && (
              <>
                <Gallery
                  event={event}
                  uid={uid}
                  media={media.slice(0, 6)}
                  t={t}
                  onOpen={(id) => {
                    setWhole(true);
                    setOpenId(id);
                  }}
                />
                <button className="pro-browse" onClick={() => setWhole(true)}>
                  {t('proBrowseLink').replace('{n}', String(all))} →
                </button>
              </>
            )}
          </div>
        ) : (
          <>
            {event.aiPeopleEnabled &&
              (pro ? (
                <a className="btn pro-slim" href={selfiePage(event)}>
                  <IconSelfie /> {t('findMyPhotos')}
                </a>
              ) : (
                <a className="facecta" href={selfiePage(event)}>
                  <strong>{t('findMyPhotos')}</strong>
                  <span>{t('findMyPhotosSub')}</span>
                </a>
              ))}
            <Gallery event={event} uid={uid} media={media} t={t} onOpen={setOpenId} canSave={event.guestCanDownload} more={pro && pages.state !== 'done'} />
            {pro && (pages.state === 'failed' || (media && pages.state !== 'done')) && (
              <button className="btn ghost" style={{ marginTop: 12 }} disabled={pages.state === 'loading'} onClick={pages.more}>
                {t(pages.state === 'loading' ? 'loading' : pages.state === 'failed' ? 'retry' : 'loadMore')}
              </button>
            )}
          </>
        )}

        {!event.guestCanDownload && (
          <p className="muted" style={{ textAlign: 'center', marginTop: 18 }}>
            {t('downloadOff')}
          </p>
        )}
        {!pro && <NameLine name={name} t={t} onSave={(next) => renameGuest(event.id, uid, next).then(() => onRename(next))} />}
        {/* Uygulama tanıtımı fotoğrafçı etkinliğinde YOK: misafir yüklemez, ve App Store'daki
            eski sürüm fotoğrafçı etkinliğini tanımıyor (AASA /e/P* bu yüzden web'e açıyor). */}
        {!pro && footer}
      </div>

      {/* FOTOĞRAFÇI ETKİNLİĞİ: misafir yüklemez (kural da reddeder) — yükleyici çizilmez. */}
      {!pro && <Uploader event={event} uid={uid} name={name} has={(id) => ids.has(id)} t={t} />}

      {openId !== null && media && (
        <Viewer
          media={media}
          id={openId}
          onShow={setOpenId}
          onClose={() => setOpenId(null)}
          eventName={event.name}
          canSave={event.guestCanDownload}
          t={t}
          total={pro && pages.state !== 'done' ? all : undefined}
          onNearEnd={pro ? pages.more : undefined}
          // Beğeni uygulamada da yalnız açık galeride var.
          onLike={!pro && event.mode === 'open' ? (m) => void toggleLike(event.id, m.id, uid, m.likedByMe).catch(() => undefined) : undefined}
          remover={(m) => (m.ownerId === uid ? () => deleteMedia(event.id, m.id) : undefined)}
        />
      )}
    </>
  );
}

/** Canlı galeri + beğeniler; `on` false ise hiçbir şey okumaz (fotoğrafçı etkinliği). */
function useLiveGallery(event: EventDoc, uid: string, on: boolean, onBanned: () => void): MediaDoc[] | null {
  const [media, setMedia] = useState<MediaDoc[] | null>(null);
  const [likes, setLikes] = useState<Likes | null>(null);
  const { id, mode } = event;

  useEffect(() => {
    if (!on) return;
    let over = false;
    let stop = () => {};
    let timer = 0;
    const listen = () => {
      stop = subscribeMedia({ id, mode }, uid, setMedia, () => {
        // Dinleyici düştü: misafir çıkarıldı mı, yoksa geçici bir şey mi?
        void isBanned(id, uid).then((out) => {
          if (over) return;
          if (out) onBanned();
          else timer = window.setTimeout(listen, 3000);
        });
      });
    };
    listen();
    return () => {
      over = true;
      stop();
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, id, mode, uid]);

  useEffect(() => {
    if (!on || mode !== 'open') return;
    return subscribeLikes(id, uid, setLikes);
  }, [on, id, mode, uid]);

  return useMemo(
    () => media && (likes ? media.map((m) => ({ ...m, likeCount: likes.count.get(m.id) ?? 0, likedByMe: likes.mine.has(m.id) })) : media),
    [media, likes],
  );
}

/** "Mert değil misin? Adını değiştir" — dönen misafire isim bir daha sorulmuyor. */
function NameLine({ name, t, onSave }: { name: string; t: (k: string) => string; onSave: (name: string) => Promise<void> }) {
  const [draft, setDraft] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  if (draft === null) {
    return (
      <button className="name-line" onClick={() => setDraft(name)}>
        {t('changeName').replace('{name}', name)}
      </button>
    );
  }
  const next = draft.trim();
  return (
    <form
      className="name-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (next.length < 2) return;
        setSaving(true);
        onSave(next)
          .then(() => setDraft(null), () => undefined)
          .finally(() => setSaving(false));
      }}
    >
      <input className="field" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={t('namePlaceholder')} aria-label={t('yourName')} maxLength={30} autoFocus />
      <button className="btn" disabled={saving || next.length < 2}>
        {t('save')}
      </button>
    </form>
  );
}

interface FoundProps {
  event: EventDoc;
  media: MediaDoc[];
  t: (k: string) => string;
  picker: ReactNode;
  /** Bütün albüme geç. */
  onWhole: () => void;
}

/** Selfie aramasının sonucu (face/index.html buraya yollar): misafirin çıktığı kareler. */
export function Found({ event, media, t, picker, onWhole }: FoundProps) {
  const [openId, setOpenId] = useState<string | null>(null);
  return (
    <>
      <header className="topbar">
        <Brand small />
        {picker}
      </header>
      <div className="hero">
        <p className="pro-kicker">{event.name}</p>
        <h1>{media.length === 1 ? t('foundOne') : t('foundMany').replace('{n}', String(media.length))}</h1>
      </div>
      <div className="wrap found">
        {event.guestCanDownload ? (
          <SaveMany items={media} event={event} label={t('saveAll').replace('{n}', String(media.length))} t={t} />
        ) : (
          <p className="muted">{t('downloadOff')}</p>
        )}
        <Gallery event={event} uid="" media={media} t={t} onOpen={setOpenId} canSave={event.guestCanDownload} />
        <div className="found-links">
          <a className="btn ghost" href={`${selfiePage(event)}#again`}>
            {t('foundAgain')}
          </a>
          <button className="btn ghost" onClick={onWhole}>
            {t('foundAll')}
          </button>
        </div>
      </div>
      {openId !== null && (
        <Viewer media={media} id={openId} onShow={setOpenId} onClose={() => setOpenId(null)} eventName={event.name} canSave={event.guestCanDownload} t={t} />
      )}
    </>
  );
}
