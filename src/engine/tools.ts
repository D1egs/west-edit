import { faceDown, faceMove, faceUp } from './face';
import { doc, activeLayer, pushHistory, changed, markDirty, makeCanvas, setActive, rasterize, type Layer } from './doc';
import { preview, view } from './view';
import { brushTip, falloff } from './mask';
import { settings as prefs } from '../settings';

/** Latest pen pressure (1 for mouse and touch). */
export const pen = { pressure: 1 };
import { liquifyDab, liquifyAdopt } from './liquify';
import { translateLayer, applyCrop, transformObject } from './transform';
import { textAt, addTextLayer, defaultText } from './text';
import { contentBounds, hitHandle, selectAt, type Handle, type Box } from './objects';
import { useEditor, type ToolId, type Rect } from '../store';
import { isSelectTool, selectDown, selectMove, selectUp } from './selectTools';
import { clipToSelection, maskBuffer } from './selection';

/**
 * Pointer-driven tools. Strokes are interpolated into evenly spaced "dabs".
 * - brush / eraser / clone paint into a stroke buffer composited at the tool opacity
 *   (so overlapping dabs don't build up), merged into the layer on release.
 * - heal / smudge / blur / sharpen / liquify edit layer pixels directly per dab.
 */

interface Stroke {
  tool: ToolId;
  layer: Layer;
  last: { x: number; y: number };
  start: { x: number; y: number };
  carry: number;             // leftover distance for dab spacing
  buffer?: HTMLCanvasElement;
  bctx?: CanvasRenderingContext2D;
  sample?: HTMLCanvasElement; // frozen copy of the layer for clone/heal sampling
  smudge?: Float32Array;     // carried colour for smudge
  rafId?: number;
  before?: HTMLCanvasElement; // pre-stroke pixels, to confine direct edits to the selection
}

let stroke: Stroke | null = null;
let cloneSrc: { x: number; y: number } | null = null;
let cloneOffset: { x: number; y: number } | null = null; // aligned mode: fixed source - target
let crop: { mode: 'new' | 'move' | 'resize'; ox: number; oy: number; rect: Rect; handle?: string } | null = null;
let moveStart: { x: number; y: number; handle: Handle; box: Box | null } | null = null;

const settings = () => {
  const s = useEditor.getState();
  return { s, b: s.brushes[s.tool] };
};

export function setCloneSource(x: number, y: number) {
  cloneSrc = { x, y };
  cloneOffset = null;
  preview.cloneSource = { x, y };
  markDirty();
}

let faceActive = false;
export function isBusy() { return faceActive || !!stroke || !!crop || !!moveStart || selecting; }
let selecting = false;

// ---------------------------------------------------------------- pointer entry points

