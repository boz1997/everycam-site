// Misafirin yükleme kuyruğu. Ekranı components/Uploader.tsx, tek dosyanın yüklenmesi guestUpload.ts.
import { useEffect, useReducer, useRef, useState } from 'react';
import { roomFor, takesVideo } from './eventDoc';
import { contentId, uploadOne, type UploadError, type UploadFailure } from './guestUpload';
import { asMedia, fileSeed } from './intake';
import type { EventDoc } from './types';

interface Job {
  file: File;
  seed: string;
  kind: 'photos' | 'videos';
  /** checking: galeride zaten var mı diye bakılıyor. */
  state: 'checking' | 'waiting' | 'running' | 'failed';
  progress: number;
  reason?: UploadFailure;
}

const PARALLEL = 3;
const NOTICE_MS = 6000;

const kindOf = (file: File): Job['kind'] => (file.type.startsWith('video/') ? 'videos' : 'photos');

interface Input {
  event: EventDoc;
  uid: string;
  name: string;
  /** Bu kare galeride duruyor mu: aynı dosya ikinci kez yüklenmez. */
  has: (mediaId: string) => boolean;
}

export function useUploads(input: Input) {
  const now = useRef(input);
  now.current = input;
  // Yüklenmeyi bekleyen, yüklenen ve yüklenemeyenler; yüklenen düşer.
  const jobs = useRef<Job[]>([]);
  const done = useRef(0);
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  /** Kısa süre görünen uyarı (i18n anahtarı). */
  const [notice, setNotice] = useState<string | null>(null);
  /** Az önce biten turda kaç kare yüklendi. */
  const [finished, setFinished] = useState(0);
  const [online, setOnline] = useState(() => navigator.onLine !== false);

  const drop = (gone: (j: Job) => boolean) => {
    jobs.current = jobs.current.filter((j) => !gone(j));
  };
  const count = (state: Job['state']) => jobs.current.filter((j) => j.state === state).length;

  function pump() {
    while (count('running') < PARALLEL) {
      const job = jobs.current.find((j) => j.state === 'waiting');
      if (!job) break;
      job.state = 'running';
      void run(job);
    }
    if (done.current > 0 && count('running') === 0) {
      setFinished(done.current);
      done.current = 0;
    }
    redraw();
  }

  async function run(job: Job) {
    const { event, uid, name } = now.current;
    try {
      await uploadOne(event, uid, name, job.file, (p) => {
        job.progress = p;
        redraw();
      });
      done.current += 1;
      drop((j) => j === job);
    } catch (e) {
      const { reason } = e as UploadError;
      if (reason === 'quota' || reason === 'banned') {
        // Sıradakiler de giremez: kuyruk durur, tek cümle yazılır.
        drop((j) => j === job || (j.state === 'waiting' && (reason === 'banned' || j.kind === job.kind)));
        setNotice(reason === 'quota' ? 'quotaReached' : 'banned');
      } else {
        job.state = 'failed';
        job.reason = reason;
      }
    }
    pump();
  }

  async function add(raw: File[]) {
    if (raw.length === 0) return;
    const { event, uid } = now.current;
    const files = raw.map(asMedia).filter((f): f is File => f !== null);
    // Klasör okuma sırası rastgele görünür; ada göre (IMG_2 < IMG_10) sıralamak ilerlemeyi izletir.
    files.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    const left = roomFor(event);
    for (const j of jobs.current) if (j.state !== 'failed') left[j.kind] -= 1;

    let why = files.length ? '' : 'noMediaFound';
    let already = false;
    let added = 0;
    for (const file of files) {
      const seed = fileSeed(file);
      const kind = kindOf(file);
      const queued = jobs.current.find((j) => j.seed === seed);
      if (queued) {
        // Yüklenemeyeni yeniden seçmek "tekrar dene" demek.
        if (queued.state === 'failed') queued.state = 'waiting';
      } else if (kind === 'videos' && !takesVideo(event)) {
        why = 'noVideos';
      } else if (left[kind] <= 0) {
        why = 'quotaReached';
      } else {
        const job: Job = { file, seed, kind, state: 'checking', progress: 0 };
        jobs.current.push(job);
        if (now.current.has(await contentId(file, uid))) {
          drop((j) => j === job);
          already = true;
        } else {
          job.state = 'waiting';
          left[kind] -= 1;
          added += 1;
        }
      }
    }
    if (already && added === 0) why ||= 'alreadyIn';
    if (why) setNotice(why);
    pump();
  }

  const retry = () => {
    for (const j of jobs.current) if (j.state === 'failed' && j.reason === 'network') j.state = 'waiting';
    pump();
  };
  const dismiss = (reason: UploadFailure) => {
    drop((j) => j.state === 'failed' && j.reason === reason);
    redraw();
  };

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [notice]);
  useEffect(() => {
    if (!finished) return;
    const timer = setTimeout(() => setFinished(0), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [finished]);

  // İnternet dönünce yarım kalanlar kendiliğinden yeniden denenir.
  useEffect(() => {
    const onOnline = () => {
      setOnline(true);
      retry();
    };
    const onOffline = () => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
    // Kuyruk ref'te yaşıyor; dinleyiciler bir kez bağlanır.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Yükleme sürerken: ekran kararmasın, sekme sormadan kapanmasın.
  const active = jobs.current.some((j) => j.state !== 'failed');
  useEffect(() => {
    if (!active) return;
    let over = false;
    let lock: WakeLockSentinel | null = null;
    const stayAwake = () => {
      if (document.visibilityState !== 'visible') return;
      navigator.wakeLock?.request('screen').then(
        (l) => {
          if (over) void l.release();
          else lock = l;
        },
        () => undefined,
      );
    };
    const ask = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    stayAwake();
    document.addEventListener('visibilitychange', stayAwake);
    window.addEventListener('beforeunload', ask);
    return () => {
      over = true;
      void lock?.release();
      document.removeEventListener('visibilitychange', stayAwake);
      window.removeEventListener('beforeunload', ask);
    };
  }, [active]);

  const busy = jobs.current.filter((j) => j.state !== 'failed');
  const total = done.current + busy.length;
  const failed = new Map<UploadFailure, number>();
  for (const j of jobs.current) if (j.state === 'failed' && j.reason) failed.set(j.reason, (failed.get(j.reason) ?? 0) + 1);

  return {
    active,
    done: done.current,
    total,
    progress: total ? (done.current + busy.reduce((sum, j) => sum + j.progress, 0)) / total : 0,
    failed,
    notice,
    finished,
    online,
    add,
    retry,
    dismiss,
  };
}
