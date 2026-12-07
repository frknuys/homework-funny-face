// Efekt kiti: çıkartmalar, arka planlar, filtreler ve meme yazıları.
// Kaynak: funny-face-effects/index.html (deneme sahnesi) ve meme-text.css. Değerler oradan aynen alındı.
// Demodaki sahne 480x480'dir ve örnek hamster yüzünün gözleri (204,250) ve (276,250)'dedir; çıkartma konumları
// bu koordinatlardadır. Gerçek fotoğrafta bu koordinatlar, bulunan yüzün gözlerine göre ölçeklenir.
import { FilesetResolver, ImageSegmenter } from "@mediapipe/tasks-vision";
import type { Face, Hand } from "./filter";

export type AccKey =
  | "tearsStream" | "tearsU" | "hair" | "catEye" | "rect" | "hat"
  | "bandana" | "helmet" | "sun"
  | "raisedHands" | "silverTears" | "peaceHand" | "openPalm" | "pointingHand" | "brokenHeart" | "blueTearL" | "blueTearR"
  | "bow" | "flower" | "goldSparkle" | "brows" | "questions" | "mindBlown" | "wings" | "drool"
  | "tortoise" | "beanie" | "lollipop" | "lashes" | "lips" | "nails" | "featherHair" | "clownWig" | "clownNose" | "icedTea";
export type FxKey = "sparkles" | "ghost" | "mblur" | "dreamy";
export type BgKey = "rainbow" | "boom" | "meadow";
export type CapClass =
  | "mt-pink3d" | "mt-purple3d" | "mt-lavender" | "mt-sticker" | "mt-sunny"
  | "mt-queen" | "mt-caption" | "mt-headline" | "mt-impact" | "mt-clean";

export type Recipe = {
  acc: AccKey[];
  fx?: FxKey[];
  bg?: BgKey;
  cap?: [text: string, style: CapClass, pos: "top" | "bottom"];
  cap2?: [text: string, style: CapClass, pos: "top" | "bottom"]; // ikinci yazı (örneğin üstte ve altta ayrı yazı)
};

/** Demodaki 13 "meme tarifi" (PRESETS), aynen. */
export const RECIPES: Record<string, { name: string; meme?: string; recipe: Recipe }> = {
  homework: { name: "Ödev ağlaması", recipe: { acc: ["tearsStream"], cap: ["when the essay is due tomorrow", "mt-caption", "bottom"] } },
  student: { name: "Ders çalışan", recipe: { acc: ["tearsU"], cap: ["me studying for tomorrow's exam", "mt-caption", "top"] } },
  woke: { name: "Uyandım böyle", recipe: { acc: ["hair"], cap: ["woke up like this", "mt-lavender", "top"] } },
  deadInside: { name: "Dead inside", recipe: { acc: ["catEye"], fx: ["ghost"], bg: "rainbow", cap: ["if you are dead inside", "mt-pink3d", "top"] } },
  chill: { name: "Totally chill", recipe: { acc: ["hat", "bandana"], fx: ["dreamy"], cap: ["mentally ill but totally chill", "mt-sticker", "bottom"] } },
  sunshine: { name: "Günaydın güneş", recipe: { acc: ["sun"], cap: ["Goodmorning Sunshine", "mt-sunny", "top"] } },
  queen: { name: "Kraliçe", recipe: { acc: [], fx: ["sparkles"], cap: ["you got this queen!", "mt-queen", "top"] } },
  diva: { name: "Diva", recipe: { acc: ["rect"], cap: ["everything will be ok u a diva keep going", "mt-caption", "bottom"] } },
  soBackPilot: { name: "So back (pilot)", recipe: { acc: ["helmet"], cap: ["we’re so back", "mt-headline", "top"] } },

  // ── Yeni çıkartmalarla yapılan tarifler: her biri, çıkartmaların asıl göründüğü meme ile eşleşir (src/memes/<karma ad>.jpg) ──
  glamDuck: { name: "Glam Duck", meme: "1b61281045af5c832a0948c449da8f8a.jpg", recipe: { acc: ["lashes", "lips", "nails"], cap: ["serving face, not answers", "mt-pink3d", "top"] } },
  droolCat: { name: "Drooling Cat", meme: "3d4206b84be4172efa0a9431e5213d2d.jpg", recipe: { acc: ["drool"], cap: ["when someone says free food", "mt-caption", "bottom"] } },
  clownCat: { name: "The Clown", meme: "47fea44b75228c87c1a7ac459e8bddbd.jpg", recipe: { acc: ["clownWig", "clownNose"], cap: ["the clown of the day", "mt-purple3d", "top"] } },
  mindBlown: { name: "Mind-Blown Cat", meme: "50d8cb5bfaeffb2c8db04aa665052e16.jpg", recipe: { acc: ["mindBlown"], cap: ["my brain after one math question", "mt-impact", "top"] } },
  handsUp: { name: "Hands-Up Cat", meme: "665a43072b6d0a83bab383c57c702d66.jpg", recipe: { acc: ["raisedHands", "silverTears"], cap: ["WHY IS IT MONDAY AGAIN", "mt-headline", "top"] } },
  heartbreak: { name: "Heartbroken Cat", meme: "6949c1e7482296988bd2eda7e49c9cfe.jpg", recipe: { acc: ["openPalm", "brokenHeart", "blueTearR", "pointingHand"], cap: ["stop. my heart can't take this", "mt-caption", "bottom"] } },
  bigGlasses: { name: "Big-Glasses Cat", meme: "9ea9083ec93dff4e20b1ab5cd28ecf1e.jpg", recipe: { acc: ["tortoise"], cap: ["i can see your grades from here", "mt-headline", "top"] } },
  boomParty: {
    name: "Boom Party Cat", meme: "a90fb6e25c8cc50597f8453404049784.jpg",
    recipe: { acc: ["beanie", "lollipop"], bg: "boom", cap: ["life update: we are so back", "mt-impact", "top"] },
  },
  peaceSign: { name: "Peace Please Cat", meme: "af432d5cbc32d5b70281e2bb1d9943b5.jpg", recipe: { acc: ["peaceHand"], cap: ["peace. please. now.", "mt-sticker", "bottom"] } },
  flowerDog: { name: "Flower Dog", meme: "bea3a7ac7c0423170112212fe476fcf1.jpg", recipe: { acc: ["bow", "goldSparkle", "flower"], cap: ["a flower for you (i ate the rest)", "mt-sunny", "bottom"] } },
  muppet: { name: "The Muppet", meme: "cd930436f87e77324f3271e6ec70fcbd.jpg", recipe: { acc: ["featherHair"], cap: ["me after three coffees", "mt-purple3d", "top"] } },
  fairyHorse: { name: "Fairy Horse", meme: "ceda84da5c9e17b0a1b5927a8f2ea7a6.jpg", recipe: { acc: ["wings"] } },
  meadowCat: {
    name: "Happy Meadow Cat", meme: "d9efadd15ccaebf58ae24c1e5e8d4afe.jpg",
    // (altın parıltı "Flower Dog"da; burada yalnızca çayır arka planı, iki filtre birbirine benzemesin)
    recipe: { acc: [], bg: "meadow", cap: ["life’s better when you smile.", "mt-clean", "top"] },
  },
  confused: { name: "Confused Cat", meme: "e2a703d48deffb8d747b78c7a35fe6db.jpg", recipe: { acc: ["brows", "questions"], cap: ["wait... what?", "mt-lavender", "top"] } },
};