export function toolDown(x: number, y: number, alt: boolean, shift = false): string | void {
  const { s, b } = settings();
  const tool = s.tool;
  if (tool === 'crop') return cropDown(x, y);
  if (tool === 'face') {
    if (!faceDown(x, y, view.zoom)) return 'Drag a guide point onto the matching feature';
    faceActive = true;
    return;
  }
  if (tool === 'text') {
    if (!doc.width) return;
    const hit = textAt(x, y);
    const l = hit ?? addTextLayer(x, y - defaultText(x, y).size * 0.6);
    if (hit) setActive(hit.id);
    useEditor.getState().set({ editingText: l.id });
    return 'Type your text. Esc or click outside to finish.';
  }
  if (isSelectTool(tool)) {
    if (!doc.width) return;
    selecting = true;
    selectDown(x, y, shift, alt);
    return;
  }
  const layer = activeLayer();
  if (!layer) return;
  if (tool === 'move') {
    // handles of the current object win; otherwise pick whatever is under the pointer
    let target = layer, box = layer.visible ? contentBounds(layer) : null;
    let handle: Handle | null = box ? hitHandle(box, x, y, view.zoom) : null;
    if (!handle || handle === 'body') {
      const picked = alt ? layer : selectAt(x, y);
      if (picked && picked !== layer) { target = picked; box = contentBounds(picked); }
      handle = 'body';
    }
    if (!target.visible) return 'Layer is hidden';
    const cx = box ? box.x + box.w / 2 : doc.width / 2, cy = box ? box.y + box.h / 2 : doc.height / 2;
    moveStart = { x, y, handle, box };
    preview.move = { layerId: target.id, dx: 0, dy: 0, scale: 1, angle: 0, cx, cy };
    return;
  }
  if (!b) return;
  if (!layer.visible) return 'Layer is hidden — show it to paint';

  if (tool === 'clone' || tool === 'heal') {
    if (alt) { setCloneSource(x, y); return; }
    if (!cloneSrc) return 'Alt-click to set a source point first';
    if (!s.cloneAligned || !cloneOffset) cloneOffset = { x: cloneSrc.x - x, y: cloneSrc.y - y };
  }

  pushHistory(tool, [layer.id]);
  rasterize(layer);
  stroke = { tool, layer, last: { x, y }, start: { x, y }, carry: 0 };

  if (tool === 'brush' || tool === 'eraser' || tool === 'clone') {
    stroke.buffer = makeCanvas(layer.canvas.width, layer.canvas.height);
    stroke.bctx = stroke.buffer.getContext('2d')!;
    preview.stroke = {
      layerId: layer.id, canvas: stroke.buffer, alpha: b.opacity,
      op: tool === 'eraser' ? 'destination-out' : 'source-over',
    };
  }
  if (doc.selection && !stroke.buffer) {
    stroke.before = makeCanvas(layer.canvas.width, layer.canvas.height);
    stroke.before.getContext('2d')!.drawImage(layer.canvas, 0, 0);
  }
  if (tool === 'clone' || tool === 'heal') {
    stroke.sample = makeCanvas(layer.canvas.width, layer.canvas.height);
    stroke.sample.getContext('2d')!.drawImage(layer.canvas, 0, 0);
  }

  dab(x, y, 0, 0);
  // bloat/pinch/twirl/reconstruct keep acting while the pointer is held still
  if (tool === 'liquify' && !['push', 'pull'].includes(s.liquifyMode)) {
    const tick = () => {
      if (!stroke) return;
      dab(stroke.last.x, stroke.last.y, 0, 0);
      markDirty();
      stroke.rafId = requestAnimationFrame(tick);
    };
    stroke.rafId = requestAnimationFrame(tick);
  }
  markDirty();
}

export function toolMove(x: number, y: number, shift = false) {
  if (crop) return cropMove(x, y);
  if (faceActive) return faceMove(x, y, useEditor.getState().faceMirror);
  if (isSelectTool(useEditor.getState().tool)) return selectMove(x, y, shift);
  if (moveStart && preview.move) {
    const m = preview.move, { handle, box } = moveStart;
    if (handle === 'body' || !box) { m.dx = Math.round(x - moveStart.x); m.dy = Math.round(y - moveStart.y); }
    else if (handle === 'rot') {
      let a = Math.atan2(y - m.cy, x - m.cx) + Math.PI / 2;
      if (shift) a = Math.round(a / (Math.PI / 12)) * (Math.PI / 12); // 15° steps
      m.angle = a;
    } else {
      const d0 = Math.hypot(moveStart.x - m.cx, moveStart.y - m.cy) || 1;
      m.scale = Math.max(0.02, Math.hypot(x - m.cx, y - m.cy) / d0);
    }
    markDirty();
    return;
  }
  if (!stroke) return;
  const { b } = settings();
  if (!b) return;
  const spacing = Math.max(1, b.size * (b.spacing ?? 0.12));
  const { last } = stroke;
  const dx = x - last.x, dy = y - last.y;
  const dist = Math.hypot(dx, dy);
  if (dist === 0) return;
  let t = spacing - stroke.carry;
  let px = last.x, py = last.y;
  while (t <= dist) {
    const nx = last.x + (dx * t) / dist, ny = last.y + (dy * t) / dist;
    dab(nx, ny, nx - px, ny - py);
    px = nx; py = ny;
    t += spacing;
  }
  stroke.carry = dist - (t - spacing);
  stroke.last = { x, y };
  markDirty();
}

