// Tarayıcının kalıcı deposu (IndexedDB): sayfa yenilense ya da tarayıcı kapanıp açılsa da veriler kalır.
//   photos: showroom'un her fotoğraf için tuttuğu kayıt (atanan filtre, orijinal ve filtrelenmiş görsel)
//   assets: meme görselleri (gösteride internete gerek kalmasın)
//   outbox: telefonda gönderilemeyen fotoğraf (bağlantı gelince otomatik gönderilir)

const DB_NAME = "funny-face";
const VERSION = 1;

export type PhotoRec = {
  key: string; // `${session}:${id}`
  session: string; // sunucunun oturum kimliği: "tüm fotoğrafları sil" sonrası numaralar 1'den başlar, kayıtlar karışmasın
  id: number;
  filterId: string;
  orig?: Blob;
  filtered?: Blob;
  failed?: boolean; // filtre uygulanamadı (gösteride orijinali görünür, tekrar denenmez)
};

export type Outbox = { blob: Blob; uploadId: string };

// Tarayıcıdan depoyu "kalıcı" yapmasını iste: yer daralınca bile kendiliğinden silmesin
if (typeof navigator !== "undefined") void navigator.storage?.persist?.().catch(() => false);

let db: Promise<IDBDatabase> | null = null;
function open() {
  db ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, VERSION);
    req.onupgradeneeded = () => {
      const d = req.result;
      if (!d.objectStoreNames.contains("photos")) d.createObjectStore("photos", { keyPath: "key" });
      if (!d.objectStoreNames.contains("assets")) d.createObjectStore("assets");
      if (!d.objectStoreNames.contains("outbox")) d.createObjectStore("outbox");
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }).catch(e => {
    db = null; // bir dahaki sefere yeniden dene
    throw e;
  });
  return db;
}

async function run<T>(store: string, mode: IDBTransactionMode, op: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await open();
  return new Promise<T>((resolve, reject) => {
    const tx = d.transaction(store, mode);
    const req = op(tx.objectStore(store));
    tx.oncomplete = () => resolve(req.result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

// Depo kullanılamazsa (gizli sekme, kota dolu…) uygulama yine çalışsın: hata yutulur, sadece kalıcılık kaybolur
const safe = async <T>(p: () => Promise<T>, fallback: T): Promise<T> => {
  try {
    return await p();
  } catch (e) {
    console.warn("Yerel depo kullanılamadı", e);
    return fallback;
  }
};

export const photoKey = (session: string, id: number) => `${session}:${id}`;

export const getPhoto = (session: string, id: number) =>
  safe(() => run<PhotoRec | undefined>("photos", "readonly", s => s.get(photoKey(session, id))), undefined);

export const putPhoto = (rec: Omit<PhotoRec, "key">) =>
  safe(() => run("photos", "readwrite", s => s.put({ ...rec, key: photoKey(rec.session, rec.id) })), undefined);

export const deletePhoto = (session: string, id: number) =>
  safe(() => run("photos", "readwrite", s => s.delete(photoKey(session, id))), undefined);

export const clearPhotos = () => safe(() => run("photos", "readwrite", s => s.clear()), undefined);

export const getAsset = (path: string) => safe(() => run<Blob | undefined>("assets", "readonly", s => s.get(path)), undefined);

export const putAsset = (path: string, blob: Blob) => safe(() => run("assets", "readwrite", s => s.put(blob, path)), undefined);

export const getOutbox = () => safe(() => run<Outbox | undefined>("outbox", "readonly", s => s.get("pending")), undefined);

export const putOutbox = (o: Outbox) => safe(() => run("outbox", "readwrite", s => s.put(o, "pending")), undefined);

export const clearOutbox = () => safe(() => run("outbox", "readwrite", s => s.delete("pending")), undefined);
