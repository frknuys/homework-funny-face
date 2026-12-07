// Funny Face efekt motoru (effects.py'nin tarayıcı sürümü).
// Bölgesel çarpıtmalar TERS EŞLEME ile yapılır: çıktıdaki her piksel için kaynakta nereden örnekleneceği
// hesaplanır (delik kalmaz). Ağırlık w(u) = (1-u²)² sınırda 0'a düştüğü için dikiş izi oluşmaz.

import { drawProps } from "./props";

export type Pt = [number, number];

/** Yüzün 5 anahtar noktası (piksel). eyeA = görüntünün SOLUNDAKİ göz. */
export type FaceP = { eyeA: Pt; eyeB: Pt; nose: Pt; mouth: Pt; chin: Pt; mouthW: number | null };

export type Cfg = Partial<{
  eyes: number;
  nose: number;
  mouth: number;
  cheeks: number; // -1..1
  forehead: number;
  chin: number;
  bobble: number;
  joker: number;
  wave: number;
  potato: number; // 0..1
  swirl: number; // -1..1
  swirlTarget: "nose" | "mouth" | "eyes" | "face";
  mirror: "off" | "left" | "right";
  cyclops: boolean;
  swap: boolean;
  clownNose: boolean;
  mustache: boolean;
  thirdEye: number;
  googly: number;
  style: "none" | "cartoon" | "sepia";
  captionTop: string;
  captionBottom: string;
  props: string[]; // yüze çizilen meme süsleri (props.ts)
}>;

// Animasyonda nabız gibi atan (efekt gücü çarpanı uygulanan) ayarlar
const ANIMATED = ["eyes", "nose", "mouth", "cheeks", "forehead", "chin", "bobble", "joker", "wave", "potato", "swirl"];

export const PRESETS: Record<string, { label: string; cfg: Cfg }> = {
  alien: { label: "👽 Alien", cfg: { eyes: 0.85, forehead: 0.8, mouth: -0.6, chin: 0.5, nose: -0.4 } },
  bobble: { label: "🧸 Bobblehead", cfg: { bobble: 0.9, eyes: 0.5, mouth: -0.4, nose: 0.2 } },
  cyclops: { label: "👁️ Cyclops", cfg: { cyclops: true, mouth: 0.25, chin: 0.3 } },
  fish: { label: "🐟 Fish Mouth", cfg: { cheeks: -1.0, mouth: -0.9, eyes: 0.7, chin: 0.3 } },
  hamster: { label: "🐹 Hamster", cfg: { cheeks: 0.95, eyes: 0.55, mouth: -0.35, nose: -0.3 } },
  clown: { label: "🤡 Clown", cfg: { clownNose: true, joker: 0.8, eyes: 0.35, googly: 0.6, style: "cartoon" } },
  hypnosis: { label: "🌀 Hypnosis", cfg: { swirl: 0.9, swirlTarget: "eyes", googly: 0.7, eyes: 0.3 } },
  jelly: { label: "🫠 Jelly", cfg: { wave: 0.9, potato: 0.35, googly: 0.5 } },
  potato: { label: "🥔 Potato", cfg: { potato: 0.9, nose: 0.7, eyes: -0.3, mouth: 0.3 } },
  nightmare: { label: "😱 Nightmare", cfg: { mirror: "left", thirdEye: 0.6, eyes: 0.6, mouth: 0.3 } },
  mustache: {
    label: "🥸 Mustache Guy",
    cfg: { mustache: true, nose: 0.6, eyes: 0.45, forehead: 0.4, captionTop: "Citizen", captionBottom: "No problem" },
  },
  swap: { label: "🔄 Eyes↔Mouth", cfg: { swap: true } },
};

// ─── yardımcılar ───

const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const wt = (u2: number) => {
  const t = clamp(1 - u2, 0, 1);
  return t * t;
};

function geom(f: FaceP) {
  const d = Math.max(dist(f.eyeA, f.eyeB), 8);
  const mid: Pt = [(f.eyeA[0] + f.eyeB[0]) / 2, (f.eyeA[1] + f.eyeB[1]) / 2];
  const mw = f.mouthW || 0.62 * d;
  const forehead: Pt = [mid[0] + (mid[0] - f.chin[0]) * 0.4, mid[1] + (mid[1] - f.chin[1]) * 0.4];
  const center: Pt = [mid[0] + (f.chin[0] - mid[0]) * 0.35, mid[1] + (f.chin[1] - mid[1]) * 0.35];
  return { d, mid, mw, forehead, center };
}

