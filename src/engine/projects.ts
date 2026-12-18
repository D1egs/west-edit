import type { TextSpec } from './text';
import { settings } from '../settings';
import { create } from 'zustand';
import { get, set as idbSet, del } from 'idb-keyval';
import { doc, composite, createLayer, newDocument, makeCanvas, takeSession, putSession, closeDocument, type Blend, type DocSession } from './doc';
import { fitView } from './view';
import { liquifyReset } from './liquify';
import { useEditor } from '../store';

/**
 * Workspace: projects, folders, open tabs and persistence (IndexedDB).
 * Each project's layers are stored as PNG blobs; metadata (with a thumbnail) is
 * kept in a separate list so the home screen loads instantly.
 */

export interface ProjectMeta {
  id: string; name: string; width: number; height: number;
  created: number; updated: number; folder: string | null; thumb: string; layers: number;
}
interface StoredLayer { name: string; visible: boolean; opacity: number; blend: Blend; png: Blob; text?: TextSpec }
interface StoredProject { width: number; height: number; activeIndex: number; layers: StoredLayer[]; original?: Blob }

const K_META = 'ilab:projects', K_FOLDERS = 'ilab:folders', K_TABS = 'ilab:tabs';
const kData = (id: string) => `ilab:p:${id}`;

interface WorkspaceState {
  projects: ProjectMeta[];
  folders: string[];
  tabs: string[];          // open project ids
  active: string | null;
  saving: Set<string>;     // ids with unsaved changes pending
  loaded: boolean;
  lastTabs: string[];      // tabs open in the previous session (crash/restart recovery)
}

export const useWorkspace = create<WorkspaceState>(() => ({
  projects: [], folders: [], tabs: [], active: null, saving: new Set(), loaded: false, lastTabs: [],
}));
const ws = () => useWorkspace.getState();
const setWs = (p: Partial<WorkspaceState>) => useWorkspace.setState(p);

const sessions = new Map<string, DocSession>();
const uid = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

// ---------------------------------------------------------------- load / persist metadata

export async function loadWorkspace() {
  const [projects, folders, lastTabs] = await Promise.all([get(K_META), get(K_FOLDERS), get(K_TABS)]);
  const list: ProjectMeta[] = projects ?? [];
  setWs({ projects: list, folders: folders ?? [], lastTabs: (lastTabs ?? []).filter((id: string) => list.some((p) => p.id === id)), loaded: true });
}
const persistMeta = () => idbSet(K_META, ws().projects);
const persistFolders = () => idbSet(K_FOLDERS, ws().folders);
const persistTabs = () => idbSet(K_TABS, ws().tabs);

function upsert(meta: ProjectMeta) {
  const rest = ws().projects.filter((p) => p.id !== meta.id);
  setWs({ projects: [meta, ...rest] });
  return persistMeta();
}

const toBlob = (c: HTMLCanvasElement, type = 'image/png', q?: number) =>
  new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('encode failed'))), type, q));

function thumbnail(src: HTMLCanvasElement) {
  const k = 360 / Math.max(src.width, src.height);
  const c = makeCanvas(Math.max(1, src.width * k), Math.max(1, src.height * k));
  const x = c.getContext('2d')!;
  x.imageSmoothingQuality = 'high';
  x.drawImage(src, 0, 0, c.width, c.height);
  return c.toDataURL('image/webp', 0.8);
}

// ---------------------------------------------------------------- create

async function storeNew(name: string, w: number, h: number, layers: { name: string; canvas: HTMLCanvasElement }[], folder: string | null) {
  const id = uid();
  const data: StoredProject = {
    width: w, height: h, activeIndex: layers.length - 1,
    layers: await Promise.all(layers.map(async (l) => ({ name: l.name, visible: true, opacity: 1, blend: 'source-over' as Blend, png: await toBlob(l.canvas) }))),
  };
  data.original = data.layers[data.layers.length - 1]?.png;
  await idbSet(kData(id), data);
  const flat = layers[layers.length - 1].canvas;
  await upsert({ id, name, width: w, height: h, created: Date.now(), updated: Date.now(), folder, thumb: thumbnail(flat), layers: layers.length });
  return id;
}

