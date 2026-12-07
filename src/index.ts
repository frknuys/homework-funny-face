import { serve, type Server } from "bun";
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, unlinkSync, watch, writeFileSync } from "node:fs";
import camera from "./camera.html";
import showroom from "./showroom.html";
import { DEVICE_HEADER, MAX_PHOTOS, PHOTO_COOLDOWN_MS, ROLES, UPLOAD_HEADER, type ClientMsg, type Presence, type Role, type ServerMsg } from "./shared";

type WsData = { role: Role; origin: string };

const WASM_DIR = new URL("../node_modules/@mediapipe/tasks-vision/wasm/", import.meta.url);
const PORT = Number(process.env.PORT ?? 3000);
const IS_DEV = process.env.NODE_ENV !== "production";
// Telefonlar tünel üzerinden bağlanır (kamera için HTTPS şart; HTTPS'i tünel sağlar).
// PUBLIC_URL verilirse QR koddaki adres odur; verilmezse showroom'un açıldığı adres kullanılır.
const PUBLIC_URL = process.env.PUBLIC_URL?.replace(/\/+$/, "");

// Gelen fotoğraflar sunucuda bu klasörde N.jpg olarak tutulur (çekildiği gibi, filtresiz).
// Filtre sadece gösterinin jeneriğinde uygulanır, kaydedilen fotoğrafa dokunulmaz.
const PHOTO_DIR = `${import.meta.dir}/../photos`;
const RAW_DIR = `${PHOTO_DIR}/raw`; // eski sürümden kalan ham kopyaların arşivi (sayılmaz)
mkdirSync(RAW_DIR, { recursive: true });

// Eski sürümden kalan N.raw.jpg dosyaları: hazır hali varsa arşive taşı, yoksa fotoğrafın kendisi yap
for (const f of readdirSync(PHOTO_DIR)) {
  const m = /^(\d+)\.raw\.jpg$/.exec(f);
  if (!m) continue;
  const target = existsSync(`${PHOTO_DIR}/${m[1]}.jpg`) ? `${RAW_DIR}/${m[1]}.jpg` : `${PHOTO_DIR}/${m[1]}.jpg`;
  renameSync(`${PHOTO_DIR}/${f}`, target);
}

function scanPhotos() {
  const ids = readdirSync(PHOTO_DIR)
    .map(f => /^(\d+)\.jpg$/.exec(f)?.[1])
    .filter((n): n is string => !!n)
    .map(Number)
    .sort((a, b) => a - b);
  return { ids, pending: [] as number[], all: ids, total: ids.length };
}
// Oturum ve sıradaki numara diskte tutulur (photos/state.json): sunucu yeniden başlasa da numaralar geri gitmez.
// Showroom fotoğrafların filtreli hallerini "oturum:numara" ile saklar. Numaralar 1'den yeniden başlayınca
// (tüm fotoğraflar silinince) oturum da değişir; böylece eski fotoğrafın kaydı yeni bir fotoğrafa karışmaz.
const STATE_FILE = `${PHOTO_DIR}/state.json`;
const newSession = () => crypto.randomUUID();
let { session, nextId } = (() => {
  let saved: { session?: string; nextId?: number } = {};
  try {
    saved = JSON.parse(readFileSync(STATE_FILE, "utf8"));
  } catch {}
  const { all } = scanPhotos();
  if (all.length === 0) return { session: newSession(), nextId: 1 }; // boş klasör: yeni oturum
  return { session: saved.session ?? newSession(), nextId: Math.max(saved.nextId ?? 1, Math.max(...all) + 1) };
})();
const saveState = () => writeFileSync(STATE_FILE, JSON.stringify({ session, nextId }));
saveState();
/** Yeni oturum: numaralar 1'den başlar */
function resetSession() {
  session = newSession();
  nextId = 1;
  saveState();
}

// Spam önlemi: her telefon (cihaz kimliği) son gönderiminden PHOTO_COOLDOWN_MS sonra yeniden gönderebilir.
// IP'ye göre değil cihaza göre tutulur: aynı Wi-Fi'daki telefonlar dışarıya aynı IP ile çıkar.
const lastUpload = new Map<string, number>();
function cooldownLeft(device: string, now: number) {
  for (const [d, t] of lastUpload) if (now - t >= PHOTO_COOLDOWN_MS) lastUpload.delete(d); // süresi dolanları temizle
  const t = lastUpload.get(device);
  return t === undefined ? 0 : PHOTO_COOLDOWN_MS - (now - t);
}

