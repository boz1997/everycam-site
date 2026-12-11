// "Klasöre indir" metinleri (9 dil). Albüm sayfası ve panel ayrı sözlük kullandığı için
// ortak bileşenin metinleri burada.

export interface FolderText {
  cta: string;
  note: string;
  listing: string;
  progress: string;
  left: string;
  keepOpen: string;
  waiting: string;
  stop: string;
  resume: string;
  other: string;
  saved: string;
  stopped: string;
  done: string;
  failed: string;
  retry: string;
  full: string;
  folder: string;
  asZip: string;
  useChrome: string;
}

const en: FolderText = {
  cta: 'Download to a folder',
  note: 'Choose a new folder, on an external drive if you like. If the download stops, it picks up where it left off.',
  listing: 'Getting the file list…',
  progress: '{done} of {total} files · {size} of {all}',
  left: 'about {time} left',
  keepOpen: 'Keep this page open and the computer awake.',
  waiting: 'No connection. It continues by itself when the internet is back.',
  stop: 'Stop',
  resume: 'Continue',
  other: 'Choose another folder',
  saved: 'Unfinished download in “{folder}”.',
  stopped: 'Stopped: {done} of {total} files are in “{folder}”.',
  done: 'All {total} files are in “{folder}”.',
  failed: '{n} files couldn’t be downloaded.',
  retry: 'Try again',
  full: 'The drive is full. Free up space, then continue.',
  folder: 'We can’t write to this folder. Check that the drive is connected, then continue.',
  asZip: 'Download as ZIP',
  useChrome: 'For a large album, open this page in Chrome or Edge on a computer: it saves every file straight into a folder.',
};

const tr: FolderText = {
  cta: 'Klasöre indir',
  note: 'Yeni bir klasör seç; harici disk de olur. İndirme yarıda kalırsa kaldığı yerden sürer.',
  listing: 'Dosya listesi alınıyor…',
  progress: '{done} / {total} dosya · {size} / {all}',
  left: 'yaklaşık {time} kaldı',
  keepOpen: 'Bu sayfa açık kalsın, bilgisayar uykuya geçmesin.',
  waiting: 'Bağlantı yok. İnternet gelince kendiliğinden sürecek.',
  stop: 'Durdur',
  resume: 'Devam et',
  other: 'Başka klasör seç',
  saved: '“{folder}” klasöründe yarım kalmış bir indirme var.',
  stopped: 'Durduruldu: {total} dosyadan {done} tanesi “{folder}” klasöründe.',
  done: '{total} dosyanın hepsi “{folder}” klasöründe.',
  failed: '{n} dosya indirilemedi.',
  retry: 'Yeniden dene',
  full: 'Disk dolu. Yer açıp devam et.',
  folder: 'Bu klasöre yazılamıyor. Diskin takılı olduğuna bakıp devam et.',
  asZip: 'ZIP olarak indir',
  useChrome: 'Albüm büyükse bu sayfayı bilgisayarda Chrome ya da Edge ile aç: bütün dosyaları doğrudan bir klasöre kaydeder.',
};

const es: FolderText = {
  cta: 'Descargar en una carpeta',
  note: 'Elige una carpeta nueva; puede estar en un disco externo. Si la descarga se corta, sigue donde se quedó.',
  listing: 'Obteniendo la lista de archivos…',
  progress: '{done} de {total} archivos · {size} de {all}',
  left: 'quedan unos {time}',
  keepOpen: 'Deja esta página abierta y evita que el ordenador se suspenda.',
  waiting: 'Sin conexión. Seguirá sola cuando vuelva internet.',
  stop: 'Detener',
  resume: 'Continuar',
  other: 'Elegir otra carpeta',
  saved: 'Hay una descarga sin terminar en «{folder}».',
  stopped: 'Detenida: {done} de {total} archivos están en «{folder}».',
  done: 'Los {total} archivos están en «{folder}».',
  failed: 'No se pudieron descargar {n} archivos.',
  retry: 'Reintentar',
  full: 'El disco está lleno. Libera espacio y continúa.',
  folder: 'No se puede escribir en esta carpeta. Comprueba que el disco esté conectado y continúa.',
  asZip: 'Descargar en ZIP',
  useChrome: 'Si el álbum es grande, abre esta página con Chrome o Edge en un ordenador: guarda todos los archivos directamente en una carpeta.',
};

