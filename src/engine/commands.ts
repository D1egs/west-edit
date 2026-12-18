import { useUI, ui } from '../uiState';
export { useUI } from '../uiState';
export type { DialogKind } from '../uiState';
import type { DialogKind } from '../uiState';
import { doc, undo, redo, addLayer, duplicateLayer, deleteLayer, mergeDown, markDirty, composite, createLayer, pushHistory, changed, moveLayer, activeLayer } from './doc';
import { contentBounds } from './objects';
import { FX } from './fxList';
import * as fx from './fx';
import { setZoom, fitView, view, requestRender } from './view';
import { flip, rotateCanvas, transformObject } from './transform';
import { applyAdjustments } from './adjust';
import * as sel from './selection';
import { closePolygon, cancelSelectGesture, polygonOpen } from './selectTools';
import { commitCrop } from './tools';
import { pickAndOpen, pickFiles, placeFiles, exportImage, saveIlab } from './io';
import { goHome, closeTab, flushSave, useWorkspace } from './projects';
import { useEditor, DEFAULT_ADJUST, type AdjustParams } from '../store';

/**
 * Every menu item and keyboard shortcut goes through this table, so the menus,
 * shortcuts and help overlay stay consistent.
 */

const isMac = typeof navigator !== 'undefined' && /Mac/.test(navigator.platform);
/** Shortcuts are stored as Ctrl+…; on macOS they run with ⌘ and are shown with Mac symbols. */
export const keyLabel = (k: string) => (isMac ? k.replace(/Ctrl\+/g, '⌘').replace(/Alt\+/g, '⌥').replace(/Shift\+/g, '⇧') : k);

export const openDialog = (d: DialogKind) => useUI.setState({ dialog: d });

export interface Command { id: string; label: string; keys?: string; run: () => void; enabled?: () => boolean }

const hasDoc = () => !!doc.width;
const hasSel = () => !!doc.selection;
const adjustTo = (patch: Partial<AdjustParams>) => {
  const s = useEditor.getState();
  s.set({ tool: 'adjust', adjust: { ...DEFAULT_ADJUST, ...patch } });
  markDirty();
};

export const COMMANDS: Record<string, Command> = {};
export const DEFAULT_KEYS: Record<string, string | undefined> = {};
const def = (c: Command) => { COMMANDS[c.id] = c; DEFAULT_KEYS[c.id] = c.keys; return c.id; };

// ---- user key bindings (stored on this device; '' means unbound)
const KEYMAP = 'westedit:keys';
function loadKeymap(): Record<string, string> { try { return JSON.parse(localStorage.getItem(KEYMAP) ?? '{}'); } catch { return {}; } }
export function applyKeymap() {
  const map = loadKeymap();
  for (const id of Object.keys(COMMANDS)) COMMANDS[id].keys = id in map ? map[id] || undefined : DEFAULT_KEYS[id];
}
/** Bind `combo` to a command. Any other command using it is unbound, so keys never clash. */
export function setBinding(id: string, combo: string) {
  const map = loadKeymap();
  for (const [other, c] of Object.entries(COMMANDS)) if (other !== id && c.keys === combo) map[other] = '';
  map[id] = combo;
  localStorage.setItem(KEYMAP, JSON.stringify(map));
  applyKeymap();
}
export function resetBindings() { localStorage.removeItem(KEYMAP); applyKeymap(); }