// Aynı fotoğraf (aynı yükleme kimliği) tekrar gelirse yeniden kaydedilmez: telefon, cevabı alamadığı için
// (bağlantı tam o an koptu) aynı fotoğrafı yeniden gönderebilir.
const uploads = new Map<string, number>(); // yükleme kimliği → fotoğraf numarası
function rememberUpload(uploadId: string, id: number) {
  uploads.set(uploadId, id);
  if (uploads.size > 1000) uploads.delete(uploads.keys().next().value!); // en eskisini unut
}

const gzipCache = new Map<string, Uint8Array<ArrayBuffer>>();

// Sayfanın dışarıdan açıldığı adres (tünel varsa tünelin adresi)
function publicOrigin(req: Request) {
  const url = new URL(req.url);
  const proto = req.headers.get("x-forwarded-proto") ?? url.protocol.replace(":", "");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? url.host;
  return `${proto}://${host}`;
}

let server: Server<WsData> | undefined;

// Bağlı tüm socket'ler
const sockets = new Set<Bun.ServerWebSocket<WsData>>();

function broadcast(msg: ServerMsg) {
  const data = JSON.stringify(msg);
  server?.publish("all", data);
}

// Klasörü izle: sunucu açıkken klasöre elle fotoğraf eklenir ya da silinirse herkesin sayısı ve ekranı anında güncellensin
let known = new Set(scanPhotos().all);
let watchTimer: ReturnType<typeof setTimeout> | undefined;
const g = globalThis as { __photoWatcher?: { close(): void } };
g.__photoWatcher?.close(); // bun --hot yeniden yüklerken eski izleyici birikmesin
g.__photoWatcher = watch(PHOTO_DIR, () => {
  clearTimeout(watchTimer);
  watchTimer = setTimeout(() => {
    const now = new Set(scanPhotos().all);
    const removed = [...known].filter(id => !now.has(id));
    const added = [...now].filter(id => !known.has(id));
    known = now;
    if (removed.length) broadcast({ type: "removed", ids: removed });
    for (const id of added) {
      nextId = Math.max(nextId, id + 1);
      saveState();
      broadcast({ type: "photo", id, session });
    }
  }, 200);
});

function presence(): Presence {
  const p: Presence = { camera: 0, showroom: 0 };
  for (const ws of sockets) p[ws.data.role]++;
  return p;
}

