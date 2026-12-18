import { doc, type Layer } from './doc';
import type { LiquifyMode } from '../store';
import { LiquifySession } from './rust';

/**
 * Liquify front-end. The displacement field, source copy and bilinear resampling
 * live in the Rust engine (engine/src/liquify.rs); this file only keeps the session
 * in step with the active layer and writes resampled regions back.
 */
const MODES: Record<LiquifyMode, number> = {
  push: 0, pull: 1, bloat: 2, pinch: 3, twirlCW: 4, twirlCCW: 5, reconstruct: 6, smooth: 7,
};

let session: { layer: Layer; epoch: number; w: number; h: number; rs: LiquifySession } | null = null;

function ensure(layer: Layer) {
  const { width: w, height: h } = layer.canvas;
  if (session && session.layer === layer && session.epoch === doc.epoch && session.w === w && session.h === h) return session;
  session?.rs.dispose();
  session = { layer, epoch: doc.epoch, w, h, rs: new LiquifySession(layer.ctx.getImageData(0, 0, w, h).data, w, h) };
  return session;
}

/** Called after liquify commits so its own pixel change doesn't reset the session. */
export function liquifyAdopt(epoch: number) { if (session) session.epoch = epoch; }

export function liquifyReset() { session?.rs.dispose(); session = null; }

export function liquifyDab(
  layer: Layer, cx: number, cy: number, vx: number, vy: number,
  mode: LiquifyMode, size: number, hardness: number, strength: number,
) {
  const s = ensure(layer);
  const r = s.rs.dab(cx, cy, vx, vy, MODES[mode], size, hardness, strength);
  if (r) layer.ctx.putImageData(r.img, r.x, r.y);
}