// File
def({ id: 'file.new', label: 'New…', keys: 'Ctrl+N', run: () => openDialog('new') });
def({ id: 'file.open', label: 'Open…', keys: 'Ctrl+O', run: pickAndOpen });
def({ id: 'file.place', label: 'Place image as layer…', keys: 'Ctrl+Shift+P', run: async () => placeFiles(await pickFiles('image/*')), enabled: hasDoc });
def({ id: 'file.save', label: 'Save', keys: 'Ctrl+S', run: () => { const a = useWorkspace.getState().active; if (a) flushSave(a); }, enabled: hasDoc });
def({ id: 'file.saveAs', label: 'Save as .wedit file…', keys: 'Ctrl+Shift+S', run: saveIlab, enabled: hasDoc });
def({ id: 'file.export', label: 'Export…', keys: 'Ctrl+Alt+E', run: () => openDialog('export'), enabled: hasDoc });
def({ id: 'file.quickPng', label: 'Quick export PNG', keys: 'Ctrl+Shift+E', run: () => exportImage('png'), enabled: hasDoc });
def({ id: 'file.close', label: 'Close document', keys: 'Ctrl+W', run: () => { const a = useWorkspace.getState().active; if (a) closeTab(a); }, enabled: hasDoc });
def({ id: 'file.home', label: 'Go to workspace', run: goHome });

// Edit
def({ id: 'edit.undo', label: 'Undo', keys: 'Ctrl+Z', run: undo, enabled: () => useEditor.getState().canUndo });
def({ id: 'edit.redo', label: 'Redo', keys: 'Ctrl+Shift+Z', run: redo, enabled: () => useEditor.getState().canRedo });
def({ id: 'edit.clear', label: 'Clear', keys: 'Delete', run: sel.clearSelected, enabled: hasDoc });
def({ id: 'edit.fill', label: 'Fill with foreground', keys: 'Alt+Backspace', run: () => sel.fillSelected(useEditor.getState().color), enabled: hasDoc });
def({ id: 'edit.copyLayer', label: 'Layer via copy', keys: 'Ctrl+J', run: () => (hasSel() ? sel.layerVia(false) : duplicateLayer()), enabled: hasDoc });
def({ id: 'edit.settings', label: 'Settings…', keys: 'Ctrl+,', run: () => openDialog('settings') });
def({ id: 'edit.cutLayer', label: 'Layer via cut', keys: 'Ctrl+Shift+J', run: () => sel.layerVia(true), enabled: hasSel });

// Image
def({ id: 'image.adjust', label: 'Adjustments panel', keys: 'A', run: () => useEditor.getState().set({ tool: 'adjust' }), enabled: hasDoc });
def({ id: 'image.levels', label: 'Levels…', keys: 'Ctrl+L', run: () => adjustTo({}), enabled: hasDoc });
def({ id: 'image.curves', label: 'Curves…', keys: 'Ctrl+M', run: () => adjustTo({}), enabled: hasDoc });
def({ id: 'image.desaturate', label: 'Desaturate', keys: 'Ctrl+Shift+U', run: () => { adjustTo({ saturation: -100 }); applyAdjustments(); }, enabled: hasDoc });
def({ id: 'image.resize', label: 'Image size…', keys: 'Ctrl+Alt+I', run: () => openDialog('resize'), enabled: hasDoc });
def({ id: 'image.crop', label: 'Crop', keys: 'C', run: () => useEditor.getState().setTool('crop'), enabled: hasDoc });
def({ id: 'image.cropToSel', label: 'Crop to selection', run: () => { if (!doc.selection) return; const [x, y, w, h] = sel.selectionBounds(); useEditor.getState().set({ cropRect: { x, y, w, h } }); commitCrop(); }, enabled: hasSel });
def({ id: 'image.rotCW', label: 'Rotate 90° clockwise', run: () => rotateCanvas(90), enabled: hasDoc });
def({ id: 'image.rotCCW', label: 'Rotate 90° counter-clockwise', run: () => rotateCanvas(-90), enabled: hasDoc });
def({ id: 'image.rot180', label: 'Rotate 180°', run: () => rotateCanvas(180), enabled: hasDoc });
def({ id: 'image.flipH', label: 'Flip canvas horizontal', run: () => flip('h', 'canvas'), enabled: hasDoc });
def({ id: 'image.flipV', label: 'Flip canvas vertical', run: () => flip('v', 'canvas'), enabled: hasDoc });
def({ id: 'image.flatten', label: 'Flatten image', run: () => {
  if (doc.layers.length < 2) return;
  pushHistory('Flatten', 'all');
  const flat = composite();
  const l = createLayer('Background', doc.width, doc.height, flat);
  doc.layers = [l]; doc.activeId = l.id; changed();
}, enabled: hasDoc });

