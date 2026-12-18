import { doc, activeLayer, composite, makeCanvas, pushHistory, changed, markDirty, createLayer, type Layer } from './doc';
import * as rs from './rust';
import { useEditor } from '../store';

/**
 * Pixel selection: `doc.selection` is a w*h byte mask (255 = selected) or null.
 * Mask math (wand, polygons, feather, grow, combine…) runs in the Rust engine.
 */

export type SelMode = 'replace' | 'add' | 'subtract' | 'intersect';
const OPS: Record<SelMode, rs.SelOp> = { replace: 0, add: 1, subtract: 2, intersect: 3 };

let antsPath: Path2D | null = null;
let maskCanvas: HTMLCanvasElement | null = null;
let cacheFor: Uint8Array | null = null;

/** Effective mode from the options bar, overridden by Shift (add) / Alt (subtract) / both (intersect). */
export function modeFor(shift: boolean, alt: boolean): SelMode {
  if (shift && alt) return 'intersect';
  if (shift) return 'add';
  if (alt) return 'subtract';
  return useEditor.getState().selMode;
}

function invalidate() { cacheFor = null; antsPath = null; maskCanvas = null; }

/** Apply a new mask with a combine mode, recording history. */
export function applyMask(next: Uint8Array, mode: SelMode, label = 'Selection') {
  pushHistory(label);
  const n = doc.width * doc.height;
  if (mode === 'replace') doc.selection = next;
  else if (!doc.selection) doc.selection = mode === 'add' ? next : null;
  else {
    const cur = doc.selection.slice();
    rs.combine(cur, next, OPS[mode]);
    doc.selection = cur;
  }
  if (doc.selection && isEmpty(doc.selection)) doc.selection = null;
  if (doc.selection && doc.selection.length !== n) doc.selection = null;
  invalidate();
  changed(false);
}

function isEmpty(m: Uint8Array) { for (let i = 0; i < m.length; i++) if (m[i]) return false; return true; }

export const hasSelection = () => !!doc.selection;

export function setSelectionRaw(m: Uint8Array | null) { doc.selection = m; invalidate(); }

// ---------------------------------------------------------------- creators

export function selectRect(x: number, y: number, w: number, h: number, mode: SelMode) {
  if (w < 1 || h < 1) return;
  applyMask(rs.polygon([x, y, x + w, y, x + w, y + h, x, y + h], doc.width, doc.height, false), mode, 'Rectangular marquee');
}
export function selectEllipse(x: number, y: number, w: number, h: number, mode: SelMode) {
  if (w < 1 || h < 1) return;
  applyMask(rs.ellipse(x, y, w, h, doc.width, doc.height), mode, 'Elliptical marquee');
}
export function selectPolygon(points: number[], mode: SelMode, label = 'Lasso') {
  if (points.length < 6) return;
  applyMask(rs.polygon(points, doc.width, doc.height, useEditor.getState().selAntiAlias), mode, label);
}

function samplePixels(): Uint8ClampedArray {
  const s = useEditor.getState();
  const src: HTMLCanvasElement = s.sampleAllLayers ? composite() : activeLayer()?.canvas ?? composite();
  return src.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, doc.width, doc.height).data;
}

export function magicWand(x: number, y: number, mode: SelMode) {
  if (x < 0 || y < 0 || x >= doc.width || y >= doc.height) return;
  const s = useEditor.getState();
  const m = rs.wand(samplePixels(), doc.width, doc.height, x, y, s.tolerance, s.contiguous, s.selAntiAlias);
  applyMask(m, mode, 'Magic wand');
}

/** Select > Color Range: every pixel close to the given colour (or the clicked pixel). */
export function colorRange(x: number, y: number, tolerance: number) {
  const m = rs.wand(samplePixels(), doc.width, doc.height, x, y, tolerance, false, true);
  applyMask(m, 'replace', 'Color range');
}

/** Select > Similar: extend the selection with all pixels matching colours at its seed. */
export function selectSimilar() {
  if (!doc.selection) return;
  const [bx, by, bw, bh] = rs.bounds(doc.selection, doc.width, doc.height);
  magicWandGlobal(bx + Math.floor(bw / 2), by + Math.floor(bh / 2));
}
function magicWandGlobal(x: number, y: number) {
  const s = useEditor.getState();
  applyMask(rs.wand(samplePixels(), doc.width, doc.height, x, y, s.tolerance, false, true), 'add', 'Select similar');
}

// Quick selection & selection brush accumulate into a working mask during a stroke.
let working: { mask: Uint8Array; px?: Uint8ClampedArray; erase: boolean; mode: SelMode; base: Uint8Array | null } | null = null;

