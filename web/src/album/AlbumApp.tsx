// ÇİFTİN ALBÜM SAYFASI — sharecam.app/album (21 Eyl 2026).
//
// Fotoğrafçı (host) uygulamada tek kullanımlık "sahip kodu" üretir, çifte verir.
// Çift burada kodu girer → bu tarayıcının ANONİM oturumu etkinlikte `role:'owner'`
// misafir olur (functions/src/ownerAccess.ts; custom token yok, host değil).
// Sahip: tam albümü sayfalı görür, tek tek kaydeder ve HEPSİNİ indirir — 2048px
// (paylaşım) ve orijinal (tam çözünürlük). Bilgisayarda Chrome/Edge: seçilen klasöre
// dosya dosya (components/FolderDownload.tsx). Öteki tarayıcılar: sunucuda sırayla
// üretilen ZIP parçaları, linkler 7 gün (components/ArchiveParts.tsx, plan §3.3/§3.5).
//
// OTURUM (plan D2, 24 Eyl 2026): DEĞİŞMEDİ — varsayılan (misafir) uygulamanın
// anonim oturumu, sahip rolü. Etkinlik sahibinin 'host' oturumu (panel /join/host,
// yükleyici /join/upload) burada kullanılmaz; aynı tarayıcıda ikisi yan yana
// yaşar. Bu sayfa panele bağlantı VERMEZ (D20).
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import { getFunctions, httpsCallable } from 'firebase/functions';
import { db, ensureAnon } from '../firebase';
import { useAlbumPages } from '../albumPages';
import { readEvent } from '../events';
import { detectLang, LANG_LABEL, LANGS, makeT, saveLang, type Lang } from '../i18n';
import type { EventDoc } from '../types';
import { Gallery } from '../components/Gallery';
import { Viewer } from '../components/Viewer';
import { Header } from '../components/Header';
import { ArchiveParts, type ArchiveCall, type ArchiveLabels, type ArchivePart, type ArchiveRequest } from '../components/ArchiveParts';
import { FolderDownload, type FolderLook } from '../components/FolderDownload';
import { canSaveToFolder, type ListCall } from '../components/folderJob';
import { folderText } from '../components/folderText';
import { logError } from '../errorLog';

const OWNER_KEY = 'sharecam.ownerEvent'; // { eventId, uid } — hızlı devam

// Tek parça üretimi uzun sürebilir (büyük albümde dakikalar): sunucu 540 sn.
const archiveCall: ArchiveCall = (req) =>
  httpsCallable<ArchiveRequest, ArchivePart & { total: number }>(getFunctions(db.app, 'europe-west3'), 'createAlbumArchive', { timeout: 540_000 })(req);

const listCall: ListCall = (req) => httpsCallable<typeof req, Awaited<ReturnType<ListCall>>['data']>(getFunctions(db.app, 'europe-west3'), 'listAlbumFiles', { timeout: 180_000 })(req);
const FOLDER_LOOK: FolderLook = { primary: 'btn', quiet: 'chip', note: 'muted', bar: 'bar' };
/** Kod 8 hane (7 gün yaşar); 6 hane eski sunucunun 10 dakikalık kodu. */
const cleanCode = (raw: string) => raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
const isFullCode = (c: string) => c.length === 6 || c.length === 8;

function readOwner(): { eventId: string; uid: string } | null {
  try {
    const raw = localStorage.getItem(OWNER_KEY);
    return raw ? (JSON.parse(raw) as { eventId: string; uid: string }) : null;
  } catch {
    return null;
  }
}

/** Sahip her zaman kaydeder; misafir ayarı onu bağlamaz. */
async function loadEvent(eventId: string): Promise<EventDoc | null> {
  const event = await readEvent(eventId);
  return event && { ...event, guestCanDownload: true };
}