// ─── Görseller (src/kit/*.png, sunucu /kit/<ad>.png olarak verir) ───

type Item = { file: string; pos: [x: number, y: number, w: number]; back?: boolean; eye?: boolean; at?: "nose" | "mouth" | "mouthR" };
const ITEMS: Record<AccKey, Item> = {
  tearsStream: { file: "01-tears-stream", pos: [168, 256, 144], eye: true },
  tearsU: { file: "02-tears-u", pos: [189, 260, 104], eye: true },
  hair: { file: "03-crazy-hair", pos: [74, 8, 333], back: true },
  catEye: { file: "04-cat-eye-sunglasses", pos: [146, 211, 189], eye: true },
  rect: { file: "05-rect-sunglasses", pos: [156, 226, 168], eye: true },
  hat: { file: "06-pink-cowboy-hat", pos: [110, 102, 260] }, // gerçek alın hamsterden alçakta: demodan 34 aşağı
  bandana: { file: "07-pink-bandana", pos: [140, 335, 200] },
  helmet: { file: "12-pilot-helmet", pos: [-10, -30, 500] },
  sun: { file: "08-sun-halo", pos: [-20, 5, 520], back: true },
  raisedHands: { file: "16-raised-hands", pos: [-20, 169, 520] },
  silverTears: { file: "17-silver-tears", pos: [175, 252, 130], eye: true },
  peaceHand: { file: "18-peace-hand", pos: [165, 207, 150] },
  openPalm: { file: "19-open-palm", pos: [-5, 235, 170] },
  pointingHand: { file: "20-pointing-hand", pos: [285, 368, 170] },
  brokenHeart: { file: "21-broken-heart", pos: [305, 70, 110] },
  blueTearL: { file: "22-blue-tear", pos: [186, 262, 36], eye: true },
  blueTearR: { file: "22-blue-tear", pos: [258, 262, 36], eye: true },
  bow: { file: "23-pink-bow", pos: [245, 104, 110] },
  flower: { file: "24-pink-flower", pos: [145, 125, 70] },
  goldSparkle: { file: "25-gold-sparkle", pos: [35, 54, 150] },
  brows: { file: "27-squiggle-brows", pos: [165, 150, 150], eye: true },
  questions: { file: "28-question-marks", pos: [245, 38, 170] },
  mindBlown: { file: "30-mind-blown", pos: [125, -93, 230] },
  wings: { file: "31-fairy-wings", pos: [30, 185, 420], back: true },
  drool: { file: "33-drool", pos: [248, 296, 22], at: "mouthR" },
  tortoise: { file: "34-tortoise-glasses", pos: [145, 211, 190], eye: true },
  beanie: { file: "35-propeller-beanie", pos: [125, 35, 230] },
  lollipop: { file: "36-swirl-lollipop", pos: [310, 260, 90] },
  lashes: { file: "37-glitter-lashes", pos: [160, 223, 160], eye: true },
  lips: { file: "38-glossy-lips", pos: [195, 279, 90], at: "mouth" },
  nails: { file: "39-nail-hands", pos: [0, 322, 480] },
  featherHair: { file: "40-feather-hair", pos: [115, -20, 250] },
  clownWig: { file: "41-rainbow-clown-wig", pos: [30, 14, 420] },
  clownNose: { file: "42-clown-nose", pos: [220, 262, 40], at: "nose" },
  icedTea: { file: "43-iced-tea-straw", pos: [45, 334, 90] },
};
// Demo sırası: arkada kalanlar (saç, güneş) yüzden önce, diğerleri yüzden sonra çizilir
const ACC_ORDER: AccKey[] = [
  "tearsStream", "tearsU", "hair", "catEye", "rect", "hat", "bandana", "helmet", "sun",
  "wings", "clownWig", "featherHair", "beanie", "bow", "flower", "mindBlown", "goldSparkle", "questions", "brokenHeart",
  "silverTears", "blueTearL", "blueTearR", "lashes", "brows", "tortoise", "clownNose", "lips", "drool", "lollipop", "icedTea",
  "pointingHand", "openPalm", "peaceHand", "raisedHands", "nails",
];
const BG_FILE: Record<BgKey, string> = { rainbow: "10-pink-rainbow-bg", boom: "11-explosion-bg", meadow: "29-sunny-meadow-bg" };
const SPARKLES = "09-sparkles";

