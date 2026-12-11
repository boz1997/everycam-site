// MİSAFİR SAYFASININ KABUĞU: kod → isim. Firebase burada YOK; albümün içi (Room.tsx)
// misafir adını yazarken arkadan iner. Host yüzeyi (ayarlar, paket, moderasyon)
// BİLEREK yok — o iş uygulamada ve panelde.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { eventDay, normalizeCode } from './eventDoc';
import { findEvent } from './eventLookup';
import { detectLang, LANGS, LANG_LABEL, makeT, saveLang, type Lang } from './i18n';
import { isAndroid } from './save';
import { forgetJoined, joinedAs, rememberJoined, store, tabStore } from './store';
import type { EventDoc, MediaDoc } from './types';
import { Brand, Spinner } from './components/Brand';

const NAME_KEY = 'sharecam.name';
const FOUND_KEY = 'sharecam.found';
const APP_STORE_URL = 'https://apps.apple.com/app/id6801534049';

type Refusal = 'banned' | 'full' | 'paused' | 'ended';
type Stage =
  | { at: 'finding' }
  | { at: 'code'; unknown: boolean }
  /** Sunucuya ulaşılamadı; `again` aynı adımı yineler. */
  | { at: 'offline'; again: () => void; text: 'offlineBody' | 'joinError'; code?: string }
  | { at: 'name' }
  | { at: 'joining' }
  | { at: 'refused'; why: Refusal }
  | { at: 'room'; uid: string }
  | { at: 'found'; media: MediaDoc[] };

type Inside = typeof import('./Room');
let inside: Promise<Inside> | null = null;
/** Albümün içi. İnmezse söz unutulur ki sıradaki deneme yeniden istesin. */
const loadInside = (): Promise<Inside> =>
  (inside ??= import('./Room').catch((e) => {
    inside = null;
    throw e;
  }));

/** Kod hem ?code=ABC123 hem /e/ABC123 biçiminde gelebilir (404.html yönlendiriyor). */
function codeFromUrl(): string {
  const q = new URLSearchParams(location.search).get('code');
  if (q) return normalizeCode(q);
  const m = location.pathname.match(/\/e\/([A-Za-z0-9]{4,8})\/?$/);
  return m ? normalizeCode(m[1]) : '';
}

/** Selfie sayfasının bıraktığı sonuç (aynı sekme, aynı etkinlik). */
function foundPhotos(eventId: string): MediaDoc[] | null {
  if (location.hash !== '#found') return null;
  try {
    const saved = JSON.parse(tabStore.get(FOUND_KEY) ?? 'null') as { eventId: string; items: { id: string; uri: string; thumbUri: string | null }[] } | null;
    if (saved?.eventId !== eventId || saved.items.length === 0) return null;
    return saved.items.map((x) => ({
      id: x.id, uri: x.uri, thumbUri: x.thumbUri ?? undefined, kind: 'photo',
      ownerId: '', ownerName: '', width: 0, height: 0, takenAt: 0, uploadedAt: 0, hidden: false, likeCount: 0, likedByMe: false,
    }));
  } catch {
    return null;
  }
}

