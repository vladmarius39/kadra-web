// Kadra mannequin: a shaded, sculpted clay figure + painted scenes for each kind of place.
import { layout } from "./poses.js?v=14";

const LIGHT = [-0.55, -0.83]; // light comes from the upper left
const CLAYS = [
  { hi: "#FBF1E4", mid: "#E9D6BF", lo: "#BFA286", line: "rgba(95,72,50,.28)", hair: ["#E2CBAE", "#B79879"] },
  { hi: "#F1DCC3", mid: "#D6B694", lo: "#A27D5C", line: "rgba(80,55,35,.32)", hair: ["#8C6A4E", "#5E4433"] },
  { hi: "#F6EADF", mid: "#E2CCBA", lo: "#B39581", line: "rgba(90,70,55,.28)", hair: ["#C9A98C", "#9C7B60"] },
];
let CLAY = CLAYS[0];

const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
const mul = (a, k) => [a[0] * k, a[1] * k];
const len = (a) => Math.hypot(a[0], a[1]) || 1;
const norm = (a) => mul(a, 1 / len(a));
const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const perp = (a) => [-a[1], a[0]];

/** Gradient across a direction: light side → shadow side. */
function shade(ctx, c, n, r) {
  const clay = CLAY;
  if (n[0] * LIGHT[0] + n[1] * LIGHT[1] < 0) n = mul(n, -1);
  const g = ctx.createLinearGradient(c[0] + n[0] * r, c[1] + n[1] * r, c[0] - n[0] * r, c[1] - n[1] * r);
  g.addColorStop(0, clay.hi); g.addColorStop(0.42, clay.mid); g.addColorStop(1, clay.lo);
  return g;
}

/** A tapered, rounded limb segment from a (radius ra) to b (radius rb). */
function limb(ctx, a, b, ra, rb) {
  const d = norm(sub(b, a)), n = perp(d);
  ctx.beginPath();
  const ang = Math.atan2(n[1], n[0]);
  ctx.arc(a[0], a[1], ra, ang, ang + Math.PI);
  ctx.arc(b[0], b[1], rb, ang + Math.PI, ang + 2 * Math.PI);
  ctx.closePath();
  ctx.fillStyle = shade(ctx, mid(a, b), n, (ra + rb) / 1.6);
  ctx.fill();
  ctx.stroke();
}

function blob(ctx, c, rx, ry, rot) {
  ctx.beginPath(); ctx.ellipse(c[0], c[1], rx, ry, rot, 0, Math.PI * 2);
  const g = ctx.createRadialGradient(c[0] + LIGHT[0] * rx * 0.5, c[1] + LIGHT[1] * ry * 0.5, 0, c[0], c[1], Math.max(rx, ry) * 1.15);
  g.addColorStop(0, CLAY.hi); g.addColorStop(0.55, CLAY.mid); g.addColorStop(1, CLAY.lo);
  ctx.fillStyle = g; ctx.fill(); ctx.stroke();
}

