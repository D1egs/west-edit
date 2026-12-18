import { doc, makeCanvas, onDirty, type Layer } from './doc';
import { adjustPreview } from './adjust';
import { useEditor, brushFor } from '../store';
import { antsOutline, selectionCanvas } from './selection';
import { ui } from '../uiState';
import { settings } from '../settings';
import { faceMesh, faceDragging, LINES, LABELS } from './face';
import { contentBounds, handlesOf, type Xform } from './objects';

/** Viewport: screen = doc * zoom + pan (CSS pixels). */
export const view = { zoom: 1, panX: 0, panY: 0, cssW: 0, cssH: 0 };

/** Transient previews the renderer composites without touching layer pixels. */
export const preview = {
  stroke: null as null | { layerId: string; canvas: HTMLCanvasElement; alpha: number; op: GlobalCompositeOperation },
  move: null as null | Xform,                         // object being moved / scaled / rotated
  pointer: null as null | { x: number; y: number },   // doc coords, for brush cursor
  cloneSource: null as null | { x: number; y: number },
  cloneTarget: null as null | { x: number; y: number }, // live sample position while painting
  selRect: null as null | { x: number; y: number; w: number; h: number; ellipse: boolean },
  selPath: null as null | { points: number[]; closed: boolean },
  guide: null as null | { axis: 'h' | 'v'; pos: number }, // guide being dragged from a ruler
};

// marching ants animate while a selection exists (throttled, not tied to 60 Hz)
let antsPhase = 0;
setInterval(() => { if (doc.selection || preview.selRect || preview.selPath) { antsPhase = (antsPhase + 1) % 8; requestRender(); } }, 90);

let canvas: HTMLCanvasElement | null = null;
let ctx: CanvasRenderingContext2D | null = null;
let pending = false;
let compCache: HTMLCanvasElement | null = null;
let compKey = '';
let checker: CanvasPattern | null = null;
let scratch: HTMLCanvasElement | null = null;
let maskedBuf: HTMLCanvasElement | null = null;

export const viewCanvas = () => canvas;

export function attachView(c: HTMLCanvasElement) {
  canvas = c;
  ctx = c.getContext('2d')!;
  const tile = makeCanvas(16, 16), t = tile.getContext('2d')!;
  t.fillStyle = '#2a2a2a'; t.fillRect(0, 0, 16, 16);
  t.fillStyle = '#353535'; t.fillRect(0, 0, 8, 8); t.fillRect(8, 8, 8, 8);
  checker = ctx.createPattern(tile, 'repeat');
  requestRender();
}

onDirty(() => requestRender(true));

let contentDirty = true;
export function requestRender(content = false) {
  if (content) contentDirty = true;
  if (pending) return;
  pending = true;
  requestAnimationFrame(() => { pending = false; render(); });
}

export function screenToDoc(sx: number, sy: number) {
  return { x: (sx - view.panX) / view.zoom, y: (sy - view.panY) / view.zoom };
}

export function setZoom(z: number, cx = view.cssW / 2, cy = view.cssH / 2) {
  z = Math.min(64, Math.max(0.02, z));
  const p = screenToDoc(cx, cy);
  view.zoom = z;
  view.panX = cx - p.x * z;
  view.panY = cy - p.y * z;
  useEditor.getState().set({ zoom: z });
  requestRender();
}

export function fitView() {
  if (!doc.width || !view.cssW) return;
  const pad = 48;
  const z = Math.min((view.cssW - pad * 2) / doc.width, (view.cssH - pad * 2) / doc.height, 1);
  view.zoom = z;
  view.panX = (view.cssW - doc.width * z) / 2;
  view.panY = (view.cssH - doc.height * z) / 2;
  useEditor.getState().set({ zoom: z });
  requestRender();
}

export const adjustedActive = adjustPreview;

