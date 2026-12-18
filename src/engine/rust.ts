import wasmUrl from './west_edit_engine.wasm?url';

/**
 * Bridge to the Rust engine (engine/ crate compiled to wasm32). Buffers are
 * copied into linear memory, processed, and copied back. Call `initEngine()`
 * once at startup; every function below is synchronous afterwards.
 */

/* eslint-disable @typescript-eslint/no-explicit-any */
let ex: any = null;
const mem = () => new Uint8Array((ex.memory as WebAssembly.Memory).buffer);

export async function initEngine() {
  if (ex) return;
  const bytes = await (await fetch(wasmUrl)).arrayBuffer();
  const { instance } = await WebAssembly.instantiate(bytes, {});
  ex = instance.exports;
}
export const engineReady = () => !!ex;

/** Allocate n bytes in WASM memory; returns the pointer. */
function put(data: ArrayLike<number> | null, n: number): number {
  const p = ex.alloc(n) as number;
  if (data) mem().set(data as ArrayLike<number>, p);
  return p;
}
const take = (p: number, n: number) => mem().slice(p, p + n);
const free = (p: number, n: number) => { if (p) ex.dealloc(p, n); };

function f32(data: number[]): [number, number] {
  const n = data.length * 4;
  const p = ex.alloc(n) as number;
  new Float32Array((ex.memory as WebAssembly.Memory).buffer, p, data.length).set(data);
  return [p, n];
}

/** Run a pixel op in place on an RGBA buffer, with an optional mask (w*h bytes). */
function inPlace(px: Uint8ClampedArray, mask: Uint8Array | null, run: (pp: number, mp: number) => void) {
  const pp = put(px, px.length);
  const mp = mask ? put(mask, mask.length) : 0;
  run(pp, mp);
  px.set(mem().subarray(pp, pp + px.length));
  free(pp, px.length);
  if (mask) free(mp, mask.length);
}

// ---------------------------------------------------------------- liquify

export class LiquifySession {
  private h: number;
  constructor(src: Uint8ClampedArray, readonly w: number, readonly hgt: number) {
    const p = put(src, src.length);
    this.h = ex.liq_new(p, w, hgt);
    free(p, src.length);
  }
  /** Returns the resampled region (or null if the dab missed the image). */
  dab(cx: number, cy: number, vx: number, vy: number, mode: number, size: number, hard: number, strength: number) {
    if (!ex.liq_dab(this.h, cx, cy, vx, vy, mode, size, hard, strength)) return null;
    const bb = new Uint32Array((ex.memory as WebAssembly.Memory).buffer, ex.liq_bbox(this.h), 4);
    const [x, y, w, h] = [bb[0], bb[1], bb[2], bb[3]];
    const rp = ex.liq_region(this.h);
    const data = new Uint8ClampedArray(mem().buffer.slice(rp, rp + w * h * 4));
    return { x, y, img: new ImageData(data, w, h) };
  }
  dispose() { if (this.h) { ex.liq_free(this.h); this.h = 0; } }
}

// ---------------------------------------------------------------- filters

export interface RustAdjust {
  exposure: number; brightness: number; contrast: number; saturation: number; vibrance: number; hue: number;
  temperature: number; tint: number; vignette: number; grain: number;
  levelsBlack: number; levelsWhite: number; levelsGamma: number;
}

export function adjust(px: Uint8ClampedArray, w: number, h: number, a: RustAdjust, luts: Uint8Array | null, mask: Uint8Array | null) {
  const [ap, an] = f32([a.exposure, a.brightness, a.contrast, a.saturation, a.vibrance, a.hue, a.temperature, a.tint,
    a.vignette, a.grain, a.levelsBlack, a.levelsWhite, a.levelsGamma]);
  const lp = luts ? put(luts, 1024) : 0;
  inPlace(px, mask, (pp, mp) => ex.adjust(pp, w, h, ap, lp, mp));
  free(ap, an); if (luts) free(lp, 1024);
}

export function curveLut(points: [number, number][]): Uint8Array {
  const [pp, pn] = f32(points.flat());
  const out = ex.alloc(256);
  ex.curve_lut(pp, points.length, out);
  const r = take(out, 256);
  free(pp, pn); free(out, 256);
  return r;
}

export function gradientMap(px: Uint8ClampedArray, grad: Uint8Array, amount: number, mask: Uint8Array | null) {
  const gp = put(grad, 768);
  inPlace(px, mask, (pp, mp) => ex.gradient_map(pp, px.length / 4, gp, amount, mp));
  free(gp, 768);
}
export const gaussian = (px: Uint8ClampedArray, w: number, h: number, sigma: number, mask: Uint8Array | null) =>
  inPlace(px, mask, (pp, mp) => ex.gaussian(pp, w, h, sigma, mp));
export const unsharp = (px: Uint8ClampedArray, w: number, h: number, radius: number, amount: number, mask: Uint8Array | null) =>
  inPlace(px, mask, (pp, mp) => ex.unsharp(pp, w, h, radius, amount, mp));
export const skinSmooth = (px: Uint8ClampedArray, w: number, h: number, radius: number, amount: number, mask: Uint8Array | null) =>
  inPlace(px, mask, (pp, mp) => ex.skin_smooth(pp, w, h, radius, amount, mp));
export const boxBlur = (px: Uint8ClampedArray, w: number, h: number, radius: number, passes = 3) =>
  inPlace(px, null, (pp) => ex.box_blur(pp, w, h, radius, passes));

