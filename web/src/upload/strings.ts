import type { Lang } from '../i18n';

// The uploader's strings that are new with the shared host session (plan D2, §3.5,
// 24 Sep 2026). Everything else still comes from src/i18n.ts (makeT); these two
// are layered on top so the guest dictionary stays untouched. Same voice per
// language as the uploader's existing strings (tr sen · de du · es tú · fr vous ·
// it tu · nl je · pl Ty · pt-PT). Drafts: the native check of the other web
// strings (72e809d) did not cover them yet.
//   upRepair      one line, shown once after the old uploader's session was signed
//                 out of the guest (default) app — "pair again" (D2 migration)
//   upSignedInAs  which account this computer uploads as (e-mail sign-ins only)
//
// "Reached the gallery" (11 Dec 2026): a row is finished when the server has put the
// photo into the gallery, not when its bytes have left the computer.
//   upInGallery … upAllDone   the queue's summary line
//   upNote*                   why a file isn't in the gallery (next to its name)
//   upIssues*                 files from an earlier visit that never got in

type Key =
  | 'upRepair' | 'upSignedInAs'
  | 'upInGallery' | 'upPreparing' | 'upAllDone'
  | 'upNoteFull' | 'upNoteUnreadable' | 'upNoteFailed' | 'upNoteNotYet' | 'upNoteOffline'
  | 'upIssuesTitle' | 'upIssuesBody' | 'upIssuesMore' | 'upIssuesClear';

