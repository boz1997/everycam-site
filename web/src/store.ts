// Tarayıcı deposu, hata vermeden. Çerezleri kapatan tarayıcıda `localStorage`'a
// dokunmak bile hata fırlatıyor; sayfa o yüzden bembeyaz kalıyordu.
const safe = (pick: () => Storage) => ({
  get(key: string): string | null {
    try {
      return pick().getItem(key);
    } catch {
      return null;
    }
  },
  set(key: string, value: string): void {
    try {
      pick().setItem(key, value);
    } catch {
      /* depo kapalı ya da dolu */
    }
  },
  remove(key: string): void {
    try {
      pick().removeItem(key);
    } catch {
      /* depo kapalı */
    }
  },
});

export const store = safe(() => localStorage);
export const tabStore = safe(() => sessionStorage);

const JOINED_KEY = 'sharecam.joined';

/** Bu tarayıcının katıldığı etkinlikler (en yeni 20): dönen misafire isim bir daha sorulmaz. */
function joinedList(): { id: string; name: string }[] {
  try {
    const list = JSON.parse(store.get(JOINED_KEY) ?? '[]') as { id: string; name: string }[];
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}
export const joinedAs = (eventId: string): string | null => joinedList().find((x) => x.id === eventId)?.name ?? null;
export const rememberJoined = (eventId: string, name: string): void =>
  store.set(JOINED_KEY, JSON.stringify([{ id: eventId, name }, ...joinedList().filter((x) => x.id !== eventId)].slice(0, 20)));
export const forgetJoined = (eventId: string): void =>
  store.set(JOINED_KEY, JSON.stringify(joinedList().filter((x) => x.id !== eventId)));