export function beginSelectStroke(kind: 'quick' | 'selbrush', erase: boolean, mode: SelMode) {
  working = {
    mask: new Uint8Array(doc.width * doc.height),
    px: kind === 'quick' ? samplePixels() : undefined,
    erase, mode, base: doc.selection ? doc.selection.slice() : null,
  };
}

export function selectDab(kind: 'quick' | 'selbrush', x: number, y: number, size: number, hardness: number) {
  if (!working) return;
  const r = size / 2;
  if (kind === 'quick') {
    rs.quickSelect(working.px!, doc.width, doc.height, x, y, r, useEditor.getState().tolerance, working.mask);
  } else {
    const W = doc.width, H = doc.height, m = working.mask;
    for (let yy = Math.max(0, Math.floor(y - r)); yy < Math.min(H, Math.ceil(y + r)); yy++)
      for (let xx = Math.max(0, Math.floor(x - r)); xx < Math.min(W, Math.ceil(x + r)); xx++) {
        const t = Math.hypot(xx + 0.5 - x, yy + 0.5 - y) / r;
        if (t >= 1) continue;
        const h = Math.min(0.99, hardness);
        const v = t <= h ? 255 : (0.5 + 0.5 * Math.cos(Math.PI * (t - h) / (1 - h))) * 255;
        const i = yy * W + xx;
        if (v > m[i]) m[i] = v;
      }
  }
  // live preview: show base combined with the working mask
  const preview = working.base ? working.base.slice() : new Uint8Array(doc.width * doc.height);
  const op: rs.SelOp = working.erase ? 2 : working.base && working.mode !== 'replace' ? OPS[working.mode] : 1;
  rs.combine(preview, working.mask, op);
  doc.selection = preview;
  invalidate();
  markDirty();
}

export function endSelectStroke(kind: 'quick' | 'selbrush') {
  if (!working) return;
  const w = working;
  working = null;
  setSelectionRaw(w.base);
  const mode: SelMode = w.erase ? 'subtract' : w.base ? (w.mode === 'replace' ? 'add' : w.mode) : 'replace';
  applyMask(w.mask, mode, kind === 'quick' ? 'Quick selection' : 'Selection brush');
}

/** Magnetic lasso: snap to the strongest edge near (x, y), reading only a small window. */
export function snapPoint(x: number, y: number, radius = 6): [number, number] {
  const src = useEditor.getState().sampleAllLayers ? null : activeLayer()?.canvas;
  const c = (src ?? composite()).getContext('2d', { willReadFrequently: true })!;
  const x0 = Math.max(0, Math.floor(x) - radius - 2), y0 = Math.max(0, Math.floor(y) - radius - 2);
  const w = Math.min(doc.width - x0, radius * 2 + 5), h = Math.min(doc.height - y0, radius * 2 + 5);
  if (w < 3 || h < 3) return [x, y];
  const px = c.getImageData(x0, y0, w, h).data;
  const [sx, sy] = rs.snapToEdge(px, w, h, x - x0, y - y0, radius);
  return [sx + x0, sy + y0];
}

// ---------------------------------------------------------------- modify

function modify(label: string, fn: (m: Uint8Array) => void) {
  if (!doc.selection) return;
  pushHistory(label);
  const m = doc.selection.slice();
  fn(m);
  doc.selection = isEmpty(m) ? null : m;
  invalidate();
  changed(false);
}
export const selectAll = () => applyMask(new Uint8Array(doc.width * doc.height).fill(255), 'replace', 'Select all');
export const deselect = () => { if (!doc.selection) return; pushHistory('Deselect'); setSelectionRaw(null); changed(false); };
export const invertSelection = () => {
  pushHistory('Invert selection');
  const m = doc.selection ? doc.selection.slice() : new Uint8Array(doc.width * doc.height);
  rs.invert(m);
  doc.selection = isEmpty(m) ? null : m;
  invalidate(); changed(false);
};
export const featherSelection = (r: number) => modify('Feather', (m) => rs.feather(m, doc.width, doc.height, r));
export const growSelection = (px: number) => modify(px > 0 ? 'Expand' : 'Contract', (m) => rs.grow(m, doc.width, doc.height, px));
export const smoothSelection = (r: number) => modify('Smooth', (m) => rs.smooth(m, doc.width, doc.height, r));

// ---------------------------------------------------------------- use

/** Canvas whose alpha is the selection mask (for compositing). */
export function selectionCanvas(): HTMLCanvasElement | null {
  const m = doc.selection;
  if (!m) return null;
  if (maskCanvas && cacheFor === m) return maskCanvas;
  const c = makeCanvas(doc.width, doc.height);
  const img = new ImageData(doc.width, doc.height);
  for (let i = 0; i < m.length; i++) img.data[i * 4 + 3] = m[i];
  c.getContext('2d')!.putImageData(img, 0, 0);
  maskCanvas = c; cacheFor = m; antsPath = null;
  return c;
}

