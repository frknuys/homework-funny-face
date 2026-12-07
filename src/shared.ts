// Sunucu ve sayfaların socket üzerinden konuştuğu mesajlar

export type Role = "camera" | "showroom";
export const ROLES: Role[] = ["camera", "showroom"];

export const MAX_PHOTOS = 60; // bundan fazla fotoğraf kabul edilmez
export const PHOTO_COOLDOWN_MS = 15_000; // bir telefon fotoğraf gönderdikten sonra bu kadar bekler (spam önlemi)
export const DEVICE_HEADER = "x-device-id"; // telefonun kendine ürettiği kimlik (bekleme süresi cihaz başına tutulur)
export const UPLOAD_HEADER = "x-upload-id"; // her fotoğrafın tekil kimliği: bağlantı koptuğu için tekrar gönderilirse iki kez kaydedilmez
export const MIN_SHOW = 15; // gösteri ("Başlat") için ekranda en az bu kadar fotoğraf olmalı
export const SCATTER_AT = 30; // bu sayıya gelince her şey bir kez dağılır; dönüş hızı da bu sayıda tam hıza ulaşır

export type Presence = Record<Role, number>; // her sayfadan kaç cihaz bağlı

// sunucu → sayfalar
export type ServerMsg =
  // session: fotoğraf oturumu. "Tüm fotoğrafları sil" sonrası değişir (numaralar 1'den başlar); showroom yerel kayıtlarını buna göre tutar
  | { type: "photos"; ids: number[]; pending: number[]; session: string } // bağlanınca: hazır olanlar + filtresi bekleyenler
  | { type: "photo"; id: number; session: string } // yeni ham fotoğraf geldi (showroom filtreleyip hazırlar)
  | { type: "removed"; ids: number[] } // klasörden silinen fotoğraflar (herkes sayısını ve ekranını günceller)
  | { type: "presence"; presence: Presence }
  | { type: "info"; join: string }; // telefonların gireceği adres (showroom'daki QR kod)

// showroom (menüdeki yönetim paneli) → sunucu
export type ClientMsg = { type: "deleteAll" }; // tüm fotoğrafları sil
