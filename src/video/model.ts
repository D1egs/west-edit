// Pure timeline logic: no DOM, no store.
import type { Clip, ClipKind, Key, Media, Project, Prop, Track, TitleStyle } from './types';
import { ASPECTS } from './types';

export const uid = () => Math.random().toString(36).slice(2, 10);
export const EPS = 1e-4;
export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export function newProject(gif = false): Project {
  const [width, height] = gif ? [720, 720] : ASPECTS['16:9'];
  const tracks: Track[] = [
    { id: uid(), kind: 'text', name: 'Titles', muted: false, hidden: false },
    { id: uid(), kind: 'video', name: 'Video 2', muted: false, hidden: false },
    { id: uid(), kind: 'video', name: 'Video 1', muted: false, hidden: false },
    ...(gif ? [] : [
      { id: uid(), kind: 'audio', name: 'Audio 1', muted: false, hidden: false },
      { id: uid(), kind: 'audio', name: 'Audio 2', muted: false, hidden: false },
    ] as Track[]),
  ];
  if (gif) return { version: 1, name: 'Untitled GIF', aspect: '1:1', gif: true, width, height, fps: 15, tracks, clips: [], media: [] };
  return { version: 1, name: 'Untitled video', aspect: '16:9', width, height, fps: 30, tracks, clips: [], media: [] };
}

export const DEFAULT_TITLE: TitleStyle = { content: 'Title', size: 120, color: '#ffffff', weight: 800, preset: 'rise', box: false, animDur: 0.6 };

export function makeClip(kind: ClipKind, track: string, start: number, dur: number, media?: Media): Clip {
  return {
    id: uid(), track, kind, mediaId: media?.id, start, dur, in: 0, speed: 1,
    x: 0, y: 0, scale: 1, rotation: 0, opacity: 1, keys: {},
    volume: 1, fadeIn: 0, fadeOut: 0,
    color: { exposure: 0, contrast: 0, saturation: 0, temperature: 0 }, blur: 0,
    crop: { l: 0, t: 0, r: 0, b: 0 },
    chroma: { on: false, color: [0, 1, 0], similarity: 0.35, smoothness: 0.08 },
    text: kind === 'text' ? { ...DEFAULT_TITLE } : undefined,
  };
}

export const clipEnd = (c: Clip) => c.start + c.dur;
export const projectDuration = (p: Project) => p.clips.reduce((m, c) => Math.max(m, clipEnd(c)), 0);
export const hasSourceLimit = (c: Clip) => c.kind === 'video' || c.kind === 'audio';
export const mediaOf = (p: Project, c: Clip) => (c.mediaId ? p.media.find((m) => m.id === c.mediaId) : undefined);
/** source time for a timeline time */
export const sourceTime = (c: Clip, t: number) => c.in + (t - c.start) * c.speed;

const ease = (x: number) => x * x * (3 - 2 * x);

/** Keyframed value of a property at timeline time t. */
export function propAt(c: Clip, prop: Prop, t: number): number {
  const keys = c.keys[prop];
  if (!keys || !keys.length) return c[prop];
  const lt = t - c.start;
  if (lt <= keys[0].t) return keys[0].v;
  const last = keys[keys.length - 1];
  if (lt >= last.t) return last.v;
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i], b = keys[i + 1];
    if (lt >= a.t && lt <= b.t) return a.v + (b.v - a.v) * ease((lt - a.t) / Math.max(EPS, b.t - a.t));
  }
  return last.v;
}

/** Set (or update) a keyframe at timeline time t. */
export function setKey(c: Clip, prop: Prop, t: number, v: number, fps: number) {
  const lt = clamp(t - c.start, 0, c.dur);
  const keys = [...(c.keys[prop] ?? [])];
  const near = keys.findIndex((k) => Math.abs(k.t - lt) < 0.5 / fps);
  if (near >= 0) keys[near] = { t: keys[near].t, v };
  else keys.push({ t: lt, v });
  keys.sort((a, b) => a.t - b.t);
  c.keys = { ...c.keys, [prop]: keys };
}

export function keyAt(c: Clip, prop: Prop, t: number, fps: number) {
  const lt = t - c.start;
  return (c.keys[prop] ?? []).findIndex((k) => Math.abs(k.t - lt) < 0.5 / fps);
}