/** MediaPipe yüz ağındaki (478 nokta) noktalardan 5 anahtar nokta çıkarır. */
export function faceFromMesh(pts: { x: number; y: number }[], w: number, h: number): FaceP {
  const P = (i: number): Pt => [pts[i]!.x * w, pts[i]!.y * h];
  const avg = (a: number, b: number): Pt => [(P(a)[0] + P(b)[0]) / 2, (P(a)[1] + P(b)[1]) / 2];
  return { eyeA: avg(33, 133), eyeB: avg(362, 263), nose: P(1), mouth: avg(13, 14), chin: P(152), mouthW: dist(P(61), P(291)) };
}

export function scaleFace(f: FaceP, k: number): FaceP {
  const s = (p: Pt): Pt => [p[0] * k, p[1] * k];
  return { eyeA: s(f.eyeA), eyeB: s(f.eyeB), nose: s(f.nose), mouth: s(f.mouth), chin: s(f.chin), mouthW: f.mouthW ? f.mouthW * k : null };
}

function bilinear(s: ImageData, x: number, y: number, out: Uint8ClampedArray, i: number) {
  const W = s.width;
  const H = s.height;
  x = clamp(x, 0, W - 1);
  y = clamp(y, 0, H - 1);
  const x0 = x | 0;
  const y0 = y | 0;
  const x1 = Math.min(x0 + 1, W - 1);
  const y1 = Math.min(y0 + 1, H - 1);
  const fx = x - x0;
  const fy = y - y0;
  const d = s.data;
  const a = (y0 * W + x0) * 4;
  const b = (y0 * W + x1) * 4;
  const c = (y1 * W + x0) * 4;
  const e = (y1 * W + x1) * 4;
  for (let k = 0; k < 3; k++) {
    out[i + k] = (d[a + k]! * (1 - fx) + d[b + k]! * fx) * (1 - fy) + (d[c + k]! * (1 - fx) + d[e + k]! * fx) * fy;
  }
  out[i + 3] = 255;
}

type Warp = (dx: number, dy: number, o: number[]) => void;

/** ROI üzerinde ters eşleme: fn(merkeze göre ofset) → kaynak ofseti. */
function localWarp(ctx: CanvasRenderingContext2D, cx: number, cy: number, rx: number, ry: number, fn: Warp) {
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  const x0 = Math.max(Math.floor(cx - rx), 0);
  const x1 = Math.min(Math.floor(cx + rx) + 2, W);
  const y0 = Math.max(Math.floor(cy - ry), 0);
  const y1 = Math.min(Math.floor(cy + ry) + 2, H);
  if (x1 - x0 < 2 || y1 - y0 < 2) return;
  const src = ctx.getImageData(0, 0, W, H);
  const out = ctx.createImageData(x1 - x0, y1 - y0);
  const o = [0, 0];
  let i = 0;
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++, i += 4) {
      fn(x - cx, y - cy, o);
      bilinear(src, cx + o[0]!, cy + o[1]!, out.data, i);
    }
  }
  ctx.putImageData(out, x0, y0);
}

// k>0 şişirir, k<0 çimdikler
function bulge(ctx: CanvasRenderingContext2D, c: Pt, R: number, k: number) {
  k = clamp(k, -1, 0.95);
  if (Math.abs(k) < 1e-3) return;
  localWarp(ctx, c[0], c[1], R, R, (dx, dy, o) => {
    const f = 1 - k * wt((dx * dx + dy * dy) / (R * R));
    o[0] = dx * f;
    o[1] = dy * f;
  });
}

function swirl(ctx: CanvasRenderingContext2D, c: Pt, R: number, s: number) {
  if (Math.abs(s) < 1e-3) return;
  localWarp(ctx, c[0], c[1], R, R, (dx, dy, o) => {
    const a = s * 2.6 * wt((dx * dx + dy * dy) / (R * R));
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    o[0] = dx * ca - dy * sa;
    o[1] = dx * sa + dy * ca;
  });
}

