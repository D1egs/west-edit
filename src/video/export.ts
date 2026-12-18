// Rendering a project to MP4 (WebCodecs + mp4-muxer), WebM (MediaRecorder fallback) or raw frames.
import { Muxer, ArrayBufferTarget } from 'mp4-muxer';
import type { Project } from './types';
import { projectDuration, gainAt } from './model';
import { rt } from './media';
import { Compositor, Sources } from './compositor';
import { useVideo } from './store';

export interface ExportOpts { project?: Project; signal?: AbortSignal; onProgress?: (f: number) => void }
export interface ExportResult { blob: Blob; ext: 'mp4' | 'webm' | 'gif'; mime: string }

const SR = 48000;
const abortErr = () => new DOMException('Export cancelled', 'AbortError');

function renderer(p: Project) {
  const canvas = document.createElement('canvas');
  canvas.width = p.width; canvas.height = p.height;
  const sources = new Sources(true);
  const comp = new Compositor(canvas, sources);
  return { canvas, sources, comp, dispose: () => { comp.dispose(); sources.dispose(); } };
}

/** Mix every audible clip (audio clips and the sound of video clips) offline. */
export async function mixAudio(p: Project, sampleRate = SR): Promise<AudioBuffer | null> {
  const dur = projectDuration(p);
  if (dur <= 0) return null;
  const ctx = new OfflineAudioContext(2, Math.ceil(dur * sampleRate), sampleRate);
  let any = false;
  for (const c of p.clips) {
    if (c.kind !== 'audio' && c.kind !== 'video') continue;
    const tr = p.tracks.find((x) => x.id === c.track);
    const buf = rt(c.mediaId)?.audio;
    if (!buf || !tr || tr.muted || c.volume <= 0) continue;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = c.speed;
    const g = ctx.createGain();
    const n = Math.max(2, Math.ceil(c.dur * 100));
    const curve = new Float32Array(n);
    for (let i = 0; i < n; i++) curve[i] = gainAt(c, c.start + (i / (n - 1)) * c.dur);
    g.gain.setValueCurveAtTime(curve, c.start, Math.max(0.01, c.dur));
    src.connect(g).connect(ctx.destination);
    src.start(c.start, c.in, c.dur * c.speed);
    any = true;
  }
  return any ? ctx.startRendering() : null;
}

async function pickVideoCodec(w: number, h: number, fps: number) {
  for (const codec of ['avc1.640034', 'avc1.640028', 'avc1.4d0028', 'avc1.42e01f']) {
    const cfg: VideoEncoderConfig = { codec, width: w, height: h, bitrate: Math.round(w * h * fps * 0.12), framerate: fps, avc: { format: 'avc' } };
    try { if ((await VideoEncoder.isConfigSupported(cfg)).supported) return cfg; } catch { /* next */ }
  }
  throw new Error('No H.264 encoder available');
}

async function pickAudioCodec(): Promise<{ cfg: AudioEncoderConfig; mux: 'aac' | 'opus' } | null> {
  for (const [codec, mux] of [['mp4a.40.2', 'aac'], ['opus', 'opus']] as const) {
    const cfg: AudioEncoderConfig = { codec, sampleRate: SR, numberOfChannels: 2, bitrate: 192000 };
    try { if ((await AudioEncoder.isConfigSupported(cfg)).supported) return { cfg, mux }; } catch { /* next */ }
  }
  return null;
}

export const hasWebCodecs = () => typeof VideoEncoder !== 'undefined' && typeof VideoFrame !== 'undefined';

/** MP4 when WebCodecs is present, otherwise real-time WebM through MediaRecorder. */
export async function exportVideo(opts: ExportOpts = {}): Promise<ExportResult> {
  return hasWebCodecs() ? exportMp4(opts) : exportWebm(opts);
}

export async function exportMp4(opts: ExportOpts = {}): Promise<ExportResult> {
  const p = structuredClone(opts.project ?? useVideo.getState().project);
  const W = p.width & ~1, H = p.height & ~1, fps = p.fps;
  const total = Math.ceil(projectDuration(p) * fps);
  if (!total) throw new Error('The timeline is empty');
  const vcfg = await pickVideoCodec(W, H, fps);
  const audioBuf = await mixAudio(p);
  const acodec = audioBuf ? await pickAudioCodec() : null;

  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target, fastStart: 'in-memory', firstTimestampBehavior: 'offset',
    video: { codec: 'avc', width: W, height: H, frameRate: fps },
    audio: acodec ? { codec: acodec.mux, sampleRate: SR, numberOfChannels: 2 } : undefined,
  });
  let failure: Error | null = null;
  const venc = new VideoEncoder({ output: (ch, meta) => muxer.addVideoChunk(ch, meta), error: (e) => { failure = e as Error; } });
  venc.configure(vcfg);
  const r = renderer({ ...p, width: W, height: H });
  try {
    // audio first: it is fast and lets the progress bar reflect the frame work
    if (audioBuf && acodec) {
      const aenc = new AudioEncoder({ output: (ch, meta) => muxer.addAudioChunk(ch, meta), error: (e) => { failure = e as Error; } });
      aenc.configure(acodec.cfg);
      const L = audioBuf.getChannelData(0), R = audioBuf.getChannelData(1), N = 1024;
      for (let i = 0; i < audioBuf.length; i += N) {
        const n = Math.min(N, audioBuf.length - i);
        const data = new Float32Array(n * 2);
        data.set(L.subarray(i, i + n), 0); data.set(R.subarray(i, i + n), n);
        const ad = new AudioData({ format: 'f32-planar', sampleRate: SR, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round((i / SR) * 1e6), data });
        aenc.encode(ad); ad.close();
      }
      await aenc.flush(); aenc.close();
    }
    for (let i = 0; i < total; i++) {
      if (opts.signal?.aborted) throw abortErr();
      if (failure) throw failure;
      const t = i / fps;
      await r.sources.seek(p, t);
      r.comp.render(p, t);
      const frame = new VideoFrame(r.canvas, { timestamp: Math.round((i * 1e6) / fps), duration: Math.round(1e6 / fps) });
      venc.encode(frame, { keyFrame: i % (fps * 2) === 0 });
      frame.close();
      while (venc.encodeQueueSize > 6) await new Promise((res) => setTimeout(res, 4));
      opts.onProgress?.((i + 1) / total);
    }
    await venc.flush();
    if (failure) throw failure;
    muxer.finalize();
    return { blob: new Blob([target.buffer], { type: 'video/mp4' }), ext: 'mp4', mime: 'video/mp4' };
  } finally {
    if (venc.state !== 'closed') venc.close();
    r.dispose();
  }
}