// Layer
def({ id: 'layer.new', label: 'New layer', keys: 'Ctrl+Shift+N', run: () => { addLayer(); fx.dropIn(); }, enabled: hasDoc });
def({ id: 'layer.duplicate', label: 'Duplicate layer', run: () => { duplicateLayer(); fx.dropIn(); }, enabled: hasDoc });
def({ id: 'layer.delete', label: 'Delete layer', run: () => { crumpleActive(); deleteLayer(); }, enabled: () => doc.layers.length > 1 });
def({ id: 'layer.mergeDown', label: 'Merge down', keys: 'Ctrl+E', run: () => mergeDown(), enabled: () => doc.layers.length > 1 });
def({ id: 'layer.flipH', label: 'Flip layer horizontal', run: () => flip('h', 'layer'), enabled: hasDoc });
def({ id: 'layer.flipV', label: 'Flip layer vertical', run: () => flip('v', 'layer'), enabled: hasDoc });
def({ id: 'layer.transform', label: 'Free transform…', keys: 'T', run: () => useEditor.getState().setTool('transform'), enabled: hasDoc });

// Select
def({ id: 'select.all', label: 'All', keys: 'Ctrl+A', run: sel.selectAll, enabled: hasDoc });
def({ id: 'select.none', label: 'Deselect', keys: 'Ctrl+D', run: sel.deselect, enabled: hasSel });
def({ id: 'select.invert', label: 'Inverse', keys: 'Ctrl+Shift+I', run: sel.invertSelection, enabled: hasDoc });
def({ id: 'select.colorRange', label: 'Color range…', run: () => openDialog({ prompt: 'colorRange' }), enabled: hasDoc });
def({ id: 'select.similar', label: 'Similar', run: sel.selectSimilar, enabled: hasSel });
def({ id: 'select.feather', label: 'Feather…', keys: 'Shift+F6', run: () => openDialog({ prompt: 'feather' }), enabled: hasSel });
def({ id: 'select.expand', label: 'Expand…', run: () => openDialog({ prompt: 'expand' }), enabled: hasSel });
def({ id: 'select.contract', label: 'Contract…', run: () => openDialog({ prompt: 'contract' }), enabled: hasSel });
def({ id: 'select.smooth', label: 'Smooth…', run: () => openDialog({ prompt: 'smooth' }), enabled: hasSel });

// Filter (each opens the adjustments panel pre-set, so the effect is previewed before applying)
def({ id: 'filter.blur', label: 'Gaussian blur…', run: () => adjustTo({ blur: 6 }), enabled: hasDoc });
def({ id: 'filter.sharpen', label: 'Unsharp mask…', run: () => adjustTo({ sharpen: 60 }), enabled: hasDoc });
def({ id: 'filter.skin', label: 'Skin smoothing…', run: () => adjustTo({ skin: 50 }), enabled: hasDoc });
def({ id: 'filter.vignette', label: 'Vignette…', run: () => adjustTo({ vignette: -40 }), enabled: hasDoc });
def({ id: 'filter.grain', label: 'Film grain…', run: () => adjustTo({ grain: 25 }), enabled: hasDoc });
def({ id: 'filter.gradientMap', label: 'Gradient map…', run: () => adjustTo({ gradientMap: 100 }), enabled: hasDoc });
def({ id: 'filter.gallery', label: 'Filter gallery…', keys: 'Ctrl+Shift+F', run: () => openDialog({ fx: 0 }), enabled: hasDoc });
for (const f of FX) def({ id: `filter.fx${f.id}`, label: `${f.name}${f.params.length ? '…' : ''}`, run: () => openDialog({ fx: f.id }), enabled: hasDoc });
def({ id: 'filter.liquify', label: 'Liquify', keys: 'Y', run: () => useEditor.getState().setTool('liquify'), enabled: hasDoc });