function figure(ctx, j, u, showLegs) {
  ctx.lineWidth = Math.max(0.8, u * 0.0035); ctx.strokeStyle = CLAY.line; ctx.lineJoin = "round";
  const up = norm(sub(j.neck, j.root));            // spine direction (towards head)
  const down = mul(up, -1);

  // legs
  if (showLegs) {
    for (const s of ["left", "right"]) {
      const hip = j[s + "Hip"], knee = j[s + "Knee"], ank = j[s + "Ankle"];
      limb(ctx, hip, knee, u * 0.052, u * 0.034);
      limb(ctx, knee, ank, u * 0.034, u * 0.021);
      const shin = norm(sub(ank, knee));
      const out = s === "left" ? -1 : 1;
      blob(ctx, add(ank, add(mul(shin, u * 0.018), [out * u * 0.012, 0])), u * 0.034, u * 0.017, Math.atan2(shin[1], shin[0]) - Math.PI / 2 + out * 0.25);
    }
  }

  // torso
  const ax = norm(sub(j.rightShoulder, j.leftShoulder));
  const hx = norm(sub(j.rightHip, j.leftHip));
  const sw = len(sub(j.rightShoulder, j.leftShoulder)) / (u * 0.21);  // 1 = facing camera, smaller = turned
  const pad = u * (0.016 + 0.01 * sw);
  const sL = add(add(j.leftShoulder, mul(ax, -pad)), mul(down, u * 0.012)), sR = add(add(j.rightShoulder, mul(ax, pad)), mul(down, u * 0.012));
  const hL = add(j.leftHip, mul(hx, -u * 0.04)), hR = add(j.rightHip, mul(hx, u * 0.04));
  const wL = add(lerp(j.leftShoulder, j.leftHip, 0.62), mul(ax, u * 0.004 * sw)), wR = add(lerp(j.rightShoulder, j.rightHip, 0.62), mul(ax, -u * 0.004 * sw));
  const neckBase = add(j.neck, mul(up, u * 0.012));
  const crotch = add(mid(j.leftHip, j.rightHip), mul(down, u * 0.05));
  ctx.beginPath();
  ctx.moveTo(...sL);
  ctx.bezierCurveTo(...add(sL, mul(up, u * 0.03)), ...add(neckBase, mul(ax, -u * 0.05)), ...neckBase);
  ctx.bezierCurveTo(...add(neckBase, mul(ax, u * 0.05)), ...add(sR, mul(up, u * 0.03)), ...sR);
  ctx.bezierCurveTo(...add(sR, mul(down, u * 0.05)), ...add(wR, mul(up, u * 0.05)), ...wR);
  ctx.bezierCurveTo(...add(wR, mul(down, u * 0.025)), ...add(hR, mul(up, u * 0.03)), ...hR);
  ctx.bezierCurveTo(...add(hR, mul(down, u * 0.05)), ...add(crotch, mul(hx, u * 0.03)), ...crotch);
  ctx.bezierCurveTo(...add(crotch, mul(hx, -u * 0.03)), ...add(hL, mul(down, u * 0.05)), ...hL);
  ctx.bezierCurveTo(...add(hL, mul(up, u * 0.03)), ...add(wL, mul(down, u * 0.025)), ...wL);
  ctx.bezierCurveTo(...add(wL, mul(up, u * 0.05)), ...add(sL, mul(down, u * 0.05)), ...sL);
  ctx.closePath();
  const tc = mid(j.neck, j.root);
  ctx.fillStyle = shade(ctx, tc, ax, u * 0.11 * Math.max(sw, 0.5));
  ctx.fill(); ctx.stroke();
  // soft chest light
  const chest = add(lerp(j.neck, j.root, 0.28), mul(ax, -u * 0.02));
  const cg = ctx.createRadialGradient(chest[0], chest[1], 0, chest[0], chest[1], u * 0.09);
  cg.addColorStop(0, "rgba(255,250,242,.55)"); cg.addColorStop(1, "rgba(255,250,242,0)");
  ctx.save(); ctx.clip(); ctx.fillStyle = cg; ctx.fillRect(chest[0] - u * 0.1, chest[1] - u * 0.1, u * 0.2, u * 0.2); ctx.restore();

  // neck + head
  const hd = norm(sub(j.nose, j.neck));
  const hc = add(j.nose, mul(hd, u * 0.028));
  limb(ctx, add(j.neck, mul(down, u * 0.02)), lerp(j.neck, hc, 0.5), u * 0.03, u * 0.026);
  const rot = Math.atan2(hd[1], hd[0]) + Math.PI / 2;
  ctx.save();
  ctx.translate(...hc); ctx.rotate(rot);
  const rx = u * 0.056, ry = u * 0.07;
  ctx.beginPath(); ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
  const g = ctx.createRadialGradient(-rx * 0.45, -ry * 0.4, 0, 0, 0, ry * 1.2);
  g.addColorStop(0, CLAY.hi); g.addColorStop(0.55, CLAY.mid); g.addColorStop(1, CLAY.lo);
  ctx.fillStyle = g; ctx.fill(); ctx.stroke();
  // sculpted hair: a cap over the top with a soft wave and a low bun
  ctx.beginPath();
  ctx.moveTo(-rx * 1.04, ry * 0.05);
  ctx.bezierCurveTo(-rx * 1.15, -ry * 1.15, rx * 1.15, -ry * 1.15, rx * 1.04, ry * 0.05);
  ctx.bezierCurveTo(rx * 0.7, -ry * 0.35, rx * 0.1, -ry * 0.6, -rx * 0.35, -ry * 0.42);
  ctx.bezierCurveTo(-rx * 0.7, -ry * 0.3, -rx * 0.9, -ry * 0.1, -rx * 1.04, ry * 0.05);
  const hg = ctx.createLinearGradient(-rx, -ry, rx, ry * 0.2);
  hg.addColorStop(0, CLAY.hair[0]); hg.addColorStop(1, CLAY.hair[1]);
  ctx.fillStyle = hg; ctx.fill(); ctx.stroke();
  // faint face plane shadow
  ctx.beginPath(); ctx.ellipse(rx * 0.25, ry * 0.35, rx * 0.5, ry * 0.45, 0, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(150,120,95,.10)"; ctx.fill();
  ctx.restore();

  // arms (on top of the body)
  for (const s of ["left", "right"]) {
    const sh = j[s + "Shoulder"], el = j[s + "Elbow"], wr = j[s + "Wrist"];
    blob(ctx, add(sh, mul(down, u * 0.008)), u * 0.032, u * 0.032, 0);
    limb(ctx, sh, el, u * 0.031, u * 0.023);
    limb(ctx, el, wr, u * 0.024, u * 0.017);
    const fa = norm(sub(wr, el));
    blob(ctx, add(wr, mul(fa, u * 0.022)), u * 0.019, u * 0.03, Math.atan2(fa[1], fa[0]) - Math.PI / 2);
  }
}

function groundShadow(ctx, pose, L) {
  if (pose.framing !== "full") return;
  const u = L.unit;
  for (const j of L.figures) {
    const fy = Math.max(j.leftAnkle[1], j.rightAnkle[1]) + u * 0.03;
    const fx = (j.leftAnkle[0] + j.rightAnkle[0]) / 2;
    const g = ctx.createRadialGradient(fx, fy, 0, fx, fy, u * 0.2);
    g.addColorStop(0, "rgba(40,28,18,.38)"); g.addColorStop(1, "rgba(40,28,18,0)");
    ctx.save(); ctx.translate(fx, fy); ctx.scale(1, 0.22); ctx.translate(-fx, -fy);
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(fx, fy, u * 0.2, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  }
}
/** Soft contact shadow under the feet (full-body poses). */
export function drawGroundShadow(ctx, pose, W, H) { groundShadow(ctx, pose, layout(pose, W, H)); }

/** Draws the sculpted mannequin(s) for a pose. */
export function drawMannequin(ctx, pose, W, H, opts = {}) {
  const { shadow = true, alpha = 1 } = opts;
  const L = layout(pose, W, H);
  const u = L.unit;
  ctx.save();
  ctx.globalAlpha = alpha;
  if (shadow) groundShadow(ctx, pose, L);

  // soft contact glow so the figure separates from busy backgrounds
  ctx.shadowColor = "rgba(60,40,25,.28)"; ctx.shadowBlur = u * 0.04; ctx.shadowOffsetX = u * 0.012; ctx.shadowOffsetY = u * 0.016;
  L.figures.forEach((j, i) => { CLAY = CLAYS[i % CLAYS.length]; figure(ctx, j, u, true); });
  CLAY = CLAYS[0];
  ctx.restore();
  return L;
}

// ---------- scenes ----------
function rng(seed) { let s = 0; for (const c of seed) s = (s * 31 + c.charCodeAt(0)) >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
const vgrad = (ctx, y0, y1, stops) => { const g = ctx.createLinearGradient(0, y0, 0, y1); stops.forEach((c, i) => g.addColorStop(i / (stops.length - 1), c)); return g; };

function hills(ctx, W, y, amp, color, r) {
  ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(0, ctx.canvas.height);
  let x = 0; ctx.lineTo(0, y);
  while (x < W) { const nx = x + W * (0.18 + r() * 0.2); ctx.quadraticCurveTo((x + nx) / 2, y - amp * (0.4 + r()), nx, y + amp * (r() - 0.5) * 0.4); x = nx; }
  ctx.lineTo(W, ctx.canvas.height); ctx.fill();
}
function tree(ctx, x, y, h, color) {
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.moveTo(x, y - h); ctx.lineTo(x + h * 0.22, y); ctx.lineTo(x - h * 0.22, y); ctx.fill();
}
function bokeh(ctx, W, H, n, colors, r, y0 = 0, y1 = 1) {
  for (let i = 0; i < n; i++) {
    const x = r() * W, y = H * (y0 + r() * (y1 - y0)), rad = W * (0.02 + r() * 0.05);
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
    const c = colors[i % colors.length];
    g.addColorStop(0, c + "cc"); g.addColorStop(0.7, c + "55"); g.addColorStop(1, c + "00");
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, rad, 0, Math.PI * 2); ctx.fill();
  }
}

export function drawScene(ctx, spot, W, H, seed = "kadra") {
  const r = rng(seed + spot);
  const hz = H * (0.55 + r() * 0.08);
  switch (spot) {
    case "beach": {
      ctx.fillStyle = vgrad(ctx, 0, hz, ["#9CC3DD", "#D8E6EA", "#F6E2C6"]); ctx.fillRect(0, 0, W, hz);
      const sx = W * (0.2 + r() * 0.6), sg = ctx.createRadialGradient(sx, hz * 0.8, 0, sx, hz * 0.8, W * 0.35);
      sg.addColorStop(0, "rgba(255,240,210,.95)"); sg.addColorStop(1, "rgba(255,240,210,0)"); ctx.fillStyle = sg; ctx.fillRect(0, 0, W, hz);
      ctx.fillStyle = vgrad(ctx, hz, hz + H * 0.12, ["#5F95B0", "#8DBBC9"]); ctx.fillRect(0, hz, W, H * 0.12);
      ctx.strokeStyle = "rgba(255,255,255,.5)"; ctx.lineWidth = 1.5;
      for (let i = 0; i < 10; i++) { const y = hz + r() * H * 0.12, x = r() * W; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + W * 0.1, y); ctx.stroke(); }
      ctx.fillStyle = vgrad(ctx, hz + H * 0.12, H, ["#EFDDBE", "#D9BF96"]); ctx.fillRect(0, hz + H * 0.12, W, H);
      ctx.fillStyle = "rgba(255,255,255,.55)"; ctx.beginPath(); ctx.moveTo(0, hz + H * 0.12);
      for (let x = 0; x <= W; x += W / 8) ctx.quadraticCurveTo(x + W / 16, hz + H * (0.135 + r() * 0.02), x + W / 8, hz + H * 0.12);
      ctx.lineTo(W, hz + H * 0.15); ctx.lineTo(0, hz + H * 0.15); ctx.fill();
      break;
    }
    case "city": case "travel": {
      const night = false;
      ctx.fillStyle = vgrad(ctx, 0, hz, spot === "travel" ? ["#A8C4DB", "#F1E3CB"] : ["#C9D6E0", "#EDE6DC"]); ctx.fillRect(0, 0, W, hz);
      if (spot === "travel") { hills(ctx, W, hz * 0.8, H * 0.22, "#A9B2BC", r); hills(ctx, W, hz * 0.92, H * 0.1, "#8F9AA0", r); }
      let x = -W * 0.05;
      const tones = spot === "travel" ? ["#E9D3B0", "#DDBF95", "#F2E2C8", "#D6B48A"] : ["#CFC7BD", "#BDB3A8", "#D9D1C6", "#A99F95"];
      while (x < W) {
        const bw = W * (0.14 + r() * 0.16), bh = H * (0.2 + r() * 0.35), c = tones[Math.floor(r() * tones.length)];
        ctx.fillStyle = c; ctx.fillRect(x, hz - bh, bw, bh + 2);
        ctx.fillStyle = "rgba(255,255,255,.18)"; ctx.fillRect(x, hz - bh, bw * 0.12, bh);
        ctx.fillStyle = night ? "#FFD58A" : "rgba(70,80,95,.35)";
        for (let wy = hz - bh + H * 0.03; wy < hz - H * 0.04; wy += H * 0.045)
          for (let wx = x + bw * 0.15; wx < x + bw - bw * 0.15; wx += bw * 0.24) ctx.fillRect(wx, wy, bw * 0.12, H * 0.025);
        x += bw + W * 0.01;
      }
      ctx.fillStyle = vgrad(ctx, hz, H, ["#B9B1A6", "#D7D0C6"]); ctx.fillRect(0, hz, W, H - hz);
      ctx.strokeStyle = "rgba(255,255,255,.35)"; ctx.lineWidth = 1;
      for (let i = 1; i < 6; i++) { const y = hz + (H - hz) * (i / 6) ** 1.6; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
      for (let i = -4; i <= 4; i++) { ctx.beginPath(); ctx.moveTo(W / 2 + i * W * 0.05, hz); ctx.lineTo(W / 2 + i * W * 0.35, H); ctx.stroke(); }
      break;
    }
    case "nature": {
      ctx.fillStyle = vgrad(ctx, 0, hz, ["#B7D0DC", "#EAF0E2"]); ctx.fillRect(0, 0, W, hz);
      hills(ctx, W, hz * 0.85, H * 0.15, "#AFC2A9", r);
      for (let i = 0; i < 14; i++) tree(ctx, r() * W, hz + H * 0.02, H * (0.12 + r() * 0.12), "#7D9876");
      hills(ctx, W, hz, H * 0.06, "#93AE85", r);
      for (let i = 0; i < 6; i++) { const x = (i % 2 ? W * 0.88 : W * 0.1) + (r() - 0.5) * W * 0.14; tree(ctx, x, H * (0.75 + r() * 0.2), H * (0.4 + r() * 0.25), i % 2 ? "#5E7B58" : "#6C8A63"); }
      ctx.fillStyle = vgrad(ctx, hz, H, ["#A9BE95", "#7F9A6F"]); ctx.fillRect(0, hz + H * 0.03, W, H);
      ctx.fillStyle = "rgba(225,205,170,.8)"; ctx.beginPath(); ctx.moveTo(W * 0.47, hz + H * 0.03); ctx.lineTo(W * 0.53, hz + H * 0.03); ctx.lineTo(W * 0.78, H); ctx.lineTo(W * 0.22, H); ctx.fill();
      break;
    }
    case "cafe": case "home": case "mirror": case "dinner": {
      const pal = { cafe: ["#E9D7C3", "#D4B796", "#8E6A4E"], home: ["#F0E5DA", "#DCCBBB", "#B59D86"], mirror: ["#E8E6E3", "#D2CEC8", "#A6A09A"], dinner: ["#7A4E43", "#5B3730", "#2E1D1A"] }[spot];
      const fy = H * 0.7;
      ctx.fillStyle = vgrad(ctx, 0, fy, [pal[0], pal[1]]); ctx.fillRect(0, 0, W, fy);
      if (spot === "dinner") bokeh(ctx, W, H, 14, ["#FFC879", "#FFAF6B", "#FFE2A8"], r, 0.05, 0.6);
      else {
        const wx = spot === "mirror" ? W * 0.18 : W * (0.05 + r() * 0.5), ww = spot === "mirror" ? W * 0.64 : W * 0.38, wy = H * 0.1, wh = spot === "mirror" ? fy - H * 0.06 : H * 0.42;
        ctx.fillStyle = spot === "mirror" ? "#C9CDD3" : pal[2]; ctx.fillRect(wx - 6, wy - 6, ww + 12, wh + 12);
        ctx.fillStyle = vgrad(ctx, wy, wy + wh, spot === "mirror" ? ["#F3F4F6", "#DDE1E6"] : ["#FFFDF6", "#E9EEF0"]); ctx.fillRect(wx, wy, ww, wh);
        if (spot !== "mirror") { ctx.fillStyle = pal[2]; ctx.fillRect(wx + ww / 2 - 3, wy, 6, wh); ctx.fillRect(wx, wy + wh / 2 - 3, ww, 6); }
        else { ctx.strokeStyle = "rgba(255,255,255,.7)"; ctx.lineWidth = W * 0.02; ctx.beginPath(); ctx.moveTo(wx + ww * 0.15, wy + wh * 0.35); ctx.lineTo(wx + ww * 0.35, wy + wh * 0.1); ctx.stroke(); }
        const lg = ctx.createLinearGradient(wx, wy, wx + ww * 0.6, fy + H * 0.2);
        lg.addColorStop(0, "rgba(255,248,230,.45)"); lg.addColorStop(1, "rgba(255,248,230,0)");
        ctx.fillStyle = lg; ctx.beginPath(); ctx.moveTo(wx, wy + wh); ctx.lineTo(wx + ww, wy + wh); ctx.lineTo(wx + ww * 1.5, H); ctx.lineTo(wx + ww * 0.3, H); ctx.fill();
        // plant
        const px = wx > W / 2 ? W * 0.1 : W * 0.86;
        ctx.fillStyle = "#B08A6A"; ctx.fillRect(px - W * 0.04, fy - H * 0.08, W * 0.08, H * 0.08);
        ctx.fillStyle = "#7E9A6E";
        for (let i = 0; i < 7; i++) { ctx.beginPath(); ctx.ellipse(px + (r() - 0.5) * W * 0.1, fy - H * (0.12 + r() * 0.12), W * 0.03, H * 0.05, r() * 2 - 1, 0, Math.PI * 2); ctx.fill(); }
      }
      ctx.fillStyle = vgrad(ctx, fy, H, spot === "dinner" ? ["#3A2420", "#22140F"] : ["#C9AE92", "#A88A6E"]); ctx.fillRect(0, fy, W, H - fy);
      ctx.strokeStyle = "rgba(0,0,0,.06)"; ctx.lineWidth = 2;
      for (let i = 1; i < 7; i++) { ctx.beginPath(); ctx.moveTo(0, fy + (H - fy) * (i / 7) ** 1.4); ctx.lineTo(W, fy + (H - fy) * (i / 7) ** 1.4); ctx.stroke(); }
      break;
    }
    case "night": {
      ctx.fillStyle = vgrad(ctx, 0, H, ["#1B1A2E", "#2C2545", "#1A1626"]); ctx.fillRect(0, 0, W, H);
      bokeh(ctx, W, H, 22, ["#FF7BAC", "#7AD7FF", "#FFC46B", "#B38CFF"], r, 0.05, 0.65);
      ctx.fillStyle = vgrad(ctx, hz, H, ["#2A2438", "#151220"]); ctx.fillRect(0, hz + H * 0.08, W, H);
      ctx.fillStyle = "rgba(255,123,172,.18)"; ctx.fillRect(0, hz + H * 0.08, W, 3);
      break;
    }
    default: {
      ctx.fillStyle = vgrad(ctx, 0, H, ["#EDE6DD", "#CFC4B7"]); ctx.fillRect(0, 0, W, H);
    }
  }
  // gentle vignette + film warmth
  const v = ctx.createRadialGradient(W / 2, H * 0.45, W * 0.3, W / 2, H * 0.5, H * 0.75);
  v.addColorStop(0, "rgba(0,0,0,0)"); v.addColorStop(1, "rgba(30,20,10,.22)");
  ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
}