/** Import image files as new projects (multiple at once). Returns created ids. */
export async function importFiles(files: File[], folder: string | null = null): Promise<string[]> {
  const ids: string[] = [];
  for (const f of files) {
    try {
      if (/\.(wedit|ilab|json)$/i.test(f.name)) { ids.push(await importIlab(f, folder)); continue; }
      if (!/^image\/(png|jpeg|webp|gif|bmp|avif)$/.test(f.type)) continue;
      const bmp = await createImageBitmap(f);
      const c = makeCanvas(bmp.width, bmp.height);
      c.getContext('2d')!.drawImage(bmp, 0, 0);
      bmp.close();
      ids.push(await storeNew(f.name.replace(/\.[^.]+$/, ''), c.width, c.height, [{ name: 'Background', canvas: c }], folder));
    } catch (e) { console.error('import failed', f.name, e); }
  }
  return ids;
}

export async function createBlank(name: string, w: number, h: number, background: string | null, folder: string | null = null) {
  const c = makeCanvas(w, h);
  if (background) { const x = c.getContext('2d')!; x.fillStyle = background; x.fillRect(0, 0, w, h); }
  return storeNew(name || 'Untitled', w, h, [{ name: 'Background', canvas: c }], folder);
}

const loadImg = (src: string) => new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });

async function importIlab(f: File, folder: string | null) {
  const p = JSON.parse(await f.text());
  if (p.app !== 'westedit' && p.app !== 'imagelab') throw new Error('Not a West Edit project'); // .ilab files from earlier builds still open
  const layers = await Promise.all(p.layers.map(async (m: { name: string; png: string }) => {
    const img = await loadImg(m.png);
    const c = makeCanvas(p.width, p.height); c.getContext('2d')!.drawImage(img, 0, 0);
    return { name: m.name, canvas: c };
  }));
  const id = await storeNew(f.name.replace(/\.[^.]+$/, ''), p.width, p.height, layers, folder);
  const data = (await get(kData(id))) as StoredProject;
  p.layers.forEach((m: StoredLayer, i: number) => Object.assign(data.layers[i], { visible: m.visible, opacity: m.opacity, blend: m.blend, text: m.text }));
  await idbSet(kData(id), data);
  return id;
}

// ---------------------------------------------------------------- open / switch / close

async function loadDoc(id: string) {
  const data: StoredProject | undefined = await get(kData(id));
  const meta = ws().projects.find((p) => p.id === id);
  if (!data || !meta) throw new Error('Project data missing');
  const layers = await Promise.all(data.layers.map(async (m) => {
    const bmp = await createImageBitmap(m.png);
    const l = createLayer(m.name, data.width, data.height, bmp);
    bmp.close();
    Object.assign(l, { visible: m.visible, opacity: m.opacity, blend: m.blend, text: m.text });
    return l;
  }));
  newDocument(data.width, data.height, layers, meta.name);
  if (layers[data.activeIndex]) doc.activeId = layers[data.activeIndex].id;
  if (data.original) {
    const bmp = await createImageBitmap(data.original);
    const c = makeCanvas(bmp.width, bmp.height); c.getContext('2d')!.drawImage(bmp, 0, 0); bmp.close();
    doc.original = c;
  }
}

function stashActive() {
  const a = ws().active;
  if (a && doc.width) sessions.set(a, takeSession());
}

export async function openProject(id: string) {
  const { active, tabs } = ws();
  if (active === id && doc.width) { useEditor.getState().set({ view: 'editor' }); return; }
  if (active) await flushSave(active);
  stashActive();
  liquifyReset();
  const s = sessions.get(id);
  if (s) putSession(s);
  else await loadDoc(id);
  const meta = ws().projects.find((p) => p.id === id);
  useEditor.getState().set({ view: 'editor', fileName: meta?.name ?? 'Untitled', cropRect: null });
  setWs({ active: id, tabs: tabs.includes(id) ? tabs : [...tabs, id] });
  persistTabs();
  requestAnimationFrame(fitView);
}

export async function closeTab(id: string) {
  await flushSave(id);
  const { tabs, active } = ws();
  const next = tabs.filter((t) => t !== id);
  sessions.delete(id);
  setWs({ tabs: next });
  persistTabs();
  if (active === id) {
    setWs({ active: null });
    closeDocument();
    if (next.length) await openProject(next[next.length - 1]);
    else useEditor.getState().set({ view: 'home' });
  }
}

