import { doc, activeLayer, pushHistory, changed, markDirty, type Layer } from './doc';
import { mlsWarp } from './rust';
import { useEditor } from '../store';

/**
 * Face and profile sculpting, manual only. The user places a mesh on the face
 * (21 points from the front, 7 along a side profile). Sliders and direct
 * dragging move those points; a moving-least-squares warp in Rust bends the
 * picture to follow, computed from an untouched copy so every change is live
 * and reversible until the tool is left.
 */
type P = { x: number; y: number };
export type FaceMode = 'front' | 'profile';

// ---------------------------------------------------------------- meshes

export const FRONT = [
  'browLo', 'browLi', 'browRi', 'browRo',
  'eyeLo', 'eyeLi', 'eyeRi', 'eyeRo',
  'bridge', 'tip', 'wingL', 'wingR',
  'mouthL', 'lipU', 'mouthR', 'lipD',
  'cheekL', 'jawL', 'chin', 'jawR', 'cheekR',
] as const;
export const PROFILE = ['forehead', 'bridge', 'tip', 'lipU', 'lipD', 'chin', 'jaw'] as const;
export const LABELS: Record<string, string> = {
  forehead: 'Forehead', bridge: 'Nose bridge', tip: 'Nose tip', lipU: 'Upper lip', lipD: 'Lower lip', chin: 'Chin', jaw: 'Jaw angle',
};
/** Lines drawn between points so the mesh reads as a face. */
export const LINES: Record<FaceMode, string[][]> = {
  front: [['browLo', 'browLi'], ['browRi', 'browRo'], ['eyeLo', 'eyeLi'], ['eyeRi', 'eyeRo'], ['bridge', 'tip'], ['wingL', 'tip', 'wingR'],
    ['mouthL', 'lipU', 'mouthR', 'lipD', 'mouthL'], ['cheekL', 'jawL', 'chin', 'jawR', 'cheekR']],
  profile: [['forehead', 'bridge', 'tip', 'lipU', 'lipD', 'chin', 'jaw']],
};
const MIRROR: Record<string, string> = {
  browLo: 'browRo', browLi: 'browRi', eyeLo: 'eyeRo', eyeLi: 'eyeRi', wingL: 'wingR', mouthL: 'mouthR', cheekL: 'cheekR', jawL: 'jawR',
};
for (const [a, b] of Object.entries(MIRROR)) MIRROR[b] = a;

// templates in face units (x right, y down, origin between the eyes, 1 = eye-to-eye distance)
const FRONT_T: Record<string, [number, number]> = {
  browLo: [-0.85, -0.35], browLi: [-0.2, -0.4], browRi: [0.2, -0.4], browRo: [0.85, -0.35],
  eyeLo: [-0.75, 0], eyeLi: [-0.25, 0], eyeRi: [0.25, 0], eyeRo: [0.75, 0],
  bridge: [0, 0.05], tip: [0, 0.75], wingL: [-0.3, 0.75], wingR: [0.3, 0.75],
  mouthL: [-0.42, 1.25], lipU: [0, 1.15], mouthR: [0.42, 1.25], lipD: [0, 1.4],
  cheekL: [-1.05, 0.55], jawL: [-0.85, 1.4], chin: [0, 1.95], jawR: [0.85, 1.4], cheekR: [1.05, 0.55],
};
const PROFILE_T: Record<string, [number, number]> = { // facing right; 1 = forehead to chin
  forehead: [0.02, -0.15], bridge: [0.06, 0.12], tip: [0.18, 0.4], lipU: [0.1, 0.62], lipD: [0.09, 0.72], chin: [0.05, 0.9], jaw: [-0.32, 0.72],
};

// ---------------------------------------------------------------- sliders