/** Audio gain at timeline time (volume plus fades). */
export function gainAt(c: Clip, t: number) {
  const lt = t - c.start;
  let g = c.volume;
  if (c.fadeIn > 0 && lt < c.fadeIn) g *= clamp(lt / c.fadeIn, 0, 1);
  if (c.fadeOut > 0 && lt > c.dur - c.fadeOut) g *= clamp((c.dur - lt) / c.fadeOut, 0, 1);
  return g;
}

// ------------------------------------------------------------------ edits (mutate a draft project)

function splitKeys(keys: Key[] | undefined, at: number, value: number): [Key[] | undefined, Key[] | undefined] {
  if (!keys || !keys.length) return [keys, keys];
  const a = keys.filter((k) => k.t < at - EPS); a.push({ t: at, v: value });
  const b = keys.filter((k) => k.t > at + EPS).map((k) => ({ t: k.t - at, v: k.v })); b.unshift({ t: 0, v: value });
  return [a, b];
}

/** Split a clip at timeline time t. Returns the new right-hand clip or null. */
export function splitClip(p: Project, id: string, t: number): Clip | null {
  const c = p.clips.find((x) => x.id === id);
  if (!c || t <= c.start + EPS || t >= clipEnd(c) - EPS) return null;
  const at = t - c.start;
  const right: Clip = structuredClone(c);
  right.id = uid();
  right.start = t; right.dur = c.dur - at; right.in = c.in + at * c.speed;
  right.transition = undefined;
  right.fadeIn = 0; c.fadeOut = 0;
  const props: Prop[] = ['x', 'y', 'scale', 'rotation', 'opacity'];
  const leftKeys: Clip['keys'] = {}, rightKeys: Clip['keys'] = {};
  for (const pr of props) {
    const [a, b] = splitKeys(c.keys[pr], at, propAt(c, pr, t));
    if (a) leftKeys[pr] = a; if (b) rightKeys[pr] = b;
  }
  c.keys = leftKeys; right.keys = rightKeys;
  c.dur = at;
  p.clips.push(right);
  return right;
}

export function deleteClips(p: Project, ids: string[], ripple: boolean) {
  for (const id of ids) {
    const c = p.clips.find((x) => x.id === id);
    if (!c) continue;
    p.clips = p.clips.filter((x) => x.id !== id);
    if (ripple) for (const o of p.clips) if (o.track === c.track && o.start >= clipEnd(c) - EPS) o.start -= c.dur;
  }
}

/** Change speed keeping the same source span. */
export function setSpeed(c: Clip, speed: number) {
  const span = c.dur * c.speed;
  c.speed = speed;
  c.dur = span / speed;
}

/** Collect snap targets (timeline seconds). */
export function snapTargets(p: Project, exclude: Set<string>, playhead: number) {
  const s = [0, playhead];
  for (const c of p.clips) if (!exclude.has(c.id)) s.push(c.start, clipEnd(c));
  return s;
}

export function snap(v: number, targets: number[], tol: number): number {
  let best = v, bd = tol;
  for (const s of targets) { const d = Math.abs(s - v); if (d < bd) { bd = d; best = s; } }
  return best;
}

/** True if [start, start+dur) on a track is free of clips (ignoring `ignore`). */
export function isFree(p: Project, track: string, start: number, dur: number, ignore: Set<string>) {
  return !p.clips.some((c) => c.track === track && !ignore.has(c.id) && start < clipEnd(c) - EPS && start + dur > c.start + EPS);
}

/** The main track is the lowest video track: with the magnet on it never has gaps. */
export const mainTrackId = (p: Project) => [...p.tracks].reverse().find((t) => t.kind === 'video')?.id;

/** Pack the main track's clips back to back from 0, in start order. */
export function compactMain(p: Project) {
  const id = mainTrackId(p);
  if (!id) return;
  const cs = p.clips.filter((c) => c.track === id).sort((a, b) => a.start - b.start || a.dur - b.dur);
  let t = 0;
  for (const c of cs) { c.start = t; t += c.dur; }
}

