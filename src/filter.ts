// Filtreler: src/memes klasöründeki HER meme için bir filtre (meme başına bir tane, tekrarsız dağıtılır).
// Her filtre iki parçadan oluşur:
//   1) render: kişinin fotoğrafına uygulanan efekt (süsler, yüz çarpıtma, arka plan, yazı)
//   2) meme: o efekte benzeyen meme görseli (jenerikte fotoğrafla birleşiyormuş gibi görünür)
//
// Yüz, 478 noktalı yüz ağıyla (FaceLandmarker) bulunur: süsler burun ucuna, ağza, gözlere, alına ve çeneye
// tam oturur; baş yana dönünce yatayda daralır, eğilince eğilir. Eller (HandLandmarker) bulunursa
// el çıkartmaları gerçek ellerin üstüne oturur. Arka plan ve "arkada kalan" süsler için kişi, kenarları
// fotoğraftaki gerçek kenarlara göre düzeltilmiş bir maskeyle kesilir (kit.ts).
//
// Yeni filtre eklemek için: meme görselini src/memes/ içine koy, FILTERS listesine bir satır ekle
// (kit.ts tarifi, effects.ts ayarı ya da elle çizilen bir draw fonksiyonuyla).
import { FaceLandmarker, FilesetResolver, HandLandmarker } from "@mediapipe/tasks-vision";
import { applyEffects, type Cfg, type FaceP } from "./effects";
import { addCaption, applyRecipe, RECIPES, type Recipe } from "./kit";

// ─── Modeller ───

const FACE_MODEL = "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";
const HAND_MODEL = "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";

let fileset: ReturnType<typeof FilesetResolver.forVisionTasks> | undefined;
const visionFiles = () => (fileset ??= FilesetResolver.forVisionTasks("/wasm")); // wasm dosyaları Bun sunucusundan

const gpuOrCpu = <T>(make: (d: "GPU" | "CPU") => Promise<T>) => make("GPU").catch(() => make("CPU"));

/** Yüz ağı + 52 ifade skoru. Kalabalık fotoğraflar için 6 yüze kadar. */
export async function createExpressionReader(): Promise<FaceLandmarker> {
  const fs = await visionFiles();
  return gpuOrCpu(delegate =>
    FaceLandmarker.createFromOptions(fs, {
      baseOptions: { modelAssetPath: FACE_MODEL, delegate },
      runningMode: "IMAGE",
      numFaces: 6,
      outputFaceBlendshapes: true,
      minFaceDetectionConfidence: 0.3,
      minFacePresenceConfidence: 0.3,
    }),
  );
}

async function createHandReader(): Promise<HandLandmarker> {
  const fs = await visionFiles();
  return gpuOrCpu(delegate =>
    HandLandmarker.createFromOptions(fs, {
      baseOptions: { modelAssetPath: HAND_MODEL, delegate },
      runningMode: "IMAGE",
      numHands: 6,
      minHandDetectionConfidence: 0.35,
      minHandPresenceConfidence: 0.35,
    }),
  );
}

export type Detector = { face: FaceLandmarker; hand: HandLandmarker | null };

/** Yüz ve el modelleri. El modeli yüklenemezse el çıkartmaları yüze göre konur. */
export async function createDetector(): Promise<Detector> {
  const [face, hand] = await Promise.all([
    createExpressionReader(),
    createHandReader().catch(e => {
      console.warn("El modeli yüklenemedi, el çıkartmaları yüze göre konacak", e);
      return null;
    }),
  ]);
  return { face, hand };
}

// ─── Yüz ve el geometrisi ───

export type Pt = { x: number; y: number };

