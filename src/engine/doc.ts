import type { TextSpec } from './text';
import { settings } from '../settings';
import { useEditor } from '../store';

export type Blend = GlobalCompositeOperation;

export const BLENDS: { label: string; value: Blend }[] = [
  { label: 'Normal', value: 'source-over' },
  { label: 'Multiply', value: 'multiply' },
  { label: 'Screen', value: 'screen' },
  { label: 'Overlay', value: 'overlay' },
  { label: 'Darken', value: 'darken' },
  { label: 'Lighten', value: 'lighten' },
  { label: 'Soft light', value: 'soft-light' },
  { label: 'Hard light', value: 'hard-light' },
  { label: 'Difference', value: 'difference' },
  { label: 'Color dodge', value: 'color-dodge' },
  { label: 'Color burn', value: 'color-burn' },
  { label: 'Hue', value: 'hue' },
  { label: 'Color', value: 'color' },
  { label: 'Luminosity', value: 'luminosity' },
];

export interface Layer {
  id: string;
  name: string;
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  visible: boolean;
  opacity: number;
  blend: Blend;
  text?: TextSpec;   // set on editable text layers
}

export function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

export function ctx2d(c: HTMLCanvasElement): CanvasRenderingContext2D {
  return c.getContext('2d', { willReadFrequently: true })!;
}

let idSeq = 0;
const newId = () => `L${Date.now().toString(36)}${(idSeq++).toString(36)}`;

export function createLayer(name: string, w: number, h: number, source?: CanvasImageSource): Layer {
  const canvas = makeCanvas(w, h);
  const ctx = ctx2d(canvas);
  if (source) ctx.drawImage(source, 0, 0);
  return { id: newId(), name, canvas, ctx, visible: true, opacity: 1, blend: 'source-over' };
}

/** The open document. Pixel data lives here, outside React; React re-renders on `rev` bumps. */
export const doc = {
  width: 0,
  height: 0,
  layers: [] as Layer[],   // bottom → top
  activeId: '',
  original: null as HTMLCanvasElement | null, // composite at import time, for before/after
  epoch: 0,                // increments on every pixel change; caches key off it
  selection: null as Uint8Array | null, // w*h mask, 255 = selected
};

export const activeLayer = (): Layer | undefined => doc.layers.find((l) => l.id === doc.activeId);

/** Signal a change: redraw the view, refresh panels, schedule autosave. */
export function changed(pixels = true) {
  if (pixels) doc.epoch++;
  markDirty();
  useEditor.getState().bump();
}

let dirtyCb: () => void = () => {};
export const onDirty = (cb: () => void) => { dirtyCb = cb; };
export const markDirty = () => dirtyCb();

// ---------------------------------------------------------------- history

interface LayerMeta { layer: Layer; name: string; visible: boolean; opacity: number; blend: Blend; text?: TextSpec }
interface Entry {
  label: string;
  width: number;
  height: number;
  activeId: string;
  layers: LayerMeta[];
  pixels: Map<string, HTMLCanvasElement>; // copies of layers the operation is about to modify
  selection: Uint8Array | null;            // masks are immutable once set, so sharing is safe
}

const MAX_HISTORY_BYTES = 1.5e9; // cap history memory; oldest steps are dropped first
const undoStack: Entry[] = [];
const redoStack: Entry[] = [];

function copyCanvas(c: HTMLCanvasElement) {
  const n = makeCanvas(c.width, c.height);
  n.getContext('2d')!.drawImage(c, 0, 0);
  return n;
}

function capture(label: string, ids: string[] | 'all'): Entry {
  const pixels = new Map<string, HTMLCanvasElement>();
  const want = ids === 'all' ? doc.layers.map((l) => l.id) : ids;
  for (const l of doc.layers) if (want.includes(l.id)) pixels.set(l.id, copyCanvas(l.canvas));
  return {
    label, width: doc.width, height: doc.height, activeId: doc.activeId, pixels, selection: doc.selection,
    layers: doc.layers.map((layer) => ({ layer, name: layer.name, visible: layer.visible, opacity: layer.opacity, blend: layer.blend, text: layer.text })),
  };
}

