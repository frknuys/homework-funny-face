import { useEffect, useRef, useState, type CSSProperties } from "react";
import { createRoot } from "react-dom/client";
import QRCode from "qrcode";
import { applyFilter, createDetector, FILTERS, pickFilter, type Detector, type FunnyFilter } from "./filter";
import { prepareKit } from "./kit";
import { clearPhotos, deletePhoto, getAsset, getPhoto, putAsset, putPhoto } from "./store";
import { Cinema, atLeast, type CastMember, type Phase } from "./cinema";
import { Confirm } from "./confirm";
import { launch, newBody, scatter, setFrozen, step, type Body } from "./physics";
import { useSocket } from "./socket";
import { MAX_PHOTOS, MIN_SHOW, SCATTER_AT, type Presence } from "./shared";
import "./index.css";

const D = 200; // bubble elementinin css boyutu (gerçek boyut scale ile ayarlanır)

type Bubble = Body & { el: HTMLDivElement | null };

// Yeni fotoğraf sahnesi: bulanık cam zemin üstünde büyük fotoğraf ve küçük bir etiket
function Stage({ id, waiting }: { id: number; waiting: number }) {
  return (
    <div className="stage">
      <div className="star">
        <img src={`/photos/${id}`} alt="" />
      </div>
      <div className="caption">
        <span>Yeni fotoğraf</span>
        <span className="muted">#{id}</span>
        {waiting > 0 && <span className="muted">· {waiting} sırada</span>}
      </div>
    </div>
  );
}

// "Başlat"a basınca iki kez sorulur
const CONFIRM_STEPS = [
  { title: "Gösteriyi başlat?", message: "Ekrandaki tüm fotoğraflarla gösteri başlayacak.", ok: "Evet" },
  { title: "Emin misin?", message: "Son kez soruyorum: gösteri şimdi başlasın mı?", ok: "Başlat" },
];

// QR kartının (sol üstteki QR ikonuna basınca ortada açılır) ekrana oranı: yüksekliğin en fazla %58'i, genişliğin en fazla %38'i (tam ekran olmaz)
const QR_BIG_H = 0.58;
const QR_BIG_W = 0.38;

const SESSION_KEY = "ff-session"; // yerel kayıtların ait olduğu sunucu oturumu
const RETRY_MS = 3000; // bağlantı/model sorunu olunca yeniden deneme aralığı
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