// View
def({ id: 'view.zoomIn', label: 'Zoom in', keys: 'Ctrl+=', run: () => setZoom(view.zoom * 1.25), enabled: hasDoc });
def({ id: 'view.zoomOut', label: 'Zoom out', keys: 'Ctrl+-', run: () => setZoom(view.zoom / 1.25), enabled: hasDoc });
def({ id: 'view.fit', label: 'Fit on screen', keys: 'Ctrl+0', run: fitView, enabled: hasDoc });
def({ id: 'view.actual', label: 'Actual pixels', keys: 'Ctrl+1', run: () => setZoom(1), enabled: hasDoc });
def({ id: 'view.before', label: 'Compare with original', keys: '\\', run: () => { const s = useEditor.getState(); s.set({ showBefore: !s.showBefore }); requestRender(true); }, enabled: hasDoc });
def({ id: 'view.rulers', label: 'Rulers', keys: 'Ctrl+R', run: () => useUI.setState({ showRulers: !ui().showRulers }) });
def({ id: 'view.grid', label: 'Grid', keys: "Ctrl+'", run: () => { useUI.setState({ showGrid: !ui().showGrid }); requestRender(); } });
def({ id: 'view.snap', label: 'Snap to guides & grid', keys: 'Ctrl+Shift+;', run: () => useUI.setState({ snap: !ui().snap }) });
def({ id: 'view.clearGuides', label: 'Clear guides', run: () => { useUI.setState({ guides: [] }); requestRender(); } });

// Window
def({ id: 'window.assets', label: 'Assets panel', run: () => useUI.setState({ panels: { ...ui().panels, assets: !ui().panels.assets } }) });
def({ id: 'window.ai', label: 'Assistant', keys: 'Ctrl+K', run: () => useUI.setState({ panels: { ...ui().panels, ai: !ui().panels.ai } }) });
def({ id: 'window.right', label: 'Properties & layers', keys: 'Tab', run: () => useUI.setState({ panels: { ...ui().panels, right: !ui().panels.right } }) });

// Help
def({ id: 'help.shortcuts', label: 'Keyboard shortcuts', keys: 'Ctrl+/', run: () => openDialog('shortcuts') });
def({ id: 'help.about', label: 'About West Edit', run: () => openDialog('about') });

/** The Filter menu in groups, so the list stays short. Shared by the menu bar and the right-click menu. */
export const FILTER_GROUPS: { name: string; items: string[] }[] = [
  { name: 'Blur and sharpen', items: ['filter.blur', 'filter.fx0', 'filter.fx5', 'filter.sharpen', 'filter.skin'] },
  { name: 'Artistic', items: ['filter.fx6', 'filter.fx7', 'filter.fx1', 'filter.fx2'] },
  { name: 'Distort', items: ['filter.fx10', 'filter.fx11', 'filter.fx12', 'filter.fx17', 'filter.liquify'] },
  { name: 'Color', items: ['filter.fx3', 'filter.fx4', 'filter.fx14', 'filter.fx15', 'filter.fx16', 'filter.gradientMap'] },
  { name: 'Light and texture', items: ['filter.vignette', 'filter.fx8', 'filter.fx9', 'filter.grain', 'filter.fx13'] },
];
export type MenuEntry = string | { group: string; items: string[] };
export const menuIds = (items: MenuEntry[]) => items.flatMap((i) => (typeof i === 'string' ? [i] : i.items));