const images = new Map<string, Promise<HTMLImageElement>>();
function loadImage(file: string) {
  let p = images.get(file);
  if (!p) {
    p = new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => {
        images.delete(file); // bağlantı sorunu olabilir: bir dahaki sefere yeniden denensin
        reject(new Error(`kit görseli yüklenemedi: ${file}`));
      };
      img.src = `/kit/${file}.png`;
    });
    images.set(file, p);
  }
  return p;
}

// ─── Yazı stilleri (meme-text.css) ───

type Shadow = [dx: number, dy: number, blur: number, color: string]; // CSS text-shadow: ilk yazılan en üstte
type TextStyle = { family: string; weight: number; italic?: boolean; color: string; ls?: number; lh: number; shadows: Shadow[] };

const outline = (px: number, c: string): Shadow[] => [[-px, 0, 0, c], [px, 0, 0, c], [0, -px, 0, c], [0, px, 0, c]];
const corners = (px: number, c: string): Shadow[] => [[-px, -px, 0, c], [px, -px, 0, c], [-px, px, 0, c], [px, px, 0, c]];
const ANTON = '"Anton", "Impact", "Arial Narrow", sans-serif';
const INTER = '"Inter", "Arial", sans-serif';
const NUNITO = '"Nunito", "Arial Rounded MT Bold", sans-serif';

const TEXT_STYLES: Record<CapClass, TextStyle> = {
  "mt-pink3d": {
    family: ANTON, weight: 400, color: "#ffd0db", ls: -0.01, lh: 1,
    shadows: [...corners(2, "#fff"), [3, 3, 0, "#ef3b57"], [4, 4, 0, "#ef3b57"], [5, 5, 0, "#e42c49"], [6, 6, 0, "#d71f3d"], [7, 7, 0, "#c8122f"]],
  },
  "mt-purple3d": {
    family: ANTON, weight: 400, color: "#f4b6ff", lh: 1,
    shadows: [...corners(2, "#fff"), [3, 3, 0, "#c13de0"], [4, 4, 0, "#b42fd6"], [5, 5, 0, "#a522c9"], [6, 6, 0, "#9416ba"]],
  },
  "mt-lavender": {
    family: INTER, weight: 500, color: "#f7b9ef", lh: 1.05,
    shadows: [...corners(1, "#2b1730"), [2, 2, 0, "#2b1730"]],
  },
  "mt-sticker": {
    family: NUNITO, weight: 900, italic: true, color: "#fff", ls: -0.02, lh: 1.05,
    shadows: [...outline(3, "#111"), ...corners(2, "#111"), [3, 4, 0, "#111"]],
  },
  "mt-sunny": {
    family: NUNITO, weight: 900, color: "#fff", ls: 0.01, lh: 1.05,
    shadows: [[0, 0, 2, "#3a2a12"], [0, 2, 0, "#3a2a12"], [0, 3, 6, "rgba(0,0,0,.45)"]],
  },
  "mt-queen": { family: INTER, weight: 400, color: "#d4129b", lh: 1.05, shadows: [] },
  "mt-caption": {
    family: INTER, weight: 500, color: "#fff", lh: 1.05,
    shadows: [...outline(2, "#000"), ...corners(1.5, "#000")],
  },
  "mt-headline": { family: INTER, weight: 800, color: "#0b0b0b", ls: -0.045, lh: 0.95, shadows: [] },
  "mt-impact": { family: ANTON, weight: 400, color: "#111", ls: -0.01, lh: 1.05, shadows: [[0, 0, 6, "rgba(255,240,200,.8)"]] },
  "mt-clean": { family: INTER, weight: 800, color: "#fff", ls: -0.03, lh: 1.05, shadows: [] },
};

// Fontlar Google Fonts'tan gelir (demodaki gibi); yazı çizilmeden önce yüklenmeleri beklenir
let fontsReady: Promise<void> | null = null;
function ensureFonts(): Promise<void> {
  fontsReady ??= new Promise<void>(resolve => {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href =
      "https://fonts.googleapis.com/css2?family=Anton&family=Inter:wght@400;500;800&family=Nunito:ital,wght@0,900;1,900&display=swap";
    link.onload = () => resolve();
    link.onerror = () => {
      link.remove();
      fontsReady = null; // bağlantı sorunu olabilir: bir dahaki sefere yeniden denensin
      resolve();
    };
    setTimeout(resolve, 4000);
    document.head.append(link);
  });
  return fontsReady;
}
if (typeof document !== "undefined") void ensureFonts();

// ─── Kişiyi arka plandan ayırma (arka plan ve "arkada kalan" çıkartmalar için) ───
// 1) Çok sınıflı model (saç, yüz, ten, kıyafet) kişiyi bulur; saç da kişiye dahildir.
// 2) Model maskesi düşük çözünürlüklüdür (256x256). Tam çözünürlüğe büyütülürken "guided filter" ile
//    fotoğraftaki gerçek kenarlara yapıştırılır (kenar algılama): saç telleri, omuz ve yüz hattı keskinleşir,
//    arka plana taşan bulanık hale kalmaz.

const SEG_MULTI =
  "https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_multiclass_256x256/float32/latest/selfie_multiclass_256x256.tflite";
const SEG_MODEL =
  "https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite";
