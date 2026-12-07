import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { useSocket } from "./socket";
import { DEVICE_HEADER, MAX_PHOTOS, PHOTO_COOLDOWN_MS, UPLOAD_HEADER } from "./shared";
import { clearOutbox, getOutbox, putOutbox, type Outbox } from "./store";
import "./index.css";

// Bu telefonun kalıcı kimliği (sunucu bekleme süresini buna göre tutar) ve bekleme bitiş zamanı.
// İkisi de tarayıcıda saklanır: sayfa yenilense de bekleme sürer.
const DEVICE_KEY = "ff-device";
const UNTIL_KEY = "ff-cooldown-until";
const RETRY_MS = 3000; // bağlantı yokken yeniden gönderme aralığı
const newId = () => crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
function deviceId() {
  let id = localStorage.getItem(DEVICE_KEY);
  if (!id) {
    id = newId();
    localStorage.setItem(DEVICE_KEY, id);
  }
  return id;
}

// Telefon sayfası: filtresiz, gerçek kamera görüntüsü. Filtreyi showroom (sunucu tarafı) sonradan ekler.
function Camera() {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [ready, setReady] = useState(false);
  const [status, setStatus] = useState("");
  const [count, setCount] = useState(0);
  const [until, setUntil] = useState(() => Number(localStorage.getItem(UNTIL_KEY)) || 0); // bekleme bitişi (ms)
  const [now, setNow] = useState(Date.now());
  // Gönderilmeyi bekleyen fotoğraf (en fazla bir tane). Telefonun kalıcı deposunda da tutulur: bağlantı koparsa
  // fotoğraf kaybolmaz, bağlantı gelince (sayfa yenilense bile) kendiliğinden gönderilir.
  const [pending, setPending] = useState(false);
  const outbox = useRef<Outbox | null>(null);
  const sendingRef = useRef(false);
  const retryTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  // Bekleme sürerken saniyede birkaç kez güncelle (geri sayım için)
  useEffect(() => {
    if (until <= now) return;
    const t = setTimeout(() => setNow(Date.now()), 250);
    return () => clearTimeout(t);
  }, [until, now]);
  const waitSec = Math.max(0, Math.ceil((until - now) / 1000));

  const startCooldown = (ms: number) => {
    const u = Date.now() + ms;
    localStorage.setItem(UNTIL_KEY, String(u));
    setUntil(u);
    setNow(Date.now());
  };

  // Toplam fotoğraf sayısını takip et (limit dolunca çekim kapanır)
  const { connected } = useSocket("camera", m => {
    if (m.type === "photos") setCount(m.ids.length + m.pending.length);
    else if (m.type === "photo") setCount(c => c + 1);
    else if (m.type === "removed") setCount(c => Math.max(0, c - m.ids.length));
  });
  const full = count >= MAX_PHOTOS;

  useEffect(() => {
    const video = videoRef.current!;
    let stream: MediaStream | undefined;
    let stopped = false;

    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error(
          window.isSecureContext
            ? "tarayıcı kamerayı desteklemiyor"
            : "sayfa güvenli değil (https:// tünel adresinden aç)",
        );
      }
      setStatus("Kamera açılıyor…");
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" }, audio: false });
      if (stopped) return;
      video.srcObject = stream;
      await video.play();
      setStatus("");
      setReady(true);
    })().catch(err => setStatus(`Hata: ${err?.name ?? ""} ${err?.message ?? err}`));

    return () => {
      stopped = true;
      stream?.getTracks().forEach(t => t.stop());
    };
  }, []);

  const retryIn = (ms: number) => {
    clearTimeout(retryTimer.current);
    retryTimer.current = setTimeout(() => void send(), ms);
  };

  const finish = async () => {
    outbox.current = null;
    setPending(false);
    await clearOutbox();
  };

  /** Bekleyen fotoğrafı göndermeyi dener. Bağlantı yoksa fotoğraf telefonda kalır ve kısa süre sonra yeniden denenir. */
  async function send() {
    const o = outbox.current;
    if (!o || sendingRef.current) return;
    sendingRef.current = true;
    clearTimeout(retryTimer.current);
    setStatus("Gönderiliyor…");
    const res = await fetch("/api/photo", {
      method: "POST",
      body: o.blob,
      // Yükleme kimliği aynı kalır: cevap kaybolup tekrar gönderilirse sunucu fotoğrafı iki kez kaydetmez
      headers: { [DEVICE_HEADER]: deviceId(), [UPLOAD_HEADER]: o.uploadId },
    }).catch(() => null);
    sendingRef.current = false;

    if (res?.ok) {
      await finish();
      startCooldown(PHOTO_COOLDOWN_MS);
      setStatus("Gönderildi ✓");
      setTimeout(() => setStatus(s => (s === "Gönderildi ✓" ? "" : s)), 1500);
    } else if (res?.status === 429) {
      // Bu telefon az önce göndermiş (sunucuya göre): bekleme bitince kendiliğinden gönderilir
      const wait = Number((await res.json().catch(() => ({}))).wait) || PHOTO_COOLDOWN_MS;
      startCooldown(wait);
      setStatus("Biraz bekle, fotoğrafın sonra gönderilecek");
      retryIn(wait + 300);
    } else if (res?.status === 409) {
      await finish();
      setStatus("Fotoğraf limiti doldu");
    } else if (res?.status === 400) {
      await finish();
      setStatus("Gönderilemedi");
    } else {
      // Bağlantı yok ya da sunucu/tünel geçici olarak cevap vermiyor: fotoğraf telefonda bekler
      setStatus("Bağlantı bekleniyor… fotoğrafın otomatik gönderilecek");
      retryIn(RETRY_MS);
    }
  }

  // Sayfa açılınca: önceki ziyaretten gönderilemeden kalmış fotoğraf varsa gönder
  useEffect(() => {
    void getOutbox().then(o => {
      if (!o || outbox.current) return;
      outbox.current = o;
      setPending(true);
      void send();
    });
    return () => clearTimeout(retryTimer.current);
  }, []);

  // Bağlantı geri gelince beklemeden hemen dene
  useEffect(() => {
    if (connected) void send();
    const onOnline = () => void send();
    addEventListener("online", onOnline);
    return () => removeEventListener("online", onOnline);
  }, [connected]);

  async function snap() {
    if (pending || waitSec > 0) return;
    const video = videoRef.current!;
    // Ekranda ayna görüntüsü var; fotoğraf da aynı görünsün diye çevirerek kopyala
    const out = document.createElement("canvas");
    out.width = video.videoWidth;
    out.height = video.videoHeight;
    const c = out.getContext("2d")!;
    c.translate(out.width, 0);
    c.scale(-1, 1);
    c.drawImage(video, 0, 0);
    const blob = await new Promise<Blob | null>(r => out.toBlob(r, "image/jpeg", 0.85));
    if (!blob) return;

    // Önce telefonda sakla, sonra gönder: gönderim sırasında bağlantı koparsa fotoğraf kaybolmaz
    const o = { blob, uploadId: newId() };
    outbox.current = o;
    setPending(true);
    await putOutbox(o);
    await send();
  }

  const message = full ? "Fotoğraf limiti doldu" : status;

  return (
    <div className="booth">
      <video ref={videoRef} playsInline muted />
      <button
        className={`shutter ${waitSec > 0 ? "cooling" : ""}`}
        onClick={snap}
        disabled={!ready || full || pending || waitSec > 0}
        aria-label={waitSec > 0 ? `${waitSec} saniye sonra tekrar çekebilirsin` : "Fotoğraf çek"}
      >
        {waitSec > 0 && waitSec}
      </button>
      {message && <div className="toast">{message}</div>}
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<Camera />);