const config = {
  routes: {
    "/": new Response(null, { status: 302, headers: { Location: "/showroom" } }),
    "/camera": camera,
    "/showroom": showroom,

    // Meme görselleri (src/memes/): jenerikte filtrenin meme'i olarak gösterilir
    "/memes/:file": (req: Bun.BunRequest<"/memes/:file">) => {
      const name = req.params.file;
      if (!/^[\w-]+(\.[\w-]+)*\.(jpe?g|png|webp|gif|svg)$/i.test(name)) return new Response("Not found", { status: 404 });
      return new Response(Bun.file(`${import.meta.dir}/memes/${name}`), { headers: { "Cache-Control": "no-cache" } });
    },

    // Efekt kiti görselleri (src/kit/): gözlük, peruk, eller, arka planlar…
    "/kit/:file": (req: Bun.BunRequest<"/kit/:file">) => {
      const name = req.params.file;
      if (!/^[\w-]+\.png$/i.test(name)) return new Response("Not found", { status: 404 });
      const f = Bun.file(`${import.meta.dir}/kit/${name}`);
      return new Response(f, { headers: { "Content-Type": "image/png", "Cache-Control": "public, max-age=3600" } });
    },

    // MediaPipe wasm dosyaları
    // gzip ile gönderilir (14 MB → 4 MB), bir kez sıkıştırılıp bellekte tutulur
    "/wasm/:file": async (req: Bun.BunRequest<"/wasm/:file">) => {
      const name = req.params.file;
      if (!/^vision_wasm\w*\.(js|wasm)$/.test(name)) return new Response("Not found", { status: 404 });
      const type = name.endsWith(".wasm") ? "application/wasm" : "text/javascript";
      const headers = { "Content-Type": type, "Cache-Control": "public, max-age=86400" };
      if (!req.headers.get("accept-encoding")?.includes("gzip")) {
        return new Response(Bun.file(new URL(name, WASM_DIR)), { headers });
      }
      let gz = gzipCache.get(name);
      if (!gz) {
        gz = Bun.gzipSync(await Bun.file(new URL(name, WASM_DIR)).arrayBuffer());
        gzipCache.set(name, gz);
      }
      return new Response(gz, { headers: { ...headers, "Content-Encoding": "gzip" } });
    },

    // Telefondan gelen fotoğraf (filtresiz kaydedilir)
    "/api/photo": {
      async POST(req: Request) {
        const device = req.headers.get(DEVICE_HEADER)?.slice(0, 64);
        const uploadId = req.headers.get(UPLOAD_HEADER)?.slice(0, 64);
        if (!device || !uploadId) return new Response("Missing device or upload id", { status: 400 });
        const already = uploads.get(uploadId);
        if (already !== undefined) return Response.json({ id: already }); // daha önce kaydedildi
        const now = Date.now();
        const wait = cooldownLeft(device, now);
        if (wait > 0) return Response.json({ error: "cooldown", wait }, { status: 429 });
        if (scanPhotos().total >= MAX_PHOTOS) return Response.json({ error: "full" }, { status: 409 });
        const data = await req.arrayBuffer();
        if (data.byteLength === 0 || data.byteLength > 5_000_000) return new Response("Bad photo", { status: 400 });
        if (scanPhotos().total === 0 && nextId !== 1) resetSession(); // klasör boşaltıldıysa numaralar yeniden 1'den başlar
        lastUpload.set(device, now);
        const id = nextId++;
        saveState();
        known.add(id); // klasör izleyicisi bunu "elle eklendi" sanıp ikinci kez duyurmasın
        await Bun.write(`${PHOTO_DIR}/${id}.jpg`, data);
        rememberUpload(uploadId, id);
        broadcast({ type: "photo", id, session }); // showroom anında sıraya ekler
        return Response.json({ id });
      },
    },

    // Fotoğraf
    "/photos/:id": (req: Bun.BunRequest<"/photos/:id">) => {
      if (!/^\d+$/.test(req.params.id)) return new Response("Not found", { status: 404 });
      const f = Bun.file(`${PHOTO_DIR}/${req.params.id}.jpg`);
      return new Response(f, { headers: { "Content-Type": "image/jpeg", "Cache-Control": "no-cache" } });
    },
  },

  // Canlı bağlantı: /ws?role=camera|showroom
  fetch(req: Request, server: Server<WsData>) {
    const url = new URL(req.url);
    const role = url.searchParams.get("role") as Role;
    if (url.pathname === "/ws" && ROLES.includes(role) && server.upgrade(req, { data: { role, origin: publicOrigin(req) } })) return;
    return new Response("Not found", { status: 404 });
  },
  websocket: {
    open(ws: Bun.ServerWebSocket<WsData>) {
      ws.subscribe("all");
      sockets.add(ws);
      const { ids, pending } = scanPhotos();
      ws.send(JSON.stringify({ type: "photos", ids, pending, session } satisfies ServerMsg));
      // QR koddaki adres de socket'ten gelir: sunucu yeniden başlayıp adres değişse bile sayfa yenilenmeden güncellenir
      ws.send(JSON.stringify({ type: "info", join: `${PUBLIC_URL ?? ws.data.origin}/camera` } satisfies ServerMsg));
      broadcast({ type: "presence", presence: presence() });
    },
    close(ws: Bun.ServerWebSocket<WsData>) {
      sockets.delete(ws);
      broadcast({ type: "presence", presence: presence() });
    },
    message(ws: Bun.ServerWebSocket<WsData>, raw: string | Buffer) {
      // Bağlantı ölçümü: sayfa "ping" gönderir, cevap süresinden bağlantının iyi/kötü olduğunu anlar.
      // Aynı zamanda bağlantıyı canlı tutar (Cloudflare boşta kalan bağlantıları ~100 sn'de kapatır).
      if (raw === "ping") return void ws.send("pong");
      // Sadece showroom (sağ üstteki menü) fotoğraf silebilir
      if (ws.data.role !== "showroom" || typeof raw !== "string") return;
      let m: ClientMsg;
      try {
        m = JSON.parse(raw);
      } catch {
        return;
      }
      if (m.type === "deleteAll") {
        // Tüm fotoğrafları sil (arşivdeki ham kopyalar dahil). Klasör izleyicisi silinenleri herkese bildirir.
        for (const dir of [PHOTO_DIR, RAW_DIR]) {
          if (!existsSync(dir)) continue;
          for (const f of readdirSync(dir)) if (/^\d+(\.raw)?\.jpg$/.test(f)) unlinkSync(`${dir}/${f}`);
        }
        resetSession();
        uploads.clear();
        console.log("🗑  Showroom menüsünden tüm fotoğraflar silindi");
      }
    },
  },
};

server = serve({ ...config, port: PORT, development: IS_DEV && { hmr: true, console: true } });

console.log(`💾 Fotoğraflar: ${PHOTO_DIR}`);
console.log(`🖼  Showroom:    http://localhost:${PORT}/showroom`);
console.log(
  PUBLIC_URL
    ? `📱 Kamera:      ${PUBLIC_URL}/camera`
    : `📱 Kamera:      <tünel adresi>/camera  (QR kodda doğru adres için .env'e PUBLIC_URL=<tünel adresi> yaz)`,
);
