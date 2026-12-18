import { doc, createLayer, pushHistory, changed, composite, activeLayer, setLayerProps, deleteLayer, undo, BLENDS, type Blend } from '../engine/doc';
import { applyAdjustments } from '../engine/adjust';
import { useEditor, DEFAULT_ADJUST, type AdjustParams } from '../store';
import { generateImage, type AIConfig } from './provider';

/**
 * What the assistant can do in the editor. Every change goes through the normal
 * history, so Ctrl+Z undoes AI edits like any other edit.
 */

export interface ImageHit { id: string; title: string; thumb: string; url: string; w: number; h: number; creator: string; license: string; page: string }
export interface ToolOutput { text: string; image?: string /* data URL for the model to see */; hits?: ImageHit[]; preview?: string /* shown in the chat */ }

const fn = (name: string, description: string, properties: Record<string, any>, required: string[] = []) =>
  ({ type: 'function', function: { name, description, parameters: { type: 'object', properties, required } } });
const num = (d: string) => ({ type: 'number', description: d });
const str = (d: string) => ({ type: 'string', description: d });

export const TOOL_DEFS = [
  fn('get_document', 'Size of the open image, its layers (top first) and whether a selection exists.', {}),
  fn('view_canvas', 'Look at the current composited image.', {}),
  fn('search_images', 'Search photos and illustrations whose licence allows editing (Openverse, Creative Commons). Returns ids to use with add_image.', { query: str('What to find, in English.'), count: num('1–12, default 8.') }, ['query']),
  fn('add_image', 'Add an image from search_images (by id) or from an https URL as a new layer.', {
    id: str('Result id from search_images.'), url: str('Direct https image URL, if not using id.'),
    x: num('Left edge in px. Default: centred.'), y: num('Top edge in px. Default: centred.'), width: num('Width in px. Default: fit inside the canvas.'),
  }),
  fn('draw_svg', 'Draw vector art as a new layer. Write a complete <svg> with a viewBox. Good for logos, icons, shapes, patterns, frames, stickers.', {
    svg: str('Complete SVG markup.'), x: num('Left edge in px, default 0.'), y: num('Top edge in px, default 0.'),
    width: num('Width in px, default the canvas width.'), height: num('Height in px, default keeps the aspect ratio.'), name: str('Layer name.'),
  }, ['svg']),
  fn('add_text', 'Add text as a new layer.', {
    text: str('The text. Use \\n for new lines.'), x: num('Left edge px.'), y: num('Top of the first line px.'), size: num('Font size px.'),
    color: str('CSS colour.'), weight: num('100–900.'), font: str('CSS font family, e.g. "Segoe UI", Georgia, serif.'), align: { type: 'string', enum: ['left', 'center', 'right'] },
  }, ['text', 'x', 'y', 'size']),
  fn('generate_image', 'Create a new picture with an image-generation model and add it as a layer. Costs more credits; use when no search result fits.', { prompt: str('Detailed description.') }, ['prompt']),
  fn('adjust', 'Apply colour and tone adjustments to the active layer (inside the selection, if any). Omit values to leave them unchanged.', {
    exposure: num('-3..3 stops'), brightness: num('-100..100'), contrast: num('-100..100'), saturation: num('-100..100'), vibrance: num('-100..100'),
    hue: num('-180..180'), temperature: num('-100..100, warm is positive'), tint: num('-100..100'), vignette: num('-100..100'), grain: num('0..100'),
    blur: num('0..50 px'), sharpen: num('0..200'), skin: num('0..100 skin smoothing'),
  }),
  fn('edit_layer', 'Change a layer. Identify it by name or by position (0 = top).', {
    layer: str('Layer name or index.'), opacity: num('0..100'), blend: { type: 'string', enum: BLENDS.map((b) => b.value) },
    visible: { type: 'boolean' }, rename: str('New name.'), select: { type: 'boolean', description: 'Make it the active layer.' }, remove: { type: 'boolean' },
  }, ['layer']),
  fn('undo', 'Undo the last edit.', {}),
];

// ---------------------------------------------------------------- helpers

function needDoc() { if (!doc.width) throw new Error('No image is open. Ask the user to open or create one.'); }

function addLayerFrom(src: CanvasImageSource, name: string, x: number, y: number, w: number, h: number) {
  pushHistory(`AI: ${name}`);
  const l = createLayer(name.slice(0, 60), doc.width, doc.height);
  l.ctx.imageSmoothingQuality = 'high';
  l.ctx.drawImage(src, x, y, w, h);
  const idx = doc.layers.findIndex((v) => v.id === doc.activeId);
  doc.layers.splice(idx + 1, 0, l);
  doc.activeId = l.id;
  changed();
}