const de: FolderText = {
  cta: 'In einen Ordner laden',
  note: 'Wähle einen neuen Ordner, gern auf einer externen Festplatte. Bricht der Download ab, geht es an derselben Stelle weiter.',
  listing: 'Dateiliste wird geladen…',
  progress: '{done} von {total} Dateien · {size} von {all}',
  left: 'noch etwa {time}',
  keepOpen: 'Lass diese Seite offen und den Computer wach.',
  waiting: 'Keine Verbindung. Sobald das Internet zurück ist, geht es von selbst weiter.',
  stop: 'Anhalten',
  resume: 'Fortsetzen',
  other: 'Anderen Ordner wählen',
  saved: 'In „{folder}“ liegt ein unfertiger Download.',
  stopped: 'Angehalten: {done} von {total} Dateien liegen in „{folder}“.',
  done: 'Alle {total} Dateien liegen in „{folder}“.',
  failed: '{n} Dateien konnten nicht geladen werden.',
  retry: 'Erneut versuchen',
  full: 'Die Festplatte ist voll. Schaffe Platz und setze dann fort.',
  folder: 'In diesen Ordner kann nicht geschrieben werden. Prüfe, ob die Festplatte angeschlossen ist, und setze dann fort.',
  asZip: 'Als ZIP herunterladen',
  useChrome: 'Öffne diese Seite bei einem großen Album am Computer in Chrome oder Edge: Dort landen alle Dateien direkt in einem Ordner.',
};

const fr: FolderText = {
  cta: 'Télécharger dans un dossier',
  note: 'Choisissez un nouveau dossier, sur un disque externe si besoin. Si le téléchargement s’interrompt, il reprend là où il s’est arrêté.',
  listing: 'Récupération de la liste des fichiers…',
  progress: '{done} sur {total} fichiers · {size} sur {all}',
  left: 'encore environ {time}',
  keepOpen: 'Gardez cette page ouverte et l’ordinateur allumé.',
  waiting: 'Pas de connexion. Le téléchargement reprendra tout seul au retour d’Internet.',
  stop: 'Arrêter',
  resume: 'Reprendre',
  other: 'Choisir un autre dossier',
  saved: 'Téléchargement inachevé dans « {folder} ».',
  stopped: 'Arrêté : {done} fichiers sur {total} sont dans « {folder} ».',
  done: 'Les {total} fichiers sont dans « {folder} ».',
  failed: '{n} fichiers n’ont pas pu être téléchargés.',
  retry: 'Réessayer',
  full: 'Le disque est plein. Libérez de l’espace, puis reprenez.',
  folder: 'Impossible d’écrire dans ce dossier. Vérifiez que le disque est branché, puis reprenez.',
  asZip: 'Télécharger en ZIP',
  useChrome: 'Pour un gros album, ouvrez cette page dans Chrome ou Edge sur un ordinateur : tous les fichiers s’enregistrent directement dans un dossier.',
};

const it: FolderText = {
  cta: 'Scarica in una cartella',
  note: 'Scegli una cartella nuova, anche su un disco esterno. Se il download si interrompe, riprende da dove era rimasto.',
  listing: 'Recupero dell’elenco dei file…',
  progress: '{done} di {total} file · {size} di {all}',
  left: 'ancora {time} circa',
  keepOpen: 'Tieni aperta questa pagina e non far andare in stop il computer.',
  waiting: 'Nessuna connessione. Riprende da solo quando torna internet.',
  stop: 'Interrompi',
  resume: 'Continua',
  other: 'Scegli un’altra cartella',
  saved: 'C’è un download incompleto in “{folder}”.',
  stopped: 'Interrotto: {done} file su {total} sono in “{folder}”.',
  done: 'Tutti i {total} file sono in “{folder}”.',
  failed: '{n} file non sono stati scaricati.',
  retry: 'Riprova',
  full: 'Il disco è pieno. Libera spazio e poi continua.',
  folder: 'Impossibile scrivere in questa cartella. Controlla che il disco sia collegato e poi continua.',
  asZip: 'Scarica in ZIP',
  useChrome: 'Se l’album è grande, apri questa pagina con Chrome o Edge su un computer: salva tutti i file direttamente in una cartella.',
};

