import { useEffect, useRef, useState } from 'react';
import type { MediaDoc } from '../types';
import { zipOf } from '../events';
import { logError } from '../errorLog';
import { asFile, clickLink, download, fetchBlob, isAndroid, saveWay, share } from '../save';
import { IconDownload } from './Brand';

interface Props {
  items: MediaDoc[];
  event: { id: string; name: string };
  /** Boştayken düğmenin yazısı. */
  label: string;
  t: (k: string) => string;
  onDone?: () => void;
}

type State =
  | { at: 'idle' }
  | { at: 'working'; i: number }
  | { at: 'zip' }
  /** iPhone: dosyalar hazır, yeni bir dokunuş bekliyor. */
  | { at: 'ready'; files: File[]; next: number }
  /** Android: ilk ikisi indi, kalanlar yeni bir dokunuş bekliyor. */
  | { at: 'rest'; from: number }
  | { at: 'failed'; from: number }
  | { at: 'hold' };

// iPhone paylaşım sayfası hepsini birden bellekte tutuyor: yüzlerce kare sekmeyi öldürür.
const SHARE_FILES = 40;
const SHARE_BYTES = 120 * 1024 * 1024;
// Chrome ikinci dosyada "birden çok dosya indirilsin mi?" diye soruyor, cevap beklerken
// istenenlerden biri kayboluyor (gerçek Android'de ölçüldü). O yüzden soru beklerken yeni
// dosya istenmez: bilgisayarda fazlası ZIP olur, Android'de kalanlar yeni bir dokunuşla iner.
const LOOSE_FILES = 2;
let asked = false;
const ZIP_PART = 500;

/** Bir küme kareyi kaydeder: iPhone'da gruplar hâlinde paylaşım sayfası, Android'de tek tek, bilgisayarda ZIP. */
export function SaveMany({ items, event, label, t, onDone }: Props) {
  const [state, setState] = useState<State>({ at: 'idle' });
  const stop = useRef<AbortController | null>(null);
  const key = items.map((m) => m.id).join();

  // Seçim değişti: hazırlanmış dosyalar eski seçimin.
  useEffect(() => {
    setState({ at: 'idle' });
    return () => stop.current?.abort();
  }, [key]);

  const finish = () => {
    setState({ at: 'idle' });
    onDone?.();
  };

  async function zip() {
    setState({ at: 'zip' });
    for (let from = 0; from < items.length; from += ZIP_PART) {
      const ids = items.slice(from, from + ZIP_PART).map((m) => m.id);
      clickLink(await zipOf(event.id, ids, from / ZIP_PART + 1));
    }
    finish();
  }

  async function run(from: number) {
    const mine = new AbortController();
    stop.current = mine;
    const files: File[] = [];
    let bytes = 0;
    let i = from;
    try {
      if (saveWay === 'download' && !isAndroid && items.length > LOOSE_FILES) return await zip();
      for (; i < items.length; i++) {
        if (saveWay === 'share' && (files.length >= SHARE_FILES || bytes > SHARE_BYTES)) break;
        if (saveWay === 'download' && i === LOOSE_FILES && !asked) return setState({ at: 'rest', from: i });
        setState({ at: 'working', i: i + 1 });
        const blob = await fetchBlob(items[i].uri, undefined, mine.signal).catch((e: Error) => {
          // Host o arada silmiş: ötekiler yine insin.
          if (e.message.startsWith('http-')) return null;
          throw e;
        });
        if (!blob) continue;
        const file = asFile(blob, items[i], event.name);
        if (saveWay === 'share') {
          files.push(file);
          bytes += blob.size;
        } else {
          download(file);
          // Peş peşe indirmeleri tarayıcı yutabiliyor.
          await new Promise((r) => setTimeout(r, 350));
        }
      }
      if (saveWay === 'share') await give(files, i);
      else finish();
    } catch (e) {
      if ((e as Error).name === 'AbortError') return;
      void logError('save.many', e, { eventId: event.id, n: items.length, from: i });
      setState({ at: 'failed', from: saveWay === 'share' ? from : i });
    }
  }

  async function give(files: File[], next: number) {
    if (files.length === 0) return finish();
    const end = await share(files);
    if (end !== 'done') setState({ at: 'ready', files, next });
    else if (next < items.length) await run(next);
    else finish();
  }

  const tap = () => {
    if (saveWay === 'hold') setState({ at: 'hold' });
    else if (state.at === 'ready') void give(state.files, state.next).catch(() => setState({ at: 'failed', from: state.next - state.files.length }));
    else {
      if (state.at === 'rest') asked = true;
      void run(state.at === 'failed' || state.at === 'rest' ? state.from : 0);
    }
  };

  if (state.at === 'hold') return <p className="muted">{t('holdToSave')}</p>;
  return (
    <button className="btn" onClick={tap} disabled={items.length === 0 || state.at === 'working' || state.at === 'zip'}>
      <IconDownload />
      {state.at === 'working'
        ? t('savingN').replace('{i}', String(state.i)).replace('{n}', String(items.length))
        : state.at === 'zip'
          ? t('zipBuilding')
          : state.at === 'rest'
            ? t('saveRest').replace('{n}', String(items.length - state.from))
            : state.at === 'ready'
              ? t('saveReady').replace('{n}', String(state.files.length))
              : state.at === 'failed'
                ? t('retry')
                : label}
    </button>
  );
}