/** Yüz ağından çıkarılan eksenler (piksel). "True" ölçüler 3B'dir: baş yana dönünce küçülmez. */
export type Mesh = {
  E: Pt; // soldaki gözden sağdaki göze (ekranda, yan dönünce kısalır)
  eTrue: number; // gözler arası gerçek (3B) uzaklık
  Ye: Pt; // yüzün "aşağı" yönü (göz süsleri için)
  X: Pt; // yüz genişliği: soldaki yanaktan sağdakine (ekranda)
  Y: Pt; // alın üstünden çeneye (ekranda)
  trueW: number; // yüzün gerçek (3B) genişliği
  top: Pt; // alın üstü
  nose: Pt; // burun ucu
  mouthC: Pt; // dudakların ortası
  mouthR: Pt; // ekranda sağdaki ağız köşesi
  mouthW: number;
  mouthWTrue: number;
};

/** Bir yüz, fotoğrafın piksel koordinatlarında (kit.ts süsleri bununla çizer). */
export type Face = {
  eyeL: Pt; // ekranda soldaki göz
  eyeR: Pt; // ekranda sağdaki göz
  e: number; // gözler arası gerçek uzaklık
  top: Pt;
  chin: Pt;
  faceW: number;
  faceCx: number;
  m: Mesh;
};

/** Elle çizilen filtreler için: burun ucu merkezli, baş eğimine göre döndürülmüş yerel koordinatlar (x sağa, y aşağı). */
export type LocalFace = { eyeL: Pt; eyeR: Pt; mouth: Pt; earL: Pt; earR: Pt; e: number };

export type Hand = { wrist: Pt; knuckle: Pt }; // bilek ve orta parmak kökü (piksel)

type FaceData = { face: Face; mesh: FaceP; earL: Pt; earR: Pt; expr: Record<string, number> | null };
export type Scene = { faces: FaceData[]; hands: Hand[] };

type L = { x: number; y: number; z: number };
const sub = (a: Pt, b: Pt): Pt => ({ x: a.x - b.x, y: a.y - b.y });
const len = (v: Pt) => Math.hypot(v.x, v.y);

function buildFace(lm: L[], W: number, H: number, expr: FaceData["expr"]): FaceData {
  const P = (i: number): Pt => ({ x: lm[i]!.x * W, y: lm[i]!.y * H });
  const P3 = (i: number) => [lm[i]!.x * W, lm[i]!.y * H, lm[i]!.z * W] as const; // z, x ile aynı ölçekte
  const mid = (a: Pt, b: Pt): Pt => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const mid3 = (i: number, j: number) => P3(i).map((v, k) => (v + P3(j)[k]!) / 2);
  const d3 = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);
  // ekranda soldaki önce
  const ordered = <T>(a: Pt, b: Pt, ta: T, tb: T): [Pt, Pt, T, T] => (a.x <= b.x ? [a, b, ta, tb] : [b, a, tb, ta]);

  const [eyeL, eyeR, eL3, eR3] = ordered(mid(P(33), P(133)), mid(P(362), P(263)), mid3(33, 133), mid3(362, 263));
  const [sideL, sideR, sL3, sR3] = ordered(P(234), P(454), P3(234), P3(454));
  const [, mouthR] = ordered(P(61), P(291), 0, 0);
  const top = P(10);
  const chin = P(152);
  const nose = P(1);
  const mouthC = mid(P(13), P(14));
  const Y = sub(chin, top);
  const X = sub(sideR, sideL);
  const eTrue = Math.max(d3(eL3, eR3), len(sub(eyeR, eyeL)), 4);
  const face: Face = {
    eyeL,
    eyeR,
    e: eTrue,
    top,
    chin,
    faceW: len(X),
    faceCx: (sideL.x + sideR.x) / 2,
    m: {
      E: sub(eyeR, eyeL),
      eTrue,
      Ye: Y,
      X,
      Y,
      trueW: Math.max(d3(sL3, sR3), len(X)),
      top,
      nose,
      mouthC,
      mouthR,
      mouthW: len(sub(P(291), P(61))),
      mouthWTrue: d3(P3(61), P3(291)),
    },
  };
  const arr = (p: Pt): [number, number] => [p.x, p.y];
  const mesh: FaceP = { eyeA: arr(eyeL), eyeB: arr(eyeR), nose: arr(nose), mouth: arr(mouthC), chin: arr(chin), mouthW: face.m.mouthW };
  return { face, mesh, earL: sideL, earR: sideR, expr };
}