export interface SliderDef { key: string; label: string; group: string }
export const FRONT_SLIDERS: SliderDef[] = [
  { key: 'eyeSize', label: 'Eye size', group: 'Eyes' }, { key: 'eyeDistance', label: 'Eye distance', group: 'Eyes' },
  { key: 'eyeHeight', label: 'Eye height', group: 'Eyes' }, { key: 'eyeTilt', label: 'Eye tilt', group: 'Eyes' },
  { key: 'browHeight', label: 'Brow height', group: 'Eyes' },
  { key: 'noseWidth', label: 'Nose width', group: 'Nose' }, { key: 'noseLength', label: 'Nose length', group: 'Nose' }, { key: 'noseSize', label: 'Nose size', group: 'Nose' },
  { key: 'mouthWidth', label: 'Mouth width', group: 'Mouth' }, { key: 'smile', label: 'Smile', group: 'Mouth' },
  { key: 'lips', label: 'Lip fullness', group: 'Mouth' }, { key: 'mouthHeight', label: 'Mouth height', group: 'Mouth' },
  { key: 'faceWidth', label: 'Cheek width', group: 'Face shape' }, { key: 'jawWidth', label: 'Jaw width', group: 'Face shape' },
  { key: 'vShape', label: 'V-line jaw', group: 'Face shape' }, { key: 'chin', label: 'Chin length', group: 'Face shape' },
  { key: 'forehead', label: 'Forehead height', group: 'Face shape' },
];
export const PROFILE_SLIDERS: SliderDef[] = [
  { key: 'maxilla', label: 'Midface forward', group: 'Growth' }, { key: 'chinProj', label: 'Chin projection', group: 'Growth' },
  { key: 'chinHeight', label: 'Chin height', group: 'Growth' }, { key: 'jawDef', label: 'Jaw definition', group: 'Jaw and neck' },
  { key: 'jawAngle', label: 'Jaw angle', group: 'Jaw and neck' }, { key: 'neck', label: 'Neck–jaw line', group: 'Jaw and neck' },
  { key: 'lipPos', label: 'Lip position', group: 'Features' }, { key: 'noseBridge', label: 'Nose bridge', group: 'Features' },
  { key: 'noseTip', label: 'Nose tip', group: 'Features' }, { key: 'foreheadSlope', label: 'Forehead slope', group: 'Features' },
];
export const PRESETS: Record<FaceMode, { name: string; values: Record<string, number> }[]> = {
  profile: [
    { name: 'Forward growth', values: { maxilla: 60, chinProj: 55, jawDef: 45, neck: 40, lipPos: 20, noseBridge: 20, chinHeight: 10 } },
    { name: 'Strong jaw', values: { jawDef: 70, jawAngle: 35, chinProj: 30, neck: 50 } },
    { name: 'Soft profile', values: { chinProj: -25, jawDef: -30, lipPos: 15, noseTip: -15 } },
  ],
  front: [
    { name: 'V-line', values: { vShape: 60, jawWidth: -25, chin: 15 } },
    { name: 'Wide awake', values: { eyeSize: 30, browHeight: 20, eyeTilt: 15 } },
    { name: 'Defined', values: { jawWidth: 25, faceWidth: -15, noseWidth: -20, chin: 10 } },
  ],
};

// ---------------------------------------------------------------- session

interface Session {
  layer: Layer; epoch: number; src: ImageData; mode: FaceMode;
  pts: Record<string, P>;           // where features are (user-placed)
  sculpt: Record<string, P>;        // extra offsets from dragging in Sculpt
  committed: boolean;
}
let session: Session | null = null;
let raf = 0;
const remembered: Partial<Record<FaceMode, { w: number; h: number; pts: Record<string, P> }>> = {};

const vals = () => useEditor.getState().face;
const isZero = (s: Session) => Object.values(vals()).every((v) => !v) && Object.values(s.sculpt).every((o) => !o.x && !o.y);

function template(mode: FaceMode): Record<string, P> {
  const cx = doc.width / 2, cy = doc.height / 2, s = Math.min(doc.width, doc.height);
  const [t, u, oy] = mode === 'front' ? [FRONT_T, s * 0.16, -s * 0.12] : [PROFILE_T, s * 0.5, -s * 0.2];
  return Object.fromEntries(Object.entries(t).map(([k, [x, y]]) => [k, { x: cx + x * u, y: cy + oy + y * u }]));
}

export function faceSession(): Session | null {
  const layer = activeLayer();
  if (!layer) return null;
  const mode = useEditor.getState().faceMode;
  if (session && (session.layer !== layer || session.epoch !== doc.epoch || session.mode !== mode
    || session.src.width !== layer.canvas.width || session.src.height !== layer.canvas.height)) endFace(session.mode !== mode);
  if (!session) {
    const r = remembered[mode];
    session = {
      layer, epoch: doc.epoch, committed: false, mode, sculpt: {},
      src: layer.ctx.getImageData(0, 0, layer.canvas.width, layer.canvas.height),
      pts: r && r.w === doc.width && r.h === doc.height ? structuredClone(r.pts) : template(mode),
    };
  }
  return session;
}