function Showroom() {
  const [ids, setIds] = useState<number[]>([]);
  const [queue, setQueue] = useState<number[]>([]); // sahneye çıkmayı bekleyenler
  const [featured, setFeatured] = useState<number | null>(null); // şu an sahnede olan
  const [phase, setPhase] = useState<Phase>("idle"); // gösteri aşaması (idle = gösteri yok)
  const [confirmStep, setConfirmStep] = useState(0); // 0 = onay penceresi kapalı, 1-2 = kaçıncı soru
  const [join, setJoin] = useState("");
  const [qr, setQr] = useState("");
  const [qrBig, setQrBig] = useState(false); // QR kartı açık mı (sol üstteki ikonla açılır, karta basınca kapanır)
  const [qrScale, setQrScale] = useState(1);
  const qrCard = useRef<HTMLButtonElement>(null);
  const [menuOpen, setMenuOpen] = useState(false); // sağ üstteki menü: yönetim paneli
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [presence, setPresence] = useState<Presence>({ camera: 0, showroom: 0 });

  const bubbles = useRef(new Map<number, Bubble>());
  const hidden = useRef(new Set<number>()); // sahneye çıkana kadar alanda görünmeyenler
  const queueLen = useRef(0);
  queueLen.current = queue.length;
  const shown = ids.length - queue.length; // ekrana çıkmış fotoğraflar (sırada bekleyenler dahil değil)

  const ensure = (id: number, fresh: boolean) => {
    if (bubbles.current.has(id)) return;
    bubbles.current.set(id, { ...newBody(id), el: null });
    if (fresh) hidden.current.add(id);
  };

  // Yeni fotoğraf: filtresiz haliyle anında sıraya girer; aynı anda gelenler geliş sırasıyla tek tek sahneye çıkar.
  // Fotoğrafı çeken kişi kendisine hangi filtrenin geleceğini görmez.
  const seen = useRef(new Set<number>()); // ekrana eklenmiş ya da sırada olanlar

  // ── Filtre işleme: fotoğraf gelir gelmez ──
  // Her fotoğrafa geldiği an bir filtre atanır ve arka planda, tek tek hazırlanır: orijinali, filtrenin meme'i ve
  // filtrelenmiş hali bu bilgisayara indirilir/üretilir. Gösteri sadece bu yerel kopyaları kullanır: "Başlat"tan sonra
  // internet gitse bile gösteri sonuna kadar oynar. İşleme gösteri sırasında durur (animasyon akıcı kalsın).
  // Her şey tarayıcının kalıcı deposuna da yazılır (store.ts): sayfa yenilense ya da tarayıcı kapanıp açılsa da
  // hiçbir fotoğraf yeniden işlenmez. Bağlantı ya da model sorunu olursa iş sona atılır ve biraz sonra yeniden denenir.
  // Alttaki ince çubuk bu işin durumunu gösterir.
  const session = useRef<string | null>(null); // sunucunun fotoğraf oturumu (yerel kayıtlar buna göre tutulur)
  const storeReady = useRef<Promise<unknown>>(Promise.resolve()); // oturum değişince eski kayıtların silinmesi
  const detector = useRef<Promise<Detector> | null>(null); // yüz ve elleri bulan modeller
  const tracked = useRef(new Set<number>()); // filtre hattına girmiş fotoğraflar
  const assigned = useRef(new Map<number, FunnyFilter>()); // fotoğraf → atanan filtre
  const origs = useRef(new Map<number, string>()); // fotoğraf → orijinalin yerel adresi (blob URL)
  const results = useRef(new Map<number, string>()); // fotoğraf → filtrelenmiş halin yerel adresi (blob URL)
  const memes = useRef(new Map<string, string>()); // meme yolu → yerel adresi (blob URL)
  const finished = useRef(new Set<number>()); // hazır olanlar (filtreli ya da filtre uygulanamamış)
  const jobs = useRef<number[]>([]); // hazırlanmayı bekleyenler (sırayla)
  const working = useRef(false);
  const phaseRef = useRef<Phase>("idle");
  const [done, setDone] = useState<ReadonlySet<number>>(new Set()); // çubuk için: hazır olanlar

  /** Sunucunun oturumu. Değiştiyse (tüm fotoğraflar silindi, numaralar 1'den başladı) eski yerel kayıtlar silinir. */
  const setSession = (s: string) => {
    if (session.current === s) return false;
    const changed = session.current !== null;
    session.current = s;
    if (localStorage.getItem(SESSION_KEY) !== s) {
      localStorage.setItem(SESSION_KEY, s);
      storeReady.current = clearPhotos();
    }
    return changed;
  };

  /** Filtre uygulamak için gerekenler: yüz/el modelleri ve kit (çıkartmalar, kişi ayırma). Eksikse hata fırlatır. */
  const ready = async () => {
    try {
      detector.current ??= createDetector();
      const det = await detector.current;
      await prepareKit();
      return det;
    } catch (e) {
      detector.current = null; // bir dahaki denemede yeniden yüklensin
      throw e;
    }
  };

  const fetchBlob = async (url: string) => {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url} alınamadı (${res.status})`);
    return res.blob();
  };

  /** Meme görselini yerel kopyaya çevirir (önce kalıcı depoya bakar, yoksa indirip saklar) */
  const ensureMeme = async (path: string) => {
    if (memes.current.has(path)) return;
    let blob = await getAsset(path);
    if (!blob) {
      blob = await fetchBlob(path);
      await putAsset(path, blob);
    }
    if (!memes.current.has(path)) memes.current.set(path, URL.createObjectURL(blob));
  };

  const markDone = (id: number) => {
    finished.current.add(id);
    setDone(prev => new Set(prev).add(id));
  };

  const work = async () => {
    if (working.current) return;
    working.current = true;
    try {
      while (jobs.current.length > 0 && phaseRef.current === "idle") {
        const id = jobs.current.shift()!;
        const filter = assigned.current.get(id);
        const s = session.current;
        if (!filter || !s || finished.current.has(id)) continue; // bu arada silindi ya da zaten hazır
        const gone = () => assigned.current.get(id) !== filter || session.current !== s;
        try {
          // 1) Orijinal: kalıcı depoda yoksa sunucudan indir ve sakla
          const rec = await getPhoto(s, id);
          const orig = rec?.orig ?? (await fetchBlob(`/photos/${id}`));
          if (gone()) continue;
          if (!rec?.orig) await putPhoto({ session: s, id, filterId: filter.id, orig });
          if (!origs.current.has(id)) origs.current.set(id, URL.createObjectURL(orig));

          // 2) Filtrenin meme'i (jenerikte görünür)
          await ensureMeme(filter.meme);

          // 3) Filtrelenmiş hal: depoda varsa oradan, yoksa üret ve sakla
          let filtered = rec?.filtered;
          let failed = !!rec?.failed;
          if (!filtered && !failed) {
            const det = await ready(); // model/kit yoksa hata → tekrar denenir
            if (gone()) continue;
            try {
              filtered = await applyFilter(orig, filter, det);
            } catch (e) {
              console.error(`#${id} için filtre uygulanamadı, gösteride filtresiz görünecek`, e);
              failed = true; // bağlantıyla ilgisi yok: tekrar denenmez
            }
            if (gone()) continue;
            await putPhoto({ session: s, id, filterId: filter.id, orig, filtered, failed });
          }
          if (gone()) {
            void deletePhoto(s, id); // işlenirken silindi: kaydı da kalmasın
            continue;
          }
          if (filtered && !results.current.has(id)) results.current.set(id, URL.createObjectURL(filtered));
          markDone(id);
          await sleep(30); // iki iş arasında ekrana nefes aldır
        } catch (e) {
          // Bağlantı ya da model sorunu: sona at, biraz bekle, yeniden dene (fotoğraf silinmediyse)
          console.warn(`#${id} hazırlanamadı, ${RETRY_MS / 1000} sn sonra yeniden denenecek`, e);
          if (!gone()) jobs.current.push(id);
          await sleep(RETRY_MS);
        }
      }
    } finally {
      working.current = false;
    }
  };

  /** Fotoğraf geldi: filtresi hemen atanır (sayfa yenilendiyse depodaki atama kullanılır) ve hazırlanma sırasına girer */
  const enqueueFilter = async (id: number) => {
    if (tracked.current.has(id)) return;
    tracked.current.add(id);
    await storeReady.current;
    const s = session.current;
    if (!s) return;
    const rec = await getPhoto(s, id);
    if (!tracked.current.has(id) || session.current !== s) return; // bu arada silindi
    const filter = (rec && FILTERS.find(f => f.id === rec.filterId)) || pickFilter();
    assigned.current.set(id, filter);
    if (!rec) await putPhoto({ session: s, id, filterId: filter.id });
    jobs.current.push(id);
    void work();
  };

  const forgetFilter = (id: number) => {
    tracked.current.delete(id);
    assigned.current.delete(id);
    finished.current.delete(id);
    jobs.current = jobs.current.filter(x => x !== id);
    for (const m of [origs.current, results.current]) {
      const url = m.get(id);
      if (url) URL.revokeObjectURL(url);
      m.delete(id);
    }
    if (session.current) void deletePhoto(session.current, id);
  };

  const addPhoto = (id: number) => {
    if (seen.current.has(id)) return;
    seen.current.add(id);
    void enqueueFilter(id);
    ensure(id, true);
    setIds(prev => (prev.includes(id) ? prev : [...prev, id]));
    setQueue(q => (q.includes(id) ? q : [...q, id]));
  };

  // Klasörden silinen fotoğrafları ekrandan ve simülasyondan kaldır
  const removePhotos = (gone: number[]) => {
    if (gone.length === 0) return;
    for (const id of gone) {
      bubbles.current.delete(id);
      hidden.current.delete(id);
      seen.current.delete(id);
      forgetFilter(id);
    }
    setDone(prev => new Set([...prev].filter(id => !gone.includes(id))));
    setIds(prev => prev.filter(id => !gone.includes(id)));
    setQueue(q => q.filter(id => !gone.includes(id)));
    setFeatured(f => (f !== null && gone.includes(f) ? null : f));
  };

  const loaded = useRef(false); // ilk fotoğraf listesi geldi mi (sonrakiler yeniden bağlanmadır)
  const { send, connected, quality } = useSocket("showroom", m => {
    // Oturum değiştiyse (bağlantı yokken tüm fotoğraflar silinip numaralar 1'den başladıysa) eski fotoğrafların hepsi gider
    if ((m.type === "photos" || m.type === "photo") && setSession(m.session)) removePhotos([...seen.current]);
    if (m.type === "photos") {
      if (!loaded.current) {
        // İlk bağlantı: var olan fotoğraflar sahnesiz, direkt alanda
        loaded.current = true;
        m.ids.forEach(id => {
          seen.current.add(id);
          void enqueueFilter(id);
          ensure(id, false);
        });
        setIds(m.ids);
      } else {
        // Yeniden bağlanma (bağlantı koptu ya da sunucu yeniden başladı): aradaki değişiklikleri sayfa yenilenmeden uygula.
        // Bu sürede silinenler kalkar, gelenler normal yeni fotoğraf gibi sahneye çıkar.
        removePhotos([...seen.current].filter(id => !m.ids.includes(id)));
        m.ids.forEach(addPhoto);
      }
    } else if (m.type === "photo") addPhoto(m.id);
    else if (m.type === "removed") removePhotos(m.ids);
    else if (m.type === "presence") setPresence(m.presence);
    else if (m.type === "info") setJoin(m.join);
  });

  // Ortadaki "Başlat" butonu ekranda en az 1 fotoğraf varken hep görünür (basınca gösteri başlar).
  // Fotoğraf sayısı SCATTER_AT'e (30) ulaştığı an (son sahne bitince) her şey bir kez dağılır.
  const scattered = useRef(false);
  useEffect(() => {
    if (shown < SCATTER_AT) scattered.current = false; // sayı 30'un altına inerse, tekrar 30'a gelince yine dağılır
    if (scattered.current || shown < SCATTER_AT || featured !== null || queue.length > 0 || phase !== "idle") return;
    scattered.current = true;
    scatter(
      [...bubbles.current.values()].filter(b => !hidden.current.has(b.id)),
      innerWidth,
      innerHeight,
    );
  }, [shown, featured, queue, phase]);

  // ── Gösteri: ortadaki butona basınca ──
  // yavaşça dur + beyazlaş → yıldız ol → aşağı düş → "You are the star." → "But not today." → jenerik
  const [cast, setCast] = useState<CastMember[]>([]);

  const startShow = () => {
    if (phase !== "idle" || shown < MIN_SHOW) return;
    // Ekrandaki herkes, sırayla; filtreleri ve filtrelenmiş görselleri fotoğraf geldiğinde hazırlandı.
    // Burada ağır bir iş yok: hazır olmayanlar (çubukta turuncu) gösteride filtresiz görünür.
    const members = ids
      .filter(id => !hidden.current.has(id) && bubbles.current.has(id))
      .sort((a, b) => a - b)
      .map(id => {
        const filter = assigned.current.get(id) ?? pickFilter();
        return {
          id,
          filter,
          url: results.current.get(id),
          orig: origs.current.get(id),
          meme: memes.current.get(filter.meme),
        };
      });
    setCast(members);
    phaseRef.current = "settle"; // bekleyen filtre işleri hemen dursun (o an işlenen tek fotoğraf biter)
    setPhase("settle");
    setFrozen(true);
  };

  // Aşamalar arası süreler (ms). "credits" jenerik bitince ilerler, "end" (son ekran) "Başa dön" butonuyla; diğerleri bu süreler sonunda.
  useEffect(() => {
    const next: Partial<Record<Phase, [Phase, number]>> = {
      settle: ["stars", 2600], // yavaşça dur, beyazlaş
      stars: ["fall", 1800], // yıldıza dönüş
      fall: ["star", 1900], // aşağı düşüş, kamera iner
      star: ["today", 4200], // "You are the star." ... biraz bekle
      today: ["credits", 3400], // "But not today."
      outro: ["idle", 1000], // kararıp showroom'a dönüş
    };
    const n = next[phase];
    if (!n) return;
    const t = setTimeout(() => setPhase(n[0]), n[1]);
    return () => clearTimeout(t);
  }, [phase]);

  // Gösteri bitince: fotoğraflar yeniden hareketlenir, bekleyen filtre işleri kaldığı yerden devam eder.
  // (Filtrelenmiş görseller atılmaz: fotoğraf silinene kadar sonraki gösterilerde de kullanılır.)
  useEffect(() => {
    phaseRef.current = phase;
    if (phase !== "idle") return;
    setFrozen(false);
    setCast([]);
    void work();
  }, [phase]);

  // Esc: onay penceresini kapat ya da gösteriyi bitir
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setConfirmStep(0); // açık onay penceresini kapat
      setConfirmDelete(false);
      setMenuOpen(false);
      setQrBig(false);
      setPhase(p => (p === "idle" || p === "outro" ? p : "outro"));
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    // SVG: büyüyünce de keskin kalır
    if (join)
      QRCode.toString(join, { type: "svg", margin: 0, errorCorrectionLevel: "M", color: { dark: "#0b0b0f", light: "#ffffff" } }).then(svg =>
        setQr(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`),
      );
  }, [join]);

  // QR kartı ekranın ortasında açılır: uzaktan taranacak kadar ama ekranı kaplamayacak kadar büyük.
  useEffect(() => {
    const fit = () => {
      const el = qrCard.current;
      if (!el) return;
      // Kartın temel (k = 1) boyu: çizilen boy / şu anki k (offsetWidth/Height "scale"den etkilenmez)
      const now = parseFloat(getComputedStyle(el).getPropertyValue("--k")) || 1;
      const w = el.offsetWidth / now;
      const h = el.offsetHeight / now;
      const k = Math.min((innerHeight * QR_BIG_H) / h, (innerWidth * QR_BIG_W) / w);
      setQrScale(Math.max(1, k));
    };
    fit();
    addEventListener("resize", fit);
    return () => removeEventListener("resize", fit);
  }, [qr]);

  // Gösteri başlayınca menü kapanır
  useEffect(() => {
    if (phase !== "idle") setMenuOpen(false);
  }, [phase]);

  // Sahne sırası: bir anda tek fotoğraf çıkar, sıra uzunsa daha kısa kalır
  useEffect(() => {
    if (featured === null && queue.length > 0 && phase === "idle") setFeatured(queue[0]!); // gösteri sırasında bekler
  }, [featured, queue, phase]);

  useEffect(() => {
    if (featured === null) return;
    const hold = queueLen.current > 1 ? 900 : 1700; // sahnede kalma süresi (ms); sıra varsa daha kısa
    const t = setTimeout(() => {
      // Sahneden ekranın ortasından fırlar, yerçekimi onu yörüngeye oturtur
      const b = bubbles.current.get(featured);
      if (b) launch(b, innerWidth, innerHeight);
      hidden.current.delete(featured);
      setQueue(q => q.filter(x => x !== featured));
      setFeatured(null);
    }, hold);
    return () => clearTimeout(t);
  }, [featured]);

  // Her karede yerçekimi simülasyonunu ilerletip fotoğrafları yerine koyar
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = (now - last) / 1000;
      last = now;
      const all = [...bubbles.current.values()];
      step(
        all.filter(b => !hidden.current.has(b.id)),
        dt,
        innerWidth,
        innerHeight,
      );
      for (const b of all) {
        if (!b.el) continue;
        if (hidden.current.has(b.id)) {
          b.el.style.visibility = "hidden";
          continue;
        }
        b.el.style.visibility = "visible";
        b.el.style.transform = `translate3d(${b.x - D / 2}px, ${b.y - D / 2}px, 0) scale(${(b.r * 2) / D})`;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <div
      className={[
        "show",
        phase !== "idle" && "in-show",
        atLeast(phase, "settle") && "whiten",
        atLeast(phase, "stars") && "starry",
        atLeast(phase, "fall") && "falling",
      ]
        .filter(Boolean)
        .join(" ")}
    >
      {shown > 0 && phase === "idle" && (
        // En az MIN_SHOW (15) fotoğraf olunca basılabilir; o zamana kadar kaç fotoğraf kaldığını gösterir
        <button className="scatter" type="button" disabled={shown < MIN_SHOW} onClick={() => setConfirmStep(1)}>
          {shown < MIN_SHOW ? (
            <span className="scatter-need">
              {shown} / {MIN_SHOW}
            </span>
          ) : (
            "Başlat"
          )}
        </button>
      )}
      {confirmStep > 0 && phase === "idle" && (
        <Confirm
          {...CONFIRM_STEPS[confirmStep - 1]!}
          onCancel={() => setConfirmStep(0)}
          onOk={() => {
            if (confirmStep < CONFIRM_STEPS.length) return setConfirmStep(confirmStep + 1);
            setConfirmStep(0);
            startShow();
          }}
        />
      )}
      <div className="bubbles">
        {ids.map(id => (
          <div
            key={id}
            className="bubble"
            ref={el => {
              const b = bubbles.current.get(id);
              if (b) b.el = el;
            }}
          >
            <img src={`/photos/${id}`} alt="" style={{ animationDelay: `${-((id * 0.9) % 4)}s` }} />
          </div>
        ))}
      </div>

      {shown === 0 && queue.length === 0 && phase === "idle" && <div className="waiting">Fotoğraf bekleniyor</div>}

      {/* Sol üst: QR ikonu (menü tuşu gibi). Basınca QR kartı ortada açılır. */}
      <button
        type="button"
        className={`qr-btn ${qrBig ? "open" : ""}`}
        onClick={() => setQrBig(o => !o)}
        disabled={!qr}
        aria-label="QR kodu göster"
        aria-expanded={qrBig}
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
          <path d="M6 6h1v1H6zM17 6h1v1h-1zM6 17h1v1H6z" fill="currentColor" stroke="currentColor" strokeWidth="1.5" />
          <path d="M14 14h3v3h-3zM18 18h3v3h-3zM18 14h3M14 18v3" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
      </button>

      {/* QR kartı: her zaman tam boyutunda çizilir (net kalsın), kapalıyken görünmez. Karta ya da dışına basınca kapanır. */}
      {qr && <div className={`qr-backdrop ${qrBig ? "on" : ""}`} onClick={() => setQrBig(false)} />}
      {qr && (
        <button
          ref={qrCard}
          type="button"
          className={`qr-card ${qrBig ? "open" : ""}`}
          style={{ "--k": qrScale } as CSSProperties}
          onClick={() => setQrBig(false)}
          aria-label="QR kodu kapat"
          aria-hidden={!qrBig}
          tabIndex={qrBig ? 0 : -1}
        >
          <span className="qr-tile">
            <img src={qr} alt="Katılmak için QR kod" />
          </span>
          <span className="qr-label">
            <span className="qr-dot" />
            Tara, katıl
          </span>
        </button>
      )}

      <button
        type="button"
        className={`menu-btn ${menuOpen ? "open" : ""}`}
        onClick={() => setMenuOpen(o => !o)}
        aria-label="Menü"
        aria-expanded={menuOpen}
      >
        <span />
        <span />
        <span />
      </button>

      {menuOpen && (
        <>
          <div className="menu-backdrop" onClick={() => setMenuOpen(false)} />
          <div className="menu-panel" role="dialog" aria-label="Yönetim">
            <div className={`conn ${connected ? "on" : ""}`}>{connected ? "Bağlı" : "Bağlanıyor…"}</div>

            <h2>Katılma linki</h2>
            <div className="row link">
              <span>{join ? join.replace(/^https?:\/\//, "") : "…"}</span>
            </div>

            <h2>Canlı durum</h2>
            <div className="row">
              <span>Kamera (telefon)</span>
              <b>{presence.camera}</b>
            </div>
            <div className="row">
              <span>Showroom ekranı</span>
              <b>{presence.showroom}</b>
            </div>
            <div className="row">
              <span>Çekilen fotoğraf</span>
              <b>
                {ids.length} / {MAX_PHOTOS}
              </b>
            </div>

            <h2>Fotoğraflar</h2>
            <button
              className="row danger"
              type="button"
              disabled={!connected || ids.length === 0}
              onClick={() => setConfirmDelete(true)}
            >
              Tüm fotoğrafları sil
            </button>
          </div>
        </>
      )}

      {confirmDelete && (
        <Confirm
          title="Tüm fotoğraflar silinsin mi?"
          message="Çekilen bütün fotoğraflar kalıcı olarak silinecek. Bu geri alınamaz."
          ok="Sil"
          onCancel={() => setConfirmDelete(false)}
          onOk={() => {
            setConfirmDelete(false);
            setMenuOpen(false);
            send({ type: "deleteAll" });
          }}
        />
      )}

      {/* Filtre işleme çubuğu: her fotoğraf bir parça. Turuncu = hazırlanıyor, beyaz = hazır */}
      {/* Bağlantı kopuk ya da çok kötüyse çubuğun tamamı mor yanıp söner (fotoğraf yokken de görünür) */}
      {(ids.length > 0 || quality !== "good") && (
        <div
          className={`work-bar ${quality !== "good" ? "net-bad" : ""}`}
          aria-label={quality !== "good" ? "İnternet bağlantısı kopuk ya da kötü" : `Filtre: ${done.size} / ${ids.length} hazır`}
        >
          {ids.length === 0 ? (
            <i />
          ) : (
            [...ids].sort((a, b) => a - b).map(id => <i key={id} className={done.has(id) ? "ok" : ""} />)
          )}
        </div>
      )}

      {featured !== null && <Stage key={featured} id={featured} waiting={queue.length - 1} />}

      {atLeast(phase, "fall") && <Cinema phase={phase} cast={cast} onCreditsDone={() => setPhase("end")} onRestart={() => setPhase("outro")} />}
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<Showroom />);
