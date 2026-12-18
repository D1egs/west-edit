import { doc, activeLayer, setActive, type Layer } from './doc';

/**
 * Objects: every layer's non-transparent content is an object you can click,
 * see outlined, move, scale and rotate. Bounds come from the layer's alpha and
 * are cached per pixel epoch, so they are exact and cheap.
 */
export interface Box { x: number; y: number; w: number; h: number }
export interface Xform { layerId: string; dx: number; dy: number; scale: number; angle: number; cx: number; cy: number }

const cache = new WeakMap<Layer, { epoch: number; box: Box | null }>();

export function contentBounds(l: Layer): Box | null {
  const hit = cache.get(l);
  if (hit && hit.epoch === doc.epoch) return hit.box;
  const { width: w, height: h } = l.canvas;
  const d = l.ctx.getImageData(0, 0, w, h).data;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) {
    const row = y * w * 4;
    for (let x = 0; x < w; x++) {
      if (d[row + x * 4 + 3] > 8) {
        if (x < x0) x0 = x; if (x > x1) x1 = x;
        if (y < y0) y0 = y; y1 = y;
      }
    }
  }
  const box = x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
  cache.set(l, { epoch: doc.epoch, box });
  return box;
}

/** Topmost visible layer with a solid pixel under (x, y). */
export function pickLayer(x: number, y: number): Layer | undefined {
  const xi = Math.floor(x), yi = Math.floor(y);
  if (xi < 0 || yi < 0 || xi >= doc.width || yi >= doc.height) return undefined;
  for (let i = doc.layers.length - 1; i >= 0; i--) {
    const l = doc.layers[i];
    if (!l.visible || l.opacity <= 0.02) continue;
    if (l.ctx.getImageData(xi, yi, 1, 1).data[3] > 24) return l;
  }
  return undefined;
}

/** Select the object under the pointer (falls back to the active layer). */
export function selectAt(x: number, y: number): Layer | undefined {
  const l = pickLayer(x, y);
  if (l && l.id !== doc.activeId) setActive(l.id);
  return l ?? activeLayer();
}

export type Handle = 'nw' | 'ne' | 'sw' | 'se' | 'rot' | 'body';

/** Handle positions of a box in doc coords; rotate handle sits above the top edge. */
export function handlesOf(b: Box, zoom: number) {
  const off = 26 / zoom;
  return {
    nw: { x: b.x, y: b.y }, ne: { x: b.x + b.w, y: b.y },
    sw: { x: b.x, y: b.y + b.h }, se: { x: b.x + b.w, y: b.y + b.h },
    rot: { x: b.x + b.w / 2, y: b.y - off },
  };
}

export function hitHandle(b: Box, x: number, y: number, zoom: number): Handle | null {
  const r = 9 / zoom;
  const hs = handlesOf(b, zoom);
  for (const k of ['rot', 'nw', 'ne', 'sw', 'se'] as const) if (Math.hypot(hs[k].x - x, hs[k].y - y) <= r) return k;
  if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return 'body';
  return null;
}