function stretch(ctx: CanvasRenderingContext2D, c: Pt, rx: number, ry: number, ax: number, ay: number) {
  if (Math.abs(ax) < 1e-3 && Math.abs(ay) < 1e-3) return;
  localWarp(ctx, c[0], c[1], rx, ry, (dx, dy, o) => {
    const w = wt((dx / rx) ** 2 + (dy / ry) ** 2);
    o[0] = dx / (1 + ax * w);
    o[1] = dy / (1 + ay * w);
  });
}

// Ağzı yatayda gerer, köşeleri yukarı kıvırır
function joker(ctx: CanvasRenderingContext2D, f: FaceP, s: number) {
  if (s < 1e-3) return;
  const { mw } = geom(f);
  const rx = mw * 1.7;
  const ry = mw;
  localWarp(ctx, f.mouth[0], f.mouth[1], rx, ry, (dx, dy, o) => {
    const w = wt((dx / rx) ** 2 + (dy / ry) ** 2);
    const side = clamp(Math.abs(dx) / rx, 0, 1);
    o[0] = dx / (1 + 1.1 * s * w);
    o[1] = dy + s * 0.5 * mw * side * side * w;
  });
}

// Jöle / erime: yüz elipsi içinde sinüs deplasmanı
function wave(ctx: CanvasRenderingContext2D, f: FaceP, s: number, phase: number) {
  if (s < 1e-3) return;
  const { d, center } = geom(f);
  const rx = 1.25 * d;
  const ry = 1.55 * d;
  const A = s * 0.16 * d;
  const lam = 0.95 * d;
  localWarp(ctx, center[0], center[1], rx, ry, (dx, dy, o) => {
    const w = wt((dx / rx) ** 2 + (dy / ry) ** 2);
    o[0] = dx + A * w * Math.sin((2 * Math.PI * dy) / lam + phase);
    o[1] = dy + 0.7 * A * w * Math.sin((2 * Math.PI * dx) / (lam * 1.1) + 1.3 * phase);
  });
}

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Düşük frekanslı rastgele alanla yüzü "patates" gibi çarpıtır
function potato(ctx: CanvasRenderingContext2D, f: FaceP, s: number, seed: number) {
  if (s < 1e-3) return;
  const { d, center } = geom(f);
  const rx = 1.2 * d;
  const ry = 1.5 * d;
  const r = rng(seed);
  const gx = Array.from({ length: 36 }, () => r() * 2 - 1);
  const gy = Array.from({ length: 36 }, () => r() * 2 - 1);
  const A = s * 0.2 * d;
  const grid = (g: number[], u: number, v: number) => {
    u = clamp(u, 0, 5);
    v = clamp(v, 0, 5);
    const i = Math.min(4, u | 0);
    const j = Math.min(4, v | 0);
    const fu = u - i;
    const fv = v - j;
    return (g[j * 6 + i]! * (1 - fu) + g[j * 6 + i + 1]! * fu) * (1 - fv) + (g[(j + 1) * 6 + i]! * (1 - fu) + g[(j + 1) * 6 + i + 1]! * fu) * fv;
  };
  localWarp(ctx, center[0], center[1], rx, ry, (dx, dy, o) => {
    const w = wt((dx / rx) ** 2 + (dy / ry) ** 2);
    const u = ((dx + rx) / (2 * rx)) * 5;
    const v = ((dy + ry) / (2 * ry)) * 5;
    o[0] = dx + A * w * grid(gx, u, v);
    o[1] = dy + A * w * grid(gy, u, v);
  });
}

// ─── yama / blending ───