const add = (a: P, b: P, k = 1): P => ({ x: a.x + b.x * k, y: a.y + b.y * k });
const sub = (a: P, b: P): P => ({ x: a.x - b.x, y: a.y - b.y });
const mid = (a: P, b: P): P => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const len = (a: P) => Math.hypot(a.x, a.y) || 1;
const norm = (a: P): P => { const l = len(a); return { x: a.x / l, y: a.y / l }; };

/**
 * Every control point as (from, to). Named mesh points, hidden helper points
 * that give the sliders something to push (eyelids, forehead, throat…), and
 * fixed rings around the face so nothing outside it moves.
 */
function controls(s: Session): { from: P; to: P; name?: string }[] {
  const v = (k: string) => (vals()[k] ?? 0) / 100;
  const P0 = s.pts;
  const out = new Map<string, { from: P; to: P }>();
  const put = (name: string, from: P) => out.set(name, { from, to: { ...from } });
  const move = (name: string, d: P, k: number) => { const o = out.get(name); if (o && k) o.to = add(o.to, d, k); };
  for (const [k, p] of Object.entries(P0)) put(k, p);

  let center: P, radius: number;
  if (s.mode === 'front') {
    const L = mid(P0.eyeLo, P0.eyeLi), R = mid(P0.eyeRi, P0.eyeRo);
    const io = len(sub(R, L)), ex = norm(sub(R, L)), ey = { x: -ex.y, y: ex.x }; // ey points down the face
    const up = { x: -ey.x, y: -ey.y };
    put('lidLt', add(L, up, 0.16 * io)); put('lidLb', add(L, ey, 0.13 * io));
    put('lidRt', add(R, up, 0.16 * io)); put('lidRb', add(R, ey, 0.13 * io));
    const browMid = mid(P0.browLi, P0.browRi);
    put('fore', add(browMid, up, 0.65 * io));
    put('foreL', add(P0.browLo, up, 0.55 * io)); put('foreR', add(P0.browRo, up, 0.55 * io));
    const eyeL = ['eyeLo', 'eyeLi', 'lidLt', 'lidLb'], eyeR = ['eyeRi', 'eyeRo', 'lidRt', 'lidRb'];
    for (const [pts, c] of [[eyeL, L], [eyeR, R]] as const) for (const k of pts) move(k, sub(out.get(k)!.from, c), 0.32 * v('eyeSize'));
    for (const k of eyeL) move(k, ex, -0.12 * io * v('eyeDistance'));
    for (const k of eyeR) move(k, ex, 0.12 * io * v('eyeDistance'));
    for (const k of [...eyeL, ...eyeR]) move(k, up, 0.1 * io * v('eyeHeight'));
    move('eyeLo', up, 0.08 * io * v('eyeTilt')); move('eyeRo', up, 0.08 * io * v('eyeTilt'));
    move('eyeLi', ey, 0.02 * io * v('eyeTilt')); move('eyeRi', ey, 0.02 * io * v('eyeTilt'));
    for (const k of ['browLo', 'browLi', 'browRi', 'browRo']) move(k, up, 0.12 * io * v('browHeight'));
    move('wingL', ex, -0.14 * io * v('noseWidth')); move('wingR', ex, 0.14 * io * v('noseWidth'));
    for (const k of ['tip', 'wingL', 'wingR']) move(k, ey, 0.14 * io * v('noseLength'));
    for (const k of ['tip', 'wingL', 'wingR']) move(k, sub(P0[k], P0.bridge), 0.22 * v('noseSize'));
    move('mouthL', ex, -0.14 * io * v('mouthWidth')); move('mouthR', ex, 0.14 * io * v('mouthWidth'));
    for (const k of ['mouthL', 'mouthR']) { move(k, up, 0.07 * io * v('smile')); }
    move('mouthL', ex, -0.03 * io * v('smile')); move('mouthR', ex, 0.03 * io * v('smile'));
    move('lipU', up, 0.06 * io * v('lips')); move('lipD', ey, 0.08 * io * v('lips'));
    for (const k of ['mouthL', 'mouthR', 'lipU', 'lipD']) move(k, up, 0.1 * io * v('mouthHeight'));
    move('cheekL', ex, -0.12 * io * v('faceWidth')); move('cheekR', ex, 0.12 * io * v('faceWidth'));
    move('jawL', ex, -0.05 * io * v('faceWidth')); move('jawR', ex, 0.05 * io * v('faceWidth'));
    move('jawL', ex, -0.15 * io * v('jawWidth')); move('jawR', ex, 0.15 * io * v('jawWidth'));
    move('jawL', ex, 0.13 * io * v('vShape')); move('jawR', ex, -0.13 * io * v('vShape'));
    move('jawL', ey, 0.05 * io * v('vShape')); move('jawR', ey, 0.05 * io * v('vShape')); move('chin', ey, 0.06 * io * v('vShape'));
    move('chin', ey, 0.2 * io * v('chin')); move('jawL', ey, 0.05 * io * v('chin')); move('jawR', ey, 0.05 * io * v('chin'));
    for (const k of ['fore', 'foreL', 'foreR']) move(k, up, 0.22 * io * v('forehead'));
    center = mid(mid(L, R), P0.chin);
    radius = Math.max(len(sub(P0.chin, center)), len(sub(P0.cheekL, center)), len(sub(P0.cheekR, center)), len(sub(out.get('fore')!.from, center)));
  } else {
    const u = len(sub(P0.chin, P0.forehead));
    const f = { x: Math.sign(P0.tip.x - P0.jaw.x) || 1, y: 0 }; // forward
    const down = { x: 0, y: 1 }, up = { x: 0, y: -1 };
    const neck = add(P0.jaw, down, 0.4 * u);
    put('throat', { x: (P0.chin.x * 0.45 + P0.jaw.x * 0.55), y: (P0.chin.y + neck.y) / 2 });
    put('neck', neck);
    put('subnasal', { x: P0.lipU.x + (P0.tip.x - P0.lipU.x) * 0.3, y: (P0.tip.y + P0.lipU.y) / 2 });
    put('cheek', { x: (P0.bridge.x + P0.jaw.x) / 2, y: (P0.tip.y + P0.jaw.y) / 2 });
    put('chinUnder', { x: (P0.chin.x * 0.7 + P0.jaw.x * 0.3), y: P0.chin.y + 0.03 * u });
    put('skull', add(P0.forehead, f, -0.45 * u));
    put('nape', add(P0.jaw, f, -0.25 * u));
    for (const [k, w] of [['subnasal', 1], ['lipU', 1], ['tip', 0.8], ['bridge', 0.35], ['cheek', 0.6], ['lipD', 0.5]] as const) move(k, f, 0.11 * u * w * v('maxilla'));
    for (const [k, w] of [['chin', 1], ['chinUnder', 0.9], ['lipD', 0.35], ['throat', 0.3]] as const) move(k, f, 0.15 * u * w * v('chinProj'));
    move('chin', down, 0.07 * u * v('chinHeight')); move('chinUnder', down, 0.07 * u * v('chinHeight'));
    move('jaw', f, -0.06 * u * v('jawDef')); move('jaw', up, 0.05 * u * v('jawDef'));
    move('throat', up, 0.09 * u * v('jawDef')); move('chinUnder', up, 0.02 * u * v('jawDef'));
    move('jaw', down, 0.07 * u * v('jawAngle'));
    move('throat', up, 0.13 * u * v('neck')); move('throat', f, -0.05 * u * v('neck'));
    move('lipU', f, 0.05 * u * v('lipPos')); move('lipD', f, 0.05 * u * v('lipPos'));
    move('bridge', f, 0.04 * u * v('noseBridge'));
    move('tip', f, 0.05 * u * v('noseTip')); move('tip', up, 0.015 * u * v('noseTip'));
    move('forehead', f, 0.05 * u * v('foreheadSlope'));
    center = mid(P0.forehead, P0.chin);
    center = { x: (center.x * 2 + P0.jaw.x) / 3, y: center.y + 0.08 * u };
    radius = 0.72 * u;
  }
  for (const [k, o] of Object.entries(s.sculpt)) { const c = out.get(k); if (c) c.to = add(c.to, o); }

  const list: { from: P; to: P; name?: string }[] = [...out.entries()].map(([name, c]) => ({ ...c, name }));
  // fixed rings: the warp fades out between the face and these
  for (const [rk, n] of [[1.55, 16], [2.3, 20]] as const) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, p = { x: center.x + Math.cos(a) * radius * rk, y: center.y + Math.sin(a) * radius * rk };
      list.push({ from: p, to: p });
    }
  }
  ringReach = radius * 2.4;
  return list;
}
let ringReach = 0;