export const MENUS: { name: string; items: MenuEntry[]; checked?: Record<string, () => boolean> }[] = [
  { name: 'File', items: ['file.new', 'file.open', 'file.place', '-', 'file.save', 'file.saveAs', '-', 'file.export', 'file.quickPng', '-', 'file.close', 'file.home'] },
  { name: 'Edit', items: ['edit.undo', 'edit.redo', '-', 'edit.clear', 'edit.fill', '-', 'edit.copyLayer', 'edit.cutLayer', '-', 'edit.settings'] },
  { name: 'Image', items: ['image.adjust', 'image.desaturate', '-', 'image.resize', 'image.crop', 'image.cropToSel', '-', 'image.rotCW', 'image.rotCCW', 'image.rot180', 'image.flipH', 'image.flipV', '-', 'image.flatten'] },
  { name: 'Layer', items: ['layer.new', 'layer.duplicate', 'layer.delete', '-', 'layer.mergeDown', '-', 'layer.flipH', 'layer.flipV', 'layer.transform'] },
  { name: 'Select', items: ['select.all', 'select.none', 'select.invert', '-', 'select.colorRange', 'select.similar', '-', 'select.feather', 'select.expand', 'select.contract', 'select.smooth'] },
  { name: 'Filter', items: ['filter.gallery', '-', ...FILTER_GROUPS.map((g) => ({ group: g.name, items: g.items }))] },
  { name: 'View', items: ['view.zoomIn', 'view.zoomOut', 'view.fit', 'view.actual', '-', 'view.before', '-', 'view.rulers', 'view.grid', 'view.snap', 'view.clearGuides'],
    checked: { 'view.rulers': () => ui().showRulers, 'view.grid': () => ui().showGrid, 'view.snap': () => ui().snap } },
  { name: 'Window', items: ['window.ai', 'window.assets', 'window.right'], checked: { 'window.ai': () => ui().panels.ai, 'window.assets': () => ui().panels.assets, 'window.right': () => ui().panels.right } },
  { name: 'Help', items: ['help.shortcuts', 'help.about'] },
];