function canvasOf(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

/** c çevresindeki (rx,ry) bölgesini (2*orx, 2*ory) boyutlu ölçekli yama olarak keser. */
function grab(src: HTMLCanvasElement, c: Pt, rx: number, ry: number, orx: number, ory: number) {
  const p = canvasOf(Math.max(Math.round(2 * orx), 4), Math.max(Math.round(2 * ory), 4));
  p.getContext("2d")!.drawImage(src, c[0] - rx, c[1] - ry, 2 * rx, 2 * ry, 0, 0, p.width, p.height);
  return p;
}

/** Yamayı eliptik yumuşak maskeyle yapıştırır. */
function paste(ctx: CanvasRenderingContext2D, patch: HTMLCanvasElement, c: Pt, feather = 0.35) {
  const m = canvasOf(patch.width, patch.height);
  const mc = m.getContext("2d")!;
  mc.drawImage(patch, 0, 0);
  mc.globalCompositeOperation = "destination-in";
  mc.translate(m.width / 2, m.height / 2);
  mc.scale(m.width / 2, m.height / 2);
  const g = mc.createRadialGradient(0, 0, 0, 0, 0, 1);
  g.addColorStop(0, "#000");
  g.addColorStop(Math.max(0, 1 - feather), "#000");
  g.addColorStop(1, "rgba(0,0,0,0)");
  mc.fillStyle = g;
  mc.fillRect(-1, -1, 2, 2);
  ctx.drawImage(m, Math.round(c[0] - m.width / 2), Math.round(c[1] - m.height / 2));
}

function skinColor(ctx: CanvasRenderingContext2D, f: FaceP): [number, number, number] {
  const { d } = geom(f);
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  const acc = [0, 0, 0];
  let n = 0;
  for (const e of [f.eyeA, f.eyeB]) {
    const r = Math.max(Math.round(0.08 * d), 2);
    const x = clamp(Math.round(e[0]) - r, 0, W - 1);
    const y = clamp(Math.round(e[1] + 0.5 * d) - r, 0, H - 1);
    const w = Math.min(2 * r, W - x);
    const h = Math.min(2 * r, H - y);
    if (w < 1 || h < 1) continue;
    const px = ctx.getImageData(x, y, w, h).data;
    for (let i = 0; i < px.length; i += 4) {
      acc[0]! += px[i]!;
      acc[1]! += px[i + 1]!;
      acc[2]! += px[i + 2]!;
      n++;
    }
  }
  return n ? [acc[0]! / n, acc[1]! / n, acc[2]! / n] : [210, 170, 150];
}

/** Bölgeyi ten rengiyle doldurur (göz/ağız silme). */
function erase(ctx: CanvasRenderingContext2D, c: Pt, rx: number, ry: number, skin: [number, number, number]) {
  const col = (a: number) => `rgba(${Math.round(skin[0])},${Math.round(skin[1])},${Math.round(skin[2])},${a})`;
  ctx.save();
  ctx.translate(c[0], c[1]);
  ctx.scale(rx * 1.25, ry * 1.25);
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
  g.addColorStop(0, col(1));
  g.addColorStop(0.45, col(1));
  g.addColorStop(1, col(0));
  ctx.fillStyle = g;
  ctx.fillRect(-1, -1, 2, 2);
  ctx.restore();
}

// ─── yama efektleri ───

function mirror(ctx: CanvasRenderingContext2D, f: FaceP, side: "left" | "right") {
  const { d, mid } = geom(f);
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  const axis = (mid[0] + f.nose[0]) / 2;
  const img = ctx.getImageData(0, 0, W, H);
  const out = ctx.createImageData(W, H);
  const fw = 0.1 * d;
  const tmp = new Uint8ClampedArray(4);
  for (let x = 0; x < W; x++) {
    let t = side === "left" ? (x - axis) / fw + 0.5 : (axis - x) / fw + 0.5;
    t = clamp(t, 0, 1);
    t = t * t * (3 - 2 * t);
    for (let y = 0; y < H; y++) {
      const i = (y * W + x) * 4;
      if (t === 0) {
        out.data[i] = img.data[i]!;
        out.data[i + 1] = img.data[i + 1]!;
        out.data[i + 2] = img.data[i + 2]!;
      } else {
        bilinear(img, 2 * axis - x, y, tmp, 0);
        for (let k = 0; k < 3; k++) out.data[i + k] = img.data[i + k]! * (1 - t) + tmp[k]! * t;
      }
      out.data[i + 3] = 255;
    }
  }
  ctx.putImageData(out, 0, 0);
}

function cyclops(ctx: CanvasRenderingContext2D, f: FaceP) {
  const { d, mid } = geom(f);
  const rx = 0.4 * d;
  const ry = 0.28 * d;
  const patch = grab(ctx.canvas, f.eyeA, rx, ry, rx * 2.1, ry * 2.1);
  const skin = skinColor(ctx, f);
  for (const e of [f.eyeA, f.eyeB]) erase(ctx, e, rx * 1.15, ry * 1.5, skin);
  paste(ctx, patch, mid, 0.3);
}

function thirdEye(ctx: CanvasRenderingContext2D, f: FaceP, s: number) {
  if (s < 1e-3) return;
  const { d, mid } = geom(f);
  const rx = 0.4 * d;
  const ry = 0.28 * d;
  const sc = 0.8 + 0.7 * s;
  const patch = grab(ctx.canvas, f.eyeA, rx, ry, rx * sc, ry * sc);
  const up = [mid[0] - f.chin[0], mid[1] - f.chin[1]];
  const n = Math.hypot(up[0]!, up[1]!) || 1;
  paste(ctx, patch, [mid[0] + (up[0]! / n) * 0.72 * d, mid[1] + (up[1]! / n) * 0.72 * d], 0.3);
}

function swapEyesMouth(ctx: CanvasRenderingContext2D, f: FaceP) {
  const { d, mw } = geom(f);
  const erx = 0.4 * d;
  const ery = 0.28 * d;
  const eyes = [f.eyeA, f.eyeB].map(e => grab(ctx.canvas, e, erx, ery, erx * 0.95, ery * 0.95));
  const mrx = mw * 0.75;
  const mry = mw * 0.4;
  const mouth = grab(ctx.canvas, f.mouth, mrx, mry, 0.5 * d, (0.5 * d * mry) / mrx);
  const skin = skinColor(ctx, f);
  for (const e of [f.eyeA, f.eyeB]) erase(ctx, e, erx * 1.15, ery * 1.5, skin);
  erase(ctx, f.mouth, mrx * 1.1, mry * 1.5, skin);
  for (const e of [f.eyeA, f.eyeB]) paste(ctx, mouth, e, 0.3);
  paste(ctx, eyes[0]!, [f.mouth[0] - 0.3 * d, f.mouth[1]], 0.3);
  paste(ctx, eyes[1]!, [f.mouth[0] + 0.3 * d, f.mouth[1]], 0.3);
}

// ─── çizim overlay'leri ───

function googly(ctx: CanvasRenderingContext2D, f: FaceP, s: number, phase: number) {
  if (s < 1e-3) return;
  const { d } = geom(f);
  const R = (0.34 + 0.16 * s) * d;
  const circ = (c: Pt, r: number, fill: string) => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc(c[0], c[1], r, 0, Math.PI * 2);
    ctx.fill();
  };
  [f.eyeA, f.eyeB].forEach((e, i) => {
    circ([e[0] + 0.03 * R, e[1] + 0.05 * R], R * 1.05, "rgb(60,60,60)"); // gölge
    circ(e, R, "rgb(250,250,250)");
    ctx.strokeStyle = "rgb(20,20,20)";
    ctx.lineWidth = Math.max(R * 0.1, 2);
    ctx.beginPath();
    ctx.arc(e[0], e[1], R, 0, Math.PI * 2);
    ctx.stroke();
    const pr = R * 0.42;
    const ang = [0.9, 2.4][i]! + phase * (i === 0 ? 2 : -2);
    const off = (R - pr) * 0.82;
    const p: Pt = [e[0] + off * Math.cos(ang), e[1] + off * Math.sin(ang)];
    circ(p, pr, "rgb(15,15,15)");
    circ([p[0] - pr * 0.3, p[1] - pr * 0.3], pr * 0.28, "rgb(255,255,255)");
  });
}