function snapshot(maxSide = 1024): string {
  const c = composite(undefined, '#ffffff');
  const k = Math.min(1, maxSide / Math.max(c.width, c.height));
  const t = document.createElement('canvas');
  t.width = Math.round(c.width * k); t.height = Math.round(c.height * k);
  t.getContext('2d')!.drawImage(c, 0, 0, t.width, t.height);
  return t.toDataURL('image/jpeg', 0.85);
}

async function loadBitmap(url: string, signal: AbortSignal): Promise<ImageBitmap> {
  const r = await fetch(url, { signal });
  if (!r.ok) throw new Error(`Could not download the image (${r.status}).`);
  const b = await r.blob();
  if (!b.type.startsWith('image/')) throw new Error('That link is not an image.');
  return createImageBitmap(b);
}

function findLayer(ref: string) {
  const i = /^\d+$/.test(ref) ? doc.layers.length - 1 - Number(ref) : -1;
  return doc.layers[i] ?? doc.layers.find((l) => l.name.toLowerCase() === ref.toLowerCase())
    ?? doc.layers.find((l) => l.name.toLowerCase().includes(ref.toLowerCase()));
}

const hitCache = new Map<string, ImageHit>();

/** Place a library result as a new layer (used by the Library panel and drag-and-drop). */
export async function placeHit(hit: ImageHit, at?: { x: number; y: number }) {
  hitCache.set(hit.id, hit);
  const ctl = new AbortController();
  const fit = Math.min(1, doc.width / Math.max(1, hit.w || doc.width), doc.height / Math.max(1, hit.h || doc.height)) * 0.8;
  const args: Record<string, unknown> = { id: hit.id };
  if (at && hit.w && hit.h) { const w = hit.w * fit, h = hit.h * fit; Object.assign(args, { width: w, x: at.x - w / 2, y: at.y - h / 2 }); }
  return runTool('add_image', args, null, ctl.signal);
}

// ---------------------------------------------------------------- run

