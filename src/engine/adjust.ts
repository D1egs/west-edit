import { doc, activeLayer, makeCanvas, pushHistory, changed } from './doc';
import * as rs from './rust';
import { useEditor, DEFAULT_ADJUST, isIdentity, type AdjustParams } from '../store';

/**
 * Adjustments and filters, computed by the Rust engine. While sliders move, a
 * proxy (long side ≤ 1600 px) is processed so feedback stays immediate; "Apply"
 * processes the full-resolution layer, confined to the selection if there is one.
 */

const PROXY = 1600;

function hex(c: string) { const n = parseInt(c.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }

function gradient(from: string, to: string) {
  const a = hex(from), b = hex(to), g = new Uint8Array(768);
  for (let i = 0; i < 256; i++) for (let c = 0; c < 3; c++) g[i * 3 + c] = Math.round(a[c] + (b[c] - a[c]) * (i / 255));
  return g;
}

/** Process RGBA pixels in place. `scale` shrinks pixel-radius filters for proxies. */
export function processPixels(px: Uint8ClampedArray, w: number, h: number, a: AdjustParams, mask: Uint8Array | null, scale = 1) {
  if (a.skin > 0) rs.skinSmooth(px, w, h, Math.max(1, Math.round(6 * scale)), a.skin / 100, mask);
  if (a.blur > 0) rs.gaussian(px, w, h, Math.max(0.5, (a.blur / 2) * scale), mask);
  if (a.sharpen > 0) rs.unsharp(px, w, h, Math.max(1, 1.6 * scale), (a.sharpen / 100) * 1.5, mask);
  const curveIdentity = a.curve.length === 2 && a.curve[0][1] === 0 && a.curve[1][1] === 255;
  let luts: Uint8Array | null = null;
  if (!curveIdentity) {
    luts = new Uint8Array(1024);
    luts.set(rs.curveLut(a.curve), 0);
    for (let c = 1; c < 4; c++) for (let i = 0; i < 256; i++) luts[c * 256 + i] = i;
  }
  rs.adjust(px, w, h, {
    exposure: a.exposure, brightness: a.brightness, contrast: a.contrast, saturation: a.saturation, vibrance: a.vibrance,
    hue: a.hue, temperature: a.temperature, tint: a.tint, vignette: a.vignette, grain: a.grain,
    levelsBlack: a.levelsBlack, levelsWhite: a.levelsWhite, levelsGamma: a.levelsGamma,
  }, luts, mask);
  if (a.gradientMap > 0) rs.gradientMap(px, gradient(a.gradFrom, a.gradTo), a.gradientMap / 100, mask);
}

function scaledMask(w: number, h: number): Uint8Array | null {
  const m = doc.selection;
  if (!m) return null;
  if (w === doc.width && h === doc.height) return m;
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const sy = Math.min(doc.height - 1, Math.floor((y * doc.height) / h));
    for (let x = 0; x < w; x++) out[y * w + x] = m[sy * doc.width + Math.min(doc.width - 1, Math.floor((x * doc.width) / w))];
  }
  return out;
}

let cache: { key: string; canvas: HTMLCanvasElement } | null = null;

/** Preview canvas (proxy resolution) for the active layer, or null when there's nothing to show. */
export function adjustPreview(): { id: string; source: HTMLCanvasElement } | null {
  const s = useEditor.getState();
  if (s.tool !== 'adjust' || isIdentity(s.adjust)) return null;
  const l = activeLayer();
  if (!l) return null;
  const key = `${l.id}|${doc.epoch}|${doc.selection ? doc.selection.length : 0}|${JSON.stringify(s.adjust)}`;
  if (cache?.key === key) return { id: l.id, source: cache.canvas };
  const k = Math.min(1, PROXY / Math.max(l.canvas.width, l.canvas.height));
  const w = Math.max(1, Math.round(l.canvas.width * k)), h = Math.max(1, Math.round(l.canvas.height * k));
  const c = cache?.canvas && cache.canvas.width === w && cache.canvas.height === h ? cache.canvas : makeCanvas(w, h);
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.globalCompositeOperation = 'copy';
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(l.canvas, 0, 0, w, h);
  ctx.globalCompositeOperation = 'source-over';
  const img = ctx.getImageData(0, 0, w, h);
  processPixels(img.data, w, h, s.adjust, scaledMask(w, h), k);
  ctx.putImageData(img, 0, 0);
  cache = { key, canvas: c };
  return { id: l.id, source: c };
}

export function applyAdjustments() {
  const s = useEditor.getState();
  const l = activeLayer();
  if (!l || isIdentity(s.adjust)) return;
  pushHistory('Adjustments', [l.id]);
  delete l.text;
  const { width: w, height: h } = l.canvas;
  const img = l.ctx.getImageData(0, 0, w, h);
  processPixels(img.data, w, h, s.adjust, doc.selection, 1);
  l.ctx.putImageData(img, 0, 0);
  s.set({ adjust: { ...DEFAULT_ADJUST } });
  cache = null;
  changed();
}