function clownNose(ctx: CanvasRenderingContext2D, f: FaceP) {
  const { d } = geom(f);
  const r = 0.22 * d;
  const [cx, cy] = f.nose;
  const g = ctx.createRadialGradient(cx - 0.35 * r, cy - 0.35 * r, 0, cx, cy, r);
  g.addColorStop(0, "rgb(255,175,170)");
  g.addColorStop(0.35, "rgb(225,45,45)");
  g.addColorStop(1, "rgb(165,30,30)");
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();
}

function mustache(ctx: CanvasRenderingContext2D, f: FaceP) {
  const { mw: W } = geom(f);
  const L = W * 1.05;
  const T = W * 0.34;
  const cx = f.mouth[0];
  const cy = f.nose[1] + 0.55 * (f.mouth[1] - f.nose[1]);
  const up: Pt[] = [];
  const lo: Pt[] = [];
  for (let i = 0; i < 50; i++) {
    const t = i / 49;
    const x = t * L;
    const y = -0.34 * L * t ** 3 + 0.1 * L * Math.sin(Math.PI * t);
    const th = T * (1 - t ** 1.4) + 0.03 * T;
    up.push([x, y - th / 2]);
    lo.push([x, y + th / 2]);
  }
  const right = [...up, ...lo.reverse()];
  ctx.fillStyle = "rgb(62,38,28)";
  for (const sx of [1, -1]) {
    ctx.beginPath();
    right.forEach(([x, y], i) => (i ? ctx.lineTo(cx + sx * x, cy + y) : ctx.moveTo(cx + sx * x, cy + y)));
    ctx.closePath();
    ctx.fill();
  }
}