function layerSource(l: Layer, adj: ReturnType<typeof adjustedActive>): CanvasImageSource {
  if (adj && adj.id === l.id) return adj.source;
  const st = preview.stroke;
  if (st && st.layerId === l.id) {
    if (!scratch || scratch.width !== l.canvas.width || scratch.height !== l.canvas.height) scratch = makeCanvas(l.canvas.width, l.canvas.height);
    const c = scratch.getContext('2d')!;
    c.globalCompositeOperation = 'copy';
    c.drawImage(l.canvas, 0, 0);
    c.globalCompositeOperation = st.op;
    c.globalAlpha = st.alpha;
    const mc = selectionCanvas();
    if (mc) {
      // preview the stroke confined to the selection, as it will be committed
      if (!maskedBuf || maskedBuf.width !== st.canvas.width || maskedBuf.height !== st.canvas.height) maskedBuf = makeCanvas(st.canvas.width, st.canvas.height);
      const m = maskedBuf.getContext('2d')!;
      m.globalCompositeOperation = 'copy'; m.drawImage(st.canvas, 0, 0);
      m.globalCompositeOperation = 'destination-in'; m.drawImage(mc, 0, 0);
      c.drawImage(maskedBuf, 0, 0);
    } else c.drawImage(st.canvas, 0, 0);
    c.globalAlpha = 1;
    c.globalCompositeOperation = 'source-over';
    return scratch;
  }
  return l.canvas;
}

function buildComposite(): HTMLCanvasElement {
  const s = useEditor.getState();
  if (s.showBefore && doc.original) return doc.original;
  const adj = adjustedActive();
  const key = `${doc.epoch}|${s.rev}|${adj ? JSON.stringify(s.adjust) : ''}|${preview.move ? JSON.stringify(preview.move) : ''}`;
  if (!contentDirty && compCache && compKey === key && !preview.stroke) return compCache;
  if (!compCache || compCache.width !== doc.width || compCache.height !== doc.height) compCache = makeCanvas(doc.width, doc.height);
  const c = compCache.getContext('2d')!;
  c.globalCompositeOperation = 'source-over';
  c.globalAlpha = 1;
  c.clearRect(0, 0, doc.width, doc.height);
  for (const l of doc.layers) {
    if (!l.visible || l.opacity <= 0) continue;
    c.globalAlpha = l.opacity;
    c.globalCompositeOperation = l.blend;
    const m = preview.move && preview.move.layerId === l.id ? preview.move : null;
    if (m) {
      c.save();
      c.translate(m.cx + m.dx, m.cy + m.dy); c.rotate(m.angle); c.scale(m.scale, m.scale); c.translate(-m.cx, -m.cy);
      c.drawImage(layerSource(l, adj), 0, 0, l.canvas.width, l.canvas.height);
      c.restore();
    } else c.drawImage(layerSource(l, adj), 0, 0, l.canvas.width, l.canvas.height);
  }
  c.globalAlpha = 1;
  c.globalCompositeOperation = 'source-over';
  compKey = key;
  contentDirty = false;
  return compCache;
}

function render() {
  if (!canvas || !ctx) return;
  const dpr = window.devicePixelRatio || 1;
  const w = Math.round(view.cssW * dpr), h = Math.round(view.cssH * dpr);
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = settings().canvasBg;
  ctx.fillRect(0, 0, w, h);
  if (!doc.width) return;

  const z = view.zoom;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const x0 = view.panX, y0 = view.panY, dw = doc.width * z, dh = doc.height * z;

  // shadow + checkerboard
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 24;
  ctx.fillStyle = checker ?? '#333';
  ctx.fillRect(x0, y0, dw, dh);
  ctx.restore();

  const comp = buildComposite();
  ctx.setTransform(dpr * z, 0, 0, dpr * z, dpr * x0, dpr * y0);
  ctx.imageSmoothingEnabled = z < 2;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(comp, 0, 0);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  drawOverlays(ctx);
}

export const RULER = 20;

/** Snap a doc-space point to guides, grid and canvas edges (within 6 screen px). */
export function snap(p: { x: number; y: number }) {
  const u = ui();
  if (!u.snap) return p;
  const tol = 6 / view.zoom;
  const xs = [0, doc.width, doc.width / 2, ...u.guides.filter((g) => g.axis === 'v').map((g) => g.pos)];
  const ys = [0, doc.height, doc.height / 2, ...u.guides.filter((g) => g.axis === 'h').map((g) => g.pos)];
  if (u.showGrid) { const g = gridStep(); xs.push(Math.round(p.x / g) * g); ys.push(Math.round(p.y / g) * g); }
  const near = (v: number, list: number[]) => { let best = v, d = tol; for (const t of list) if (Math.abs(t - v) < d) { d = Math.abs(t - v); best = t; } return best; };
  return { x: near(p.x, xs), y: near(p.y, ys) };
}