export function AlbumApp() {
  const [lang, setLang] = useState<Lang>(() => detectLang());
  const t = useMemo(() => makeT(lang), [lang]);
  useEffect(() => {
    document.title = `${t('alTitle')} — Sharecam`;
  }, [t]);
  const [phase, setPhase] = useState<'checking' | 'pair' | 'album'>('checking');
  const [uid, setUid] = useState('');
  const [code, setCode] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [pairing, setPairing] = useState(false);
  const [pairError, setPairError] = useState('');
  const [event, setEvent] = useState<EventDoc | null>(null);
  const pages = useAlbumPages(event?.id ?? null);
  const [openId, setOpenId] = useState<string | null>(null);

  const changeLang = (next: Lang) => {
    setLang(next);
    saveLang(next);
  };

  const enter = useCallback(async (eventId: string, ownerUid: string) => {
    const ev = await loadEvent(eventId);
    if (!ev) {
      setPhase('pair');
      return;
    }
    setUid(ownerUid);
    setEvent(ev);
    setPhase('album');
  }, []);

  // Açılış: bu tarayıcı daha önce sahip olduysa doğrudan albüm; ?code= varsa kod dolu.
  useEffect(() => {
    void (async () => {
      const anonUid = await ensureAnon().catch(() => '');
      const stored = readOwner();
      const urlCode = new URLSearchParams(location.search).get('code');
      if (stored && anonUid && stored.uid === anonUid && !urlCode) {
        // Rol hâlâ duruyor mu (host silmiş olabilir)? Kural: kendi guest kaydını okur.
        const g = await getDoc(doc(db, 'events', stored.eventId, 'guests', anonUid)).catch(() => null);
        if (g?.exists() && g.get('role') === 'owner' && g.get('banned') !== true) {
          await enter(stored.eventId, anonUid);
          return;
        }
      }
      if (urlCode) setCode(urlCode.toUpperCase());
      setPhase('pair');
    })();
  }, [enter]);

  const pair = async () => {
    const clean = cleanCode(code);
    if (!isFullCode(clean)) return;
    setPairing(true);
    setPairError('');
    try {
      const anonUid = await ensureAnon();
      const fn = httpsCallable<{ code: string; name: string }, { eventId: string }>(getFunctions(db.app, 'europe-west3'), 'redeemOwnerCode');
      const res = await fn({ code: clean, name: ownerName.trim() });
      try {
        localStorage.setItem(OWNER_KEY, JSON.stringify({ eventId: res.data.eventId, uid: anonUid }));
      } catch {
        /* özel pencere */
      }
      history.replaceState(null, '', location.pathname);
      await enter(res.data.eventId, anonUid);
    } catch (e) {
      const msg = String((e as { message?: string })?.message ?? '') + String((e as { code?: string })?.code ?? '');
      setPairError(/not-found/.test(msg) ? t('alCodeNotFound') : /expired/.test(msg) ? t('alCodeExpired') : /used/.test(msg) ? t('alCodeUsed') : t('upCodeError'));
    } finally {
      setPairing(false);
    }
  };

  // Arşiv bloğunun metinleri (bu sayfanın sözlüğünden; hata her durumda aynı cümle).
  const archiveLabels = useMemo<ArchiveLabels>(
    () => ({
      title: (kind) => t(kind === 'display' ? 'alZipDisplay' : 'alZipOriginal'),
      sub: (kind) => t(kind === 'display' ? 'alZipDisplaySub' : 'alZipOriginalSub'),
      prepare: t('alPrepare'),
      preparing: (done, total) => t('alPreparing').replace('{done}', String(done)).replace('{total}', String(total)),
      part: (n, of) => t('alPart').replace('{n}', String(n)).replace('{of}', String(of)),
      count: (n) => `${n} ${t('photos')}`,
      linksValid: t('alLinksValid'),
      error: () => t('alZipError'),
      retry: t('retry'),
    }),
    [t],
  );

  const toFolder = canSaveToFolder();

  // Ortak üst bar: marka + dil; panele bağlantı YOK (D20).
  const header = (
    <Header lang={lang} langs={LANGS} langLabel={(l) => LANG_LABEL[l]} onLang={changeLang} languageName={t('langLabel')} />
  );
  const centered = (children: ReactNode) => (
    <div style={{ minHeight: '100%', display: 'flex', flexDirection: 'column' }}>
      {header}
      <div className="centered" style={{ flex: '1 0 auto', minHeight: 'auto' }}>
        <div className="card">{children}</div>
      </div>
    </div>
  );

  if (phase === 'checking') return centered(<p className="muted">{t('upChecking')}</p>);

  if (phase === 'pair' || !event) {
    return centered(
      <>
        <h1 style={{ fontFamily: 'var(--serif)', fontSize: 26, margin: '0 0 6px' }}>{t('alTitle')}</h1>
        <p className="muted">{t('alPairIntro')}</p>
        {/* Visible labels: a placeholder disappears once something is typed (review P2). */}
        <label className="field-label" htmlFor="al-name" style={{ marginTop: 14 }}>{t('alNameLabel')}</label>
        <input id="al-name" className="field" value={ownerName} placeholder={t('alNamePlaceholder')} autoComplete="name" onChange={(e) => setOwnerName(e.target.value)} />
        <label className="field-label" htmlFor="al-code" style={{ marginTop: 12 }}>{t('alCodeLabel')}</label>
        <input
          id="al-code"
          className="field"
          style={{ textAlign: 'center', letterSpacing: 6, fontSize: 24, textTransform: 'uppercase' }}
          value={code}
          maxLength={8}
          placeholder="ABCD2345"
          autoComplete="one-time-code"
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          onKeyDown={(e) => e.key === 'Enter' && void pair()}
        />
        {pairError && (
          <p className="muted" style={{ color: 'var(--danger)', marginTop: 8 }}>
            {pairError}
          </p>
        )}
        <button className="btn" style={{ marginTop: 12 }} disabled={pairing || !isFullCode(cleanCode(code))} onClick={() => void pair()}>
          {pairing ? t('upPairing') : t('alPairCta')}
        </button>
        <p className="muted" style={{ marginTop: 14, fontSize: 12.5 }}>
          {t('alPairHelp')}
        </p>
      </>,
    );
  }

  return (
    <>
      {header}
      {event.coverUri && (
        <div className="cover">
          <img src={event.coverUri} alt="" />
        </div>
      )}
      <div className="hero">
        <h1>{event.name}</h1>
        <p className="date">{t('alOwnerBanner').replace('{n}', String(event.photoCount))}</p>
      </div>
      <div className="wrap">
        <div className="card" style={{ maxWidth: 'none' }}>
          <strong style={{ fontFamily: 'var(--serif)', fontSize: 20 }}>{t('alDownloadAll')}</strong>
          {!toFolder && <p className="muted" style={{ marginTop: 4 }}>{t('alDownloadIntro')}</p>}
          <ArchiveParts
            eventId={event.id}
            call={archiveCall}
            labels={archiveLabels}
            folder={toFolder ? {
              asZip: folderText(lang).asZip,
              button: (kind) => (
                <FolderDownload
                  eventId={event.id}
                  kind={kind}
                  lang={lang}
                  list={listCall}
                  look={FOLDER_LOOK}
                  serverError={() => t('alZipError')}
                  onError={(k, e) => void logError('album.folder', e, { eventId: event.id, kind: k })}
                />
              ),
            } : undefined}
          />
          {!toFolder && <p className="muted" style={{ marginTop: 12 }} data-use-chrome>{folderText(lang).useChrome}</p>}
        </div>
        {event.aiPeopleEnabled && (
          <a className="facecta" style={{ marginTop: 14 }} href={`../../face/?code=${encodeURIComponent(event.code)}`}>
            <strong>{t('findMyPhotos')}</strong>
            <span>{t('findMyPhotosSub')}</span>
          </a>
        )}
        <div style={{ marginTop: 14 }}>
          <Gallery event={event} uid={uid} media={pages.items} t={t} onOpen={setOpenId} />
          {(pages.state === 'failed' || (pages.items && pages.state !== 'done')) && (
            <button className="btn ghost" style={{ marginTop: 12 }} disabled={pages.state === 'loading'} onClick={pages.more}>
              {t(pages.state === 'loading' ? 'loading' : pages.state === 'failed' ? 'retry' : 'loadMore')}
            </button>
          )}
        </div>
      </div>
      {openId !== null && pages.items && (
        <Viewer
          media={pages.items}
          id={openId}
          onShow={setOpenId}
          onClose={() => setOpenId(null)}
          eventName={event.name}
          canSave
          t={t}
          total={pages.state === 'done' ? undefined : event.photoCount + event.videoCount}
          onNearEnd={pages.more}
        />
      )}
    </>
  );
}