function restore(e: Entry) {
  doc.width = e.width;
  doc.height = e.height;
  doc.activeId = e.activeId;
  doc.selection = e.selection;
  doc.layers = e.layers.map((m) => {
    Object.assign(m.layer, { name: m.name, visible: m.visible, opacity: m.opacity, blend: m.blend, text: m.text });
    const px = e.pixels.get(m.layer.id);
    if (px) {
      const c = m.layer.canvas;
      if (c.width !== px.width || c.height !== px.height) { c.width = px.width; c.height = px.height; }
      m.layer.ctx.globalCompositeOperation = 'copy';
      m.layer.ctx.drawImage(px, 0, 0);
      m.layer.ctx.globalCompositeOperation = 'source-over';
    }
    return m.layer;
  });
}

function syncFlags() {
  useEditor.getState().set({ canUndo: undoStack.length > 0, canRedo: redoStack.length > 0 });
}

/**
 * Record state BEFORE a mutation. `ids` lists the layers whose pixels will change;
 * structure/property changes (add, delete, reorder, opacity…) are always captured.
 */
export function pushHistory(label: string, ids: string[] | 'all' = []) {
  undoStack.push(capture(label, ids));
  while (undoStack.length > Math.max(5, settings().historySteps)) undoStack.shift();
  const bytes = (e: Entry) => [...e.pixels.values()].reduce((n, c) => n + c.width * c.height * 4, 0);
  let total = undoStack.reduce((n, e) => n + bytes(e), 0);
  while (total > MAX_HISTORY_BYTES && undoStack.length > 1) total -= bytes(undoStack.shift()!);
  redoStack.length = 0;
  syncFlags();
}

/** Labels for the History panel (oldest first). */
export const historyLabels = () => undoStack.map((e) => e.label);

export function undo() {
  const e = undoStack.pop();
  if (!e) return;
  redoStack.push(capture(e.label, [...e.pixels.keys()]));
  restore(e);
  syncFlags();
  changed();
}

export function redo() {
  const e = redoStack.pop();
  if (!e) return;
  undoStack.push(capture(e.label, [...e.pixels.keys()]));
  restore(e);
  syncFlags();
  changed();
}

export function clearHistory() {
  undoStack.length = 0;
  redoStack.length = 0;
  syncFlags();
}

// ---------------------------------------------------------------- document lifecycle

export function newDocument(w: number, h: number, layers: Layer[], name: string) {
  doc.width = w;
  doc.height = h;
  doc.layers = layers;
  doc.activeId = layers[layers.length - 1]?.id ?? '';
  doc.selection = null;
  doc.original = composite();
  clearHistory();
  useEditor.getState().set({ hasDoc: true, fileName: name, cropRect: null, showBefore: false });
  changed();
}

/** Flatten visible layers into a new canvas. `override` swaps one layer's source (adjustment preview). */
export function composite(override?: { id: string; source: CanvasImageSource }, background?: string): HTMLCanvasElement {
  const out = makeCanvas(doc.width, doc.height);
  const c = out.getContext('2d')!;
  if (background) { c.fillStyle = background; c.fillRect(0, 0, out.width, out.height); }
  for (const l of doc.layers) {
    if (!l.visible || l.opacity <= 0) continue;
    c.globalAlpha = l.opacity;
    c.globalCompositeOperation = l.blend;
    c.drawImage(override && override.id === l.id ? override.source : l.canvas, 0, 0);
  }
  return out;
}

// ---------------------------------------------------------------- layer operations

export function addLayer() {
  if (!doc.width) return;
  pushHistory('New layer');
  const l = createLayer(`Layer ${doc.layers.length + 1}`, doc.width, doc.height);
  const idx = doc.layers.findIndex((x) => x.id === doc.activeId);
  doc.layers.splice(idx + 1, 0, l);
  doc.activeId = l.id;
  changed();
}