type Seg = { seg: ImageSegmenter; multi: boolean };
let segmenter: Promise<Seg | null> | null = null;
function getSegmenter() {
  segmenter ??= (async () => {
    try {
      const fileset = await FilesetResolver.forVisionTasks("/wasm");
      const make = (model: string) => (delegate: "GPU" | "CPU") =>
        ImageSegmenter.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: model, delegate },
          runningMode: "IMAGE",
          outputConfidenceMasks: true,
          outputCategoryMask: false,
        });
      const both = (model: string) => make(model)("GPU").catch(() => make(model)("CPU"));
      try {
        return { seg: await both(SEG_MULTI), multi: true };
      } catch (e) {
        console.warn("Çok sınıflı kişi ayırma modeli yüklenemedi, basit modele geçiliyor", e);
        return { seg: await both(SEG_MODEL), multi: false };
      }
    } catch (e) {
      console.error("Kişi ayırma modeli yüklenemedi", e);
      segmenter = null; // bağlantı sorunu olabilir: bir dahaki sefere yeniden denensin
      return null;
    }
  })();
  return segmenter;
}

/** Kutu ortalaması (integral görüntü ile, yarıçaptan bağımsız hız) */
function boxMean(src: Float32Array, w: number, h: number, r: number): Float32Array {
  const W1 = w + 1;
  const I = new Float64Array(W1 * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += src[y * w + x]!;
      I[(y + 1) * W1 + x + 1] = I[y * W1 + x + 1]! + row;
    }
  }
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r);
    const y1 = Math.min(h, y + r + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r);
      const x1 = Math.min(w, x + r + 1);
      const s = I[y1 * W1 + x1]! - I[y0 * W1 + x1]! - I[y1 * W1 + x0]! + I[y0 * W1 + x0]!;
      out[y * w + x] = s / ((y1 - y0) * (x1 - x0));
    }
  }
  return out;
}

/** Guided filter (He vd.): p maskesini, g (fotoğrafın parlaklığı) kılavuzunun kenarlarına göre düzeltir. */
function guidedFilter(g: Float32Array, p: Float32Array, w: number, h: number, r: number, eps: number): Float32Array {
  const n = w * h;
  const gp = new Float32Array(n);
  const gg = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    gp[i] = g[i]! * p[i]!;
    gg[i] = g[i]! * g[i]!;
  }
  const mg = boxMean(g, w, h, r);
  const mp = boxMean(p, w, h, r);
  const mgp = boxMean(gp, w, h, r);
  const mgg = boxMean(gg, w, h, r);
  const a = new Float32Array(n);
  const b = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const varG = mgg[i]! - mg[i]! * mg[i]!;
    a[i] = (mgp[i]! - mg[i]! * mp[i]!) / (varG + eps);
    b[i] = mp[i]! - a[i]! * mg[i]!;
  }
  const ma = boxMean(a, w, h, r);
  const mb = boxMean(b, w, h, r);
  const q = new Float32Array(n);
  for (let i = 0; i < n; i++) q[i] = ma[i]! * g[i]! + mb[i]!;
  return q;
}

/** Fotoğraftaki kişiyi keser (arka planı şeffaf yapar). Model yoksa ya da hata olursa null. */
async function cutout(photo: HTMLCanvasElement): Promise<HTMLCanvasElement | null> {
  const s = await getSegmenter();
  if (!s) return null;
  try {
    const res = s.seg.segment(photo);
    const masks = res.confidenceMasks;
    if (!masks?.length) return (res.close(), null);
    const { width: w, height: h } = masks[0]!;
    // Kişi olasılığı: çok sınıflı modelde 1 - arka plan; basit modelde maskenin kendisi (yönü kontrol edilir)
    const conf = new Float32Array(masks[0]!.getAsFloat32Array());
    if (s.multi) for (let i = 0; i < conf.length; i++) conf[i] = 1 - conf[i]!;
    else {
      let center = 0, cn = 0, edge = 0, en = 0;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const v = conf[y * w + x]!;
          if (x > w / 4 && x < (3 * w) / 4 && y > h / 4 && y < (3 * h) / 4) (center += v), cn++;
          else if (x < w / 10 || x > (9 * w) / 10 || y < h / 10) (edge += v), en++;
        }
      }
      if (center / cn < edge / en) for (let i = 0; i < conf.length; i++) conf[i] = 1 - conf[i]!;
    }
    res.close();

    // Maskeyi fotoğraf boyutuna yumuşak büyüt
    const small = newCanvas(w, h);
    const sd = new ImageData(w, h);
    for (let i = 0; i < w * h; i++) sd.data[i * 4 + 3] = Math.round(conf[i]! * 255);
    small.getContext("2d")!.putImageData(sd, 0, 0);
    const W = photo.width;
    const H = photo.height;
    const big = newCanvas(W, H);
    const bc = big.getContext("2d", { willReadFrequently: true })!;
    bc.imageSmoothingQuality = "high";
    bc.drawImage(small, 0, 0, W, H);
    const up = bc.getImageData(0, 0, W, H).data;
    const pc = newCanvas(W, H);
    const pctx = pc.getContext("2d", { willReadFrequently: true })!;
    pctx.drawImage(photo, 0, 0);
    const px = pctx.getImageData(0, 0, W, H).data;
    const p = new Float32Array(W * H);
    const g = new Float32Array(W * H);
    for (let i = 0; i < W * H; i++) {
      p[i] = up[i * 4 + 3]! / 255;
      g[i] = (0.299 * px[i * 4]! + 0.587 * px[i * 4 + 1]! + 0.114 * px[i * 4 + 2]!) / 255;
    }

    // Kenar algılama: maskeyi fotoğrafın gerçek kenarlarına oturt (iki geçiş: önce kaba, sonra ince)
    const base = Math.max(W, H);
    let q = guidedFilter(g, p, W, H, Math.max(4, Math.round(base / 90)), 1e-3);
    q = guidedFilter(g, q, W, H, Math.max(2, Math.round(base / 300)), 2e-4);

    // Keskin ama yumuşak kenar (1-2 px geçiş), yarı saydam hale yok
    const out = newCanvas(W, H);
    const oc = out.getContext("2d")!;
    const id = new ImageData(W, H);
    for (let i = 0; i < W * H; i++) {
      const t = Math.min(1, Math.max(0, (q[i]! - 0.3) / 0.4));
      id.data[i * 4] = px[i * 4]!;
      id.data[i * 4 + 1] = px[i * 4 + 1]!;
      id.data[i * 4 + 2] = px[i * 4 + 2]!;
      id.data[i * 4 + 3] = Math.round(t * t * (3 - 2 * t) * 255);
    }
    oc.putImageData(id, 0, 0);
    return out;
  } catch (e) {
    console.error("Kişi ayırma başarısız, arka plan efektleri atlanacak", e);
    return null;
  }
}

