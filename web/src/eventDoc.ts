// Etkinlik dokümanını okumak ve paket sınırları — Firebase SDK'sı olmadan, çünkü
// misafir sayfası SDK inmeden önce bunlarla çiziliyor.
import type { EventDoc } from './types';

export function normalizeCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
}

export function toEvent(id: string, d: Record<string, unknown>): EventDoc {
  const frozen = (d.limits ?? null) as { photos?: unknown; videos?: unknown; guests?: unknown } | null;
  const plan = PLANS[String(d.planId ?? 'spark')] ?? PLANS.spark;
  return {
    id,
    code: String(d.code ?? ''),
    name: String(d.name ?? ''),
    date: (d.date as string | null) ?? null,
    coverUri: (d.coverUri as string | null) ?? null,
    mode: d.mode === 'private' ? 'private' : 'open',
    joinPaused: d.joinPaused === true,
    guestCanDownload: d.guestCanDownload !== false,
    aiPeopleEnabled: d.aiPeopleEnabled === true,
    hostId: String(d.hostId ?? ''),
    activeGuestCount: Number(d.activeGuestCount ?? 0),
    photoCount: Number(d.photoCount ?? 0),
    videoCount: Number(d.videoCount ?? 0),
    planId: String(d.planId ?? 'spark'),
    // Sunucu yazar (redeemEventPlan). Yoksa eski kayıt → herkes yükler.
    // pro* paket adı yedek.
    uploadPolicy: d.uploadPolicy === 'host' || (d.uploadPolicy === undefined && String(d.planId ?? '').startsWith('pro')) ? 'host' : 'all',
    limits: {
      photos: Number(frozen?.photos ?? plan.photos),
      videos: Number(frozen?.videos ?? plan.videos),
      guests: Number(frozen?.guests ?? plan.guests),
    },
  };
}

/**
 * PAKET SINIRLARI — YALNIZ MESAJ VE ÖN KONTROL İÇİN. Kapının kendisi firestore.rules'ta;
 * buradaki sayı yanlış olsa da kimse fazladan yükleyemez ya da içeri giremez.
 *
 * DİKKAT, bu tablonun DÖRDÜNCÜ kopyası: everycam/src/plans.ts, everycam/functions/src/
 * plans.ts ve everycam/firestore.rules > planTable(). O üçü planSync.test.ts ile bağlı;
 * bu dosya ayrı depoda, paket değişirse elle güncellenir. Satın alınmış etkinlik kendi
 * sınırını taşır (event.limits), tablo ona uygulanmaz.
 */
const PLANS: Record<string, { photos: number; videos: number; guests: number }> = {
  spark: { photos: 50, videos: 0, guests: 10 },
  mini: { photos: 200, videos: 0, guests: 25 },
  party: { photos: 200, videos: 5, guests: 50 },
  wedding: { photos: 500, videos: 20, guests: 100 },
  unlimited: { photos: -1, videos: -1, guests: -1 },
  pro500: { photos: 500, videos: 0, guests: -1 },
  pro1000: { photos: 1000, videos: 0, guests: -1 },
  pro2000: { photos: 2000, videos: 0, guests: -1 },
  pro5000: { photos: 5000, videos: 50, guests: -1 },
  proUnlimited: { photos: -1, videos: -1, guests: -1 },
};

/** Kuralın gerçekten reddettiği sayı: paketin sınırı + %20 (firestore.rules > hardCap). */
const hardCap = (soft: number): number => (soft < 0 ? Infinity : soft + Math.floor(soft / 5));

/** Albüme daha kaç fotoğraf / video sığar. */
export const roomFor = (e: EventDoc): { photos: number; videos: number } => ({
  photos: Math.max(0, hardCap(e.limits.photos) - e.photoCount),
  videos: Math.max(0, hardCap(e.limits.videos) - e.videoCount),
});

export const takesVideo = (e: EventDoc): boolean => e.limits.videos !== 0;

/**
 * Etkinlik günü. `YYYY-MM-DD` saat taşımaz: `new Date('2026-12-12')` onu Londra gece
 * yarısı sayıyor, ABD'deki misafir bir gün önceyi görüyordu.
 */
export function eventDay(date: string | null, lang: string): string {
  if (!date) return '';
  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  const d = day ? new Date(Number(day[1]), Number(day[2]) - 1, Number(day[3])) : new Date(date);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(lang, { day: 'numeric', month: 'long', year: 'numeric' });
}
