import { create } from 'zustand';
import type { Media, Project } from './types';
import { newProject, clamp, projectDuration, compactMain } from './model';
import { fetchRemote, registerBlob, rt, kindOf, onMediaUpdate } from './media';

const HISTORY = 200;

interface VideoState {
  project: Project;
  past: Project[];
  future: Project[];
  sel: string[];
  time: number;
  playing: boolean;
  /** pixels per second */
  zoom: number;
  toast: string;
  /** bumps when runtime media changes so views re-read it */
  mediaRev: number;
  /** main track closes gaps after edits */
  magnet: boolean;
  snap: boolean;
}

export const useVideo = create<VideoState>(() => ({
  project: newProject(), past: [], future: [], sel: [], time: 0, playing: false, zoom: 80, toast: '', mediaRev: 0, magnet: true, snap: true,
}));

const get = useVideo.getState, set = useVideo.setState;

/** Apply an undoable edit to a copy of the project. */
export function edit(fn: (p: Project) => void) {
  const { project, past } = get();
  const draft = structuredClone(project);
  fn(draft);
  if (get().magnet) compactMain(draft);
  set({ project: draft, past: [...past.slice(-HISTORY + 1), project], future: [] });
}

/** Start a gesture: one history entry for many `live` updates. */
export function begin() {
  const { project, past } = get();
  set({ past: [...past.slice(-HISTORY + 1), project], future: [] });
}
/** Update without a history entry (inside a gesture, after `begin`). */
export function live(fn: (p: Project) => void) {
  const draft = structuredClone(get().project);
  fn(draft);
  set({ project: draft });
}

export function undo() {
  const { past, project, future } = get();
  if (!past.length) return;
  set({ project: past[past.length - 1], past: past.slice(0, -1), future: [project, ...future], sel: [] });
}
export function redo() {
  const { past, project, future } = get();
  if (!future.length) return;
  set({ project: future[0], future: future.slice(1), past: [...past, project], sel: [] });
}

export function setTime(t: number) { set({ time: clamp(t, 0, Math.max(projectDuration(get().project), 0)) }); }
export function select(ids: string[]) { set({ sel: ids }); }
export function bumpMedia() { set({ mediaRev: get().mediaRev + 1 }); }
onMediaUpdate(bumpMedia);

let toastTimer = 0;
export function toast(msg: string) {
  set({ toast: msg });
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => set({ toast: '' }), 3200);
}

export function addMedia(m: Media) {
  edit((p) => { if (!p.media.some((x) => x.id === m.id)) p.media.push(m); });
  bumpMedia();
}

/** Import files; files whose name matches a missing media entry re-link to it. */
export async function importFiles(files: File[]) {
  for (const f of files) {
    const kind = kindOf(f);
    if (!kind) { toast(`${f.name}: unsupported file`); continue; }
    const missing = get().project.media.find((m) => m.name === f.name && !rt(m.id));
    try {
      const m = await registerBlob(f, f.name, kind, missing?.id);
      if (missing) { bumpMedia(); toast(`Re-linked ${f.name}`); } else addMedia(m);
    } catch (e) { toast(`${f.name}: ${(e as Error).message}`); }
  }
}

// ------------------------------------------------------------------ project JSON

/** Serialize the project. Local files are referenced by name; Openverse audio by URL. */
export function save(): string { return JSON.stringify(get().project); }

/** Load a project saved by `save()`. Remote audio is fetched again; local media stays missing until re-imported. */
export async function load(json: string) {
  const p = JSON.parse(json) as Project;
  if (p?.version !== 1 || !Array.isArray(p.tracks) || !Array.isArray(p.clips) || !Array.isArray(p.media)) throw new Error('Not a West Edit video project');
  set({ project: p, past: [], future: [], sel: [], time: 0, playing: false });
  for (const m of p.media) {
    if (rt(m.id) || !m.remoteUrl) continue;
    try { await fetchRemote(m.remoteUrl, m.name, m.credit, m.id); bumpMedia(); } catch { /* stays missing */ }
  }
  const missing = p.media.filter((m) => !rt(m.id)).length;
  if (missing) toast(`${missing} media file${missing > 1 ? 's' : ''} missing — import them to re-link`);
}

/** Close a gesture that changed nothing: drop the entry `begin` pushed. */
export function abandon() {
  const { past } = get();
  set({ past: past.slice(0, -1) });
}

/** Start a fresh project in the Video or GIF workspace. */
export function startProject(gif: boolean) {
  set({ project: newProject(gif), past: [], future: [], sel: [], time: 0, playing: false });
}

/** End of a gesture: apply the main-track magnet without a new history entry. */
export function settle() {
  if (!get().magnet) return;
  const draft = structuredClone(get().project);
  compactMain(draft);
  set({ project: draft });
}
