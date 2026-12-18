import { useEffect, useRef } from 'react';
import { attachView, view, screenToDoc, setZoom, requestRender, preview, fitView, snap, RULER } from '../engine/view';
import { toolDown, toolMove, toolUp } from '../engine/tools';
import { selectMove, polygonOpen, closePolygon } from '../engine/selectTools';
import { openFiles, placeFiles } from '../engine/io';
import { useEditor, brushFor } from '../store';
import { useUI, ui } from '../uiState';
import { placeProjectAsset } from './AssetsPanel';

export const keys = { space: false };
const SNAPPED = new Set(['marquee', 'ellipse', 'crop', 'polygon', 'move']);

export default function CanvasView() {
  const wrap = useRef<HTMLDivElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const tool = useEditor((s) => s.tool);
  useUI((u) => u.showRulers);

  useEffect(() => {
    const el = wrap.current!, c = cv.current!;
    attachView(c);
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      const first = !view.cssW;
      if (!first) { view.panX += (r.width - view.cssW) / 2; view.panY += (r.height - view.cssH) / 2; }
      view.cssW = r.width; view.cssH = r.height;
      c.style.width = `${r.width}px`; c.style.height = `${r.height}px`;
      if (first) fitView();
      requestRender();
    });
    ro.observe(el);

    let pan: { x: number; y: number; px: number; py: number } | null = null;
    let drawing = false;
    let guideDrag: { axis: 'h' | 'v'; index: number | null } | null = null;
    const local = (e: { clientX: number; clientY: number }) => {
      const r = c.getBoundingClientRect();
      return { sx: e.clientX - r.left, sy: e.clientY - r.top };
    };
    const docPt = (sx: number, sy: number) => {
      const p = screenToDoc(sx, sy);
      return SNAPPED.has(useEditor.getState().tool) ? snap(p) : p;
    };

    const down = (e: PointerEvent) => {
      if (!useEditor.getState().hasDoc) return;
      const { sx, sy } = local(e);
      const t = useEditor.getState().tool;
      // drag a new guide out of a ruler
      if (ui().showRulers && e.button === 0 && (sx < RULER || sy < RULER)) {
        if (sx < RULER && sy < RULER) return;
        guideDrag = { axis: sy < RULER ? 'h' : 'v', index: null };
        c.setPointerCapture(e.pointerId);
        return;
      }
      // grab an existing guide (Move tool or any tool with Ctrl)
      if (e.button === 0 && (t === 'move' || e.ctrlKey)) {
        const gi = ui().guides.findIndex((g) => Math.abs((g.axis === 'v' ? sx : sy) - (g.pos * view.zoom + (g.axis === 'v' ? view.panX : view.panY))) < 4);
        if (gi >= 0) { guideDrag = { axis: ui().guides[gi].axis, index: gi }; c.setPointerCapture(e.pointerId); return; }
      }
      c.setPointerCapture(e.pointerId);
      if (e.button === 1 || keys.space || t === 'hand' || t === 'adjust' || t === 'transform') {
        pan = { x: sx, y: sy, px: view.panX, py: view.panY };
        c.style.cursor = 'grabbing';
        return;
      }
      if (e.button !== 0) return;
      if (t === 'zoom') { setZoom(view.zoom * (e.altKey ? 1 / 1.5 : 1.5), sx, sy); return; }
      const p = docPt(sx, sy);
      const msg = toolDown(p.x, p.y, e.altKey, e.shiftKey);
      if (msg) { useEditor.getState().set({ status: msg }); return; }
      drawing = true;
    };
    const move = (e: PointerEvent) => {
      const { sx, sy } = local(e);
      if (guideDrag) {
        const p = screenToDoc(sx, sy);
        preview.guide = { axis: guideDrag.axis, pos: Math.round(guideDrag.axis === 'h' ? p.y : p.x) };
        if (guideDrag.index !== null) {
          const gs = [...ui().guides]; gs.splice(guideDrag.index, 1); useUI.setState({ guides: gs }); guideDrag.index = null;
        }
        requestRender();
        return;
      }
      if (pan) {
        view.panX = pan.px + sx - pan.x;
        view.panY = pan.py + sy - pan.y;
        requestRender();
        return;
      }
      const p = docPt(sx, sy);
      preview.pointer = screenToDoc(sx, sy);
      if (drawing) {
        const evs = e.getCoalescedEvents?.() ?? [];
        for (const ev of evs.length ? evs : [e]) { const q = local(ev); const d = docPt(q.sx, q.sy); toolMove(d.x, d.y, ev.shiftKey); }
      } else if (polygonOpen()) selectMove(p.x, p.y, e.shiftKey);
      requestRender();
    };
    const up = (e: PointerEvent) => {
      if (guideDrag) {
        const { sx, sy } = local(e);
        const g = preview.guide;
        preview.guide = null;
        // dropping back on a ruler removes the guide
        if (g && !(guideDrag.axis === 'h' ? sy < RULER : sx < RULER)) useUI.setState({ guides: [...ui().guides, g] });
        guideDrag = null;
        requestRender();
        return;
      }
      if (pan) { pan = null; c.style.cursor = ''; return; }
      if (drawing) { drawing = false; toolUp(); }
    };
    const dbl = () => { if (polygonOpen()) closePolygon(); };
    const leave = () => { preview.pointer = null; requestRender(); };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const { sx, sy } = local(e);
      if (e.ctrlKey || e.metaKey || !e.deltaX) {
        // smooth, proportional zoom for wheels and pinch gestures alike
        setZoom(view.zoom * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)), sx, sy);
      } else {
        view.panX -= e.deltaX; view.panY -= e.deltaY; requestRender();
      }
    };

    c.addEventListener('pointerdown', down);
    c.addEventListener('pointermove', move);
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', up);
    c.addEventListener('pointerleave', leave);
    c.addEventListener('dblclick', dbl);
    c.addEventListener('wheel', wheel, { passive: false });
    return () => {
      ro.disconnect();
      c.removeEventListener('pointerdown', down);
      c.removeEventListener('pointermove', move);
      c.removeEventListener('pointerup', up);
      c.removeEventListener('pointercancel', up);
      c.removeEventListener('pointerleave', leave);
      c.removeEventListener('dblclick', dbl);
      c.removeEventListener('wheel', wheel);
    };
  }, []);

  const cursor = tool === 'hand' || tool === 'adjust' || tool === 'transform' ? 'grab'
    : tool === 'move' ? 'move' : tool === 'zoom' ? 'zoom-in'
    : ['crop', 'marquee', 'ellipse', 'lasso', 'polygon', 'magnetic', 'wand'].includes(tool) ? 'crosshair' : tool === 'face' ? 'pointer'
    : brushFor(tool) ? 'none' : 'default';

  return (
    <div
      ref={wrap}
      className="relative min-w-0 flex-1 overflow-hidden bg-bg"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        const id = e.dataTransfer.getData('text/ilab-project');
        if (id) { placeProjectAsset(id); return; }
        const files = [...e.dataTransfer.files];
        // with a document open, dropped images are placed as layers; hold Alt to open them as new documents
        if (useEditor.getState().hasDoc && !e.altKey) placeFiles(files); else openFiles(files);
      }}
    >
      <canvas ref={cv} className="absolute inset-0 touch-none" style={{ cursor }} />
    </div>
  );
}