// ─── stil / yazı ───

function blurPlane(a: Float32Array, w: number, h: number, r: number) {
  const tmp = new Float32Array(a.length);
  const n = 2 * r + 1;
  for (let y = 0; y < h; y++) {
    let sum = 0;
    for (let x = -r; x <= r; x++) sum += a[y * w + clamp(x, 0, w - 1)]!;
    for (let x = 0; x < w; x++) {
      tmp[y * w + x] = sum / n;
      sum += a[y * w + clamp(x + r + 1, 0, w - 1)]! - a[y * w + clamp(x - r, 0, w - 1)]!;
    }
  }
  for (let x = 0; x < w; x++) {
    let sum = 0;
    for (let y = -r; y <= r; y++) sum += tmp[clamp(y, 0, h - 1) * w + x]!;
    for (let y = 0; y < h; y++) {
      a[y * w + x] = sum / n;
      sum += tmp[clamp(y + r + 1, 0, h - 1) * w + x]! - tmp[clamp(y - r, 0, h - 1) * w + x]!;
    }
  }
}

function cartoon(ctx: CanvasRenderingContext2D) {
  const w = ctx.canvas.width;
  const h = ctx.canvas.height;
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  const n = w * h;
  const gray = new Float32Array(n);
  const ch = [0, 1, 2].map(k => {
    const p = new Float32Array(n);
    for (let i = 0; i < n; i++) p[i] = d[i * 4 + k]!;
    for (let pass = 0; pass < 3; pass++) blurPlane(p, w, h, 2); // renkleri yumuşat
    return p;
  });
  for (let i = 0; i < n; i++) gray[i] = 0.299 * d[i * 4]! + 0.587 * d[i * 4 + 1]! + 0.114 * d[i * 4 + 2]!;
  const mean = Float32Array.from(gray);
  blurPlane(mean, w, h, 4);
  for (let i = 0; i < n; i++) {
    const edge = gray[i]! > mean[i]! - 7; // false = çizgi (siyah)
    for (let k = 0; k < 3; k++) d[i * 4 + k] = edge ? Math.floor(ch[k]![i]! / 28) * 28 + 14 : 0;
  }
  ctx.putImageData(img, 0, 0);
}

function sepia(ctx: CanvasRenderingContext2D) {
  const img = ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const r = d[i]!;
    const g = d[i + 1]!;
    const b = d[i + 2]!;
    d[i] = 0.393 * r + 0.769 * g + 0.189 * b;
    d[i + 1] = 0.349 * r + 0.686 * g + 0.168 * b;
    d[i + 2] = 0.272 * r + 0.534 * g + 0.131 * b;
  }
  ctx.putImageData(img, 0, 0);
}

function caption(ctx: CanvasRenderingContext2D, top: string, bottom: string) {
  // Yazı, fotoğrafın görünen orta karesine konur: jenerikte ve galeride fotoğraf kare kutuda ortadan kırpılır,
  // en üste/alta yazılan yazı dikey fotoğrafta kutunun dışına kayardı.
  const W = Math.min(ctx.canvas.width, ctx.canvas.height);
  const ox = (ctx.canvas.width - W) / 2;
  const oy = (ctx.canvas.height - W) / 2;
  ctx.textAlign = "center";
  ctx.lineJoin = "round";
  for (const [raw, y, base] of [
    [top, oy + 0.06 * W, "top"],
    [bottom, oy + 0.94 * W, "bottom"],
  ] as const) {
    const text = raw.trim().toUpperCase();
    if (!text) continue;
    let size = Math.floor(W / 9);
    const font = (s: number) => `${s}px Impact, "Arial Black", sans-serif`;
    ctx.font = font(size);
    while (size > 12 && ctx.measureText(text).width > W * 0.88) {
      size -= 2;
      ctx.font = font(size);
    }
    ctx.textBaseline = base;
    ctx.lineWidth = Math.max(2, size / 6);
    ctx.strokeStyle = "black";
    ctx.strokeText(text, ox + W / 2, y);
    ctx.fillStyle = "white";
    ctx.fillText(text, ox + W / 2, y);
  }
}