// ─── Çizim yardımcıları ───

function newCanvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

function drawCover(ctx: CanvasRenderingContext2D, img: CanvasImageSource & { width: number; height: number }, W: number, H: number) {
  const s = Math.max(W / img.width, H / img.height);
  const w = img.width * s;
  const h = img.height * s;
  ctx.drawImage(img, (W - w) / 2, (H - h) / 2, w, h);
}

/** Demodaki .ghost: -22% / -24% kaydırılmış, 1.25 büyütülmüş, %42 saydam, 1.5px bulanık, kenarları radyal maskeli kopya */
function drawGhost(ctx: CanvasRenderingContext2D, layer: HTMLCanvasElement, W: number, H: number) {
  const k = W / 480;
  const m = newCanvas(W, H);
  const mc = m.getContext("2d")!;
  mc.drawImage(layer, 0, 0);
  mc.globalCompositeOperation = "destination-in";
  mc.translate(W / 2, H / 2);
  mc.scale(W / 2, H / 2); // closest-side: elips
  const g = mc.createRadialGradient(0, 0, 0, 0, 0, 1);
  g.addColorStop(0, "#000");
  g.addColorStop(0.55, "#000");
  g.addColorStop(1, "rgba(0,0,0,0)");
  mc.fillStyle = g;
  mc.fillRect(-1, -1, 2, 2);

  ctx.save();
  ctx.globalAlpha = 0.42;
  ctx.filter = `blur(${1.5 * k}px) saturate(0.9)`;
  ctx.translate(W / 2, H / 2);
  ctx.translate(-0.22 * W, -0.24 * H);
  ctx.scale(1.25, 1.25);
  ctx.translate(-W / 2, -H / 2);
  ctx.drawImage(m, 0, 0);
  ctx.restore();
}

/** Demodaki #mblur: feGaussianBlur stdDeviation="9 0.6" (yatay ağırlıklı hareket bulanıklığı) */
function motionBlur(src: HTMLCanvasElement) {
  const W = src.width;
  const sigma = (9 / 480) * W;
  const out = newCanvas(W, src.height);
  const ctx = out.getContext("2d")!;
  const N = 25;
  let sum = 0;
  for (let i = 0; i < N; i++) {
    const dx = ((i / (N - 1)) * 2 - 1) * 2.5 * sigma;
    const w = Math.exp(-(dx * dx) / (2 * sigma * sigma));
    sum += w;
    ctx.globalAlpha = w / sum; // koşan ortalama: her kopya eşit ağırlıkla karışır
    ctx.drawImage(src, dx, 0);
  }
  return out;
}

/** Demodaki .dreamy: radial-gradient(circle at 40% 30%, ...) mix-blend-mode: screen */
function dreamy(ctx: CanvasRenderingContext2D, W: number, H: number) {
  const cx = 0.4 * W;
  const cy = 0.3 * H;
  const r = Math.hypot(Math.max(cx, W - cx), Math.max(cy, H - cy)); // farthest-corner
  const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
  g.addColorStop(0, "rgba(255,170,220,0.75)");
  g.addColorStop(0.6, "rgba(255,120,200,0.25)");
  g.addColorStop(0.85, "rgba(255,120,200,0)");
  g.addColorStop(1, "rgba(255,120,200,0)");
  ctx.save();
  ctx.globalCompositeOperation = "screen";
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
}

/** Parıltılar: yıldızlar sabit boyutta kalsın diye boyu genişliğe göre ayarlanır; uzun (dikey) fotoğrafta üst ve alta birer kez konur */
async function drawSparkles(ctx: CanvasRenderingContext2D, W: number, H: number) {
  const img = await loadImage(SPARKLES);
  if (W >= H) return drawCover(ctx, img, W, H);
  const h = (W * img.naturalHeight) / img.naturalWidth;
  ctx.drawImage(img, 0, 0, W, h);
  if (h < H) {
    // alttaki kopya üsttekiyle çakışmasın: yalnızca üstte kalmayan kısmı çiz
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, h, W, H - h);
    ctx.clip();
    ctx.drawImage(img, 0, H - h, W, h);
    ctx.restore();
  }
}

/** Meme yazısını tuvalin üstüne çizer (elle çizilen filtreler de kullanır). */
export async function addCaption(canvas: HTMLCanvasElement, cap: NonNullable<Recipe["cap"]>) {
  await drawCaption(canvas.getContext("2d")!, canvas.width, canvas.height, cap);
}