// ---------------------------------------------------------------- selection

export type SelOp = 0 | 1 | 2 | 3; // replace, add, subtract, intersect

function maskOut(n: number, run: (out: number) => void): Uint8Array {
  const out = put(null, n);
  mem().fill(0, out, out + n);
  run(out);
  const r = take(out, n);
  free(out, n);
  return r;
}

export function wand(px: Uint8ClampedArray, w: number, h: number, x: number, y: number, tol: number, contiguous: boolean, aa: boolean) {
  const pp = put(px, px.length);
  const r = maskOut(w * h, (o) => ex.sel_wand(pp, w, h, Math.floor(x), Math.floor(y), tol, +contiguous, +aa, o));
  free(pp, px.length);
  return r;
}

export function quickSelect(px: Uint8ClampedArray, w: number, h: number, cx: number, cy: number, r: number, tol: number, into: Uint8Array) {
  const pp = put(px, px.length);
  const op = put(into, into.length);
  ex.sel_quick(pp, w, h, cx, cy, r, tol, op);
  into.set(mem().subarray(op, op + into.length));
  free(pp, px.length); free(op, into.length);
}

export function polygon(points: number[], w: number, h: number, aa = true) {
  const [pp, pn] = f32(points);
  const r = maskOut(w * h, (o) => ex.sel_polygon(pp, points.length / 2, w, h, +aa, o));
  free(pp, pn);
  return r;
}
export const ellipse = (x: number, y: number, rw: number, rh: number, w: number, h: number) =>
  maskOut(w * h, (o) => ex.sel_ellipse(x, y, rw, rh, w, h, o));

function maskInPlace(m: Uint8Array, run: (p: number) => void) {
  const p = put(m, m.length);
  run(p);
  m.set(mem().subarray(p, p + m.length));
  free(p, m.length);
}
export function combine(cur: Uint8Array, next: Uint8Array, op: SelOp) {
  const np = put(next, next.length);
  maskInPlace(cur, (p) => ex.sel_combine(p, np, cur.length, op));
  free(np, next.length);
}
export const feather = (m: Uint8Array, w: number, h: number, r: number) => maskInPlace(m, (p) => ex.sel_feather(p, w, h, r));
export const grow = (m: Uint8Array, w: number, h: number, amount: number) => maskInPlace(m, (p) => ex.sel_grow(p, w, h, Math.round(amount)));
export const smooth = (m: Uint8Array, w: number, h: number, r: number) => maskInPlace(m, (p) => ex.sel_smooth(p, w, h, r));
export const invert = (m: Uint8Array) => maskInPlace(m, (p) => ex.sel_invert(p, m.length));

export function bounds(m: Uint8Array, w: number, h: number): [number, number, number, number] {
  const mp = put(m, m.length);
  const op = ex.alloc(16);
  ex.sel_bounds(mp, w, h, op);
  const b = new Uint32Array(mem().buffer.slice(op, op + 16));
  free(mp, m.length); free(op, 16);
  return [b[0], b[1], b[2], b[3]];
}

export function snapToEdge(px: Uint8ClampedArray, w: number, h: number, x: number, y: number, r: number): [number, number] {
  const pp = put(px, px.length);
  const op = ex.alloc(8);
  ex.sel_snap(pp, w, h, x, y, r, op);
  const v = new Float32Array(mem().buffer.slice(op, op + 8));
  free(pp, px.length); free(op, 8);
  return [v[0], v[1]];
}

// ---------------------------------------------------------------- face reshape

/** Warp `src` by the face controls into a new buffer. params: 10 point coords + 12 amounts (-1..1). */
export function mlsWarp(src: Uint8ClampedArray, w: number, h: number, pts: number[], reach: number): Uint8ClampedArray {
  const n = src.length;
  const sp = put(src, n);
  const dp = ex.alloc(n) as number;
  const [pp, pn] = f32(pts);
  ex.mls_warp(sp, dp, w, h, pp, pts.length / 4, reach);
  const out = new Uint8ClampedArray(take(dp, n));
  free(sp, n); free(dp, n); free(pp, pn);
  return out;
}

// ---------------------------------------------------------------- creative filters

/** Run creative filter `kind` (see fxList.ts) in place. */
export function fxApply(px: Uint8ClampedArray, w: number, h: number, kind: number, a: number, b: number, c: number, mask: Uint8Array | null = null) {
  inPlace(px, mask, (pp, mp) => ex.fx(pp, w, h, kind, a, b, c, mp));
}

/** Animated GIF from equal-size RGBA frames. `delayMs` per frame; `loops` 0 = forever; `quality` 1 (best) … 30 (fastest). */
export function gifEncode(frames: ImageData[], delayMs: number, loops = 0, quality = 10): Blob {
  if (!frames.length) throw new Error('No frames to encode');
  const { width: w, height: h } = frames[0];
  const size = w * h * 4, n = size * frames.length;
  const p = ex.alloc(n) as number;
  frames.forEach((f, i) => mem().set(f.data, p + i * size));
  const out = ex.gif_encode(p, w, h, frames.length, Math.max(2, Math.round(delayMs / 10)), loops, quality) as number;
  const bytes = take(out, ex.gif_len() as number);
  free(p, n);
  return new Blob([bytes], { type: 'image/gif' });
}