/** Grid spacing in doc px: a "nice" number giving roughly 40–100 screen px. */
function gridStep() {
  const target = 64 / view.zoom;
  const p = Math.pow(10, Math.floor(Math.log10(target)));
  return [1, 2, 5, 10].map((m) => m * p).find((v) => v >= target) ?? 10 * p;
}

function drawRulers(c: CanvasRenderingContext2D) {
  const z = view.zoom, W = view.cssW, H = view.cssH;
  c.save();
  c.fillStyle = '#0a0a0a';
  c.fillRect(0, 0, W, RULER); c.fillRect(0, 0, RULER, H);
  c.strokeStyle = '#1c1c1c'; c.beginPath(); c.moveTo(0, RULER + 0.5); c.lineTo(W, RULER + 0.5); c.moveTo(RULER + 0.5, 0); c.lineTo(RULER + 0.5, H); c.stroke();
  const step = gridStep() * (z * gridStep() < 50 ? 2 : 1);
  c.fillStyle = '#6e6e6e'; c.strokeStyle = '#333333'; c.font = '10px Segoe UI Variable Text, Segoe UI, sans-serif'; c.textBaseline = 'top';
  c.beginPath();
  const x0 = Math.floor((-view.panX) / z / step) * step;
  for (let v = x0; v * z + view.panX < W; v += step / 5) {
    const sx = Math.round(v * z + view.panX) + 0.5; if (sx < RULER) continue;
    const major = Math.abs(v / step - Math.round(v / step)) < 1e-6;
    c.moveTo(sx, major ? 4 : 14); c.lineTo(sx, RULER);
    if (major) c.fillText(String(Math.round(v)), sx + 3, 3);
  }
  const y0 = Math.floor((-view.panY) / z / step) * step;
  for (let v = y0; v * z + view.panY < H; v += step / 5) {
    const sy = Math.round(v * z + view.panY) + 0.5; if (sy < RULER) continue;
    const major = Math.abs(v / step - Math.round(v / step)) < 1e-6;
    c.moveTo(major ? 4 : 14, sy); c.lineTo(RULER, sy);
    if (major) { c.save(); c.translate(3, sy + 3); c.rotate(Math.PI / 2); c.fillText(String(Math.round(v)), 0, -9); c.restore(); }
  }
  c.stroke();
  if (preview.pointer) { // pointer position markers
    c.strokeStyle = '#f2f2f2'; c.beginPath();
    const px = preview.pointer.x * z + view.panX, py = preview.pointer.y * z + view.panY;
    c.moveTo(px, 0); c.lineTo(px, RULER); c.moveTo(0, py); c.lineTo(RULER, py); c.stroke();
  }
  c.fillStyle = '#0a0a0a'; c.fillRect(0, 0, RULER, RULER);
  c.restore();
}