async function drawCaption(ctx: CanvasRenderingContext2D, fullW: number, fullH: number, cap: NonNullable<Recipe["cap"]>) {
  const [text, cls, pos] = cap;
  if (!text) return;
  const st = TEXT_STYLES[cls];
  // Fotoğraflar jenerikte ve galeride kare kutuda, ortadan kırpılarak gösterilir. Yazı fotoğrafın en üstüne/altına
  // konursa dikey fotoğrafta kutunun dışına kayar. Bu yüzden yazı her zaman görünen orta karenin içine yerleşir.
  const W = Math.min(fullW, fullH);
  const H = W;
  const ox = (fullW - W) / 2;
  const oy = (fullH - H) / 2;
  await ensureFonts();
  const size = 0.083 * W; // demo: clamp(22px, 6.6vw, 40px) / 480
  const k = W / 480;
  const font = `${st.italic ? "italic " : ""}${st.weight} ${size}px ${st.family}`;
  await document.fonts.load(font, text).catch(() => []);

  ctx.save();
  ctx.font = font;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = `${(st.ls ?? 0) * size}px`;

  // Satırlara böl: kutu genişliği %92 (demo: left/right %4)
  const maxW = 0.86 * W; // 3B gölgeler ve köşe yuvarlaması için biraz pay
  const lines: string[] = [];
  let cur = "";
  for (const word of text.split(/\s+/)) {
    const next = cur ? `${cur} ${word}` : word;
    if (cur && ctx.measureText(next).width > maxW) (lines.push(cur), (cur = word));
    else cur = next;
  }
  if (cur) lines.push(cur);

  const lh = st.lh * size;
  // kutunun köşeleri yuvarlak (border-radius): yazı kenardan biraz içeride
  const top = oy + (pos === "top" ? 0.07 * H : H - 0.08 * H - lines.length * lh);
  lines.forEach((line, i) => {
    const x = ox + W / 2;
    const y = top + lh * (i + 0.5);
    // text-shadow: son yazılan en altta, ilk yazılan en üstte
    for (const [dx, dy, blur, color] of [...st.shadows].reverse()) {
      if (blur === 0) {
        ctx.fillStyle = color;
        ctx.fillText(line, x + dx * k, y + dy * k);
      } else {
        // yalnızca gölge: metni ekran dışına çiz, gölgesini kaydırarak içeri düşür
        ctx.save();
        ctx.shadowColor = color;
        ctx.shadowBlur = blur * k;
        ctx.shadowOffsetX = dx * k + 10000;
        ctx.shadowOffsetY = dy * k;
        ctx.fillStyle = "#000";
        ctx.fillText(line, x - 10000, y);
        ctx.restore();
      }
    }
    ctx.fillStyle = st.color;
    ctx.fillText(line, x, y);
  });
  ctx.restore();
}

// ─── Tarifi fotoğrafa uygula ───

/** Yüzün yerel koordinatlarında (burun merkezli, baş eğimine göre döndürülmüş) çalışan yüz gezgini */
export type FaceWalker = (ctx: CanvasRenderingContext2D, cb: (face: Face) => void) => void;

function drawItemFlat(ctx: CanvasRenderingContext2D, img: HTMLImageElement, item: Item, f: Face) {
  const [x, y, w] = item.pos;
  const h = (w * img.naturalHeight) / img.naturalWidth;
  const mx = (f.eyeL.x + f.eyeR.x) / 2;
  const my = (f.eyeL.y + f.eyeR.y) / 2;

  // Göze oturan çıkartmalar (gözlük, kirpik, gözyaşı, kaş): gözler arası uzaklığa göre, göz ortasından
  if (item.eye || !f.top || !f.chin || !f.faceW) {
    const k = f.e / 72; // demoda gözler arası 72
    const ky = f.chin ? Math.min(1.5 * k, Math.max(0.6 * k, (f.chin.y - my) / 121)) : k;
    const cx = (x + w / 2 - 240) * k;
    const cy = (y + h / 2 - 250) * ky;
    const s = k * (item.eye ? 1 : 0.8);
    ctx.drawImage(img, mx + cx - (w * s) / 2, my + cy - (h * s) / 2, w * s, h * s);
    return;
  }

  // Diğerleri (şapka, saç, kask, elbise, eller…): yüz kutusuna göre.
  // Demodaki hamster yüzü 236 genişliğinde, alın üstü y=159, çene ucu y=371. Gerçek yüzde bunlar alın üstü ve çene noktasıdır.
  const sc = f.faceW / 236; // genişlik ölçeği: boyutlar bununla büyür/küçülür
  const sy = (f.chin.y - f.top.y) / (371 - 159); // yükseklik ölçeği: yüz uzunluğuna göre dikey konum
  const cx = (x + w / 2 - 240) * sc;
  const cy = (y + h / 2 - 159) * sy;
  const cxFace = f.faceCx ?? mx;
  ctx.drawImage(img, cxFace + cx - (w * sc) / 2, f.top.y + cy - (h * sc) / 2, w * sc, h * sc);
}

/**
 * Çıkartma, yüzün gerçek konumuna yapışır: yüz ağındaki noktalardan (göz, burun, ağız, yanak, alın, çene) bir "yüz eksenleri" çifti çıkarılır
 * ve çıkartma bu eksenlerle çizilir. Yan dönünce çıkartma yatayda daralır, kafa eğilince eğilir; göz, burun ve dudak kendi noktalarına oturur.
 */