const STRINGS: Record<Lang, Record<Key, string>> = {
  en: {
    upRepair: 'This computer was signed out after an update. Connect it again with the Sharecam app to keep uploading.',
    upSignedInAs: 'Signed in as {email}',
    upInGallery: '{done} of {total} in the gallery',
    upPreparing: '{n} being prepared',
    upAllDone: 'Done: all {n} files are in the gallery. You can close this tab.',
    upNoteFull: 'package is full',
    upNoteUnreadable: 'couldn’t be opened',
    upNoteFailed: 'couldn’t be added',
    upNoteNotYet: 'not in the gallery yet',
    upNoteOffline: 'connection lost, trying again',
    upIssuesTitle: '{n} files couldn’t be added to the gallery',
    upIssuesBody: 'Drop them again to retry.',
    upIssuesMore: 'and {n} more',
    upIssuesClear: 'Clear this list',
  },
  tr: {
    upRepair: 'Bir güncellemeden sonra bu bilgisayarda oturum kapatıldı. Yüklemeye devam etmek için Sharecam uygulamasıyla yeniden bağla.',
    upSignedInAs: '{email} olarak giriş yapıldı',
    upInGallery: '{done}/{total} dosya galeride',
    upPreparing: '{n} hazırlanıyor',
    upAllDone: 'Bitti: {n} dosyanın hepsi galeride. Bu sekmeyi kapatabilirsin.',
    upNoteFull: 'paket doldu',
    upNoteUnreadable: 'dosya açılamadı',
    upNoteFailed: 'galeriye eklenemedi',
    upNoteNotYet: 'henüz galeride değil',
    upNoteOffline: 'bağlantı koptu, yeniden deneniyor',
    upIssuesTitle: '{n} dosya galeriye eklenemedi',
    upIssuesBody: 'Yeniden denemek için dosyaları tekrar sürükle.',
    upIssuesMore: 've {n} dosya daha',
    upIssuesClear: 'Listeyi temizle',
  },
  es: {
    upRepair: 'Este ordenador se desconectó tras una actualización. Vuelve a conectarlo con la app Sharecam para seguir subiendo fotos.',
    upSignedInAs: 'Sesión iniciada como {email}',
    upInGallery: '{done} de {total} en la galería',
    upPreparing: '{n} en preparación',
    upAllDone: 'Listo: todos los archivos ({n}) están en la galería. Puedes cerrar esta pestaña.',
    upNoteFull: 'el paquete está lleno',
    upNoteUnreadable: 'no se pudo abrir',
    upNoteFailed: 'no se pudo añadir',
    upNoteNotYet: 'aún no está en la galería',
    upNoteOffline: 'sin conexión, reintentando',
    upIssuesTitle: 'Archivos que no se pudieron añadir a la galería: {n}',
    upIssuesBody: 'Vuelve a arrastrarlos para intentarlo de nuevo.',
    upIssuesMore: 'y {n} más',
    upIssuesClear: 'Vaciar la lista',
  },
  de: {
    upRepair: 'Nach einem Update wurde dieser Computer abgemeldet. Verbinde ihn erneut mit der Sharecam-App, um weiter hochzuladen.',
    upSignedInAs: 'Angemeldet als {email}',
    upInGallery: '{done} von {total} in der Galerie',
    upPreparing: '{n} in Bearbeitung',
    upAllDone: 'Fertig: Alle Dateien ({n}) sind in der Galerie. Du kannst diesen Tab schließen.',
    upNoteFull: 'Paket ist voll',
    upNoteUnreadable: 'Datei konnte nicht geöffnet werden',
    upNoteFailed: 'konnte nicht hinzugefügt werden',
    upNoteNotYet: 'noch nicht in der Galerie',
    upNoteOffline: 'Verbindung unterbrochen, neuer Versuch',
    upIssuesTitle: 'Dateien, die nicht in die Galerie aufgenommen wurden: {n}',
    upIssuesBody: 'Zieh sie noch einmal hierher, um es erneut zu versuchen.',
    upIssuesMore: 'und {n} weitere',
    upIssuesClear: 'Liste leeren',
  },
  fr: {
    upRepair: 'Cet ordinateur a été déconnecté après une mise à jour. Reconnectez-le avec l’app Sharecam pour continuer l’import.',
    upSignedInAs: 'Connecté en tant que {email}',
    upInGallery: '{done} sur {total} dans la galerie',
    upPreparing: '{n} en préparation',
    upAllDone: 'Terminé : tous les fichiers ({n}) sont dans la galerie. Vous pouvez fermer cet onglet.',
    upNoteFull: 'le forfait est complet',
    upNoteUnreadable: 'fichier illisible',
    upNoteFailed: 'n’a pas pu être ajouté',
    upNoteNotYet: 'pas encore dans la galerie',
    upNoteOffline: 'connexion perdue, nouvel essai',
    upIssuesTitle: 'Fichiers qui n’ont pas pu être ajoutés à la galerie : {n}',
    upIssuesBody: 'Déposez-les à nouveau pour réessayer.',
    upIssuesMore: 'et {n} autres',
    upIssuesClear: 'Vider la liste',
  },
  it: {
    upRepair: 'Dopo un aggiornamento questo computer è stato scollegato. Ricollegalo con l’app Sharecam per continuare a caricare.',
    upSignedInAs: 'Accesso effettuato come {email}',
    upInGallery: '{done} di {total} in galleria',
    upPreparing: '{n} in preparazione',
    upAllDone: 'Fatto: tutti i file ({n}) sono in galleria. Puoi chiudere questa scheda.',
    upNoteFull: 'pacchetto pieno',
    upNoteUnreadable: 'impossibile aprire il file',
    upNoteFailed: 'impossibile aggiungerlo',
    upNoteNotYet: 'non ancora in galleria',
    upNoteOffline: 'connessione persa, nuovo tentativo',
    upIssuesTitle: 'File che non è stato possibile aggiungere alla galleria: {n}',
    upIssuesBody: 'Trascinali di nuovo qui per riprovare.',
    upIssuesMore: 'e altri {n}',
    upIssuesClear: 'Svuota l’elenco',
  },
  pt: {
    upRepair: 'A sessão deste computador foi terminada após uma atualização. Volte a ligá-lo com a app Sharecam para continuar a enviar.',
    upSignedInAs: 'Sessão iniciada como {email}',
    upInGallery: '{done} de {total} na galeria',
    upPreparing: '{n} em preparação',
    upAllDone: 'Concluído: todos os ficheiros ({n}) estão na galeria. Pode fechar este separador.',
    upNoteFull: 'o pacote está cheio',
    upNoteUnreadable: 'não foi possível abrir o ficheiro',
    upNoteFailed: 'não foi possível adicionar',
    upNoteNotYet: 'ainda não está na galeria',
    upNoteOffline: 'ligação perdida, a tentar de novo',
    upIssuesTitle: 'Ficheiros que não foi possível adicionar à galeria: {n}',
    upIssuesBody: 'Volte a arrastá-los para tentar de novo.',
    upIssuesMore: 'e mais {n}',
    upIssuesClear: 'Limpar a lista',
  },
  nl: {
    upRepair: 'Deze computer is na een update uitgelogd. Koppel hem opnieuw met de Sharecam-app om verder te uploaden.',
    upSignedInAs: 'Ingelogd als {email}',
    upInGallery: '{done} van {total} in de galerij',
    upPreparing: '{n} in verwerking',
    upAllDone: 'Klaar: alle bestanden ({n}) staan in de galerij. Je kunt dit tabblad sluiten.',
    upNoteFull: 'pakket is vol',
    upNoteUnreadable: 'bestand kon niet worden geopend',
    upNoteFailed: 'kon niet worden toegevoegd',
    upNoteNotYet: 'nog niet in de galerij',
    upNoteOffline: 'verbinding verbroken, nieuwe poging',
    upIssuesTitle: 'Bestanden die niet aan de galerij konden worden toegevoegd: {n}',
    upIssuesBody: 'Sleep ze opnieuw hierheen om het nog eens te proberen.',
    upIssuesMore: 'en nog {n}',
    upIssuesClear: 'Lijst wissen',
  },
  pl: {
    upRepair: 'Po aktualizacji ten komputer został wylogowany. Połącz go ponownie z aplikacją Sharecam, aby dalej wgrywać zdjęcia.',
    upSignedInAs: 'Zalogowano jako {email}',
    upInGallery: 'W galerii: {done} z {total}',
    upPreparing: 'Przetwarzane: {n}',
    upAllDone: 'Gotowe: wszystkie pliki ({n}) są w galerii. Możesz zamknąć tę kartę.',
    upNoteFull: 'pakiet jest pełny',
    upNoteUnreadable: 'nie udało się otworzyć pliku',
    upNoteFailed: 'nie udało się dodać',
    upNoteNotYet: 'jeszcze nie w galerii',
    upNoteOffline: 'utracono połączenie, ponawiam próbę',
    upIssuesTitle: 'Pliki, których nie udało się dodać do galerii: {n}',
    upIssuesBody: 'Upuść je ponownie, aby spróbować jeszcze raz.',
    upIssuesMore: 'i jeszcze {n}',
    upIssuesClear: 'Wyczyść listę',
  },
};

/** makeT(lang) plus the uploader's own keys (missing → English, like makeT). */
export function withUploadStrings(lang: Lang, base: (key: string) => string): (key: string) => string {
  const own = STRINGS[lang] ?? STRINGS.en;
  return (key: string) => (key in own ? own[key as Key] : base(key));
}