function drawOverlays(c: CanvasRenderingContext2D) {
  const s = useEditor.getState();
  const z = view.zoom;
  const toS = (x: number, y: number) => [x * z + view.panX, y * z + view.panY] as const;
  const u = ui();

  if (u.showGrid) {
    const g = gridStep();
    c.save(); c.strokeStyle = 'rgba(255,255,255,0.12)'; c.lineWidth = 1; c.beginPath();
    for (let x = 0; x <= doc.width; x += g) { const sx = Math.round(x * z + view.panX) + 0.5; c.moveTo(sx, view.panY); c.lineTo(sx, view.panY + doc.height * z); }
    for (let y = 0; y <= doc.height; y += g) { const sy = Math.round(y * z + view.panY) + 0.5; c.moveTo(view.panX, sy); c.lineTo(view.panX + doc.width * z, sy); }
    c.stroke(); c.restore();
  }
  if (u.guides.length || preview.guide) {
    c.save(); c.strokeStyle = '#22d3ee'; c.lineWidth = 1; c.beginPath();
    for (const g of [...u.guides, ...(preview.guide ? [preview.guide] : [])]) {
      if (g.axis === 'v') { const sx = Math.round(g.pos * z + view.panX) + 0.5; c.moveTo(sx, 0); c.lineTo(sx, view.cssH); }
      else { const sy = Math.round(g.pos * z + view.panY) + 0.5; c.moveTo(0, sy); c.lineTo(view.cssW, sy); }
    }
    c.stroke(); c.restore();
  }

  // selection: marching ants + in-progress marquee / lasso
  const ants = (draw: () => void) => {
    c.save();
    c.setTransform(c.getTransform().a * z, 0, 0, c.getTransform().d * z, c.getTransform().a * view.panX, c.getTransform().d * view.panY);
    c.lineWidth = 1 / z;
    c.strokeStyle = '#000'; c.setLineDash([]); draw(); c.stroke();
    c.strokeStyle = '#fff'; c.setLineDash([4 / z, 4 / z]); c.lineDashOffset = -antsPhase / z; draw(); c.stroke();
    c.restore();
  };
  const outline = antsOutline();
  if (outline && !s.showBefore) {
    c.save();
    c.setTransform(c.getTransform().a * z, 0, 0, c.getTransform().d * z, c.getTransform().a * view.panX, c.getTransform().d * view.panY);
    c.lineWidth = 1 / z;
    c.strokeStyle = '#000'; c.stroke(outline);
    c.strokeStyle = '#fff'; c.setLineDash([4 / z, 4 / z]); c.lineDashOffset = -antsPhase / z; c.stroke(outline);
    c.restore();
  }
  if (s.tool === 'move') drawObjectOutline(c, toS);

  if (preview.selRect) {
    const r = preview.selRect;
    ants(() => { c.beginPath(); if (r.ellipse) c.ellipse(r.x + r.w / 2, r.y + r.h / 2, r.w / 2, r.h / 2, 0, 0, Math.PI * 2); else c.rect(r.x, r.y, r.w, r.h); });
  }
  if (preview.selPath && preview.selPath.points.length >= 2) {
    const p = preview.selPath.points;
    ants(() => { c.beginPath(); c.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]); });
  }

  // crop rectangle
  if (s.tool === 'crop' && s.cropRect) {
    const r = s.cropRect;
    const [ax, ay] = toS(r.x, r.y);
    const rw = r.w * z, rh = r.h * z;
    c.save();
    c.fillStyle = 'rgba(0,0,0,0.55)';
    c.beginPath();
    c.rect(view.panX, view.panY, doc.width * z, doc.height * z);
    c.rect(ax, ay, rw, rh);
    c.fill('evenodd');
    c.strokeStyle = '#fff'; c.lineWidth = 1;
    c.strokeRect(ax + 0.5, ay + 0.5, rw, rh);
    c.strokeStyle = 'rgba(255,255,255,0.25)';
    c.beginPath();
    for (let i = 1; i < 3; i++) {
      c.moveTo(ax + (rw * i) / 3, ay); c.lineTo(ax + (rw * i) / 3, ay + rh);
      c.moveTo(ax, ay + (rh * i) / 3); c.lineTo(ax + rw, ay + (rh * i) / 3);
    }
    c.stroke();
    c.fillStyle = '#fff';
    for (const [hx, hy] of [[ax, ay], [ax + rw, ay], [ax, ay + rh], [ax + rw, ay + rh]]) c.fillRect(hx - 4, hy - 4, 8, 8);
    c.restore();
  }

  // clone / heal source marker
  const cross = (x: number, y: number, color: string) => {
    const [sx, sy] = toS(x, y);
    c.save();
    c.strokeStyle = color; c.lineWidth = 1.5;
    c.beginPath(); c.arc(sx, sy, 6, 0, Math.PI * 2);
    c.moveTo(sx - 11, sy); c.lineTo(sx - 3, sy); c.moveTo(sx + 3, sy); c.lineTo(sx + 11, sy);
    c.moveTo(sx, sy - 11); c.lineTo(sx, sy - 3); c.moveTo(sx, sy + 3); c.lineTo(sx, sy + 11);
    c.stroke(); c.restore();
  };
  if ((s.tool === 'clone' || s.tool === 'heal')) {
    if (preview.cloneTarget) cross(preview.cloneTarget.x, preview.cloneTarget.y, '#7c8cff');
    else if (preview.cloneSource) cross(preview.cloneSource.x, preview.cloneSource.y, '#7c8cff');
  }

  // brush cursor
  const b = brushFor(s.tool);
  if (b && preview.pointer) {
    const [sx, sy] = toS(preview.pointer.x, preview.pointer.y);
    const r = Math.max(1.5, (b.size / 2) * z);
    c.save();
    c.lineWidth = 1;
    c.strokeStyle = 'rgba(0,0,0,0.6)';
    c.beginPath(); c.arc(sx, sy, r + 1, 0, Math.PI * 2); c.stroke();
    c.strokeStyle = 'rgba(255,255,255,0.9)';
    c.beginPath(); c.arc(sx, sy, r, 0, Math.PI * 2); c.stroke();
    if (b.hardness < 0.98 && r > 6) {
      c.setLineDash([3, 3]);
      c.strokeStyle = 'rgba(255,255,255,0.35)';
      c.beginPath(); c.arc(sx, sy, r * Math.max(0.05, b.hardness), 0, Math.PI * 2); c.stroke();
    }
    c.restore();
  }
  if (s.tool === 'face') {
    const m = faceMesh();
    if (m) {
      c.save();
      const hot = faceDragging();
      c.strokeStyle = 'rgba(255,255,255,0.5)'; c.lineWidth = 1.25; c.lineJoin = 'round';
      for (const line of LINES[m.mode]) {
        c.beginPath();
        line.forEach((k, i) => { const [x, y] = toS(m.at[k].x, m.at[k].y); if (i) c.lineTo(x, y); else c.moveTo(x, y); });
        c.stroke();
      }
      c.font = '11px Segoe UI Variable Text, Segoe UI, sans-serif'; c.textBaseline = 'middle';
      const sculpt = s.faceSculpt;
      for (const [k, p] of Object.entries(m.at)) {
        const [x, y] = toS(p.x, p.y), r = k === hot ? 6.5 : sculpt ? 4 : 5;
        c.fillStyle = k === hot ? '#fff' : '#000'; c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.fill();
        c.strokeStyle = sculpt ? 'rgba(255,255,255,.85)' : '#fff'; c.lineWidth = 1.75; c.stroke();
        if (m.mode === 'profile' && LABELS[k] && !sculpt) {
          const fwd = m.at.tip.x >= m.at.jaw.x ? 1 : -1, back = k === 'jaw'; // labels go in the open space, off the face
          const side = back ? -fwd : fwd;
          c.textAlign = side > 0 ? 'left' : 'right'; c.lineWidth = 3; c.strokeStyle = 'rgba(0,0,0,.8)'; c.fillStyle = '#fff';
          c.strokeText(LABELS[k], x + side * 11, y); c.fillText(LABELS[k], x + side * 11, y);
        }
      }
      c.restore();
    }
  }
  if (u.showRulers) drawRulers(c);
}

