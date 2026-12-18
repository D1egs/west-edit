import { doc, activeLayer, pushHistory, changed, markDirty, type Layer } from './doc';
import { faceWarp } from './rust';
import { useEditor, DEFAULT_FACE, type FaceParams } from '../store';

/**
 * Face reshape session. The user places five guide points (eyes, nose, mouth, chin);
 * each slider is a smooth warp anchored on them, computed in Rust from an untouched
 * copy of the layer, so changes are live and fully reversible until the tool is left.
 */
export type MarkId = 'le' | 're' | 'nose' | 'mouth' | 'chin';
export const MARKS: { id: MarkId; label: string }[] = [
  { id: 'le', label: 'Left eye' }, { id: 're', label: 'Right eye' }, { id: 'nose', label: 'Nose tip' },
  { id: 'mouth', label: 'Mouth' }, { id: 'chin', label: 'Chin' },
];

interface Session { layer: Layer; epoch: number; src: ImageData; marks: Record<MarkId, { x: number; y: number }>; committed: boolean }
let session: Session | null = null;
let raf = 0;
let lastMarks: { w: number; h: number; marks: Session['marks'] } | null = null; // guide points survive between sessions

const isZero = (f: FaceParams) => Object.values(f).every((v) => v === 0);

function defaultMarks(): Session['marks'] {
  // a centred face roughly a third of the canvas tall; the user drags the points onto the real features
  const cx = doc.width / 2, cy = doc.height / 2, s = Math.min(doc.width, doc.height) * 0.11;
  return {
    le: { x: cx - s, y: cy - s * 0.6 }, re: { x: cx + s, y: cy - s * 0.6 },
    nose: { x: cx, y: cy + s * 0.35 }, mouth: { x: cx, y: cy + s * 1.1 }, chin: { x: cx, y: cy + s * 2 },
  };
}

/** Current session (created on demand for the active layer). */
export function faceSession(): Session | null {
  const layer = activeLayer();
  if (!layer) return null;
  if (session && (session.layer !== layer || session.epoch !== doc.epoch || session.src.width !== layer.canvas.width || session.src.height !== layer.canvas.height)) endFace();
  if (!session) {
    session = {
      layer, epoch: doc.epoch, committed: false,
      src: layer.ctx.getImageData(0, 0, layer.canvas.width, layer.canvas.height),
      marks: lastMarks && lastMarks.w === doc.width && lastMarks.h === doc.height ? lastMarks.marks : defaultMarks(),
    };
  }
  return session;
}

export const faceMarks = () => session?.marks ?? null;

/** Recompute the warp (next frame) after a slider or point change. */
export function updateFace() {
  cancelAnimationFrame(raf);
  raf = requestAnimationFrame(render);
  setTimeout(() => { if (raf) { cancelAnimationFrame(raf); render(); } }, 60); // hidden windows throttle rAF
}

function render() {
  raf = 0;
  const s = session;
  if (!s) return;
  const f = useEditor.getState().face;
  if (!s.committed && !isZero(f)) {
    pushHistory('Face reshape', [s.layer.id]); // history keeps the untouched pixels
    s.committed = true;
  }
  if (!s.committed) return;
  const { width: w, height: h } = s.src;
  const m = s.marks;
  const params = [m.le.x, m.le.y, m.re.x, m.re.y, m.nose.x, m.nose.y, m.mouth.x, m.mouth.y, m.chin.x, m.chin.y,
    ...(['eyeSize', 'eyeDistance', 'eyeHeight', 'noseWidth', 'noseLength', 'mouthWidth', 'smile', 'lips', 'faceWidth', 'jawWidth', 'chin', 'forehead'] as (keyof FaceParams)[]).map((k) => f[k] / 100)];
  const out = isZero(f) ? s.src.data : faceWarp(s.src.data, w, h, params);
  s.layer.ctx.putImageData(new ImageData(new Uint8ClampedArray(out), w, h), 0, 0);
  changed();
  s.epoch = doc.epoch; // our own edit must not end the session
}

/** Keep the result and start fresh next time. */
export function endFace() {
  if (raf) { cancelAnimationFrame(raf); render(); }
  if (session) lastMarks = { w: doc.width, h: doc.height, marks: session.marks };
  session = null;
  useEditor.getState().set({ face: { ...DEFAULT_FACE } });
}

/** Put the layer back as it was when the session started. */
export function resetFace() {
  useEditor.getState().set({ face: { ...DEFAULT_FACE } });
  if (session?.committed) updateFace();
}

// ---------------------------------------------------------------- dragging guide points

let dragging: MarkId | null = null;
export function faceDown(x: number, y: number, zoom: number): boolean {
  const s = faceSession();
  if (!s) return false;
  const hit = MARKS.map((m) => ({ id: m.id, d: Math.hypot(s.marks[m.id].x - x, s.marks[m.id].y - y) }))
    .sort((a, b) => a.d - b.d)[0];
  if (hit.d * zoom > 16) return false;
  dragging = hit.id;
  return true;
}
export function faceMove(x: number, y: number) {
  if (!dragging || !session) return;
  session.marks[dragging] = { x, y };
  if (session.committed) updateFace(); else markDirty();
}
export function faceUp() { dragging = null; }
export const faceDragging = () => dragging;