export function duplicateLayer(id = doc.activeId) {
  const src = doc.layers.find((l) => l.id === id);
  if (!src) return;
  pushHistory('Duplicate layer');
  const l = createLayer(`${src.name} copy`, doc.width, doc.height, src.canvas);
  Object.assign(l, { opacity: src.opacity, blend: src.blend, visible: src.visible });
  doc.layers.splice(doc.layers.indexOf(src) + 1, 0, l);
  doc.activeId = l.id;
  changed();
}

export function deleteLayer(id = doc.activeId) {
  if (doc.layers.length <= 1) return;
  const idx = doc.layers.findIndex((l) => l.id === id);
  if (idx < 0) return;
  pushHistory('Delete layer');
  doc.layers.splice(idx, 1);
  doc.activeId = doc.layers[Math.max(0, idx - 1)].id;
  changed();
}

export function moveLayer(from: number, to: number) {
  if (from === to || to < 0 || to >= doc.layers.length) return;
  pushHistory('Reorder layers');
  const [l] = doc.layers.splice(from, 1);
  doc.layers.splice(to, 0, l);
  changed();
}

export function mergeDown(id = doc.activeId) {
  const idx = doc.layers.findIndex((l) => l.id === id);
  if (idx <= 0) return;
  const top = doc.layers[idx], below = doc.layers[idx - 1];
  pushHistory('Merge down', [below.id]);
  if (top.visible) {
    below.ctx.globalAlpha = top.opacity;
    below.ctx.globalCompositeOperation = top.blend;
    below.ctx.drawImage(top.canvas, 0, 0);
    below.ctx.globalAlpha = 1;
    below.ctx.globalCompositeOperation = 'source-over';
  }
  doc.layers.splice(idx, 1);
  doc.activeId = below.id;
  changed();
}

/** Property edits (opacity slider etc.) — `commit` true records an undo step. */
export function setLayerProps(id: string, patch: Partial<Pick<Layer, 'name' | 'visible' | 'opacity' | 'blend'>>, commit = true) {
  const l = doc.layers.find((x) => x.id === id);
  if (!l) return;
  if (commit) pushHistory('Layer properties');
  Object.assign(l, patch);
  changed(false);
}

/** Painting or filtering a text layer turns it into ordinary pixels. */
export function rasterize(l: Layer) { if (l.text) delete l.text; }

export function setActive(id: string) {
  doc.activeId = id;
  changed(false);
}

// ---------------------------------------------------------------- multi-document sessions

export interface DocSession {
  width: number; height: number; layers: Layer[]; activeId: string;
  original: HTMLCanvasElement | null; selection: Uint8Array | null;
  undo: Entry[]; redo: Entry[];
}

/** Detach the open document (with its history) so another can be shown. */
export function takeSession(): DocSession {
  return {
    width: doc.width, height: doc.height, layers: doc.layers, activeId: doc.activeId,
    original: doc.original, selection: doc.selection, undo: undoStack.splice(0), redo: redoStack.splice(0),
  };
}

/** Re-attach a previously detached document. */
export function putSession(s: DocSession) {
  Object.assign(doc, { width: s.width, height: s.height, layers: s.layers, activeId: s.activeId, original: s.original, selection: s.selection });
  undoStack.length = 0; undoStack.push(...s.undo);
  redoStack.length = 0; redoStack.push(...s.redo);
  syncFlags();
  useEditor.getState().set({ hasDoc: true });
  changed();
}

export function closeDocument() {
  Object.assign(doc, { width: 0, height: 0, layers: [], activeId: '', original: null, selection: null });
  clearHistory();
  useEditor.getState().set({ hasDoc: false });
  changed();
}

/** Approximate memory held by the open document's pixels and history, in bytes. */
export function memoryUsage() {
  let px = doc.layers.reduce((n, l) => n + l.canvas.width * l.canvas.height * 4, 0);
  for (const e of [...undoStack, ...redoStack]) for (const c of e.pixels.values()) px += c.width * c.height * 4;
  return px;
}
