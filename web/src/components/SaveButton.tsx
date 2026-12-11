import { useEffect, useRef, useState } from 'react';
import type { MediaDoc } from '../types';
import { asFile, clickLink, download, fetchBlob, saveWay, share, TooBigError } from '../save';
import { IconDownload } from './Brand';

interface Props {
  item: MediaDoc;
  /** Büyük kare ekranda, yani tarayıcının önbelleğinde. */
  shown: boolean;
  eventName: string;
  t: (k: string) => string;
}

/** Açık kareyi kaydeder. Üstteki `key` her karede yenilenir. */
export function SaveButton({ item, shown, eventName, t }: Props) {
  const [state, setState] = useState<'idle' | 'working' | 'ready' | 'saved' | 'failed' | 'hold' | 'files'>('idle');
  const [percent, setPercent] = useState(0);
  const blob = useRef<Blob | null>(null);
  const stop = useRef<AbortController | null>(null);

  useEffect(() => {
    const mine = new AbortController();
    stop.current = mine;
    return () => mine.abort();
  }, [item.uri]);

  // iPhone paylaşım sayfasını yalnız dokunuşun hemen ardından açıyor: dosya önceden hazır olmalı.
  useEffect(() => {
    if (!shown || saveWay !== 'share' || item.kind !== 'photo') return;
    fetchBlob(item.uri, undefined, stop.current?.signal).then((b) => (blob.current = b), () => undefined);
  }, [shown, item.uri, item.kind]);

  useEffect(() => {
    if (state !== 'saved') return;
    const timer = setTimeout(() => setState('idle'), 2500);
    return () => clearTimeout(timer);
  }, [state]);

  const save = async () => {
    if (saveWay === 'hold') return setState('hold');
    try {
      if (!blob.current) {
        setPercent(0);
        setState('working');
        blob.current = await fetchBlob(item.uri, setPercent, stop.current?.signal);
      }
      const file = asFile(blob.current, item, eventName);
      if (saveWay === 'download') {
        download(file);
        return setState('saved');
      }
      const end = await share([file]);
      setState(end === 'tap' ? 'ready' : 'idle');
    } catch (e) {
      if (e instanceof TooBigError) {
        clickLink(item.uri);
        setState(saveWay === 'share' ? 'files' : 'idle');
      } else if ((e as Error).name !== 'AbortError') setState('failed');
    }
  };

  if (state === 'hold') return <span className="viewer-hint">{t('holdToSave')}</span>;
  if (state === 'files') return <span className="viewer-hint">{t('bigToFiles')}</span>;
  return (
    <button className={`icon-btn${state === 'ready' ? ' on' : ''}`} onClick={() => void save()} disabled={state === 'working'}>
      <IconDownload />
      {state === 'working'
        ? `${t('saving')}${percent > 0 ? ` ${Math.round(percent * 100)}%` : ''}`
        : t(state === 'ready' ? 'saveTap' : state === 'saved' ? 'saved' : state === 'failed' ? 'saveFailed' : 'save')}
    </button>
  );
}