export function toolUp() {
  if (crop) { crop = null; return; }
  if (faceActive) { faceActive = false; faceUp(); return; }
  if (selecting) { selecting = false; selectUp(); return; }
  if (moveStart && preview.move) {
    const m = preview.move;
    preview.move = null; moveStart = null;
    if (m.scale !== 1 || m.angle) transformObject(m);
    else if (m.dx || m.dy) translateLayer(m.layerId, m.dx, m.dy);
    else markDirty();
    return;
  }
  if (!stroke) return;
  const st = stroke;
  stroke = null;
  if (st.rafId) cancelAnimationFrame(st.rafId);
  if (st.buffer && preview.stroke) {
    maskBuffer(st.buffer);
    const c = st.layer.ctx;
    c.globalAlpha = preview.stroke.alpha;
    c.globalCompositeOperation = preview.stroke.op;
    c.drawImage(st.buffer, 0, 0);
    c.globalAlpha = 1;
    c.globalCompositeOperation = 'source-over';
  }
  if (st.before) clipToSelection(st.layer, st.before);
  preview.stroke = null;
  preview.cloneTarget = null;
  if (cloneSrc && cloneOffset && (st.tool === 'clone' || st.tool === 'heal')) {
    // in non-aligned mode the source returns to its original point; aligned keeps the offset
    preview.cloneSource = useEditor.getState().cloneAligned
      ? { x: st.last.x + cloneOffset.x, y: st.last.y + cloneOffset.y } : cloneSrc;
  }
  changed();
  if (st.tool === 'liquify') liquifyAdopt(doc.epoch);
}

// ---------------------------------------------------------------- dabs

function dab(x: number, y: number, vx: number, vy: number) {
  const st = stroke!;
  const { s, b } = settings();
  const pm = prefs().penPressure, p = pen.pressure;
  const painting = st.tool === 'brush' || st.tool === 'eraser' || st.tool === 'clone';
  const size = painting && (pm === 'size' || pm === 'both') ? Math.max(1, Math.round(b.size * p)) : b.size, r = size / 2;
  const alpha = (b.flow ?? 1) * (painting && (pm === 'opacity' || pm === 'both') ? p : 1);
  switch (st.tool) {
    case 'brush': {
      const tip = brushTip(size, b.hardness, s.color);
      st.bctx!.globalAlpha = alpha; // flow: paint per dab; overlapping dabs build up to the stroke opacity
      st.bctx!.drawImage(tip, x - tip.width / 2, y - tip.height / 2);
      st.bctx!.globalAlpha = 1;
      break;
    }
    case 'eraser': {
      const tip = brushTip(size, b.hardness);
      st.bctx!.globalAlpha = alpha;
      st.bctx!.drawImage(tip, x - tip.width / 2, y - tip.height / 2);
      st.bctx!.globalAlpha = 1;
      break;
    }
    case 'clone': {
      const sx = x + cloneOffset!.x, sy = y + cloneOffset!.y;
      preview.cloneTarget = { x: sx, y: sy };
      const tip = brushTip(size, b.hardness);
      const d = tip.width;
      const tmp = scratchCanvas(d);
      const t = tmp.getContext('2d')!;
      t.globalCompositeOperation = 'copy';
      t.drawImage(st.sample!, Math.round(sx - d / 2), Math.round(sy - d / 2), d, d, 0, 0, d, d);
      t.globalCompositeOperation = 'destination-in';
      t.drawImage(tip, 0, 0);
      t.globalCompositeOperation = 'source-over';
      st.bctx!.globalAlpha = alpha;
      st.bctx!.drawImage(tmp, Math.round(x - d / 2), Math.round(y - d / 2));
      st.bctx!.globalAlpha = 1;
      break;
    }
    case 'heal': healDab(st, x, y, r, b.hardness, b.opacity); break;
    case 'smudge': smudgeDab(st, x, y, r, b.hardness, b.strength); break;
    case 'blur': filterDab(st.layer, x, y, r, b.hardness, b.strength, 'blur'); break;
    case 'sharpen': filterDab(st.layer, x, y, r, b.hardness, b.strength, 'sharpen'); break;
    case 'dodge': case 'burn': case 'sponge': toneDab(st.layer, x, y, r, b.hardness, b.strength, st.tool); break;
    case 'liquify': liquifyDab(st.layer, x, y, vx, vy, s.liquifyMode, size, b.hardness, b.strength); break;
  }
}