export function duplicateClip(p: Project, id: string): Clip | null {
  const c = p.clips.find((x) => x.id === id);
  if (!c) return null;
  const d: Clip = structuredClone(c);
  d.id = uid(); d.start = clipEnd(c); d.transition = undefined;
  // push later clips on the same track along to make room
  for (const o of p.clips) if (o.track === c.track && o.id !== c.id && o.start >= clipEnd(c) - EPS) o.start += c.dur;
  p.clips.push(d);
  return d;
}

export const trackAccepts =(t: Track, kind: ClipKind) =>
  t.kind === 'audio' ? kind === 'audio' : t.kind === 'text' ? kind === 'text' : kind === 'video' || kind === 'image';

// ------------------------------------------------------------------ render list

export interface Layer {
  clip: Clip;
  /** timeline time to sample this clip at */
  t: number;
  opacityMul: number;
  scaleMul: number;
  /** extra x offset in frame fractions */
  dx: number;
  /** 0..1 reveal from the left, or -1 for none */
  wipe: number;
}

/** Visual layers at time t, bottom first. Handles transitions by holding the outgoing clip under the incoming one. */
export function layersAt(p: Project, t: number): Layer[] {
  const out: Layer[] = [];
  const visualTracks = p.tracks.filter((tr) => tr.kind !== 'audio' && !tr.hidden);
  for (let i = visualTracks.length - 1; i >= 0; i--) {
    const tr = visualTracks[i];
    const clips = p.clips.filter((c) => c.track === tr.id);
    const cur = clips.find((c) => t >= c.start - EPS && t < clipEnd(c) - EPS);
    if (!cur) continue;
    const tx = cur.transition;
    const prog = tx && tx.dur > 0 ? (t - cur.start) / tx.dur : 1;
    if (tx && prog < 1) {
      const prev = clips.find((c) => Math.abs(clipEnd(c) - cur.start) < 1e-3);
      const e = ease(clamp(prog, 0, 1));
      const inL: Layer = { clip: cur, t, opacityMul: 1, scaleMul: 1, dx: 0, wipe: -1 };
      const outL: Layer | null = prev ? { clip: prev, t, opacityMul: 1, scaleMul: 1, dx: 0, wipe: -1 } : null;
      if (tx.type === 'crossfade') inL.opacityMul = e;
      else if (tx.type === 'wipe') inL.wipe = e;
      else if (tx.type === 'slide') { inL.dx = 1 - e; if (outL) outL.dx = -e; }
      else if (tx.type === 'zoom') { inL.scaleMul = 0.7 + 0.3 * e; inL.opacityMul = e; if (outL) { outL.scaleMul = 1 + 0.35 * e; outL.opacityMul = 1 - e * 0.5; } }
      if (outL) out.push(outL);
      out.push(inL);
    } else out.push({ clip: cur, t, opacityMul: 1, scaleMul: 1, dx: 0, wipe: -1 });
  }
  return out;
}

/** Title animation at time t: opacity, y offset (frame fraction), scale and visible char fraction. */
export function titleAnim(c: Clip, t: number) {
  const s = c.text!;
  const d = Math.max(0.05, s.animDur);
  const lt = t - c.start, rt = clipEnd(c) - t;
  const inP = clamp(lt / d, 0, 1), outP = clamp(rt / d, 0, 1);
  const k = Math.min(inP, outP);
  const e = 1 - Math.pow(1 - k, 3);
  switch (s.preset) {
    case 'fade': return { o: e, dy: 0, dx: 0, s: 1, chars: 1 };
    case 'rise': return { o: e, dy: (1 - e) * 0.06, dx: 0, s: 1, chars: 1 };
    case 'pop': {
      // damped spring overshoot on the way in
      const sp = inP < 1 ? 1 - Math.exp(-6 * inP) * Math.cos(9 * inP) : 1;
      return { o: Math.min(1, inP * 3) * outP, dy: 0, dx: 0, s: (inP < 1 ? sp : 1) * (0.85 + 0.15 * outP), chars: 1 };
    }
    case 'type': return { o: outP, dy: 0, dx: 0, s: 1, chars: clamp(lt / (d * 2), 0, 1) };
    case 'slide': return { o: e, dy: 0, dx: -(1 - e) * 0.25, s: 1, chars: 1 };
    default: return { o: 1, dy: 0, dx: 0, s: 1, chars: 1 };
  }
}