/** Restrict a finished edit to the selection: layer = lerp(before, layer, mask). */
export function clipToSelection(layer: Layer, before: HTMLCanvasElement) {
  const mc = selectionCanvas();
  if (!mc) return;
  const inside = makeCanvas(layer.canvas.width, layer.canvas.height);
  const ic = inside.getContext('2d')!;
  ic.drawImage(layer.canvas, 0, 0);
  ic.globalCompositeOperation = 'destination-in';
  ic.drawImage(mc, 0, 0);
  const lc = layer.ctx;
  lc.globalCompositeOperation = 'copy';
  lc.drawImage(before, 0, 0);
  lc.globalCompositeOperation = 'destination-out';
  lc.drawImage(mc, 0, 0);
  lc.globalCompositeOperation = 'source-over';
  lc.drawImage(inside, 0, 0);
}

/** Mask a stroke buffer to the selection before it is merged/previewed. */
export function maskBuffer(buf: HTMLCanvasElement) {
  const mc = selectionCanvas();
  if (!mc) return;
  const c = buf.getContext('2d')!;
  c.globalCompositeOperation = 'destination-in';
  c.drawImage(mc, 0, 0);
  c.globalCompositeOperation = 'source-over';
}

export function clearSelected() {
  const l = activeLayer();
  if (!l) return;
  pushHistory('Clear', [l.id]);
  delete l.text;
  const mc = selectionCanvas();
  l.ctx.globalCompositeOperation = 'destination-out';
  if (mc) l.ctx.drawImage(mc, 0, 0); else l.ctx.fillRect(0, 0, doc.width, doc.height);
  l.ctx.globalCompositeOperation = 'source-over';
  changed();
}

export function fillSelected(color: string) {
  const l = activeLayer();
  if (!l) return;
  pushHistory('Fill', [l.id]);
  delete l.text;
  const tmp = makeCanvas(doc.width, doc.height), t = tmp.getContext('2d')!;
  t.fillStyle = color; t.fillRect(0, 0, doc.width, doc.height);
  const mc = selectionCanvas();
  if (mc) { t.globalCompositeOperation = 'destination-in'; t.drawImage(mc, 0, 0); }
  l.ctx.drawImage(tmp, 0, 0);
  changed();
}

/** Layer via copy / cut: selected pixels of the active layer become a new layer. */
export function layerVia(cut: boolean) {
  const l = activeLayer();
  if (!l) return;
  pushHistory(cut ? 'Layer via cut' : 'Layer via copy', cut ? [l.id] : []);
  const n = createLayer(`${l.name} ${cut ? 'cut' : 'copy'}`, doc.width, doc.height, l.canvas);
  const mc = selectionCanvas();
  if (mc) {
    n.ctx.globalCompositeOperation = 'destination-in'; n.ctx.drawImage(mc, 0, 0); n.ctx.globalCompositeOperation = 'source-over';
    if (cut) { l.ctx.globalCompositeOperation = 'destination-out'; l.ctx.drawImage(mc, 0, 0); l.ctx.globalCompositeOperation = 'source-over'; }
  }
  doc.layers.splice(doc.layers.indexOf(l) + 1, 0, n);
  doc.activeId = n.id;
  changed();
}

/** Marching-ants outline: boundary edges between in (≥128) and out pixels, merged into runs. */
export function antsOutline(): Path2D | null {
  const m = doc.selection;
  if (!m) return null;
  if (antsPath && cacheFor === m) return antsPath;
  selectionCanvas();
  const W = doc.width, H = doc.height;
  const p = new Path2D();
  const at = (x: number, y: number) => (x >= 0 && y >= 0 && x < W && y < H ? m[y * W + x] >= 128 : false);
  for (let y = 0; y <= H; y++) {          // horizontal edges
    let run = -1;
    for (let x = 0; x <= W; x++) {
      const edge = x < W && at(x, y - 1) !== at(x, y);
      if (edge && run < 0) run = x;
      if (!edge && run >= 0) { p.moveTo(run, y); p.lineTo(x, y); run = -1; }
    }
  }
  for (let x = 0; x <= W; x++) {          // vertical edges
    let run = -1;
    for (let y = 0; y <= H; y++) {
      const edge = y < H && at(x - 1, y) !== at(x, y);
      if (edge && run < 0) run = y;
      if (!edge && run >= 0) { p.moveTo(x, run); p.lineTo(x, y); run = -1; }
    }
  }
  antsPath = p;
  return p;
}

export function selectionBounds(): [number, number, number, number] {
  return doc.selection ? rs.bounds(doc.selection, doc.width, doc.height) : [0, 0, doc.width, doc.height];
}