/** Fotoğraftaki tüm yüzleri (ağ + ifade) ve elleri bulur. */
export function readScene(det: Detector, photo: HTMLCanvasElement): Scene {
  const { width: W, height: H } = photo;
  const fr = det.face.detect(photo);
  const faces = fr.faceLandmarks.map((lm, i) => {
    const cats = fr.faceBlendshapes?.[i]?.categories;
    const expr = cats ? Object.fromEntries(cats.map(c => [c.categoryName, c.score])) : null;
    return buildFace(lm, W, H, expr);
  });
  let hands: Hand[] = [];
  try {
    hands = (det.hand?.detect(photo).landmarks ?? []).map(lm => ({
      wrist: { x: lm[0]!.x * W, y: lm[0]!.y * H },
      knuckle: { x: lm[9]!.x * W, y: lm[9]!.y * H },
    }));
  } catch (e) {
    console.warn("El bulma başarısız", e);
  }
  return { faces, hands };
}

/** Tek (en büyük) yüzün 5 anahtar noktası ve ifade skorları (results sayfası ve memes.ts için). */
export function readFace(reader: FaceLandmarker, photo: HTMLCanvasElement): { face: FaceP; expr: Record<string, number> | null } | null {
  const faces = readScene({ face: reader, hand: null }, photo).faces;
  if (!faces.length) return null;
  const big = faces.reduce((a, b) => (b.face.faceW > a.face.faceW ? b : a));
  return { face: big.mesh, expr: big.expr };
}

/** Fotoğraftan türetilen sabit sayı [0,1): aynı fotoğraf hep aynı sonucu versin. */
export function seed(canvas: HTMLCanvasElement): number {
  const s = document.createElement("canvas");
  s.width = s.height = 8;
  const c = s.getContext("2d", { willReadFrequently: true })!;
  c.drawImage(canvas, 0, 0, 8, 8);
  let h = 2166136261;
  for (const v of c.getImageData(0, 0, 8, 8).data) h = Math.imul(h ^ v, 16777619);
  return (h >>> 0) / 2 ** 32;
}

/** Elle çizilen filtreyi her yüzün yerel koordinatlarında çağırır. Yana dönüşte yatay eksen daralır. */
function drawLocal(ctx: CanvasRenderingContext2D, fd: FaceData, draw: (ctx: CanvasRenderingContext2D, f: LocalFace) => void) {
  const { m, eyeL, eyeR } = fd.face;
  const angle = Math.atan2(m.E.y, m.E.x);
  const k = Math.min(1, Math.max(0.35, len(m.E) / m.eTrue)); // yan dönüş: yatay kısalma oranı
  const cos = Math.cos(-angle);
  const sin = Math.sin(-angle);
  const n = m.nose;
  const local = (q: Pt): Pt => ({
    x: (cos * (q.x - n.x) - sin * (q.y - n.y)) / k,
    y: sin * (q.x - n.x) + cos * (q.y - n.y),
  });
  ctx.save();
  ctx.translate(n.x, n.y);
  ctx.rotate(angle);
  ctx.scale(k, 1);
  draw(ctx, { eyeL: local(eyeL), eyeR: local(eyeR), mouth: local(m.mouthC), earL: local(fd.earL), earR: local(fd.earR), e: m.eTrue });
  ctx.restore();
}

// ─── Elle çizilen filtreler ───

/**
 * Fotoğrafın (x,y) çevresindeki bölgeyi k kat büyütüp yerine koyar (göz büyütme gibi).
 * (x,y) ve R yüzün yerel koordinatlarında; kenarlar yumuşak geçişli, yapıştırılmış gibi durmaz.
 */