function drawItem(ctx: CanvasRenderingContext2D, img: HTMLImageElement, item: Item, f: Face) {
  const m = f.m;
  if (!m) return drawItemFlat(ctx, img, item, f);
  const [x, y, w] = item.pos;
  const h = (w * img.naturalHeight) / img.naturalWidth;
  const len = (v: { x: number; y: number }) => Math.hypot(v.x, v.y) || 1;
  const unit = (v: { x: number; y: number }) => ({ x: v.x / len(v), y: v.y / len(v) });
  // c: çıkartmanın merkezi; ax, ay: bir "demo birimi"nin ekranda gittiği yön ve uzunluk
  const draw = (c: { x: number; y: number }, ax: { x: number; y: number }, ay: { x: number; y: number }) => {
    ctx.save();
    ctx.transform(ax.x, ax.y, ay.x, ay.y, c.x, c.y);
    ctx.drawImage(img, -w / 2, -h / 2, w, h);
    ctx.restore();
  };

  if (item.at === "nose") {
    // burun ucuna: çap, gözler arası uzaklığın yarısı
    const k = (0.5 * m.eTrue) / w;
    const ux = unit(m.E);
    return draw(m.nose, { x: ux.x * k * (len(m.E) / m.eTrue), y: ux.y * k * (len(m.E) / m.eTrue) }, { x: -ux.y * k, y: ux.x * k });
  }
  if (item.at === "mouth" || item.at === "mouthR") {
    // ağza: genişlik ağız genişliğine göre
    const ux = unit(m.E);
    const wide = item.at === "mouth" ? 1.5 : 0.4;
    const kx = (wide * m.mouthW) / w;
    const ky = (wide * m.mouthWTrue) / w;
    const ax = { x: ux.x * kx, y: ux.y * kx };
    const ay = { x: -ux.y * ky, y: ux.x * ky };
    const c = item.at === "mouth" ? m.mouthC : { x: m.mouthR.x + ay.x * (h / 2), y: m.mouthR.y + ay.y * (h / 2) };
    return draw(c, ax, ay);
  }
  if (item.eye) {
    // göze: göz ortasından, gözler arası vektöre göre (gözlük, kirpik, gözyaşı, kaş)
    const mid = { x: (f.eyeL.x + f.eyeR.x) / 2, y: (f.eyeL.y + f.eyeR.y) / 2 };
    const ax = { x: m.E.x / 72, y: m.E.y / 72 };
    const uy = unit(m.Ye);
    const sE = m.eTrue / 72;
    const ay = { x: uy.x * sE, y: uy.y * sE };
    // dikey konum de çıkartmanın boyutuyla aynı ölçekte (sE): uzun çıkartmalar (gözyaşı) gözün hemen altından başlar
    const yv = { x: ay.x * (y + h / 2 - 250), y: ay.y * (y + h / 2 - 250) };
    return draw({ x: mid.x + ax.x * (x + w / 2 - 240) + yv.x, y: mid.y + ax.y * (x + w / 2 - 240) + yv.y }, ax, ay);
  }
  // Diğerleri (şapka, saç, kask, elbise, eller…): yüz eksenlerine göre.
  // Demodaki hamster yüzü 236 genişliğinde, alın üstü y=159, çene ucu y=371.
  const ax = { x: m.X.x / 236, y: m.X.y / 236 };
  const uy = unit(m.Y);
  const s = m.trueW / 236;
  const ay = { x: uy.x * s, y: uy.y * s };
  const c = {
    x: m.top.x + ax.x * (x + w / 2 - 240) + (m.Y.x / 212) * (y + h / 2 - 159),
    y: m.top.y + ax.y * (x + w / 2 - 240) + (m.Y.y / 212) * (y + h / 2 - 159),
  };
  draw(c, ax, ay);
}

// ─── El çıkartmaları: fotoğrafta el bulunursa gerçek elin üstüne oturur ───
// Her görselde bilek ve orta parmak kökünün (piksel) yeri işaretli; görsel, bu iki nokta gerçek eldeki
// bilek ve orta parmak köküne gelecek şekilde döndürülüp ölçeklenir. Çift el görselleri ikiye bölünür.
type HandSprite = { crop: [x: number, y: number, w: number, h: number]; wrist: [number, number]; knuckle: [number, number] };
const HAND_SPRITES: Partial<Record<AccKey, HandSprite[]>> = {
  peaceHand: [{ crop: [0, 0, 480, 600], wrist: [250, 585], knuckle: [240, 300] }],
  openPalm: [{ crop: [0, 0, 560, 600], wrist: [312, 545], knuckle: [312, 262] }],
  pointingHand: [{ crop: [0, 0, 520, 320], wrist: [490, 190], knuckle: [250, 190] }],
  raisedHands: [
    { crop: [0, 0, 700, 600], wrist: [270, 585], knuckle: [240, 300] },
    { crop: [700, 0, 700, 600], wrist: [1130, 585], knuckle: [1160, 300] },
  ],
  nails: [
    { crop: [0, 0, 600, 740], wrist: [330, 440], knuckle: [330, 225] },
    { crop: [600, 0, 600, 740], wrist: [865, 440], knuckle: [865, 225] },
  ],
};

function drawHandSprite(ctx: CanvasRenderingContext2D, img: HTMLImageElement, s: HandSprite, h: Hand) {
  const vs = { x: s.knuckle[0] - s.wrist[0], y: s.knuckle[1] - s.wrist[1] };
  const vt = { x: h.knuckle.x - h.wrist.x, y: h.knuckle.y - h.wrist.y };
  const k = Math.hypot(vt.x, vt.y) / (Math.hypot(vs.x, vs.y) || 1);
  const rot = Math.atan2(vt.y, vt.x) - Math.atan2(vs.y, vs.x);
  const [cx, cy, cw, ch] = s.crop;
  ctx.save();
  ctx.translate(h.wrist.x, h.wrist.y);
  ctx.rotate(rot);
  ctx.scale(k, k);
  ctx.drawImage(img, cx, cy, cw, ch, cx - s.wrist[0], cy - s.wrist[1], cw, ch);
  ctx.restore();
}

/** El çıkartmalarını bulunan ellere dağıtır. Ele oturamayanları döndürür (onlar yüze göre çizilir). */
function placeHands(
  ctx: CanvasRenderingContext2D,
  keys: AccKey[],
  imgs: Map<AccKey, HTMLImageElement>,
  hands: Hand[],
  faceCx: number,
): AccKey[] {
  const free = [...hands].sort((a, b) => a.wrist.x - b.wrist.x); // ekranda soldan sağa
  const leftover: AccKey[] = [];
  for (const k of keys) {
    const sprites = HAND_SPRITES[k]!;
    const img = imgs.get(k);
    if (!img) continue;
    if (sprites.length === 2 && free.length >= 2) {
      const [a, b] = [free.shift()!, free.pop()!]; // en soldaki ve en sağdaki el
      drawHandSprite(ctx, img, sprites[0]!, a);
      drawHandSprite(ctx, img, sprites[1]!, b);
    } else if (sprites.length === 2 && free.length === 1) {
      const h = free.pop()!;
      drawHandSprite(ctx, img, sprites[h.wrist.x < faceCx ? 0 : 1]!, h); // yüzün hangi yanındaysa o yarı
    } else if (sprites.length === 1 && free.length) {
      drawHandSprite(ctx, img, sprites[0]!, free.shift()!);
    } else leftover.push(k);
  }
  return leftover;
}

