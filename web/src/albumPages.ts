// Sayfa sayfa açılan albüm (fotoğrafçı etkinliği): misafir (Room.tsx) ve çift (album/).
import { useCallback, useEffect, useRef, useState } from 'react';
import { listMediaPage, type PageCursor } from './events';
import { logError } from './errorLog';
import type { MediaDoc } from './types';

export interface AlbumPages {
  /** null: ilk sayfa henüz gelmedi. */
  items: MediaDoc[] | null;
  state: 'loading' | 'idle' | 'failed' | 'done';
  more: () => void;
  /** Baştan okur (boş albüme kare gelmiş olabilir). */
  restart: () => void;
}

/** `eventId` null ise hiçbir şey okumaz. */
export function useAlbumPages(eventId: string | null): AlbumPages {
  const [items, setItems] = useState<MediaDoc[] | null>(null);
  const [state, setState] = useState<AlbumPages['state']>('loading');
  const at = useRef<{ cursor: PageCursor | null; busy: boolean; done: boolean }>({ cursor: null, busy: false, done: false });

  const more = useCallback(async () => {
    const mine = at.current;
    if (!eventId || mine.busy || mine.done) return;
    mine.busy = true;
    setState('loading');
    try {
      const page = await listMediaPage(eventId, mine.cursor);
      if (at.current !== mine) return;
      mine.cursor = page.next;
      mine.done = page.next === null;
      setItems((rows) => [...(rows ?? []), ...page.items]);
      setState(mine.done ? 'done' : 'idle');
    } catch (e) {
      if (at.current !== mine) return;
      void logError('gallery.page', e, { eventId });
      setState('failed');
    } finally {
      mine.busy = false;
    }
  }, [eventId]);

  const restart = useCallback(() => {
    at.current = { cursor: null, busy: false, done: false };
    setItems(null);
    void more();
  }, [more]);

  useEffect(restart, [restart]);

  return { items, state, more: () => void more(), restart };
}