let scratch: HTMLCanvasElement | null = null;
function scratchCanvas(d: number) {
  if (!scratch || scratch.width < d) scratch = makeCanvas(d, d);
  if (scratch.width !== d) { scratch.width = d; scratch.height = d; }
  return scratch;
}

/** Region of the layer under a dab, clamped to the canvas. */
function region(layer: Layer, x: number, y: number, r: number, pad = 0) {
  const W = layer.canvas.width, H = layer.canvas.height;
  const x0 = Math.max(0, Math.floor(x - r - pad)), y0 = Math.max(0, Math.floor(y - r - pad));
  const x1 = Math.min(W, Math.ceil(x + r + pad)), y1 = Math.min(H, Math.ceil(y + r + pad));
  if (x1 <= x0 || y1 <= y0) return null;
  return { x0, y0, w: x1 - x0, h: y1 - y0 };
}

/** Separable box blur, applied `passes` times (≈ Gaussian). Operates on RGBA float buffers. */
function boxBlur(src: Float32Array, w: number, h: number, rad: number, passes = 3): Float32Array {
  let a: Float32Array = src, b: Float32Array = new Float32Array(src.length);
  for (let p = 0; p < passes; p++) {
    for (const horiz of [true, false]) {
      const n = horiz ? w : h, m = horiz ? h : w;
      for (let j = 0; j < m; j++) {
        for (let c = 0; c < 4; c++) {
          let sum = 0, cnt = 0;
          const idx = (i: number) => ((horiz ? j * w + i : i * w + j) * 4 + c);
          for (let i = 0; i <= Math.min(rad, n - 1); i++) { sum += a[idx(i)]; cnt++; }
          for (let i = 0; i < n; i++) {
            b[idx(i)] = sum / cnt;
            const add = i + rad + 1, rem = i - rad;
            if (add < n) { sum += a[idx(add)]; cnt++; }
            if (rem >= 0) { sum -= a[idx(rem)]; cnt--; }
          }
        }
      }
      [a, b] = [b, a];
    }
  }
  return a;
}

const toFloat = (d: Uint8ClampedArray) => Float32Array.from(d);

function filterDab(layer: Layer, x: number, y: number, r: number, hard: number, strength: number, kind: 'blur' | 'sharpen') {
  const rad = Math.max(1, Math.round(kind === 'blur' ? 1 + strength * 3 : 2));
  const g = region(layer, x, y, r, rad * 3);
  if (!g) return;
  const img = layer.ctx.getImageData(g.x0, g.y0, g.w, g.h);
  const d = img.data;
  const blurred = boxBlur(toFloat(d), g.w, g.h, rad, 2);
  for (let py = 0; py < g.h; py++) for (let px = 0; px < g.w; px++) {
    const dist = Math.hypot(g.x0 + px + 0.5 - x, g.y0 + py + 0.5 - y);
    const m = falloff(dist / r, hard);
    if (m <= 0) continue;
    const i = (py * g.w + px) * 4;
    if (kind === 'blur') {
      const t = m * Math.min(1, 0.25 + strength * 0.75);
      for (let c = 0; c < 4; c++) d[i + c] += (blurred[i + c] - d[i + c]) * t;
    } else {
      const amt = m * strength * 1.5;
      for (let c = 0; c < 3; c++) d[i + c] = d[i + c] + (d[i + c] - blurred[i + c]) * amt;
    }
  }
  layer.ctx.putImageData(img, g.x0, g.y0);
}