/** Live mesh positions (where each named point is now) for drawing and hit-testing. */
export function faceMesh(): { mode: FaceMode; at: Record<string, P> } | null {
  if (!session) return null;
  const at: Record<string, P> = {};
  for (const c of controls(session)) if (c.name && c.name in session.pts) at[c.name] = c.to;
  return { mode: session.mode, at };
}

export function updateFace() {
  cancelAnimationFrame(raf);
  raf = requestAnimationFrame(render);
  setTimeout(() => { if (raf) { cancelAnimationFrame(raf); render(); } }, 60); // hidden windows throttle rAF
}

function render() {
  raf = 0;
  const s = session;
  if (!s) return;
  if (!s.committed && !isZero(s)) {
    pushHistory(s.mode === 'front' ? 'Face sculpt' : 'Profile sculpt', [s.layer.id]);
    delete s.layer.text;
    s.committed = true;
  }
  if (!s.committed) { markDirty(); return; }
  const { width: w, height: h } = s.src;
  const cs = controls(s);
  const flat = cs.flatMap((c) => [c.from.x, c.from.y, c.to.x, c.to.y]);
  const out = isZero(s) ? s.src.data : mlsWarp(s.src.data, w, h, flat, ringReach);
  s.layer.ctx.putImageData(new ImageData(new Uint8ClampedArray(out), w, h), 0, 0);
  changed();
  s.epoch = doc.epoch; // our own edit must not end the session
}