export async function applyRecipe(photo: HTMLCanvasElement, walk: FaceWalker, recipe: Recipe, hands: Hand[] = []): Promise<HTMLCanvasElement> {
  const W = photo.width;
  const H = photo.height;
  const fx = new Set(recipe.fx ?? []);
  const acc = ACC_ORDER.filter(k => recipe.acc.includes(k));

  // Kişiyi kesmek yalnızca arka plan ya da "arkada kalan" çıkartma (saç, güneş) varsa gerekir
  const needCut = !!recipe.bg || acc.some(k => ITEMS[k].back);
  const person = needCut ? await cutout(photo) : null;
  const cut = person !== null;

  // Çıkartma katmanları: arkada kalanlar ve önde olanlar ayrı çizilir
  const back = newCanvas(W, H);
  const front = newCanvas(W, H);
  // Bir çıkartma görseli klasörde yoksa yalnızca o çıkartma atlanır, tarifin geri kalanı çalışır
  const imgs = await Promise.all(
    acc.map(k =>
      loadImage(ITEMS[k].file).catch(e => {
        console.warn(e);
        return null;
      }),
    ),
  );
  // El çıkartmaları: fotoğrafta el varsa gerçek ellere oturur, yoksa (ya da yetmezse) yüze göre konur
  const imgOf = new Map<AccKey, HTMLImageElement>();
  acc.forEach((k, i) => imgs[i] && imgOf.set(k, imgs[i]!));
  const handKeys = acc.filter(k => HAND_SPRITES[k]);
  let onFace = new Set(acc);
  if (hands.length && handKeys.length) {
    const centers: number[] = [];
    walk(newCanvas(1, 1).getContext("2d")!, f => centers.push(f.faceCx ?? (f.eyeL.x + f.eyeR.x) / 2));
    const left = placeHands(front.getContext("2d")!, handKeys, imgOf, hands, centers[0] ?? W / 2);
    onFace = new Set(acc.filter(k => !HAND_SPRITES[k] || left.includes(k)));
  }
  acc.forEach(k => {
    const img = imgOf.get(k);
    if (!img || !onFace.has(k)) return;
    const layer = ITEMS[k].back ? back : front;
    walk(layer.getContext("2d")!, f => drawItem(layer.getContext("2d")!, img, ITEMS[k], f));
  });

  // Karakter katmanı: (kesildiyse) çıkartma arkası + kişi + çıkartma önü
  let char = newCanvas(W, H);
  const cc = char.getContext("2d")!;
  if (cut) {
    cc.drawImage(back, 0, 0);
    cc.drawImage(person, 0, 0);
  } else {
    cc.drawImage(photo, 0, 0);
    cc.drawImage(back, 0, 0); // kişi kesilemediyse arkadaki çıkartma üstüne biner
  }
  cc.drawImage(front, 0, 0);

  const out = newCanvas(W, H);
  const ctx = out.getContext("2d")!;
  if (cut) {
    if (recipe.bg) drawCover(ctx, await loadImage(BG_FILE[recipe.bg]), W, H);
    else ctx.drawImage(photo, 0, 0);
  }
  if (fx.has("ghost") && cut) drawGhost(ctx, char, W, H); // kişinin arkasında
  ctx.drawImage(fx.has("mblur") ? motionBlur(char) : char, 0, 0);
  if (fx.has("ghost") && !cut) drawGhost(ctx, char, W, H); // kişi kesilemediyse fotoğraf opak: üstüne
  if (fx.has("dreamy")) dreamy(ctx, W, H);
  if (fx.has("sparkles")) await drawSparkles(ctx, W, H);
  if (recipe.cap) await drawCaption(ctx, W, H, recipe.cap);
  if (recipe.cap2) await drawCaption(ctx, W, H, recipe.cap2);
  return out;
}

/**
 * Filtrelerin ihtiyaç duyduğu her şeyi (çıkartma görselleri, kişi ayırma modeli, yazı fontları) önceden yükler.
 * Görsel ya da model eksikse hata fırlatır: showroom filtre uygulamadan önce bunu bekler, başarısızsa bağlantı gelince yeniden dener.
 * Böylece bağlantı kopukken filtre "eksik" (çıkartmasız, arka plansız) üretilip hazır sayılmaz.
 */
export async function prepareKit(): Promise<void> {
  const files = [...new Set([...Object.values(ITEMS).map(i => i.file), ...Object.values(BG_FILE), SPARKLES])];
  await Promise.all(files.map(loadImage));
  if (!(await getSegmenter())) throw new Error("kişi ayırma modeli yüklenemedi");
  await ensureFonts();
  const fonts = ['400 40px "Anton"', '800 40px "Inter"', 'italic 900 40px "Nunito"'];
  // Fontlar zorunlu değil: Google Fonts'a ulaşılamazsa yazı yedek fontla (Impact/Arial) çizilir, iş durmaz
  const loaded = await Promise.all(fonts.map(f => document.fonts.load(f).catch(() => [])));
  if (loaded.some(l => l.length === 0)) {
    fontsReady = null; // sonraki fotoğrafta yeniden denensin
    console.warn("Meme yazı fontlarından biri yüklenemedi, yedek font kullanılacak");
  }
}