function smudgeDab(st: Stroke, x: number, y: number, r: number, hard: number, strength: number) {
  const d = Math.ceil(r * 2);
  const x0 = Math.round(x - r), y0 = Math.round(y - r);
  const W = st.layer.canvas.width, H = st.layer.canvas.height;
  if (x0 + d <= 0 || y0 + d <= 0 || x0 >= W || y0 >= H) return;
  const img = st.layer.ctx.getImageData(x0, y0, d, d); // out-of-bounds pixels read as transparent
  const p = img.data;
  if (!st.smudge || st.smudge.length !== p.length) { st.smudge = toFloat(p); return; }
  const carry = st.smudge;
  for (let py = 0; py < d; py++) for (let px = 0; px < d; px++) {
    const gx = x0 + px, gy = y0 + py;
    if (gx < 0 || gy < 0 || gx >= W || gy >= H) continue;
    const m = falloff(Math.hypot(px + 0.5 - r, py + 0.5 - r) / r, hard);
    if (m <= 0) continue;
    const i = (py * d + px) * 4;
    const t = m * strength;
    for (let c = 0; c < 4; c++) {
      const v = p[i + c] + (carry[i + c] - p[i + c]) * t;
      p[i + c] = v;
      carry[i + c] = carry[i + c] + (v - carry[i + c]) * (1 - strength) * m; // pick up new paint
    }
  }
  st.layer.ctx.putImageData(img, x0, y0);
}

/**
 * Healing: take the source patch's texture (high frequencies) and the destination's
 * colour/lighting (low frequencies): out = src - blur(src) + blur(dst).
 */
function healDab(st: Stroke, x: number, y: number, r: number, hard: number, opacity: number) {
  const sx = x + cloneOffset!.x, sy = y + cloneOffset!.y;
  preview.cloneTarget = { x: sx, y: sy };
  const pad = Math.max(4, Math.round(r * 0.5));
  const d = Math.ceil(r * 2) + pad * 2;
  const dx0 = Math.round(x - r) - pad, dy0 = Math.round(y - r) - pad;
  const sx0 = Math.round(sx - r) - pad, sy0 = Math.round(sy - r) - pad;
  const sctx = st.sample!.getContext('2d', { willReadFrequently: true })!;
  const srcImg = sctx.getImageData(sx0, sy0, d, d);
  const dstImg = st.layer.ctx.getImageData(dx0, dy0, d, d);
  const rad = Math.max(2, Math.round(r / 3));
  const sb = boxBlur(toFloat(srcImg.data), d, d, rad, 2);
  const db = boxBlur(toFloat(dstImg.data), d, d, rad, 2);
  const s = srcImg.data, o = dstImg.data;
  const W = st.layer.canvas.width, H = st.layer.canvas.height;
  for (let py = 0; py < d; py++) for (let px = 0; px < d; px++) {
    const gx = dx0 + px, gy = dy0 + py;
    if (gx < 0 || gy < 0 || gx >= W || gy >= H) continue;
    const m = falloff(Math.hypot(gx + 0.5 - x, gy + 0.5 - y) / r, hard) * opacity * 0.5;
    if (m <= 0) continue;
    const i = (py * d + px) * 4;
    for (let c = 0; c < 3; c++) {
      const healed = s[i + c] - sb[i + c] + db[i + c];
      o[i + c] += (healed - o[i + c]) * m;
    }
  }
  st.layer.ctx.putImageData(dstImg, dx0, dy0);
}