export async function goHome() {
  const a = ws().active;
  if (a) await flushSave(a);
  useEditor.getState().set({ view: 'home' });
}

// ---------------------------------------------------------------- save (autosave)

let timer = 0;
export function markEdited() {
  const a = ws().active;
  if (!a || !doc.width) return;
  if (!ws().saving.has(a)) setWs({ saving: new Set(ws().saving).add(a) });
  clearTimeout(timer);
  timer = window.setTimeout(() => flushSave(a), settings().autosaveMs);
}

/** Write the active document to IndexedDB if it has pending changes. */
export async function flushSave(id: string) {
  if (!ws().saving.has(id) || ws().active !== id || !doc.width) return;
  clearTimeout(timer);
  const data: StoredProject = {
    width: doc.width, height: doc.height, activeIndex: doc.layers.findIndex((l) => l.id === doc.activeId),
    layers: await Promise.all(doc.layers.map(async (l) => ({ name: l.name, visible: l.visible, opacity: l.opacity, blend: l.blend, text: l.text, png: await toBlob(l.canvas) }))),
    original: doc.original ? await toBlob(doc.original) : undefined,
  };
  await idbSet(kData(id), data);
  const meta = ws().projects.find((p) => p.id === id);
  if (meta) await upsert({ ...meta, width: doc.width, height: doc.height, updated: Date.now(), thumb: thumbnail(composite()), layers: doc.layers.length, name: useEditor.getState().fileName });
  const s = new Set(ws().saving); s.delete(id);
  setWs({ saving: s });
}

export const hasUnsaved = () => ws().saving.size > 0;

// ---------------------------------------------------------------- manage

export async function renameProject(id: string, name: string) {
  const m = ws().projects.find((p) => p.id === id);
  if (!m || !name.trim()) return;
  await upsert({ ...m, name: name.trim() });
  if (ws().active === id) useEditor.getState().set({ fileName: name.trim() });
}
export async function deleteProject(id: string) {
  if (ws().tabs.includes(id)) { setWs({ saving: new Set([...ws().saving].filter((x) => x !== id)) }); await closeTab(id); }
  setWs({ projects: ws().projects.filter((p) => p.id !== id) });
  await Promise.all([persistMeta(), del(kData(id))]);
}
export async function duplicateProject(id: string) {
  const m = ws().projects.find((p) => p.id === id);
  const data = await get(kData(id));
  if (!m || !data) return;
  const nid = uid();
  await idbSet(kData(nid), data);
  await upsert({ ...m, id: nid, name: `${m.name} copy`, created: Date.now(), updated: Date.now() });
}
export async function moveToFolder(id: string, folder: string | null) {
  const m = ws().projects.find((p) => p.id === id);
  if (m) await upsert({ ...m, folder });
}
export async function createFolder(name: string) {
  const n = name.trim();
  if (!n || ws().folders.includes(n)) return;
  setWs({ folders: [...ws().folders, n] });
  await persistFolders();
}
export async function deleteFolder(name: string) {
  setWs({ folders: ws().folders.filter((f) => f !== name), projects: ws().projects.map((p) => (p.folder === name ? { ...p, folder: null } : p)) });
  await Promise.all([persistFolders(), persistMeta()]);
}

/** Pixels of a stored project (flattened top layer stack) for placing into another document. */
export async function projectImage(id: string): Promise<HTMLCanvasElement | null> {
  const data: StoredProject | undefined = await get(kData(id));
  if (!data) return null;
  const c = makeCanvas(data.width, data.height), x = c.getContext('2d')!;
  for (const l of data.layers) {
    if (!l.visible) continue;
    const bmp = await createImageBitmap(l.png);
    x.globalAlpha = l.opacity; x.globalCompositeOperation = l.blend; x.drawImage(bmp, 0, 0); bmp.close();
  }
  return c;
}

window.addEventListener('beforeunload', (e) => {
  if (hasUnsaved()) { const a = ws().active; if (a) flushSave(a); e.preventDefault(); }
});
