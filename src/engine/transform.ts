import { doc, pushHistory, changed, makeCanvas, activeLayer, type Layer } from './doc';
import type { Rect } from '../store';

/** Redraw a layer through a transform into a new canvas of size w×h. */
function redraw(l: Layer, w: number, h: number, draw: (c: CanvasRenderingContext2D, src: HTMLCanvasElement) => void) {
  const src = makeCanvas(l.canvas.width, l.canvas.height);
  src.getContext('2d')!.drawImage(l.canvas, 0, 0);
  l.canvas.width = w; l.canvas.height = h; // also clears
  l.ctx.imageSmoothingQuality = 'high';
  l.ctx.save();
  draw(l.ctx, src);
  l.ctx.restore();
}

const byId = (id: string) => doc.layers.find((l) => l.id === id);

export function translateLayer(id: string, dx: number, dy: number) {
  const l = byId(id); if (!l) return;
  pushHistory('Move', [id]);
  redraw(l, l.canvas.width, l.canvas.height, (c, s) => c.drawImage(s, dx, dy));
  changed();
}

export function applyCrop(r: Rect) {
  pushHistory('Crop', 'all');
  for (const l of doc.layers) redraw(l, r.w, r.h, (c, s) => c.drawImage(s, -r.x, -r.y));
  doc.width = r.w; doc.height = r.h; doc.selection = null;
  changed();
}

export function resizeImage(w: number, h: number) {
  w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h));
  if (w === doc.width && h === doc.height) return;
  pushHistory('Resize image', 'all');
  for (const l of doc.layers) redraw(l, w, h, (c, s) => c.drawImage(s, 0, 0, w, h));
  doc.width = w; doc.height = h; doc.selection = null;
  changed();
}

export function rotateCanvas(deg: 90 | -90 | 180) {
  pushHistory('Rotate canvas', 'all');
  const swap = deg !== 180;
  const W = swap ? doc.height : doc.width, H = swap ? doc.width : doc.height;
  for (const l of doc.layers) redraw(l, W, H, (c, s) => {
    c.translate(W / 2, H / 2);
    c.rotate((deg * Math.PI) / 180);
    c.drawImage(s, -s.width / 2, -s.height / 2);
  });
  doc.width = W; doc.height = H; doc.selection = null;
  changed();
}

export function flip(axis: 'h' | 'v', target: 'layer' | 'canvas') {
  const layers = target === 'canvas' ? doc.layers : [activeLayer()].filter(Boolean) as Layer[];
  if (!layers.length) return;
  pushHistory(`Flip ${target}`, layers.map((l) => l.id));
  for (const l of layers) redraw(l, l.canvas.width, l.canvas.height, (c, s) => {
    if (axis === 'h') { c.translate(s.width, 0); c.scale(-1, 1); } else { c.translate(0, s.height); c.scale(1, -1); }
    c.drawImage(s, 0, 0);
  });
  changed();
}

/** Free rotate / scale of the active layer about the canvas centre. */
export function transformLayer(angleDeg: number, scalePct: number) {
  const l = activeLayer(); if (!l) return;
  if (!angleDeg && scalePct === 100) return;
  pushHistory('Transform layer', [l.id]);
  const k = scalePct / 100;
  redraw(l, l.canvas.width, l.canvas.height, (c, s) => {
    c.translate(s.width / 2, s.height / 2);
    c.rotate((angleDeg * Math.PI) / 180);
    c.scale(k, k);
    c.drawImage(s, -s.width / 2, -s.height / 2);
  });
  changed();
}

