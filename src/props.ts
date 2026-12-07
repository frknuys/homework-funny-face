// Meme süsleri: yüzün eksenine göre döner/ölçeklenir.
// Birim = göz arası mesafe, orijin = gözlerin ortası, x = gözlerin ekseni, y = aşağı. ch = çenenin y'si (birim).

type C2 = CanvasRenderingContext2D;

const star4 = (c: C2, x: number, y: number, r: number) => {
  c.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4 - Math.PI / 2;
    const rr = i % 2 ? r * 0.28 : r;
    c.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  c.closePath();
  c.fill();
};

const PROPS: Record<string, (c: C2, ch: number) => void> = {
  bow(c) {
    c.save();
    c.translate(0.65, -1.65);
    c.rotate(-0.2);
    c.fillStyle = "rgb(232,180,176)";
    c.strokeStyle = "rgb(190,130,128)";
    c.lineWidth = 0.025;
    for (const k of [-1, 1]) {
      c.beginPath();
      c.moveTo(0, 0);
      c.quadraticCurveTo(k * 0.5, -0.38, k * 0.48, 0.05);
      c.quadraticCurveTo(k * 0.42, 0.42, 0, 0);
      c.fill();
      c.stroke();
    }
    c.fillStyle = "rgb(246,220,214)";
    c.beginPath();
    c.ellipse(0, 0, 0.09, 0.13, 0, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    c.restore();
  },
  earphone(c, ch) {
    c.lineCap = "round";
    c.strokeStyle = "rgba(0,0,0,0.25)";
    c.lineWidth = 0.05;
    c.beginPath();
    c.moveTo(1.1, 0.5);
    c.bezierCurveTo(1.0, 1.1, 0.7, ch, 0.35, ch + 0.5);
    c.stroke();
    c.strokeStyle = "white";
    c.lineWidth = 0.035;
    c.stroke();
    c.fillStyle = "white";
    c.strokeStyle = "rgba(0,0,0,0.3)";
    c.lineWidth = 0.015;
    c.beginPath();
    c.ellipse(1.1, 0.15, 0.11, 0.17, 0.1, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    c.beginPath();
    c.roundRect(1.07, 0.15, 0.06, 0.4, 0.03);
    c.fill();
    c.stroke();
  },
  glasses(c) {
    c.strokeStyle = "rgb(95,25,40)";
    c.lineWidth = 0.07;
    c.fillStyle = "rgba(255,255,255,0.14)";
    for (const sx of [-0.5, 0.5]) {
      c.beginPath();
      c.roundRect(sx - 0.4, -0.27, 0.8, 0.54, 0.12);
      c.fill();
      c.stroke();
    }
    c.beginPath();
    c.moveTo(-0.1, -0.05);
    c.lineTo(0.1, -0.05);
    c.moveTo(-0.9, -0.05);
    c.lineTo(-1.2, -0.02);
    c.moveTo(0.9, -0.05);
    c.lineTo(1.2, -0.02);
    c.stroke();
  },
  shades(c) {
    c.fillStyle = "rgb(18,18,20)";
    c.strokeStyle = "rgb(18,18,20)";
    c.lineWidth = 0.05;
    for (const sx of [-0.5, 0.5]) {
      c.beginPath();
      c.roundRect(sx - 0.38, -0.14, 0.76, 0.3, 0.1);
      c.fill();
    }
    c.beginPath();
    c.moveTo(-0.12, -0.06);
    c.lineTo(0.12, -0.06);
    c.moveTo(-0.88, -0.05);
    c.lineTo(-1.2, -0.02);
    c.moveTo(0.88, -0.05);
    c.lineTo(1.2, -0.02);
    c.stroke();
    c.strokeStyle = "rgba(255,255,255,0.5)";
    c.lineWidth = 0.025;
    for (const sx of [-0.5, 0.5]) {
      c.beginPath();
      c.moveTo(sx - 0.25, -0.07);
      c.lineTo(sx - 0.05, -0.07);
      c.stroke();
    }
  },
  cateye(c) {
    for (const sx of [-0.5, 0.5]) {
      c.beginPath();
      c.ellipse(sx, 0, 0.44, 0.27, sx > 0 ? -0.35 : 0.35, 0, Math.PI * 2);
      c.fillStyle = "rgba(55,35,35,0.92)";
      c.fill();
      c.strokeStyle = "white";
      c.lineWidth = 0.08;
      c.stroke();
    }
    c.beginPath();
    c.moveTo(-0.1, -0.05);
    c.lineTo(0.1, -0.05);
    c.stroke();
  },
  partyhat(c) {
    c.save();
    c.beginPath();
    c.moveTo(-0.6, -1.5);
    c.lineTo(0, -2.85);
    c.lineTo(0.6, -1.5);
    c.closePath();
    c.clip();
    const cols = ["rgb(240,210,80)", "rgb(120,60,170)", "rgb(80,170,90)", "rgb(240,120,60)"];
    for (let i = 0; i < 8; i++) {
      c.fillStyle = cols[i % 4]!;
      c.fillRect(-0.6, -2.9 + i * 0.18, 1.2, 0.18);
    }
    c.restore();
    c.fillStyle = "rgb(250,240,220)";
    c.beginPath();
    c.ellipse(0, -1.5, 0.52, 0.07, 0, 0, Math.PI * 2);
    c.fill();
    c.beginPath();
    c.arc(0, -2.87, 0.1, 0, Math.PI * 2);
    c.fill();
  },
  cowboy(c) {
    c.fillStyle = "rgb(245,140,185)";
    c.strokeStyle = "rgb(210,95,150)";
    c.lineWidth = 0.025;
    c.beginPath();
    c.moveTo(-0.55, -1.5);
    c.quadraticCurveTo(-0.65, -2.25, -0.3, -2.3);
    c.quadraticCurveTo(0, -2.0, 0.3, -2.3);
    c.quadraticCurveTo(0.65, -2.25, 0.55, -1.5);
    c.closePath();
    c.fill();
    c.stroke();
    c.fillStyle = "rgb(240,120,170)";
    c.beginPath();
    c.ellipse(0, -1.5, 1.15, 0.22, 0, 0, Math.PI * 2);
    c.fill();
    c.stroke();
  },
  tears(c) {
    for (const sx of [-0.52, 0.52]) {
      c.fillStyle = "rgb(60,170,255)";
      c.strokeStyle = "rgb(30,110,210)";
      c.lineWidth = 0.02;
      c.beginPath();
      c.moveTo(sx, 0.3);
      c.bezierCurveTo(sx - 0.2, 0.62, sx - 0.14, 0.9, sx, 0.9);
      c.bezierCurveTo(sx + 0.14, 0.9, sx + 0.2, 0.62, sx, 0.3);
      c.fill();
      c.stroke();
      c.fillStyle = "rgba(255,255,255,0.7)";
      c.beginPath();
      c.ellipse(sx - 0.05, 0.66, 0.03, 0.08, 0, 0, Math.PI * 2);
      c.fill();
    }
  },
  suit(c, ch) {
    const y = ch + 0.25;
    c.fillStyle = "rgb(45,45,52)";
    c.beginPath();
    c.moveTo(-1.0, y);
    c.lineTo(1.0, y);
    c.lineTo(2.1, y + 3);
    c.lineTo(-2.1, y + 3);
    c.closePath();
    c.fill();
    c.fillStyle = "rgb(245,245,245)";
    c.beginPath();
    c.moveTo(-0.38, y);
    c.lineTo(0.38, y);
    c.lineTo(0, y + 1.1);
    c.closePath();
    c.fill();
    c.fillStyle = "rgb(205,30,35)";
    c.beginPath();
    c.moveTo(-0.1, y + 0.08);
    c.lineTo(0.1, y + 0.08);
    c.lineTo(0.08, y + 0.25);
    c.lineTo(0.2, y + 1.2);
    c.lineTo(0, y + 1.45);
    c.lineTo(-0.2, y + 1.2);
    c.lineTo(-0.08, y + 0.25);
    c.closePath();
    c.fill();
  },
  headphones(c) {
    c.strokeStyle = "rgb(25,25,28)";
    c.lineWidth = 0.11;
    c.beginPath();
    c.ellipse(0, -0.1, 1.35, 1.85, 0, Math.PI, Math.PI * 2);
    c.stroke();
    c.fillStyle = "rgb(25,25,28)";
    for (const sx of [-1.35, 1.35]) {
      c.beginPath();
      c.roundRect(sx - 0.17, -0.05, 0.34, 0.7, 0.14);
      c.fill();
    }
  },
  hair(c) {
    c.lineCap = "round";
    for (const [w, col] of [
      [0.045, "rgba(0,0,0,0.25)"],
      [0.02, "rgba(255,255,255,0.95)"],
    ] as const) {
      c.strokeStyle = col;
      c.lineWidth = w;
      for (let i = 0; i < 24; i++) {
        const a = -Math.PI / 2 + (i / 23 - 0.5) * 2.3;
        const x = Math.cos(a) * 1.0;
        const y = -0.2 + Math.sin(a) * 1.7;
        const L = 0.5 + 0.5 * (((i * 7) % 5) / 5);
        c.beginPath();
        c.moveTo(x, y);
        c.quadraticCurveTo(x + Math.cos(a) * L * 0.5 + 0.1 * ((i % 3) - 1), y + Math.sin(a) * L * 0.5, x + Math.cos(a) * L, y + Math.sin(a) * L);
        c.stroke();
      }
    }
  },
  comb(c) {
    c.fillStyle = "rgb(225,30,50)";
    c.strokeStyle = "rgb(150,15,30)";
    c.lineWidth = 0.02;
    [-0.36, -0.12, 0.12, 0.36].forEach((x, i) => {
      c.beginPath();
      c.arc(x, -1.7 - (i % 3 === 1 ? 0.06 : 0), 0.14, 0, Math.PI * 2);
      c.fill();
      c.stroke();
    });
  },
  rainbow(c) {
    c.lineWidth = 0.1;
    ["rgb(255,90,90)", "rgb(255,190,80)", "rgb(255,240,120)", "rgb(120,220,140)", "rgb(120,170,255)"].forEach((col, i) => {
      c.strokeStyle = col;
      c.globalAlpha = 0.6;
      c.beginPath();
      c.arc(0, 0.1, 2.6 - i * 0.1, Math.PI * 1.08, Math.PI * 1.92);
      c.stroke();
    });
    c.globalAlpha = 1;
  },
  sparkles(c) {
    c.fillStyle = "white";
    const spots: [number, number, number][] = [
      [-1.7, -1.2, 0.2],
      [1.8, -0.9, 0.16],
      [-1.5, 0.9, 0.14],
      [1.6, 1.1, 0.2],
      [0.9, -2, 0.15],
      [-0.6, -2, 0.12],
    ];
    for (const [x, y, r] of spots) star4(c, x, y, r);
  },
  sunrays(c) {
    c.fillStyle = "rgb(255,215,70)";
    c.strokeStyle = "rgb(245,165,40)";
    c.lineWidth = 0.025;
    for (let i = 0; i < 14; i++) {
      const a = (i * Math.PI * 2) / 14;
      const b = 0.17;
      c.beginPath();
      c.moveTo(Math.cos(a - b) * 1.5, 0.1 + Math.sin(a - b) * 2.3);
      c.lineTo(Math.cos(a) * 2.6, 0.1 + Math.sin(a) * 3.3);
      c.lineTo(Math.cos(a + b) * 1.5, 0.1 + Math.sin(a + b) * 2.3);
      c.closePath();
      c.fill();
      c.stroke();
    }
  },
  hood(c) {
    c.strokeStyle = "rgb(82,82,88)";
    c.lineWidth = 0.5;
    c.beginPath();
    c.ellipse(0, 0.1, 1.55, 2.3, 0, 0, Math.PI * 2);
    c.stroke();
    c.strokeStyle = "rgba(0,0,0,0.3)";
    c.lineWidth = 0.02;
    for (let i = 0; i < 60; i++) {
      const a = (i / 60) * Math.PI * 2;
      c.beginPath();
      c.moveTo(Math.cos(a) * 1.3, 0.1 + Math.sin(a) * 2.05);
      c.lineTo(Math.cos(a + 0.12) * 1.8, 0.1 + Math.sin(a + 0.12) * 2.55);
      c.stroke();
    }
  },
};

// Fotoğrafın alt kenarında yanan alevler (yüze bağlı değil)
function flame(ctx: C2, phase: number) {
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  for (let i = 0; i < 6; i++) {
    const x = i * W * 0.07 + W * 0.03;
    const h = H * (0.22 + 0.12 * Math.sin(i * 2.1 + phase));
    const w = W * 0.09;
    const g = ctx.createLinearGradient(0, H, 0, H - h);
    g.addColorStop(0, "rgb(255,235,120)");
    g.addColorStop(0.45, "rgb(255,140,30)");
    g.addColorStop(1, "rgba(220,40,20,0.85)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(x - w, H);
    ctx.bezierCurveTo(x - w, H - h * 0.4, x - w * 0.2, H - h * 0.6, x, H - h);
    ctx.bezierCurveTo(x + w * 0.2, H - h * 0.6, x + w, H - h * 0.4, x + w, H);
    ctx.closePath();
    ctx.fill();
  }
}

const ORDER = ["sunrays", "rainbow", "hood", "suit", "hair", "headphones", "comb", "partyhat", "cowboy", "bow", "glasses", "shades", "cateye", "tears", "earphone", "sparkles"];

export function drawProps(
  ctx: CanvasRenderingContext2D,
  g: { mid: [number, number]; d: number; chin: [number, number]; eyeA: [number, number]; eyeB: [number, number] },
  names: string[],
  phase: number,
) {
  const ch = Math.hypot(g.mid[0] - g.chin[0], g.mid[1] - g.chin[1]) / g.d;
  const ang = Math.atan2(g.eyeB[1] - g.eyeA[1], g.eyeB[0] - g.eyeA[0]);
  for (const n of ORDER) {
    if (!names.includes(n)) continue;
    ctx.save();
    ctx.translate(g.mid[0], g.mid[1]);
    ctx.rotate(ang);
    ctx.scale(g.d, g.d);
    PROPS[n]!(ctx, ch);
    ctx.restore();
  }
  if (names.includes("flame")) flame(ctx, phase);
}