// ─── pipeline ───

/**
 * Efektleri sabit sırayla uygular: geometrik çarpıtmalar → yama/klonlama → çizim süsleri → stil + yazı.
 * pulse: animasyonda efekt gücü çarpanı, phase: animasyon fazı (radyan).
 */
export function applyEffects(photo: HTMLCanvasElement, f: FaceP, cfg: Cfg, pulse = 1, phase = 0): HTMLCanvasElement {
  const out = canvasOf(photo.width, photo.height);
  const ctx = out.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(photo, 0, 0);
  const { d, mw, forehead, center } = geom(f);
  const s = (k: keyof Cfg) => Number(cfg[k] ?? 0) * (ANIMATED.includes(k) ? pulse : 1);

  if (s("forehead")) bulge(ctx, forehead, 0.85 * d, 0.9 * s("forehead"));
  if (s("chin")) stretch(ctx, [f.chin[0], f.chin[1] - 0.15 * d], 0.7 * d, 0.95 * d, 0, 1.3 * s("chin"));
  if (s("bobble")) {
    const { mid } = geom(f);
    bulge(ctx, [mid[0] * 0.7 + f.nose[0] * 0.3, mid[1] * 0.7 + f.nose[1] * 0.3], 1.9 * d, 0.75 * s("bobble"));
  }
  if (s("cheeks")) {
    const cy = (f.nose[1] + f.mouth[1]) / 2 + 0.05 * d;
    for (const sign of [-1, 1]) bulge(ctx, [f.mouth[0] + sign * 0.72 * d, cy], 0.62 * d, s("cheeks"));
  }
  if (s("eyes")) for (const e of [f.eyeA, f.eyeB]) bulge(ctx, e, 0.5 * d, 0.9 * s("eyes"));
  if (s("nose")) bulge(ctx, f.nose, 0.55 * d, 0.9 * s("nose"));
  if (s("mouth")) bulge(ctx, f.mouth, 0.85 * mw, 0.85 * s("mouth"));
  joker(ctx, f, s("joker"));
  if (s("swirl")) {
    const tgt = cfg.swirlTarget ?? "nose";
    if (tgt === "eyes") {
      swirl(ctx, f.eyeA, 0.5 * d, s("swirl"));
      swirl(ctx, f.eyeB, 0.5 * d, -s("swirl"));
    } else {
      const [ctr, R]: [Pt, number] = { nose: [f.nose, 0.9 * d], mouth: [f.mouth, 1.1 * mw], face: [center, 1.3 * d] }[tgt] as [Pt, number];
      swirl(ctx, ctr, R, s("swirl"));
    }
  }
  wave(ctx, f, s("wave"), phase);
  potato(ctx, f, s("potato"), 7);

  if (cfg.mirror === "left" || cfg.mirror === "right") mirror(ctx, f, cfg.mirror);
  if (cfg.swap) swapEyesMouth(ctx, f);
  if (cfg.cyclops) cyclops(ctx, f);
  thirdEye(ctx, f, s("thirdEye"));

  googly(ctx, f, s("googly"), phase);
  if (cfg.clownNose) clownNose(ctx, f);
  if (cfg.mustache) mustache(ctx, f);
  if (cfg.props?.length) drawProps(ctx, { ...geom(f), chin: f.chin, eyeA: f.eyeA, eyeB: f.eyeB }, cfg.props, phase);

  if (cfg.style === "cartoon") cartoon(ctx);
  else if (cfg.style === "sepia") sepia(ctx);
  caption(ctx, cfg.captionTop ?? "", cfg.captionBottom ?? "");
  return out;
}
