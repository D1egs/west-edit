import { doc, composite, createLayer, pushHistory, changed } from './doc';
import { importFiles, openProject } from './projects';
import { useEditor } from '../store';
import { flyAway } from './fx';

export type ExportFormat = 'png' | 'jpeg' | 'webp';
const MIME: Record<ExportFormat, string> = { png: 'image/png', jpeg: 'image/jpeg', webp: 'image/webp' };
const EXT: Record<ExportFormat, string> = { png: 'png', jpeg: 'jpg', webp: 'webp' };

const isTauri = () => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
const baseName = () => useEditor.getState().fileName.replace(/\.[^.]+$/, '') || 'image';

export function notify(msg: string) {
  useEditor.getState().set({ status: msg });
  window.setTimeout(() => { if (useEditor.getState().status === msg) useEditor.getState().set({ status: '' }); }, 2500);
}

/** Open a file picker (multiple), import every file as a project and open the first. */
export function pickFiles(accept = 'image/png,image/jpeg,image/webp,.wedit,.ilab'): Promise<File[]> {
  return new Promise((res) => {
    const input = document.createElement('input');
    input.type = 'file'; input.accept = accept; input.multiple = true;
    input.onchange = () => res([...(input.files ?? [])]);
    input.click();
  });
}

export async function openFiles(files: File[]) {
  const ids = await importFiles(files);
  if (ids.length) { for (const id of ids) await openProject(id); notify(`Opened ${ids.length} file${ids.length > 1 ? 's' : ''}`); }
  else if (files.length) notify('Unsupported file type');
}

export async function pickAndOpen() { openFiles(await pickFiles()); }

/** File > Place: add an image as a new layer, centred and fitted inside the canvas. */
export async function placeImage(src: CanvasImageSource & { width: number; height: number }, name: string) {
  if (!doc.width) return;
  pushHistory('Place image');
  const l = createLayer(name, doc.width, doc.height);
  const k = Math.min(1, doc.width / src.width, doc.height / src.height);
  const w = src.width * k, h = src.height * k;
  l.ctx.imageSmoothingQuality = 'high';
  l.ctx.drawImage(src, (doc.width - w) / 2, (doc.height - h) / 2, w, h);
  const idx = doc.layers.findIndex((x) => x.id === doc.activeId);
  doc.layers.splice(idx + 1, 0, l);
  doc.activeId = l.id;
  changed();
}

export async function placeFiles(files: File[]) {
  for (const f of files) {
    if (!f.type.startsWith('image/')) continue;
    const bmp = await createImageBitmap(f);
    await placeImage(bmp, f.name.replace(/\.[^.]+$/, ''));
    bmp.close();
  }
}

// ---------------------------------------------------------------- save / export

async function saveBlob(blob: Blob, name: string, filterName: string, ext: string) {
  if (isTauri()) {
    const { save } = await import('@tauri-apps/plugin-dialog');
    const { writeFile } = await import('@tauri-apps/plugin-fs');
    const path = await save({ defaultPath: name, filters: [{ name: filterName, extensions: [ext] }] });
    if (!path) return false;
    await writeFile(path, new Uint8Array(await blob.arrayBuffer()));
    return true;
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  return true;
}

const toBlob = (c: HTMLCanvasElement, type: string, q?: number) =>
  new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error('encode failed'))), type, q));

export async function exportImage(format: ExportFormat, quality = 0.92, scale = 1) {
  if (!doc.width) return;
  let flat = composite(undefined, format === 'jpeg' ? '#ffffff' : undefined);
  if (scale !== 1) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(flat.width * scale)); c.height = Math.max(1, Math.round(flat.height * scale));
    const x = c.getContext('2d')!; x.imageSmoothingQuality = 'high'; x.drawImage(flat, 0, 0, c.width, c.height);
    flat = c;
  }
  const blob = await toBlob(flat, MIME[format], format === 'png' ? undefined : quality);
  if (await saveBlob(blob, `${baseName()}.${EXT[format]}`, format.toUpperCase(), EXT[format])) { notify(`Exported ${format === 'jpeg' ? 'JPG' : format.toUpperCase()}`); flyAway(`${baseName()}.${EXT[format]}`); }
}

/** File > Save As: a portable .wedit file (JSON, layers as PNG). */
export async function saveIlab() {
  if (!doc.width) return;
  const project = {
    app: 'westedit', version: 1, width: doc.width, height: doc.height,
    activeIndex: doc.layers.findIndex((l) => l.id === doc.activeId),
    layers: doc.layers.map((l) => ({ name: l.name, visible: l.visible, opacity: l.opacity, blend: l.blend, text: l.text, png: l.canvas.toDataURL('image/png') })),
  };
  const blob = new Blob([JSON.stringify(project)], { type: 'application/json' });
  if (await saveBlob(blob, `${baseName()}.wedit`, 'West Edit project', 'wedit')) notify('Project file saved');
}
