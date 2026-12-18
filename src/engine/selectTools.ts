import { doc, markDirty } from './doc';
import { preview, view } from './view';
import * as sel from './selection';
import { useEditor, type ToolId } from '../store';

/** Pointer handling for the marquee, lasso, wand, quick-selection and selection-brush tools. */

export const SELECT_TOOLS: ToolId[] = ['marquee', 'ellipse', 'lasso', 'polygon', 'magnetic', 'wand', 'quick', 'selbrush'];
export const isSelectTool = (t: ToolId) => SELECT_TOOLS.includes(t);

let drag: null | {
  tool: ToolId; mode: sel.SelMode; ox: number; oy: number; shift: boolean;
  points: number[]; last: { x: number; y: number }; erase: boolean;
} = null;
/** Polygonal / magnetic lasso keep their points between clicks. */
let poly: null | { tool: ToolId; mode: sel.SelMode; points: number[] } = null;

const finishFeather = () => {
  const f = useEditor.getState().selFeather;
  if (f > 0) sel.featherSelection(f);
};

export function selectDown(x: number, y: number, shift: boolean, alt: boolean) {
  const s = useEditor.getState();
  const tool = s.tool;
  const mode = sel.modeFor(shift, alt);

  if (tool === 'wand') { sel.magicWand(x, y, mode); finishFeather(); return; }

  if (tool === 'polygon' || tool === 'magnetic') {
    const p = tool === 'magnetic' ? sel.snapPoint(x, y) : [x, y];
    if (!poly) { poly = { tool, mode, points: [p[0], p[1]] }; }
    else {
      const [fx, fy] = poly.points;
      if (Math.hypot((p[0] - fx) * view.zoom, (p[1] - fy) * view.zoom) < 9 && poly.points.length >= 6) { closePolygon(); return; }
      poly.points.push(p[0], p[1]);
    }
    preview.selPath = { points: poly.points, closed: false };
    if (tool === 'magnetic') drag = { tool, mode, ox: x, oy: y, shift, points: [], last: { x, y }, erase: false };
    markDirty();
    return;
  }

  drag = { tool, mode, ox: x, oy: y, shift, points: [x, y], last: { x, y }, erase: alt && !shift };
  if (tool === 'quick' || tool === 'selbrush') {
    const b = s.brushes[tool];
    sel.beginSelectStroke(tool, drag.erase, mode);
    sel.selectDab(tool, x, y, b.size, b.hardness);
  }
}

export function selectMove(x: number, y: number, shiftNow: boolean) {
  const s = useEditor.getState();
  // polygon rubber band follows the pointer even without a drag
  if (poly && !drag) {
    preview.selPath = { points: [...poly.points, x, y], closed: false };
    markDirty();
    return;
  }
  if (!drag) return;
  const d = drag;
  if (d.tool === 'magnetic' && poly) {
    // drop a snapped anchor every ~8 screen pixels while the mouse is held
    if (Math.hypot(x - d.last.x, y - d.last.y) * view.zoom > 8) {
      const [sx, sy] = sel.snapPoint(x, y);
      poly.points.push(sx, sy);
      d.last = { x, y };
    }
    preview.selPath = { points: [...poly.points, x, y], closed: false };
  } else if (d.tool === 'marquee' || d.tool === 'ellipse') {
    let w = x - d.ox, h = y - d.oy;
    if (shiftNow) { const m = Math.max(Math.abs(w), Math.abs(h)); w = Math.sign(w || 1) * m; h = Math.sign(h || 1) * m; }
    preview.selRect = { x: Math.min(d.ox, d.ox + w), y: Math.min(d.oy, d.oy + h), w: Math.abs(w), h: Math.abs(h), ellipse: d.tool === 'ellipse' };
  } else if (d.tool === 'lasso') {
    if (Math.hypot(x - d.last.x, y - d.last.y) * view.zoom > 2) { d.points.push(x, y); d.last = { x, y }; }
    preview.selPath = { points: d.points, closed: false };
  } else if (d.tool === 'quick' || d.tool === 'selbrush') {
    const b = s.brushes[d.tool];
    const step = Math.max(1, b.size * 0.25);
    const dist = Math.hypot(x - d.last.x, y - d.last.y);
    for (let t = step; t <= dist; t += step) {
      sel.selectDab(d.tool, d.last.x + (x - d.last.x) * t / dist, d.last.y + (y - d.last.y) * t / dist, b.size, b.hardness);
    }
    if (dist >= step) d.last = { x, y };
  }
  markDirty();
}

export function selectUp() {
  if (!drag) return;
  const d = drag;
  drag = null;
  if (d.tool === 'magnetic') return; // stays open until closed
  if (d.tool === 'marquee' || d.tool === 'ellipse') {
    const r = preview.selRect;
    preview.selRect = null;
    if (!r || r.w < 2 || r.h < 2) {
      if (d.mode === 'replace') sel.deselect(); // click without drag deselects
    } else if (r.ellipse) sel.selectEllipse(r.x, r.y, r.w, r.h, d.mode);
    else sel.selectRect(Math.round(r.x), Math.round(r.y), Math.round(r.w), Math.round(r.h), d.mode);
    finishFeather();
  } else if (d.tool === 'lasso') {
    preview.selPath = null;
    if (d.points.length >= 6) { sel.selectPolygon(d.points, d.mode, 'Lasso'); finishFeather(); }
  } else if (d.tool === 'quick' || d.tool === 'selbrush') {
    sel.endSelectStroke(d.tool);
  }
  markDirty();
}

export function closePolygon() {
  if (!poly) return;
  const p = poly;
  poly = null; drag = null;
  preview.selPath = null;
  if (p.points.length >= 6) { sel.selectPolygon(p.points, p.mode, p.tool === 'magnetic' ? 'Magnetic lasso' : 'Polygonal lasso'); finishFeather(); }
  markDirty();
}

export function cancelSelectGesture() {
  poly = null; drag = null;
  preview.selPath = null; preview.selRect = null;
  markDirty();
}

export const polygonOpen = () => !!poly;
export const docSize = () => [doc.width, doc.height];
