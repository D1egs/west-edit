// Runtime side of media: blob URLs, decoded audio, waveform peaks, thumbnails. Not serialized.
import type { Media, MediaCredit, MediaKind } from './types';
import { uid } from './model';

export interface MediaRuntime {
  url: string;
  blob: Blob;
  thumb?: string;
  image?: ImageBitmap;
  audio?: AudioBuffer;
  /** max abs sample per PEAK_RATE-th of a second */
  peaks?: Float32Array;
  /** filmstrip frames at source times, built in the background for video */
  strip?: { t: number; url: string }[];
}

export const PEAK_RATE = 100;
const runtime = new Map<string, MediaRuntime>();
export const rt = (id: string | undefined) => (id ? runtime.get(id) : undefined);

let actx: AudioContext | null = null;
const audioCtx = () => (actx ??= new AudioContext());

export function kindOf(file: { type: string; name: string }): MediaKind | null {
  if (file.type.startsWith('video/') || /\.(mp4|webm|mov|m4v|mkv)$/i.test(file.name)) return 'video';
  if (file.type.startsWith('audio/') || /\.(mp3|wav|ogg|m4a|aac|flac|opus)$/i.test(file.name)) return 'audio';
  if (file.type.startsWith('image/') || /\.(png|jpe?g|webp|gif|avif|bmp)$/i.test(file.name)) return 'image';
  return null;
}

function waitEvent(el: EventTarget, ok: string, fail = 'error', ms = 15000) {
  return new Promise<void>((res, rej) => {
    const t = setTimeout(() => { done(); rej(new Error(`timed out waiting for ${ok}`)); }, ms);
    const a = () => { done(); res(); };
    const b = () => { done(); rej(new Error(`media ${fail}`)); };
    const done = () => { clearTimeout(t); el.removeEventListener(ok, a); el.removeEventListener(fail, b); };
    el.addEventListener(ok, a, { once: true }); el.addEventListener(fail, b, { once: true });
  });
}

function peaksOf(buf: AudioBuffer) {
  const n = Math.max(1, Math.ceil(buf.duration * PEAK_RATE));
  const out = new Float32Array(n);
  const step = buf.sampleRate / PEAK_RATE;
  for (let ch = 0; ch < buf.numberOfChannels; ch++) {
    const d = buf.getChannelData(ch);
    for (let i = 0; i < n; i++) {
      let m = 0;
      const a = Math.floor(i * step), b = Math.min(d.length, Math.floor((i + 1) * step));
      for (let j = a; j < b; j += 4) { const v = Math.abs(d[j]); if (v > m) m = v; }
      if (m > out[i]) out[i] = m;
    }
  }
  return out;
}

async function decodeAudio(blob: Blob) {
  try { return await audioCtx().decodeAudioData(await blob.arrayBuffer()); } catch { return undefined; }
}

/** Probe a blob and register it. `id` lets `load()` re-link media to an existing project entry. */
export async function registerBlob(blob: Blob, name: string, kind: MediaKind, id = uid(), credit?: MediaCredit, remoteUrl?: string): Promise<Media> {
  const url = URL.createObjectURL(blob);
  const r: MediaRuntime = { url, blob };
  const m: Media = { id, name, kind, duration: 0, width: 0, height: 0, credit, remoteUrl };
  if (kind === 'image') {
    const bmp = await createImageBitmap(blob);
    r.image = bmp; m.width = bmp.width; m.height = bmp.height;
    r.thumb = url;
  } else if (kind === 'video') {
    const v = document.createElement('video');
    v.muted = true; v.preload = 'auto'; v.src = url; v.playsInline = true;
    await waitEvent(v, 'loadedmetadata');
    m.width = v.videoWidth; m.height = v.videoHeight; m.duration = v.duration;
    v.currentTime = Math.min(1, m.duration / 3);
    try {
      await waitEvent(v, 'seeked');
      if (v.readyState < 2) await waitEvent(v, 'loadeddata', 'error', 3000);
      // the seeked event can fire before the frame is decoded; wait for it to be presented
      if ('requestVideoFrameCallback' in v) await new Promise<void>((res) => { const t = setTimeout(res, 500); v.requestVideoFrameCallback(() => { clearTimeout(t); res(); }); });
      const c = document.createElement('canvas');
      const k = 160 / Math.max(1, m.width); c.width = 160; c.height = Math.max(1, Math.round(m.height * k));
      c.getContext('2d')!.drawImage(v, 0, 0, c.width, c.height);
      r.thumb = c.toDataURL('image/jpeg', 0.7);
    } catch { /* thumbnail is optional */ }
    v.removeAttribute('src'); v.load();
    r.audio = await decodeAudio(blob);
  } else {
    r.audio = await decodeAudio(blob);
    if (!r.audio) { URL.revokeObjectURL(url); throw new Error(`Could not decode ${name}`); }
    m.duration = r.audio.duration;
  }
  if (r.audio) r.peaks = peaksOf(r.audio);
  runtime.set(id, r);
  if (kind === 'video' && m.duration > 0) void buildStrip(id, url, m.duration, m.width, m.height);
  return m;
}

let updated: (() => void) | null = null;
/** Called when background work (filmstrips) changes runtime media. */
export function onMediaUpdate(fn: () => void) { updated = fn; }

const STRIP_H = 72;
/** Decode evenly spaced frames for the timeline filmstrip, in the background. */
async function buildStrip(id: string, url: string, duration: number, w: number, h: number) {
  const v = document.createElement('video');
  v.muted = true; v.preload = 'auto'; v.src = url; v.playsInline = true;
  try {
    await waitEvent(v, 'loadedmetadata');
    const n = clampN(Math.ceil(duration / 1.5), 4, 40);
    const c = document.createElement('canvas');
    c.height = STRIP_H; c.width = Math.max(1, Math.round(STRIP_H * (w / Math.max(1, h))));
    const x = c.getContext('2d')!;
    const out: { t: number; url: string }[] = [];
    for (let i = 0; i < n; i++) {
      const t = Math.min(duration - 0.05, ((i + 0.5) / n) * duration);
      v.currentTime = Math.max(0, t);
      await waitEvent(v, 'seeked', 'error', 4000);
      x.drawImage(v, 0, 0, c.width, c.height);
      out.push({ t, url: c.toDataURL('image/jpeg', 0.6) });
      const r = runtime.get(id);
      if (!r) return; // forgotten meanwhile
      if (i === 3 || i === n - 1) { r.strip = [...out]; updated?.(); }
    }
  } catch { /* the strip is optional; the single thumbnail stays */ }
  finally { v.removeAttribute('src'); v.load(); }
}
const clampN = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** Strip frame closest to a source time. */
export function stripFrame(r: MediaRuntime | undefined, t: number) {
  const s = r?.strip;
  if (!s?.length) return r?.thumb;
  let best = s[0], bd = Infinity;
  for (const f of s) { const d = Math.abs(f.t - t); if (d < bd) { bd = d; best = f; } }
  return best.url;
}

export async function importFile(file: File): Promise<Media> {
  const kind = kindOf(file);
  if (!kind) throw new Error(`${file.name} is not a video, audio or image file`);
  return registerBlob(file, file.name, kind);
}

export async function fetchRemote(url: string, name: string, credit?: MediaCredit, id?: string): Promise<Media> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Download failed (${res.status})`);
  return registerBlob(await res.blob(), name, 'audio', id, credit, url);
}

export function forget(id: string) {
  const r = runtime.get(id);
  if (!r) return;
  URL.revokeObjectURL(r.url); r.image?.close(); runtime.delete(id);
}
