import { create } from 'zustand';

export type ToolId =
  | 'move' | 'liquify' | 'clone' | 'heal' | 'brush' | 'eraser'
  | 'smudge' | 'blur' | 'sharpen' | 'dodge' | 'burn' | 'sponge' | 'crop' | 'hand' | 'zoom' | 'adjust' | 'transform'
  | 'marquee' | 'ellipse' | 'lasso' | 'polygon' | 'magnetic' | 'wand' | 'quick' | 'selbrush' | 'face';

export type SelMode = 'replace' | 'add' | 'subtract' | 'intersect';

export type LiquifyMode = 'push' | 'pull' | 'bloat' | 'pinch' | 'twirlCW' | 'twirlCCW' | 'reconstruct' | 'smooth';

export interface BrushSettings {
  size: number;      // diameter in image pixels
  hardness: number;  // 0..1
  opacity: number;   // 0..1
  strength: number;  // 0..1
  flow: number;      // 0..1 paint laid down per dab (builds up within a stroke)
  spacing: number;   // dab distance as a fraction of the size
}

/** A saved brush: the tip settings plus the tools it applies to. */
export interface BrushPreset { id: string; name: string; builtin?: boolean; size: number; hardness: number; opacity: number; flow: number; spacing: number }

export const BUILTIN_PRESETS: BrushPreset[] = [
  { id: 'hard', name: 'Hard round', builtin: true, size: 24, hardness: 0.95, opacity: 1, flow: 1, spacing: 0.1 },
  { id: 'soft', name: 'Soft round', builtin: true, size: 60, hardness: 0, opacity: 1, flow: 1, spacing: 0.1 },
  { id: 'air', name: 'Airbrush', builtin: true, size: 140, hardness: 0, opacity: 1, flow: 0.06, spacing: 0.04 },
  { id: 'pencil', name: 'Pencil', builtin: true, size: 3, hardness: 1, opacity: 1, flow: 1, spacing: 0.05 },
  { id: 'ink', name: 'Ink pen', builtin: true, size: 8, hardness: 0.9, opacity: 1, flow: 1, spacing: 0.05 },
  { id: 'marker', name: 'Marker', builtin: true, size: 30, hardness: 0.75, opacity: 0.55, flow: 1, spacing: 0.08 },
  { id: 'glaze', name: 'Soft glaze', builtin: true, size: 90, hardness: 0.2, opacity: 0.35, flow: 0.25, spacing: 0.08 },
  { id: 'stipple', name: 'Stipple', builtin: true, size: 12, hardness: 0.85, opacity: 1, flow: 1, spacing: 1.6 },
];
const PRESET_KEY = 'ilab:brushPresets';
const loadPresets = (): BrushPreset[] => { try { return JSON.parse(localStorage.getItem(PRESET_KEY) ?? '[]'); } catch { return []; } };

/** Face reshape amounts, each -100..100 (0 = unchanged). */
export interface FaceParams {
  eyeSize: number; eyeDistance: number; eyeHeight: number; noseWidth: number; noseLength: number;
  mouthWidth: number; smile: number; lips: number; faceWidth: number; jawWidth: number; chin: number; forehead: number;
}
export const DEFAULT_FACE: FaceParams = {
  eyeSize: 0, eyeDistance: 0, eyeHeight: 0, noseWidth: 0, noseLength: 0,
  mouthWidth: 0, smile: 0, lips: 0, faceWidth: 0, jawWidth: 0, chin: 0, forehead: 0,
};

export interface AdjustParams {
  exposure: number;    // -3..3 stops
  brightness: number;  // -100..100
  contrast: number;    // -100..100
  saturation: number;  // -100..100
  vibrance: number;    // -100..100
  hue: number;         // -180..180
  temperature: number; // -100..100
  tint: number;        // -100..100
  levelsBlack: number; // 0..254
  levelsWhite: number; // 1..255
  levelsGamma: number; // 0.1..5
  curve: [number, number][]; // master curve points, 0..255
  vignette: number;    // -100..100
  grain: number;       // 0..100
  blur: number;        // 0..50 px
  sharpen: number;     // 0..200 %
  skin: number;        // 0..100 edge-aware smoothing
  gradientMap: number; // 0..100 amount
  gradFrom: string;
  gradTo: string;
}

export const DEFAULT_ADJUST: AdjustParams = {
  exposure: 0, brightness: 0, contrast: 0, saturation: 0, vibrance: 0, hue: 0, temperature: 0, tint: 0,
  levelsBlack: 0, levelsWhite: 255, levelsGamma: 1, curve: [[0, 0], [255, 255]],
  vignette: 0, grain: 0, blur: 0, sharpen: 0, skin: 0, gradientMap: 0, gradFrom: '#1b0b3a', gradTo: '#ffd9a0',
};

