import { folderText, fmtLeft, fmtSize } from './folderText';
import { isRunning, startFolderJob, stopFolderJob, useFolderJob, useUnfinishedFolder, type ListCall } from './folderJob';
import type { ArchiveKind } from './ArchiveParts';

// "Klasöre indir" düğmesi ve ilerlemesi — albüm sayfası ve panel aynı bileşeni
// kullanır; görünüş sınıflarını sayfa verir. Mantık: folderJob.ts.

export interface FolderLook {
  primary: string;
  quiet: string;
  note: string;
  bar: string;
}

export function FolderDownload({
  eventId,
  kind,
  lang,
  list,
  look,
  serverError,
  onError,
}: {
  eventId: string;
  kind: ArchiveKind;
  lang: string;
  list: ListCall;
  look: FolderLook;
  /** Sunucunun hata cümlesini sayfanın metnine çevirir (iade, boş albüm…). */
  serverError: (message: string) => string;
  onError?: (kind: ArchiveKind, e: unknown) => void;
}) {
  const t = folderText(lang);
  const current = useFolderJob();
  const unfinished = useUnfinishedFolder(eventId, kind);
  const job = current && current.eventId === eventId && current.kind === kind ? current : null;
  const busyElsewhere = isRunning(current) && !job;
  const fill = (s: string, v: Record<string, string | number>) => Object.entries(v).reduce((a, [k, x]) => a.replace(`{${k}}`, String(x)), s);
  const n = (x: number) => x.toLocaleString(lang);
  const start = (resume: boolean) => void startFolderJob(eventId, kind, list, { resume, onError: (e) => onError?.(kind, e) });
  const row = { display: 'flex', flexWrap: 'wrap' as const, gap: 8, marginTop: 10 };

  if (job && isRunning(job)) {
    return (
      <div style={{ marginTop: 12 }} data-folder-job={job.status}>
        <div className={look.bar} aria-hidden>
          <i style={{ width: `${job.totalBytes ? Math.min(100, (job.bytes / job.totalBytes) * 100) : 0}%` }} />
        </div>
        <p className={look.note} style={{ marginTop: 8, fontVariantNumeric: 'tabular-nums' }} aria-live="polite">
          {job.status === 'listing'
            ? t.listing
            : fill(t.progress, { done: n(job.done), total: n(job.total), size: fmtSize(job.bytes, lang), all: fmtSize(job.totalBytes, lang) })}
          {job.waiting ? <><br />{t.waiting}</> : job.left !== null && <><br />{fill(t.left, { time: fmtLeft(job.left, lang) })}</>}
        </p>
        <p className={look.note}>{t.keepOpen}</p>
        <div style={row}>
          <button type="button" className={look.quiet} onClick={stopFolderJob} data-folder-stop>{t.stop}</button>
        </div>
      </div>
    );
  }

  const where = job?.folder || unfinished;
  const message =
    job?.status === 'done'
      ? job.failed
        ? fill(t.failed, { n: n(job.failed) })
        : fill(t.done, { total: n(job.total), folder: job.folder })
      : job?.status === 'stopped'
        ? fill(t.stopped, { done: n(job.done), total: n(job.total), folder: job.folder })
        : job?.status === 'error'
          ? job.problem === 'full' ? t.full : job.problem === 'folder' ? t.folder : serverError(job.message)
          : unfinished
            ? fill(t.saved, { folder: unfinished })
            : t.note;
  const bad = job?.status === 'error' || (job?.status === 'done' && job.failed > 0);
  const finished = job?.status === 'done' && job.failed === 0;
  // Devam edilebilir: yarım klasör biliniyor ve iş bitmemiş.
  const canResume = !!where && !!unfinished && !finished;
  return (
    <div style={{ marginTop: 12 }} data-folder-job={job?.status ?? 'idle'}>
      <div style={{ ...row, marginTop: 0 }}>
        {canResume && (
          <button type="button" className={look.primary} disabled={busyElsewhere} onClick={() => start(true)} data-folder-resume={kind}>
            {job?.status === 'done' ? t.retry : t.resume}
          </button>
        )}
        {!finished && (
          <button type="button" className={canResume ? look.quiet : look.primary} disabled={busyElsewhere} onClick={() => start(false)} data-folder-start={kind}>
            {canResume ? t.other : t.cta}
          </button>
        )}
      </div>
      <p className={look.note} style={{ marginTop: 8, ...(bad ? { color: 'var(--danger)' } : null) }} role={bad ? 'alert' : undefined}>
        {message}
      </p>
    </div>
  );
}
