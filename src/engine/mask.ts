import { makeCanvas } from './doc';

/** Brush falloff: 1 inside the hard core, smooth cosine ramp to 0 at the edge. t = dist/radius. */
export function falloff(t: number, hardness: number): number {
  if (t >= 1) return 0;
  const h = Math.min(0.99, Math.max(0, hardness));
  if (t <= h) return 1;
  const u = (t - h) / (1 - h);
  return 0.5 + 0.5 * Math.cos(Math.PI * u);
}

const tipCache = new Map<string, HTMLCanvasElement>();

/** White brush tip with alpha = falloff, optionally tinted. Diameter in pixels. */
export function brushTip(diameter: number, hardness: number, color = '#ffffff'): HTMLCanvasElement {
  const d = Math.max(1, Math.ceil(diameter));
  const key = `${d}|${hardness.toFixed(2)}|${color}`;
  let tip = tipCache.get(key);
  if (tip) return tip;
  tip = makeCanvas(d, d);
  const c = tip.getContext('2d')!;
  const img = c.createImageData(d, d);
  const r = d / 2;
  const hex = color.replace('#', '');
  const R = parseInt(hex.slice(0, 2), 16), G = parseInt(hex.slice(2, 4), 16), B = parseInt(hex.slice(4, 6), 16);
  for (let y = 0; y < d; y++) for (let x = 0; x < d; x++) {
    const dx = x + 0.5 - r, dy = y + 0.5 - r;
    const a = falloff(Math.sqrt(dx * dx + dy * dy) / r, hardness);
    const i = (y * d + x) * 4;
    img.data[i] = R; img.data[i + 1] = G; img.data[i + 2] = B; img.data[i + 3] = a * 255;
  }
  c.putImageData(img, 0, 0);
  if (tipCache.size > 64) tipCache.clear();
  tipCache.set(key, tip);
  return tip;
}