function magnify(ctx: CanvasRenderingContext2D, x: number, y: number, R: number, k: number) {
  const p = ctx.getTransform().transformPoint(new DOMPoint(x, y)); // fotoğraf piksel koordinatı
  const size = Math.max(2, Math.ceil(R * 2));
  const tmp = document.createElement("canvas");
  tmp.width = size;
  tmp.height = size;
  const t = tmp.getContext("2d")!;
  const sr = R / k; // kaynak bölge yarıçapı: küçük bölge büyük daireye yayılır
  t.drawImage(ctx.canvas, p.x - sr, p.y - sr, sr * 2, sr * 2, 0, 0, size, size);
  t.globalCompositeOperation = "destination-in";
  const g = t.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, "#000");
  g.addColorStop(0.6, "#000");
  g.addColorStop(1, "rgba(0,0,0,0)");
  t.fillStyle = g;
  t.fillRect(0, 0, size, size);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(tmp, p.x - size / 2, p.y - size / 2);
  ctx.restore();
}

// Sirk palyaçosu: yüz boyası (göz baklavaları, yanak allığı, kocaman kırmızı boyalı gülüş).
// Peruk ve top burun "The Clown Cat" filtresinde; ikisi birbirine benzemesin diye burada yok.
function drawClown(ctx: CanvasRenderingContext2D, f: LocalFace) {
  const { e } = f;

  // Yanak allığı
  for (const [eye, s] of [
    [f.eyeL, -1],
    [f.eyeR, 1],
  ] as const) {
    const cx = eye.x + s * 0.12 * e;
    const cy = (eye.y + f.mouth.y) / 2 + 0.05 * e;
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, 0.32 * e);
    g.addColorStop(0, "rgba(255,69,58,0.6)");
    g.addColorStop(1, "rgba(255,69,58,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, 0.32 * e, 0, Math.PI * 2);
    ctx.fill();
  }

  // Göz baklavaları: gözün üstünde ve altında birer üçgen (göz açıkta kalır)
  ctx.fillStyle = "rgba(10,132,255,0.6)";
  for (const eye of [f.eyeL, f.eyeR]) {
    for (const dir of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(eye.x, eye.y + dir * 0.75 * e);
      ctx.lineTo(eye.x - 0.16 * e, eye.y + dir * 0.22 * e);
      ctx.lineTo(eye.x + 0.16 * e, eye.y + dir * 0.22 * e);
      ctx.closePath();
      ctx.fill();
    }
  }

  // Boyalı gülüş: ağzın çevresinde, köşeleri yanaklara kıvrılan kalın kırmızı hilal, beyaz çerçeveli
  const m = f.mouth;
  const w = 0.85 * e;
  const smile = () => {
    ctx.beginPath();
    ctx.moveTo(m.x - w, m.y - 0.3 * e);
    ctx.quadraticCurveTo(m.x, m.y + 0.7 * e, m.x + w, m.y - 0.3 * e);
  };
  ctx.lineCap = "round";
  smile();
  ctx.strokeStyle = "rgba(255,255,255,0.9)"; // beyaz çerçeve
  ctx.lineWidth = 0.34 * e;
  ctx.stroke();
  smile();
  ctx.strokeStyle = "rgba(214,40,40,0.9)"; // kalın kırmızı boya
  ctx.lineWidth = 0.24 * e;
  ctx.stroke();
}

