// 18 colour tones, applied per pixel (works in every iPhone browser).
export const TONES = [
  { id: "original", name: "Original" },
  { id: "golden", name: "Golden Hour", contrast: 1.05, saturation: 1.1, warmth: 0.7, wash: [1, 0.75, 0.4, 0.18] },
  { id: "honey", name: "Honey", saturation: 0.95, warmth: 0.5, fade: 0.05 },
  { id: "coastal", name: "Coastal", saturation: 1.05, brightness: 0.03, warmth: -0.4, wash: [0.5, 0.8, 1, 0.12] },
  { id: "film200", name: "Film 200", contrast: 0.95, saturation: 0.9, warmth: 0.2, fade: 0.08, vignette: 0.4 },
  { id: "rose", name: "Faded Rose", saturation: 0.85, tint: 0.3, fade: 0.12, wash: [1, 0.7, 0.75, 0.15] },
  { id: "velvet", name: "Velvet", exposure: -0.15, contrast: 1.15, saturation: 1.15, vignette: 0.6 },
  { id: "ink", name: "Ink", contrast: 1.25, mono: "noir" },
  { id: "silver", name: "Silver", contrast: 0.95, fade: 0.06, mono: "mono" },
  { id: "sepia", name: "Old Letter", fade: 0.05, vignette: 0.5, mono: "sepia" },
  { id: "tealamber", name: "Teal & Amber", contrast: 1.1, warmth: 0.3, wash: [0.2, 0.6, 0.6, 0.15] },
  { id: "pastel", name: "Pastel", contrast: 0.9, saturation: 0.75, brightness: 0.06, fade: 0.1 },
  { id: "matte", name: "Matte", contrast: 0.88, saturation: 0.95, fade: 0.14 },
  { id: "crisp", name: "Crisp", exposure: 0.1, contrast: 1.12, vibrance: 0.4 },
  { id: "bluehour", name: "Blue Hour", exposure: -0.1, saturation: 0.9, warmth: -0.6, wash: [0.3, 0.4, 0.9, 0.12] },
  { id: "olive", name: "Olive", saturation: 0.85, warmth: 0.1, tint: -0.2, wash: [0.6, 0.75, 0.55, 0.15] },
  { id: "bloom", name: "Bloom", contrast: 0.95, saturation: 1.1, brightness: 0.05, wash: [1, 0.85, 0.9, 0.2] },
  { id: "moody", name: "Moody", exposure: -0.2, contrast: 1.1, saturation: 0.8, warmth: -0.1, vignette: 0.8 },
];

const soft = (b, s) => s < 0.5 ? b - (1 - 2 * s) * b * (1 - b) : b + (2 * s - 1) * (Math.sqrt(b) - b);
const clamp = (v) => v < 0 ? 0 : v > 1 ? 1 : v;

/** Returns a new canvas with the tone applied to the source canvas. */
export function applyTone(src, tone) {
  const out = document.createElement("canvas");
  out.width = src.width; out.height = src.height;
  const ctx = out.getContext("2d");
  ctx.drawImage(src, 0, 0);
  if (!tone || tone.id === "original") return out;
  const img = ctx.getImageData(0, 0, out.width, out.height);
  const d = img.data;
  const ex = Math.pow(2, tone.exposure || 0), con = tone.contrast ?? 1, sat = tone.saturation ?? 1, bri = tone.brightness || 0;
  const w = tone.warmth || 0, t = tone.tint || 0, fade = tone.fade || 0, vib = tone.vibrance || 0;
  const gr = (1 + 0.08 * w + 0.03 * t) * (1 - fade), gg = (1 + 0.02 * w - 0.06 * t) * (1 - fade), gb = (1 - 0.10 * w + 0.03 * t) * (1 - fade);
  const wash = tone.wash, mix = wash ? Math.min(1, wash[3] * 2.5) : 0;
  const vig = tone.vignette || 0, cx = out.width / 2, cy = out.height / 2, maxd = cx * cx + cy * cy;
  const W = out.width;
  for (let i = 0; i < d.length; i += 4) {
    let r = d[i] / 255 * ex, g = d[i + 1] / 255 * ex, b = d[i + 2] / 255 * ex;
    r += bri; g += bri; b += bri;
    r = (r - 0.5) * con + 0.5; g = (g - 0.5) * con + 0.5; b = (b - 0.5) * con + 0.5;
    let l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    let s = sat;
    if (vib) { const mx = Math.max(r, g, b), mn = Math.min(r, g, b); s *= 1 + vib * (1 - (mx - mn)); }
    r = l + (r - l) * s; g = l + (g - l) * s; b = l + (b - l) * s;
    r = r * gr + fade * 0.9; g = g * gg + fade * 0.85; b = b * gb + fade * 0.8;
    r = clamp(r); g = clamp(g); b = clamp(b);
    if (wash) {
      r += (soft(r, wash[0]) - r) * mix; g += (soft(g, wash[1]) - g) * mix; b += (soft(b, wash[2]) - b) * mix;
    }
    if (tone.mono) {
      l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      if (tone.mono === "sepia") { r = l * 1.07 + 0.05; g = l * 0.95 + 0.02; b = l * 0.78; }
      else { r = g = b = l; }
    }
    if (vig) {
      const p = i / 4, x = p % W - cx, y = Math.floor(p / W) - cy;
      const f = 1 - vig * 0.6 * ((x * x + y * y) / maxd);
      r *= f; g *= f; b *= f;
    }
    d[i] = clamp(r) * 255; d[i + 1] = clamp(g) * 255; d[i + 2] = clamp(b) * 255;
  }
  ctx.putImageData(img, 0, 0);
  return out;
}