// Objects (used by the canvas right-click menu and the Layer menu)
const idx = () => doc.layers.findIndex((l) => l.id === doc.activeId);
const objCenter = () => { const l = activeLayer(); const b = l && contentBounds(l); return b ? { cx: b.x + b.w / 2, cy: b.y + b.h / 2, b } : null; };
def({ id: 'layer.forward', label: 'Bring forward', keys: 'Ctrl+]', run: () => moveLayer(idx(), idx() + 1), enabled: () => idx() < doc.layers.length - 1 });
def({ id: 'layer.backward', label: 'Send backward', keys: 'Ctrl+[', run: () => moveLayer(idx(), idx() - 1), enabled: () => idx() > 0 });
def({ id: 'layer.front', label: 'Bring to front', keys: 'Ctrl+Shift+]', run: () => moveLayer(idx(), doc.layers.length - 1), enabled: () => idx() < doc.layers.length - 1 });
def({ id: 'layer.back', label: 'Send to back', keys: 'Ctrl+Shift+[', run: () => moveLayer(idx(), 0), enabled: () => idx() > 0 });
def({ id: 'layer.rotCW', label: 'Rotate object 90°', run: () => { const o = objCenter(); if (o) transformObject({ layerId: doc.activeId, dx: 0, dy: 0, scale: 1, angle: Math.PI / 2, cx: o.cx, cy: o.cy }); }, enabled: hasDoc });
def({ id: 'layer.fit', label: 'Fit object to canvas', run: () => {
  const o = objCenter(); if (!o) return;
  const k = Math.min(doc.width / o.b.w, doc.height / o.b.h);
  transformObject({ layerId: doc.activeId, dx: doc.width / 2 - o.cx, dy: doc.height / 2 - o.cy, scale: k, angle: 0, cx: o.cx, cy: o.cy });
}, enabled: hasDoc });
def({ id: 'layer.center', label: 'Center on canvas', run: () => {
  const o = objCenter(); if (!o) return;
  transformObject({ layerId: doc.activeId, dx: Math.round(doc.width / 2 - o.cx), dy: Math.round(doc.height / 2 - o.cy), scale: 1, angle: 0, cx: o.cx, cy: o.cy });
}, enabled: hasDoc });
let clip: HTMLCanvasElement | null = null;
// after visiting another app the system clipboard is the one people mean, so forget ours
if (typeof window !== 'undefined') window.addEventListener('blur', () => { clip = null; });
def({ id: 'edit.copy', label: 'Copy object', keys: 'Ctrl+C', run: () => {
  const l = activeLayer(); if (!l) return;
  clip = document.createElement('canvas'); clip.width = l.canvas.width; clip.height = l.canvas.height;
  clip.getContext('2d')!.drawImage(l.canvas, 0, 0);
}, enabled: hasDoc });
def({ id: 'edit.paste', label: 'Paste object', keys: 'Ctrl+V', run: () => {
  if (!clip || !doc.width) return;
  pushHistory('Paste');
  const l = createLayer('Pasted', doc.width, doc.height, clip);
  doc.layers.splice(idx() + 1, 0, l); doc.activeId = l.id; changed(); fx.dropIn();
}, enabled: () => !!clip && hasDoc() });
def({ id: 'layer.export', label: 'Export object as PNG', run: () => {
  const l = activeLayer(); const b = l && contentBounds(l); if (!l || !b) return;
  const c = document.createElement('canvas'); c.width = b.w; c.height = b.h;
  c.getContext('2d')!.drawImage(l.canvas, -b.x, -b.y);
  c.toBlob((blob) => { if (!blob) return; const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${l.name}.png`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }, 'image/png');
}, enabled: hasDoc });

applyKeymap();

/** The text form of a key press, e.g. "Ctrl+Shift+E". */
export function comboOf(e: KeyboardEvent): string {
  const parts: string[] = [];
  if (e.ctrlKey || e.metaKey) parts.push('Ctrl');
  if (e.altKey) parts.push('Alt');
  if (e.shiftKey) parts.push('Shift');
  let k = e.key.length === 1 ? e.key.toUpperCase() : e.key;
  if (k === '+') k = '=';
  if (e.shiftKey && e.code === 'Semicolon') k = ';';
  if (k === '_') k = '-';
  return [...parts, k].join('+');
}

/** Keyboard dispatch: returns true when a command handled the event. */
export function handleShortcut(e: KeyboardEvent): boolean {
  const combo = comboOf(e);
  // contextual keys first
  const s = useEditor.getState();
  if (combo === 'Enter') { if (s.tool === 'crop') { commitCrop(); return true; } if (polygonOpen()) { closePolygon(); return true; } }
  if (combo === 'Escape') {
    if (polygonOpen()) { cancelSelectGesture(); return true; }
    if (s.tool === 'crop' && s.cropRect) { s.set({ cropRect: null }); markDirty(); return true; }
  }
  if (combo === 'Backspace' && doc.selection) { sel.clearSelected(); return true; }
  // Ctrl+Y is the other common redo key; it stays bound unless something else claims it.
  if (combo === 'Ctrl+Y' && !Object.values(COMMANDS).some((c) => c.keys === combo)) { if (useEditor.getState().canRedo) redo(); return true; }
  const cmd = Object.values(COMMANDS).find((c) => c.keys === combo && c.keys.length > 1);
  if (!cmd || (cmd.enabled && !cmd.enabled())) return false;
  cmd.run();
  return true;
}

/** The active object crumples off the canvas before it is deleted. */
function crumpleActive() {
  const l = activeLayer();
  const b = l && contentBounds(l);
  const cv = document.querySelector('canvas.touch-none') as HTMLCanvasElement | null;
  if (!l || !b || !cv || fx.calm()) return;
  const cut = document.createElement('canvas');
  cut.width = b.w; cut.height = b.h;
  cut.getContext('2d')!.drawImage(l.canvas, b.x, b.y, b.w, b.h, 0, 0, b.w, b.h);
  const r = cv.getBoundingClientRect();
  fx.crumple(cut, { x: r.left + view.panX + b.x * view.zoom, y: r.top + view.panY + b.y * view.zoom, w: b.w * view.zoom, h: b.h * view.zoom });
}