/** Real-time fallback for engines without WebCodecs. */
export async function exportWebm(opts: ExportOpts = {}): Promise<ExportResult> {
  const p = structuredClone(opts.project ?? useVideo.getState().project);
  const dur = projectDuration(p);
  if (dur <= 0) throw new Error('The timeline is empty');
  if (typeof MediaRecorder === 'undefined') throw new Error('This system can not encode video');
  const r = renderer(p);
  const stream = r.canvas.captureStream(p.fps);
  const ac = new AudioContext({ sampleRate: SR });
  const buf = await mixAudio(p);
  let node: AudioBufferSourceNode | null = null;
  if (buf) {
    const dest = ac.createMediaStreamDestination();
    node = ac.createBufferSource(); node.buffer = buf; node.connect(dest);
    for (const tr of dest.stream.getAudioTracks()) stream.addTrack(tr);
  }
  const mime = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'].find((m) => MediaRecorder.isTypeSupported(m)) ?? '';
  const rec = new MediaRecorder(stream, { mimeType: mime || undefined, videoBitsPerSecond: 12_000_000 });
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
  const stopped = new Promise<void>((res) => { rec.onstop = () => res(); });
  try {
    r.comp.render(p, 0);
    rec.start(250);
    const t0 = ac.currentTime + 0.05;
    node?.start(t0);
    r.sources.sync(p, 0, true);
    for (;;) {
      if (opts.signal?.aborted) throw abortErr();
      const t = ac.currentTime - t0;
      if (t >= dur) break;
      r.sources.sync(p, Math.max(0, t), true);
      r.comp.render(p, Math.max(0, t));
      opts.onProgress?.(Math.max(0, t) / dur);
      await new Promise((res) => requestAnimationFrame(res));
    }
    rec.stop(); await stopped;
    return { blob: new Blob(chunks, { type: 'video/webm' }), ext: 'webm', mime: 'video/webm' };
  } finally {
    if (rec.state !== 'inactive') rec.stop();
    node?.stop(); ac.close(); r.dispose();
    for (const tr of stream.getTracks()) tr.stop();
  }
}

/** Render every frame at `fps` as ImageData (for a GIF encoder). `maxWidth` scales frames down. */
export async function exportFrames(fps: number, opts: ExportOpts & { maxWidth?: number; start?: number; end?: number } = {}): Promise<ImageData[]> {
  const p = structuredClone(opts.project ?? useVideo.getState().project);
  const a = opts.start ?? 0, b = Math.min(opts.end ?? Infinity, projectDuration(p));
  const n = Math.max(0, Math.ceil((b - a) * fps));
  const k = Math.min(1, (opts.maxWidth ?? p.width) / p.width);
  const out = document.createElement('canvas');
  out.width = Math.max(1, Math.round(p.width * k)); out.height = Math.max(1, Math.round(p.height * k));
  const x = out.getContext('2d', { willReadFrequently: true })!;
  x.imageSmoothingQuality = 'high';
  const r = renderer(p);
  const frames: ImageData[] = [];
  try {
    for (let i = 0; i < n; i++) {
      if (opts.signal?.aborted) throw abortErr();
      const t = a + i / fps;
      await r.sources.seek(p, t);
      r.comp.render(p, t);
      x.drawImage(r.canvas, 0, 0, out.width, out.height);
      frames.push(x.getImageData(0, 0, out.width, out.height));
      opts.onProgress?.((i + 1) / n);
    }
  } finally { r.dispose(); }
  return frames;
}

const isTauri = () => '__TAURI_INTERNALS__' in window;

/** Save a blob with the native dialog in the desktop app, or as a download in the browser. */
export async function saveBlob(blob: Blob, name: string, filter: string, ext: string) {
  if (isTauri()) {
    const { save } = await import('@tauri-apps/plugin-dialog');
    const { writeFile } = await import('@tauri-apps/plugin-fs');
    const path = await save({ defaultPath: name, filters: [{ name: filter, extensions: [ext] }] });
    if (!path) return false;
    await writeFile(path, new Uint8Array(await blob.arrayBuffer()));
    return true;
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return true;
}
