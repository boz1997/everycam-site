// KODLA ETKİNLİK BULMAK — Firebase SDK'sını beklemeden, tek istekle.
//
// Eskiden SDK'nın `getDocs`'u soruyordu ve sunucuya ULAŞAMAYINCA boş liste
// döndürüyordu: interneti kötü olan misafire geçerli QR için "etkinlik bulunamadı"
// deniyordu. Burada "yok" ile "ulaşılamadı" ayrı cevaplar.
//
// text/plain bilerek: tarayıcı ön istek (CORS preflight) atmaz, yavaş ağda bir tur kazanılır.
import { backend } from './backend/active';
import { normalizeCode, toEvent } from './eventDoc';
import type { EventDoc } from './types';

/** Sunucuya ulaşılamadı (internet yok, zaman aşımı, 5xx). */
export class OfflineError extends Error {}

const TRY_AFTER_MS = [0, 700, 2000];
const TIMEOUT_MS = 9000;

type RestValue = { stringValue?: string; integerValue?: string; doubleValue?: number; booleanValue?: boolean; mapValue?: { fields?: Record<string, RestValue> } };
type RestDoc = { name: string; fields?: Record<string, RestValue> };

function plain(v: RestValue): unknown {
  if (v.stringValue !== undefined) return v.stringValue;
  if (v.integerValue !== undefined) return Number(v.integerValue);
  if (v.doubleValue !== undefined) return v.doubleValue;
  if (v.booleanValue !== undefined) return v.booleanValue;
  if (v.mapValue) return fields(v.mapValue.fields);
  return null;
}
const fields = (f: Record<string, RestValue> = {}): Record<string, unknown> =>
  Object.fromEntries(Object.entries(f).map(([k, v]) => [k, plain(v)]));

async function ask(code: string): Promise<EventDoc | null> {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${backend.firestoreRest}:runQuery?key=${backend.firebaseConfig.apiKey}`, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      signal: stop.signal,
      // `limit: 1` şart: kural kodla aramayı yalnız tek sonuçla veriyor.
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: 'events' }],
          where: { fieldFilter: { field: { fieldPath: 'code' }, op: 'EQUAL', value: { stringValue: code } } },
          limit: 1,
        },
      }),
    });
    if (!res.ok) throw new OfflineError(`http-${res.status}`);
    const rows = (await res.json()) as { document?: RestDoc }[];
    const d = rows[0]?.document;
    return d ? toEvent(d.name.split('/').pop() ?? '', fields(d.fields)) : null;
  } catch (e) {
    throw e instanceof OfflineError ? e : new OfflineError('network');
  } finally {
    clearTimeout(timer);
  }
}

/** Kodun etkinliği; öyle bir etkinlik yoksa null. Ulaşılamazsa OfflineError. */
export async function findEvent(rawCode: string): Promise<EventDoc | null> {
  const code = normalizeCode(rawCode);
  let last: unknown;
  for (const ms of TRY_AFTER_MS) {
    if (ms) await new Promise((r) => setTimeout(r, ms));
    try {
      return await ask(code);
    } catch (e) {
      last = e;
      if (navigator.onLine === false) break;
    }
  }
  throw last;
}