/** Dodge (lighten), burn (darken) — weighted to midtones — and sponge (desaturate). */
function toneDab(layer: Layer, x: number, y: number, r: number, hard: number, strength: number, kind: ToolId) {
  const g = region(layer, x, y, r);
  if (!g) return;
  const img = layer.ctx.getImageData(g.x0, g.y0, g.w, g.h);
  const d = img.data;
  const k = strength * 0.12;
  for (let py = 0; py < g.h; py++) for (let px = 0; px < g.w; px++) {
    const m = falloff(Math.hypot(g.x0 + px + 0.5 - x, g.y0 + py + 0.5 - y) / r, hard) * k;
    if (m <= 0) continue;
    const i = (py * g.w + px) * 4;
    if (kind === 'sponge') {
      const l = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      for (let c = 0; c < 3; c++) d[i + c] += (l - d[i + c]) * m * 2;
    } else {
      for (let c = 0; c < 3; c++) {
        const v = d[i + c] / 255;
        const mid = 4 * v * (1 - v) * 0.7 + 0.3; // strongest in the midtones
        d[i + c] = 255 * (kind === 'dodge' ? v + (1 - v) * m * mid : v - v * m * mid);
      }
    }
  }
  layer.ctx.putImageData(img, g.x0, g.y0);
}

// ---------------------------------------------------------------- crop

const HANDLE = 10;
function cropDown(x: number, y: number) {
  const s = useEditor.getState();
  const r = s.cropRect;
  const tol = HANDLE / s.zoom;
  if (r) {
    const near = (a: number, b: number) => Math.abs(a - b) < tol;
    let h = '';
    if (near(y, r.y)) h += 'n'; else if (near(y, r.y + r.h)) h += 's';
    if (near(x, r.x)) h += 'w'; else if (near(x, r.x + r.w)) h += 'e';
    const inside = x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.h;
    if (h && x > r.x - tol && x < r.x + r.w + tol && y > r.y - tol && y < r.y + r.h + tol) {
      crop = { mode: 'resize', ox: x, oy: y, rect: { ...r }, handle: h }; return;
    }
    if (inside) { crop = { mode: 'move', ox: x, oy: y, rect: { ...r } }; return; }
  }
  crop = { mode: 'new', ox: x, oy: y, rect: { x, y, w: 0, h: 0 } };
}

function cropMove(x: number, y: number) {
  const c = crop!;
  const W = doc.width, H = doc.height;
  const clampX = (v: number) => Math.min(W, Math.max(0, v));
  const clampY = (v: number) => Math.min(H, Math.max(0, v));
  let r: Rect;
  if (c.mode === 'new') {
    const ax = clampX(c.ox), ay = clampY(c.oy), bx = clampX(x), by = clampY(y);
    r = { x: Math.min(ax, bx), y: Math.min(ay, by), w: Math.abs(bx - ax), h: Math.abs(by - ay) };
  } else if (c.mode === 'move') {
    const nx = Math.min(W - c.rect.w, Math.max(0, c.rect.x + x - c.ox));
    const ny = Math.min(H - c.rect.h, Math.max(0, c.rect.y + y - c.oy));
    r = { ...c.rect, x: nx, y: ny };
  } else {
    let { x: l, y: t } = c.rect;
    let rr = l + c.rect.w, bb = t + c.rect.h;
    const h = c.handle!;
    if (h.includes('w')) l = clampX(x);
    if (h.includes('e')) rr = clampX(x);
    if (h.includes('n')) t = clampY(y);
    if (h.includes('s')) bb = clampY(y);
    r = { x: Math.min(l, rr), y: Math.min(t, bb), w: Math.abs(rr - l), h: Math.abs(bb - t) };
  }
  r = { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.w), h: Math.round(r.h) };
  useEditor.getState().set({ cropRect: r });
  markDirty();
}

export function commitCrop() {
  const r = useEditor.getState().cropRect;
  if (!r || r.w < 1 || r.h < 1) return;
  applyCrop(r);
  useEditor.getState().set({ cropRect: null });
}