export async function runTool(name: string, a: any, cfg: AIConfig | null, signal: AbortSignal): Promise<ToolOutput> {
  switch (name) {
    case 'get_document': {
      needDoc();
      const layers = [...doc.layers].reverse().map((l, i) => `${i}: "${l.name}"${l.id === doc.activeId ? ' (active)' : ''}${l.visible ? '' : ' hidden'} opacity ${Math.round(l.opacity * 100)}% ${l.blend}`);
      return { text: `Canvas ${doc.width}×${doc.height}px. Selection: ${doc.selection ? 'yes' : 'none'}.\nLayers (top first):\n${layers.join('\n')}` };
    }
    case 'view_canvas': {
      needDoc();
      const image = snapshot();
      return { text: 'The current image is attached in the next message.', image, preview: image };
    }
    case 'search_images': {
      const n = Math.min(12, Math.max(1, Number(a.count) || 8));
      const r = await fetch(`https://api.openverse.org/v1/images/?q=${encodeURIComponent(a.query)}&page_size=${n}&mature=false&license_type=modification`, { signal });
      if (!r.ok) throw new Error(`Image search failed (${r.status}).`);
      const hits: ImageHit[] = ((await r.json()).results ?? []).map((x: any) => ({
        id: x.id, title: x.title || 'Untitled', thumb: x.thumbnail, url: x.url, w: x.width ?? 0, h: x.height ?? 0,
        creator: x.creator || 'unknown', license: `${(x.license ?? '').toUpperCase()} ${x.license_version ?? ''}`.trim(), page: x.foreign_landing_url,
      }));
      hits.forEach((h) => hitCache.set(h.id, h));
      if (!hits.length) return { text: 'No results. Try other words.' };
      return { hits, text: hits.map((h) => `id ${h.id}: "${h.title}" ${h.w}×${h.h} by ${h.creator} (${h.license})`).join('\n') };
    }
    case 'add_image': {
      needDoc();
      const hit = a.id ? hitCache.get(a.id) : undefined;
      if (a.id && !hit) throw new Error('Unknown id. Run search_images first.');
      if (!hit && !/^https:\/\//.test(a.url ?? '')) throw new Error('Give an id from search_images or an https URL.');
      let bmp: ImageBitmap;
      try { bmp = await loadBitmap(hit?.url ?? a.url, signal); } catch (e) {
        if (!hit) throw e;
        bmp = await loadBitmap(`${hit.thumb}?full_size=true`, signal); // the original host refused; use Openverse's copy
      }
      const fit = Math.min(1, doc.width / bmp.width, doc.height / bmp.height);
      const w = a.width ?? bmp.width * fit, h = w * (bmp.height / bmp.width);
      const x = a.x ?? (doc.width - w) / 2, y = a.y ?? (doc.height - h) / 2;
      const name = hit ? `${hit.title} — ${hit.creator} (${hit.license})` : 'Web image';
      addLayerFrom(bmp, name, x, y, w, h);
      bmp.close();
      return { text: `Added layer "${name}" at ${Math.round(x)},${Math.round(y)} size ${Math.round(w)}×${Math.round(h)}.`, preview: hit?.thumb };
    }
    case 'draw_svg': {
      needDoc();
      let svg = String(a.svg ?? '').trim();
      if (!svg.startsWith('<svg')) svg = svg.slice(svg.indexOf('<svg'));
      if (!svg.includes('xmlns=')) svg = svg.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"');
      if (/<script|foreignObject|href\s*=\s*["']https?:/i.test(svg)) throw new Error('SVG must be self-contained: no scripts, foreignObject or external links.');
      const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
      try {
        const img = new Image();
        img.src = url;
        await img.decode().catch(() => { throw new Error('The SVG could not be drawn. Check the markup.'); });
        const ratio = (img.naturalHeight || 1) / (img.naturalWidth || 1);
        const w = a.width ?? doc.width, h = a.height ?? w * ratio;
        addLayerFrom(img, a.name || 'Vector', a.x ?? 0, a.y ?? 0, w, h);
        return { text: `Drew "${a.name || 'Vector'}" at ${a.x ?? 0},${a.y ?? 0} size ${Math.round(w)}×${Math.round(h)}.`, preview: `data:image/svg+xml;utf8,${encodeURIComponent(svg)}` };
      } finally { URL.revokeObjectURL(url); }
    }
    case 'add_text': {
      needDoc();
      const c = document.createElement('canvas'); c.width = doc.width; c.height = doc.height;
      const g = c.getContext('2d')!;
      const size = Number(a.size) || 48;
      g.font = `${a.weight ?? 600} ${size}px ${a.font ?? '"Segoe UI", system-ui, sans-serif'}`;
      g.fillStyle = a.color ?? '#ffffff'; g.textAlign = a.align ?? 'left'; g.textBaseline = 'top';
      String(a.text).split('\n').forEach((line, i) => g.fillText(line, a.x, a.y + i * size * 1.2));
      addLayerFrom(c, `Text: ${String(a.text).replace(/\s+/g, ' ').slice(0, 24)}`, 0, 0, doc.width, doc.height);
      return { text: 'Text added.' };
    }
    case 'generate_image': {
      needDoc();
      const url = await generateImage(cfg!, String(a.prompt), signal);
      const bmp = await loadBitmap(url, signal);
      const fit = Math.min(doc.width / bmp.width, doc.height / bmp.height);
      const w = bmp.width * fit, h = bmp.height * fit;
      addLayerFrom(bmp, `Generated: ${String(a.prompt).slice(0, 30)}`, (doc.width - w) / 2, (doc.height - h) / 2, w, h);
      bmp.close();
      return { text: 'Generated image added as a new layer.', preview: url };
    }
    case 'adjust': {
      needDoc();
      if (!activeLayer()) throw new Error('No active layer.');
      const patch: Partial<AdjustParams> = {};
      for (const k of Object.keys(a) as (keyof AdjustParams)[]) if (k in DEFAULT_ADJUST && typeof a[k] === 'number') (patch as any)[k] = a[k];
      if (!Object.keys(patch).length) return { text: 'Nothing to change.' };
      useEditor.getState().set({ adjust: { ...DEFAULT_ADJUST, ...patch } });
      applyAdjustments();
      return { text: `Applied ${Object.entries(patch).map(([k, v]) => `${k} ${v}`).join(', ')}.` };
    }
    case 'edit_layer': {
      needDoc();
      const l = findLayer(String(a.layer));
      if (!l) throw new Error(`No layer "${a.layer}".`);
      if (a.remove) { deleteLayer(l.id); return { text: `Removed "${l.name}".` }; }
      const p: any = {};
      if (typeof a.opacity === 'number') p.opacity = Math.min(1, Math.max(0, a.opacity / 100));
      if (a.blend) p.blend = a.blend as Blend;
      if (typeof a.visible === 'boolean') p.visible = a.visible;
      if (a.rename) p.name = a.rename;
      if (Object.keys(p).length) setLayerProps(l.id, p);
      if (a.select) { doc.activeId = l.id; changed(false); }
      return { text: `Updated "${l.name}".` };
    }
    case 'undo': undo(); return { text: 'Undone.' };
  }
  throw new Error(`Unknown tool ${name}.`);
}

export const TOOL_LABEL: Record<string, (a: any) => string> = {
  get_document: () => 'Read document',
  view_canvas: () => 'Looked at the canvas',
  search_images: (a) => `Searched images: “${a.query ?? ''}”`,
  add_image: () => 'Added image layer',
  draw_svg: (a) => `Drew ${a.name ? `“${a.name}”` : 'vector art'}`,
  add_text: (a) => `Added text “${String(a.text ?? '').slice(0, 28)}”`,
  generate_image: () => 'Generated image',
  adjust: () => 'Adjusted colours',
  edit_layer: (a) => `Edited layer “${a.layer ?? ''}”`,
  undo: () => 'Undid last edit',
  'openrouter:web_search': () => 'Searched the web',
};