export default function App() {
  const [lang, setLang] = useState<Lang>(detectLang);
  const t = useMemo(() => makeT(lang), [lang]);
  const [stage, setStage] = useState<Stage>({ at: 'finding' });
  const [event, setEvent] = useState<EventDoc | null>(null);
  const [name, setName] = useState(() => store.get(NAME_KEY) ?? '');
  // Dinamik parça indikten sonra çizilebilsin diye state'te.
  const [parts, setParts] = useState<Inside | null>(null);
  // Elle yazılan kod yanlış olabilir; QR'dan gelen olamaz.
  const typed = useRef(false);

  useEffect(() => {
    document.title = `${event ? event.name : t('join')} — ShareCam`;
  }, [event, t]);

  useEffect(() => {
    void find(codeFromUrl());
    // İlk ekran çizildikten sonra albümün içini ve oturumu hazırla.
    const timer = setTimeout(() => loadInside().then((m) => m.ensureAnon()).catch(() => undefined), 50);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // İnternet dönünce kendiliğinden yeniden dener.
  useEffect(() => {
    if (stage.at !== 'offline') return;
    window.addEventListener('online', stage.again);
    return () => window.removeEventListener('online', stage.again);
  }, [stage]);

  async function find(code: string) {
    if (!code) return setStage({ at: 'code', unknown: false });
    setStage({ at: 'finding' });
    let found: EventDoc | null;
    try {
      found = await findEvent(code);
    } catch {
      return setStage({ at: 'offline', again: () => void find(code), text: 'offlineBody' });
    }
    if (!found) return setStage({ at: 'code', unknown: true });
    setEvent(found);
    // Sayfa yenilenince elle yazılan kod bir daha sorulmasın.
    history.replaceState(history.state, '', `${location.pathname}?code=${found.code}${location.hash}`);

    const photos = foundPhotos(found.id);
    if (photos) return showFound(photos);
    const before = joinedAs(found.id);
    if (before) return enter(found, before);
    setStage({ at: 'name' });
  }

  /** Albümün içini indirir; inemezse çevrimdışı ekranı. */
  async function openInside(): Promise<Inside | null> {
    try {
      const m = await loadInside();
      setParts(m);
      return m;
    } catch {
      // Tarayıcı inemeyen parçayı bir daha istemeyebiliyor: sayfa baştan açılsın.
      setStage({ at: 'offline', again: () => location.reload(), text: 'offlineBody' });
      return null;
    }
  }

  async function showFound(media: MediaDoc[]) {
    if (!(await openInside())) return;
    setStage({ at: 'found', media });
  }

  async function enter(to: EventDoc, as: string) {
    setStage({ at: 'joining' });
    const m = await openInside();
    if (!m) return;
    const { result, uid, code } = await m.joinEvent(to, as).catch(() => ({ result: 'error' as const, uid: '', code: 'unknown' }));
    if (result === 'ok') {
      store.set(NAME_KEY, as);
      rememberJoined(to.id, as);
      setName(as);
      setStage({ at: 'room', uid });
    } else if (result === 'error') {
      setStage({ at: 'offline', again: () => void enter(to, as), text: 'joinError', code });
    } else {
      refuse(to, result);
    }
  }

  function refuse(from: EventDoc, why: Refusal) {
    if (why === 'banned' || why === 'ended') forgetJoined(from.id);
    setStage({ at: 'refused', why });
  }

  const picker = (
    <select
      className="lang-select"
      value={lang}
      onChange={(e) => {
        const next = e.target.value as Lang;
        setLang(next);
        saveLang(next);
      }}
      aria-label={t('langLabel')}
    >
      {LANGS.map((l) => (
        <option key={l} value={l}>
          {LANG_LABEL[l]}
        </option>
      ))}
    </select>
  );

  // MİSAFİR → HOST DÖNGÜSÜ (Berk 16 Eki 2026, organik plan 1): her etkinlik ~100
  // misafire görünür; galerinin sonunda kendi etkinliğini açma daveti. Uygulama yalnız
  // iPhone'da var: Android'e App Store bağlantısı gösterilmez.
  const footer = (
    <div className="footnote">
      <p className="own-title">{t('ownEventTitle')}</p>
      <p>{t('ownEventBody')}</p>
      <a className="own-cta" href="https://sharecam.app/?ref=guest">{t('ownEventCta')} →</a>
      {!isAndroid && (
        <>
          <p className="own-app">{t('appPitch')}</p>
          <a href={APP_STORE_URL}>{t('getApp')} →</a>
        </>
      )}
    </div>
  );

  if (stage.at === 'room' && event && parts) {
    return (
      <parts.Room
        event={event}
        uid={stage.uid}
        name={name}
        lang={lang}
        t={t}
        picker={picker}
        footer={footer}
        onRename={(next) => {
          store.set(NAME_KEY, next);
          rememberJoined(event.id, next);
          setName(next);
        }}
        onOut={(why) => refuse(event, why)}
      />
    );
  }

  if (stage.at === 'found' && event && parts) {
    return (
      <parts.Found
        event={event}
        media={stage.media}
        t={t}
        picker={picker}
        onWhole={() => {
          history.replaceState(history.state, '', location.pathname + location.search);
          const before = joinedAs(event.id);
          if (before) void enter(event, before);
          else setStage({ at: 'name' });
        }}
      />
    );
  }

  if (stage.at === 'code') return <CodeScreen t={t} unknown={stage.unknown} footer={footer} onCode={(code) => { typed.current = true; void find(code); }} />;

  if (stage.at === 'name' && event) return <NameScreen t={t} event={event} day={eventDay(event.date, lang)} name={name} onName={(as) => void enter(event, as)} />;

  if (stage.at === 'offline') {
    return (
      <div className="centered">
        <Brand />
        <h1 style={{ fontSize: 24 }}>{t('offlineTitle')}</h1>
        <p className="muted" style={{ maxWidth: 320, fontSize: 15, marginTop: -8 }}>
          {t(stage.text)}
        </p>
        {/* Teşhis için: yalnız gerçek bir hata kodu varsa görünür. */}
        {stage.code && (
          <p className="muted" style={{ fontSize: 11, opacity: 0.65, marginTop: -6 }}>
            {stage.code}
          </p>
        )}
        <button className="btn" style={{ maxWidth: 260 }} onClick={stage.again}>
          {t('retry')}
        </button>
      </div>
    );
  }

  if (stage.at === 'refused') {
    return (
      <div className="centered">
        <Brand />
        <p className="muted" style={{ maxWidth: 320, fontSize: 15 }}>
          {t(stage.why)}
        </p>
        {event && (stage.why === 'full' || stage.why === 'paused') && (
          <button className="btn ghost" style={{ maxWidth: 260 }} onClick={() => void find(event.code)}>
            {t('retry')}
          </button>
        )}
        {typed.current && (
          <button className="btn ghost" style={{ maxWidth: 260 }} onClick={() => setStage({ at: 'code', unknown: false })}>
            {t('tryAgain')}
          </button>
        )}
        {footer}
      </div>
    );
  }

  return (
    <div className="centered">
      <Brand />
      <Spinner />
      <p className="muted">{t(stage.at === 'joining' ? 'joining' : 'loading')}</p>
    </div>
  );
}

function CodeScreen({ t, unknown, footer, onCode }: { t: (k: string) => string; unknown: boolean; footer: ReactNode; onCode: (code: string) => void }) {
  const [code, setCode] = useState('');
  return (
    <div className="centered">
      <form
        className="card"
        onSubmit={(e) => {
          e.preventDefault();
          if (code.length >= 4) onCode(code);
        }}
      >
        <Brand />
        <h1 style={{ fontSize: 24, marginTop: 20 }}>{t('enterCode')}</h1>
        <p className="muted">{t('codeHint')}</p>
        <input
          className="field code"
          style={{ marginTop: 20 }}
          value={code}
          onChange={(e) => setCode(normalizeCode(e.target.value))}
          placeholder={t('codePlaceholder')}
          aria-label={t('enterCode')}
          maxLength={6}
          autoFocus
          inputMode="text"
          autoCapitalize="characters"
          autoCorrect="off"
        />
        {unknown && <p className="error-text">{t('notFound')}</p>}
        <button className="btn" style={{ marginTop: 14 }} disabled={code.length < 4}>
          {t('go')}
        </button>
      </form>
      {footer}
    </div>
  );
}

function NameScreen({ t, event, day, name, onName }: { t: (k: string) => string; event: EventDoc; day: string; name: string; onName: (name: string) => void }) {
  const [draft, setDraft] = useState(name);
  const [missing, setMissing] = useState(false);
  return (
    <div className="centered">
      <form
        className="card"
        onSubmit={(e) => {
          e.preventDefault();
          const as = draft.trim();
          if (as.length < 2) setMissing(true);
          else onName(as);
        }}
      >
        {event.coverUri && <img className="card-cover" src={event.coverUri} alt="" />}
        <Brand />
        <h1 style={{ fontSize: 24, marginTop: 20 }}>{event.name}</h1>
        {day && <p className="muted">{day}</p>}
        {/* Fotoğrafçı etkinliğinde "herkes yüklediğini görür" YANLIŞ olurdu: misafir yüklemez. */}
        <p className="muted">{t(event.uploadPolicy === 'host' ? 'proBanner' : event.mode === 'open' ? 'openBanner' : 'privateBanner')}</p>
        {/* face-grouping.html §7 söz veriyor: yüz eşleştirme açık albümde misafir bunu KATILMADAN,
            yüklemeden önce görür. Metin uygulamanın masa kartına bastığı bildirimle aynı. */}
        {event.aiPeopleEnabled && (
          <p className="muted" style={{ fontSize: 14, marginTop: 8 }}>
            {t('faceNotice')} <a href="../face-grouping.html">{t('faceNoticeLink')}</a> {t('inEnglish')}
          </p>
        )}
        <input className="field name" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={t('namePlaceholder')} aria-label={t('yourName')} maxLength={30} autoFocus autoComplete="name" />
        {missing && draft.trim().length < 2 && <p className="error-text">{t('nameRequired')}</p>}
        <button className="btn" style={{ marginTop: 14 }}>
          {t('join')}
        </button>
      </form>
    </div>
  );
}