/** Selected object: an animated outline that follows its live transform, with handles. */
function drawObjectOutline(c: CanvasRenderingContext2D, toS: (x: number, y: number) => readonly [number, number]) {
  const l = doc.layers.find((x) => x.id === doc.activeId);
  if (!l || !l.visible) return;
  const b = contentBounds(l);
  if (!b) return;
  const m = preview.move && preview.move.layerId === l.id ? preview.move : null;
  const tf = (x: number, y: number) => {
    if (!m) return toS(x, y);
    const ux = (x - m.cx) * m.scale, uy = (y - m.cy) * m.scale, ca = Math.cos(m.angle), sa = Math.sin(m.angle);
    return toS(m.cx + m.dx + ux * ca - uy * sa, m.cy + m.dy + ux * sa + uy * ca);
  };
  const pts = [tf(b.x, b.y), tf(b.x + b.w, b.y), tf(b.x + b.w, b.y + b.h), tf(b.x, b.y + b.h)];
  c.save();
  c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath();
  c.lineWidth = 1; c.strokeStyle = 'rgba(0,0,0,.7)'; c.setLineDash([]); c.stroke();
  c.strokeStyle = '#fff'; c.setLineDash([5, 4]); c.lineDashOffset = -antsPhase; c.stroke();
  c.setLineDash([]);
  const hs = handlesOf(b, view.zoom);
  const top = tf(b.x + b.w / 2, b.y), rot = tf(hs.rot.x, hs.rot.y);
  c.beginPath(); c.moveTo(top[0], top[1]); c.lineTo(rot[0], rot[1]); c.strokeStyle = 'rgba(255,255,255,.6)'; c.stroke();
  c.fillStyle = '#fff'; c.strokeStyle = 'rgba(0,0,0,.6)';
  for (const [x, y] of pts) { c.beginPath(); c.rect(x - 4, y - 4, 8, 8); c.fill(); c.stroke(); }
  c.beginPath(); c.arc(rot[0], rot[1], 5, 0, Math.PI * 2); c.fill(); c.stroke();
  c.restore();
}