/** Keep the result; next session starts clean. */
export function endFace(keepValues = false) {
  if (raf) { cancelAnimationFrame(raf); render(); }
  if (session) remembered[session.mode] = { w: doc.width, h: doc.height, pts: structuredClone(session.pts) };
  session = null;
  if (!keepValues) useEditor.getState().set({ face: {} });
}

/** Put the layer back as it was when the session started. */
export function resetFace() {
  useEditor.getState().set({ face: {} });
  if (session) { session.sculpt = {}; if (session.committed) updateFace(); else markDirty(); }
}

/** Place the mesh back on its default template. */
export function resetMesh() {
  const s = faceSession(); if (!s) return;
  s.pts = template(s.mode); s.sculpt = {};
  updateFace();
}

// ---------------------------------------------------------------- dragging

let drag: { name: string; last: P; sculpt: boolean } | null = null;

/** Points mode drags the mesh onto the face; Sculpt mode drags features to reshape. */
export function faceDown(x: number, y: number, zoom: number): boolean {
  const s = faceSession();
  const m = faceMesh();
  if (!s || !m) return false;
  let best = '', bd = Infinity;
  for (const [k, p] of Object.entries(m.at)) { const d = Math.hypot(p.x - x, p.y - y); if (d < bd) { bd = d; best = k; } }
  const sculpt = useEditor.getState().faceSculpt;
  if (!best || bd * zoom > (sculpt ? 40 : 16)) return false;
  drag = { name: best, last: { x, y }, sculpt };
  return true;
}

export function faceMove(x: number, y: number, mirror: boolean) {
  const s = session;
  if (!drag || !s) return;
  const d = { x: x - drag.last.x, y: y - drag.last.y };
  drag.last = { x, y };
  const apply = (name: string, dd: P) => {
    if (drag!.sculpt) { const o = s.sculpt[name] ?? { x: 0, y: 0 }; s.sculpt[name] = add(o, dd); } else s.pts[name] = add(s.pts[name], dd);
  };
  apply(drag.name, d);
  const twin = MIRROR[drag.name];
  if (mirror && s.mode === 'front' && twin) {
    const L = mid(s.pts.eyeLo, s.pts.eyeLi), R = mid(s.pts.eyeRi, s.pts.eyeRo), ex = norm(sub(R, L));
    const along = d.x * ex.x + d.y * ex.y; // reflect across the face's centre line
    apply(twin, { x: d.x - 2 * along * ex.x, y: d.y - 2 * along * ex.y });
  }
  updateFace();
}
export function faceUp() { drag = null; }
export const faceDragging = () => drag?.name ?? null;
export const faceHasEdits = () => !!session && !isZero(session);

let held: ImageData | null = null;
/** Press-and-hold compare: show the untouched pixels, then put the sculpt back. */
export function faceCompare(on: boolean) {
  const s = session;
  if (!s?.committed) return;
  if (on && !held) { held = s.layer.ctx.getImageData(0, 0, s.src.width, s.src.height); s.layer.ctx.putImageData(s.src, 0, 0); }
  else if (!on && held) { s.layer.ctx.putImageData(held, 0, 0); held = null; }
  else return;
  changed(); s.epoch = doc.epoch;
}