// Kibar kedi: kocaman gözler, kedi kulakları, pembe kedi burnu, beyaz bıyık yastıkları, bıyıklar
function drawPoliteCat(ctx: CanvasRenderingContext2D, f: LocalFace) {
  const { e } = f;
  const eyeY = (f.eyeL.y + f.eyeR.y) / 2;
  const eyeX = (f.earL.x + f.earR.x) / 2; // yüzün orta çizgisi: iki yanağın ortası (yan dönünce burun ucu ve gözler kayar)

  // Kocaman gözler: önce fotoğraftaki gözleri büyüt (diğer çizimler bunun üstüne gelir)
  for (const eye of [f.eyeL, f.eyeR]) magnify(ctx, eye.x, eye.y, 0.42 * e, 1.6);

  // Kedi kulakları: alnın hemen üstünde (selfie'de yüz kadrajı doldursa da görünsün), biraz dışa açık
  for (const s of [-1, 1]) {
    ctx.save();
    ctx.translate(eyeX + s * 0.78 * e, eyeY - 0.95 * e);
    ctx.rotate(s * 0.3);
    // dış kulak (beyaz kürk, ince gri kenar)
    ctx.fillStyle = "#f7f4f2";
    ctx.strokeStyle = "rgba(60,60,60,0.45)";
    ctx.lineWidth = 0.035 * e;
    ctx.beginPath();
    ctx.moveTo(-0.4 * e, 0.2 * e);
    ctx.quadraticCurveTo(-0.28 * e, -0.5 * e, 0, -0.78 * e);
    ctx.quadraticCurveTo(0.28 * e, -0.5 * e, 0.4 * e, 0.2 * e);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // iç kulak (pembe)
    ctx.fillStyle = "#f4b3c2";
    ctx.beginPath();
    ctx.moveTo(-0.23 * e, 0.1 * e);
    ctx.quadraticCurveTo(-0.15 * e, -0.35 * e, 0, -0.55 * e);
    ctx.quadraticCurveTo(0.15 * e, -0.35 * e, 0.23 * e, 0.1 * e);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Bıyık yastıkları: burnun altında iki yanda beyaz, tombul yanaklar (o kibar gülümseme)
  for (const s of [-1, 1]) {
    const cx = s * 0.21 * e;
    const cy = 0.3 * e;
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, 0.32 * e);
    g.addColorStop(0, "rgba(255,255,255,0.9)");
    g.addColorStop(0.65, "rgba(255,255,255,0.6)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 0.32 * e, 0.26 * e, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Bıyıklar: her yanda üç çizgi, dışa doğru hafif açılı
  ctx.lineCap = "round";
  ctx.strokeStyle = "rgba(30,30,30,0.85)";
  ctx.lineWidth = 0.035 * e;
  for (const s of [-1, 1]) {
    for (const [y0, y1] of [
      [0.2, 0.05],
      [0.29, 0.29],
      [0.38, 0.54],
    ] as const) {
      ctx.beginPath();
      ctx.moveTo(s * 0.34 * e, y0 * e);
      ctx.quadraticCurveTo(s * 0.78 * e, ((y0 + y1) / 2) * e - 0.04 * e, s * 1.2 * e, y1 * e);
      ctx.stroke();
    }
  }

  // Pembe kedi burnu: yuvarlatılmış ters üçgen
  const n = 0.22 * e;
  ctx.fillStyle = "#f29fb1";
  ctx.beginPath();
  ctx.moveTo(-n, -0.45 * n);
  ctx.quadraticCurveTo(0, -0.8 * n, n, -0.45 * n);
  ctx.quadraticCurveTo(0.2 * n, 0.75 * n, 0, 0.8 * n);
  ctx.quadraticCurveTo(-0.2 * n, 0.75 * n, -n, -0.45 * n);
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.6)";
  ctx.beginPath();
  ctx.ellipse(-0.3 * n, -0.35 * n, 0.25 * n, 0.12 * n, 0, 0, Math.PI * 2);
  ctx.fill();

  // Islak bakış: büyütülmüş her göze iki parlak nokta
  for (const eye of [f.eyeL, f.eyeR]) {
    ctx.fillStyle = "rgba(255,255,255,0.95)";
    ctx.beginPath();
    ctx.arc(eye.x - 0.08 * e, eye.y - 0.08 * e, 0.075 * e, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.75)";
    ctx.beginPath();
    ctx.arc(eye.x + 0.06 * e, eye.y + 0.05 * e, 0.033 * e, 0, Math.PI * 2);
    ctx.fill();
  }
}

// ─── Filtre listesi: src/memes içindeki her meme için bir tane ───

export type FunnyFilter = {
  id: string;
  name: string; // jenerikte görünen rol adı: "as The Clown"
  meme: string; // /memes/<src/memes içindeki dosya adı>
  render: (photo: HTMLCanvasElement, scene: Scene) => Promise<HTMLCanvasElement> | HTMLCanvasElement;
};

const kit = (key: keyof typeof RECIPES, name: string, file?: string): FunnyFilter => ({
  id: key,
  name,
  meme: `/memes/${file ?? RECIPES[key]!.meme}`,
  render: (photo, s) => applyRecipe(photo, (ctx, cb) => s.faces.forEach(f => cb(f.face)), RECIPES[key]!.recipe, s.hands),
});

const fx = (id: string, name: string, file: string, cfg: Cfg): FunnyFilter => ({
  id,
  name,
  meme: `/memes/${file}`,
  // Her yüze ayrı uygulanır; meme yazısı yalnızca bir kez (son yüzde) yazılır
  render: (photo, s) =>
    s.faces.reduce(
      (c, f, i) => applyEffects(c, f.mesh, i === s.faces.length - 1 ? cfg : { ...cfg, captionTop: "", captionBottom: "" }),
      photo,
    ),
});

const drawn = (
  id: string,
  name: string,
  file: string,
  draw: (ctx: CanvasRenderingContext2D, f: LocalFace) => void,
  cap: NonNullable<Recipe["cap"]>,
): FunnyFilter => ({
  id,
  name,
  meme: `/memes/${file}`,
  render: async (photo, s) => {
    const c = document.createElement("canvas");
    c.width = photo.width;
    c.height = photo.height;
    const ctx = c.getContext("2d")!;
    ctx.drawImage(photo, 0, 0);
    for (const f of s.faces) drawLocal(ctx, f, draw);
    await addCaption(c, cap);
    return c;
  },
});

export const FILTERS: FunnyFilter[] = [
  // kit.ts süsleri (yüz ağına oturur, eller bulunursa ellere)
  kit("glamDuck", "Glam Duck"),
  kit("droolCat", "Drooling Cat"),
  kit("clownCat", "The Clown Cat"),
  kit("mindBlown", "Mind-Blown Cat"),
  kit("handsUp", "Hands-Up Cat"),
  kit("heartbreak", "Heartbroken Cat"),
  kit("bigGlasses", "Big-Glasses Cat"),
  kit("boomParty", "Boom Party Cat"),
  kit("peaceSign", "Peace Please Cat"),
  kit("flowerDog", "Flower Dog"),
  kit("muppet", "The Muppet"),
  kit("meadowCat", "Happy Meadow Cat"),
  kit("confused", "Confused Cat"),
  kit("homework", "Crying Paper Cat", "crying_paper_cat.jpg"),
  kit("student", "Crying Student Kitten", "crying_student_kitten.jpg"),
  kit("woke", "Woke-Up Bunny", "woke_bunny.jpg"),
  kit("deadInside", "Dead Inside Dog", "dead_inside_dog.jpg"),
  kit("chill", "Chill Chihuahua", "chill_chihuahua.jpg"),
  kit("sunshine", "Sunshine Chihuahua", "sunshine_chihuahua.jpg"),
  kit("queen", "Queen Dog", "queen_dog.jpg"),
  kit("diva", "Diva Hamster", "diva_hamster.jpg"),
  // effects.ts: yüz çarpıtma + çizilen süsler
  fx("workin", "Workin' Hard Bunny", "workin_bunny.jpg", { eyes: 0.3, nose: 0.3, props: ["glasses"], captionBottom: "workin hard" }),
  fx("horse", "What-a-Week Horse", "week_horse.jpg", {
    chin: 0.9, nose: 0.7, eyes: 0.85, props: ["headphones"], captionTop: "what a week, huh?",
  }),
  // elle çizilenler
  drawn("clown", "The Circus Clown", "clown.jpeg", drawClown, ["honk honk, it's showtime", "mt-pink3d", "bottom"]),
  drawn("polite-cat", "The Polite Cat", "polite-cat.webp", drawPoliteCat, ["please and thank you", "mt-queen", "bottom"]),
];

// ─── Tekrarsız dağıtım ───
// Torba: henüz kullanılmamış filtreler. Hepsi birer kez kullanılmadan hiçbir filtre tekrar gelmez.
// Torba tarayıcıda saklanır: showroom sayfası yenilense de kaldığı yerden devam eder.
const BAG_KEY = "ff-filter-bag";
let bag: string[] = (() => {
  try {
    const ids = JSON.parse(localStorage.getItem(BAG_KEY) ?? "[]") as string[];
    return ids.filter(id => FILTERS.some(f => f.id === id));
  } catch {
    return [];
  }
})();
const saveBag = () => {
  try {
    localStorage.setItem(BAG_KEY, JSON.stringify(bag));
  } catch {}
};
const byId = (id: string) => FILTERS.find(f => f.id === id)!;

/** n kişi için filtre: n ≤ filtre sayısı ise hepsi birbirinden farklıdır. */
export function pickFilters(n: number): FunnyFilter[] {
  // Önce önceki gösterilerden torbada kalanlar kullanılır (yani hepsi bir kez çıkmadan hiçbiri tekrar gelmez).
  // Torba biterse yeni tur başlar ama bu gösteride zaten verilmiş filtreler yeni tura girmez:
  // aynı gösteride (25 kişiye kadar) hiçbir filtre iki kez çıkmaz.
  const out: FunnyFilter[] = [];
  const used = new Set<string>();
  for (let i = 0; i < n; i++) {
    if (bag.length === 0) bag = FILTERS.map(f => f.id).filter(id => !used.has(id));
    if (bag.length === 0) {
      used.clear(); // 25'ten fazla kişi: her filtre bir kez kullanıldı, ikinci tur
      bag = FILTERS.map(f => f.id);
    }
    const id = bag.splice(Math.floor(Math.random() * bag.length), 1)[0]!;
    used.add(id);
    out.push(byId(id));
  }
  saveBag();
  return out;
}

export const pickFilter = () => pickFilters(1)[0]!;

// ─── Fotoğrafa uygulama ───

const MAX_SIDE = 1280;

export async function blobToCanvas(photo: Blob): Promise<HTMLCanvasElement> {
  const bmp = await createImageBitmap(photo, { imageOrientation: "from-image" });
  const k = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * k);
  c.height = Math.round(bmp.height * k);
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  return c;
}

/** Filtreyi tuvale uygular. Model yoksa ya da yüz bulunamazsa kit filtreleri yine de arka plan/yazı ekler. */
export async function filterCanvas(photo: HTMLCanvasElement, filter: FunnyFilter, det: Detector | null) {
  let scene: Scene = { faces: [], hands: [] };
  if (det) {
    try {
      scene = readScene(det, photo);
    } catch (e) {
      console.error("Yüz bulma başarısız", e);
    }
  }
  return { canvas: await filter.render(photo, scene), faces: scene.faces.length };
}

/** Fotoğrafa filtreyi uygular, filtrelenmiş JPEG'i döndürür. */
export async function applyFilter(photo: Blob, filter: FunnyFilter, det: Detector | null): Promise<Blob> {
  const { canvas } = await filterCanvas(await blobToCanvas(photo), filter, det);
  return new Promise((resolve, reject) =>
    canvas.toBlob(b => (b ? resolve(b) : reject(new Error("JPEG üretilemedi"))), "image/jpeg", 0.9),
  );
}