const pt: FolderText = {
  cta: 'Descarregar para uma pasta',
  note: 'Escolha uma pasta nova; pode ser num disco externo. Se a transferência parar, continua de onde ficou.',
  listing: 'A obter a lista de ficheiros…',
  progress: '{done} de {total} ficheiros · {size} de {all}',
  left: 'faltam cerca de {time}',
  keepOpen: 'Mantenha esta página aberta e o computador ligado.',
  waiting: 'Sem ligação. Continua sozinha quando a internet voltar.',
  stop: 'Parar',
  resume: 'Continuar',
  other: 'Escolher outra pasta',
  saved: 'Há uma transferência por terminar em “{folder}”.',
  stopped: 'Parada: {done} de {total} ficheiros estão em “{folder}”.',
  done: 'Os {total} ficheiros estão em “{folder}”.',
  failed: 'Não foi possível descarregar {n} ficheiros.',
  retry: 'Tentar novamente',
  full: 'O disco está cheio. Liberte espaço e continue.',
  folder: 'Não é possível gravar nesta pasta. Verifique se o disco está ligado e continue.',
  asZip: 'Descarregar em ZIP',
  useChrome: 'Se o álbum for grande, abra esta página no Chrome ou no Edge num computador: guarda todos os ficheiros diretamente numa pasta.',
};

const nl: FolderText = {
  cta: 'Downloaden naar een map',
  note: 'Kies een nieuwe map, eventueel op een externe schijf. Stopt de download, dan gaat hij verder waar hij gebleven was.',
  listing: 'Bestandslijst ophalen…',
  progress: '{done} van {total} bestanden · {size} van {all}',
  left: 'nog ongeveer {time}',
  keepOpen: 'Laat deze pagina open en de computer aan.',
  waiting: 'Geen verbinding. Zodra er weer internet is, gaat het vanzelf verder.',
  stop: 'Stoppen',
  resume: 'Doorgaan',
  other: 'Andere map kiezen',
  saved: 'Er staat een onafgemaakte download in ‘{folder}’.',
  stopped: 'Gestopt: {done} van {total} bestanden staan in ‘{folder}’.',
  done: 'Alle {total} bestanden staan in ‘{folder}’.',
  failed: '{n} bestanden konden niet worden gedownload.',
  retry: 'Opnieuw proberen',
  full: 'De schijf is vol. Maak ruimte vrij en ga verder.',
  folder: 'Er kan niet in deze map worden geschreven. Controleer of de schijf is aangesloten en ga verder.',
  asZip: 'Downloaden als ZIP',
  useChrome: 'Open deze pagina bij een groot album op een computer in Chrome of Edge: alle bestanden komen dan rechtstreeks in een map.',
};

const pl: FolderText = {
  cta: 'Pobierz do folderu',
  note: 'Wybierz nowy folder, może być na dysku zewnętrznym. Jeśli pobieranie się przerwie, ruszy od tego samego miejsca.',
  listing: 'Pobieranie listy plików…',
  progress: '{done} z {total} plików · {size} z {all}',
  left: 'zostało około {time}',
  keepOpen: 'Nie zamykaj tej strony i nie usypiaj komputera.',
  waiting: 'Brak połączenia. Pobieranie ruszy samo, gdy wróci internet.',
  stop: 'Zatrzymaj',
  resume: 'Kontynuuj',
  other: 'Wybierz inny folder',
  saved: 'Niedokończone pobieranie w folderze „{folder}”.',
  stopped: 'Zatrzymano: {done} z {total} plików jest w folderze „{folder}”.',
  done: 'Wszystkie pliki ({total}) są w folderze „{folder}”.',
  failed: 'Nie udało się pobrać plików: {n}.',
  retry: 'Spróbuj ponownie',
  full: 'Dysk jest pełny. Zwolnij miejsce i kontynuuj.',
  folder: 'Nie można zapisać w tym folderze. Sprawdź, czy dysk jest podłączony, i kontynuuj.',
  asZip: 'Pobierz jako ZIP',
  useChrome: 'Przy dużym albumie otwórz tę stronę na komputerze w Chrome lub Edge: wszystkie pliki zapiszą się prosto do folderu.',
};

const ALL: Record<string, FolderText> = { en, tr, es, de, fr, it, pt, nl, pl };
export const folderText = (lang: string): FolderText => ALL[lang] ?? en;

export function fmtSize(bytes: number, lang: string): string {
  const mb = bytes / 1e6;
  const [v, unit] = mb >= 1000 ? [mb / 1000, 'GB'] : [mb, 'MB'];
  return `${v.toLocaleString(lang, { maximumFractionDigits: v >= 100 || unit === 'MB' ? 0 : 1 })} ${unit}`;
}

export function fmtLeft(seconds: number, lang: string): string {
  const unit = (v: number, u: 'hour' | 'minute') => new Intl.NumberFormat(lang, { style: 'unit', unit: u, unitDisplay: 'short' }).format(v);
  const min = Math.max(1, Math.ceil(seconds / 60));
  const h = Math.floor(min / 60);
  return h === 0 ? unit(min, 'minute') : min % 60 === 0 ? unit(h, 'hour') : `${unit(h, 'hour')} ${unit(min % 60, 'minute')}`;
}