export const isIdentity = (a: AdjustParams) =>
  JSON.stringify({ ...a, gradFrom: 0, gradTo: 0 }) === JSON.stringify({ ...DEFAULT_ADJUST, gradFrom: 0, gradTo: 0 });

export interface Rect { x: number; y: number; w: number; h: number }

interface EditorState {
  rev: number;            // bumps whenever the document changes (drives React re-render)
  hasDoc: boolean;
  tool: ToolId;
  brushes: Record<string, BrushSettings>;
  color: string;
  color2: string;
  swatches: string[];
  liquifyMode: LiquifyMode;
  cloneAligned: boolean;
  adjust: AdjustParams;
  zoom: number;
  showBefore: boolean;
  cropRect: Rect | null;
  fileName: string;
  status: string;
  canUndo: boolean;
  canRedo: boolean;
  selMode: SelMode;
  tolerance: number;
  contiguous: boolean;
  selAntiAlias: boolean;
  sampleAllLayers: boolean;
  selFeather: number;
  view: 'home' | 'editor';
  presets: BrushPreset[];
  face: FaceParams;

  bump: () => void;
  setTool: (t: ToolId) => void;
  setBrush: (patch: Partial<BrushSettings>) => void;
  set: (patch: Partial<EditorState>) => void;
  applyPreset: (p: BrushPreset) => void;
  savePreset: (name: string) => void;
  deletePreset: (id: string) => void;
}

const b = (size: number, hardness: number, opacity: number, strength: number, spacing = 0.12): BrushSettings => ({ size, hardness, opacity, strength, flow: 1, spacing });

export const useEditor = create<EditorState>((set, get) => ({
  rev: 0,
  hasDoc: false,
  tool: 'brush',
  brushes: {
    liquify: b(160, 0.3, 1, 0.5, 0.05),
    clone: b(60, 0.5, 1, 1),
    heal: b(40, 0.5, 1, 1),
    brush: b(24, 0.8, 1, 1, 0.1),
    eraser: b(40, 0.6, 1, 1),
    smudge: b(40, 0.4, 1, 0.6, 0.08),
    blur: b(60, 0.3, 1, 0.5),
    sharpen: b(60, 0.3, 1, 0.3),
    dodge: b(80, 0.2, 1, 0.3),
    burn: b(80, 0.2, 1, 0.3),
    sponge: b(80, 0.2, 1, 0.4),
    quick: b(30, 0.9, 1, 1),
    selbrush: b(40, 0.7, 1, 1),
  },
  color: '#ffffff',
  color2: '#000000',
  swatches: ['#000000', '#ffffff', '#8b5cf6', '#a78bfa', '#ec4899', '#ef4444', '#f97316', '#eab308', '#22c55e', '#14b8a6', '#0ea5e9', '#3b82f6', '#6b7280', '#d6c3a5', '#7c4a2d', '#1e293b'],
  liquifyMode: 'push',
  cloneAligned: true,
  adjust: { ...DEFAULT_ADJUST },
  zoom: 1,
  showBefore: false,
  cropRect: null,
  fileName: 'Untitled',
  status: '',
  canUndo: false,
  canRedo: false,
  selMode: 'replace',
  tolerance: 32,
  contiguous: true,
  selAntiAlias: true,
  sampleAllLayers: false,
  selFeather: 0,
  view: 'home',
  presets: loadPresets(),
  face: { ...DEFAULT_FACE },

  bump: () => set((s) => ({ rev: s.rev + 1 })),
  setTool: (tool) => set({ tool, cropRect: get().tool === 'crop' && tool !== 'crop' ? null : get().cropRect }),
  setBrush: (patch) => {
    const { tool, brushes } = get();
    if (!brushes[tool]) return;
    set({ brushes: { ...brushes, [tool]: { ...brushes[tool], ...patch } } });
  },
  set: (patch) => set(patch),
  applyPreset: (p) => get().setBrush({ size: p.size, hardness: p.hardness, opacity: p.opacity, flow: p.flow, spacing: p.spacing }),
  savePreset: (name) => {
    const br = get().brushes[get().tool];
    if (!br) return;
    const p: BrushPreset = { id: crypto.randomUUID(), name, size: br.size, hardness: br.hardness, opacity: br.opacity, flow: br.flow, spacing: br.spacing };
    const presets = [...get().presets, p];
    localStorage.setItem(PRESET_KEY, JSON.stringify(presets));
    set({ presets });
  },
  deletePreset: (id) => {
    const presets = get().presets.filter((p) => p.id !== id);
    localStorage.setItem(PRESET_KEY, JSON.stringify(presets));
    set({ presets });
  },
}));

export const brushFor = (tool: ToolId): BrushSettings | undefined => useEditor.getState().brushes[tool];
