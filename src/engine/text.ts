import { doc, createLayer, pushHistory, changed, type Layer } from './doc';

/**
 * Text layers keep their words and style, and redraw their pixels from them,
 * so text stays editable until you paint on it (which turns it into pixels).
 */
export interface TextSpec {
  text: string; x: number; y: number;
  font: string; size: number; weight: number; italic: boolean;
  color: string; align: 'left' | 'center' | 'right';
  tracking: number;   // letter spacing, px
  leading: number;    // line height, multiple of size
  stroke: number; strokeColor: string;
  shadow: number;     // blur radius; 0 = off
  shadowColor: string;
}

export const FONTS = [
  { label: 'Inter', css: 'Inter, "Segoe UI", system-ui, sans-serif' },
  { label: 'System', css: 'system-ui, -apple-system, "Segoe UI", sans-serif' },
  { label: 'Serif', css: 'Georgia, "Times New Roman", serif' },
  { label: 'Western', css: 'Rye, Georgia, serif' },
  { label: 'Mono', css: 'ui-monospace, Consolas, "SF Mono", monospace' },
  { label: 'Condensed', css: '"Arial Narrow", "Roboto Condensed", Impact, sans-serif' },
  { label: 'Impact', css: 'Impact, "Haettenschweiler", "Arial Black", sans-serif' },
  { label: 'Script', css: '"Segoe Script", "Brush Script MT", "Snell Roundhand", cursive' },
  { label: 'Rounded', css: '"Segoe UI Variable Display", "Arial Rounded MT Bold", "Nunito", sans-serif' },
];

export const defaultText = (x: number, y: number): TextSpec => ({
  text: 'Your text', x, y, font: FONTS[0].css, size: Math.max(24, Math.round(Math.min(doc.width, doc.height) / 12)), weight: 700, italic: false,
  color: '#ffffff', align: 'left', tracking: 0, leading: 1.15, stroke: 0, strokeColor: '#000000', shadow: 0, shadowColor: 'rgba(0,0,0,.6)',
});

/** Line boxes in doc coords, for hit-testing and the caret. */
export function textBounds(t: TextSpec, c: CanvasRenderingContext2D = scratch()) {
  setFont(c, t);
  const lines = t.text.split('\n');
  const w = Math.max(1, ...lines.map((l) => measure(c, l, t)));
  const h = lines.length * t.size * t.leading;
  const x = t.align === 'left' ? t.x : t.align === 'center' ? t.x - w / 2 : t.x - w;
  return { x, y: t.y, w, h };
}

let sc: CanvasRenderingContext2D | null = null;
const scratch = () => (sc ??= document.createElement('canvas').getContext('2d')!);
const setFont = (c: CanvasRenderingContext2D, t: TextSpec) => { c.font = `${t.italic ? 'italic ' : ''}${t.weight} ${t.size}px ${t.font}`; };
const measure = (c: CanvasRenderingContext2D, s: string, t: TextSpec) => c.measureText(s).width + Math.max(0, s.length - 1) * t.tracking;

/** Redraw a text layer's pixels from its spec. */
export function renderText(l: Layer) {
  const t = l.text; if (!t) return;
  const c = l.ctx;
  c.clearRect(0, 0, l.canvas.width, l.canvas.height);
  c.save();
  setFont(c, t);
  c.textBaseline = 'top';
  c.letterSpacing = `${t.tracking}px`;
  const lines = t.text.split('\n');
  const lh = t.size * t.leading;
  const b = textBounds(t, c);
  lines.forEach((line, i) => {
    const w = measure(c, line, t);
    const x = t.align === 'left' ? b.x : t.align === 'center' ? b.x + (b.w - w) / 2 : b.x + b.w - w;
    const y = t.y + i * lh + (lh - t.size) / 2;
    if (t.shadow > 0) { c.shadowBlur = t.shadow; c.shadowColor = t.shadowColor; c.shadowOffsetY = t.shadow * 0.25; }
    if (t.stroke > 0) { c.lineJoin = 'round'; c.lineWidth = t.stroke * 2; c.strokeStyle = t.strokeColor; c.strokeText(line, x, y); c.shadowBlur = 0; c.shadowColor = 'transparent'; }
    c.fillStyle = t.color; c.fillText(line, x, y);
    c.shadowBlur = 0; c.shadowColor = 'transparent';
  });
  c.restore();
}

/** New text layer at a doc point. */
export function addTextLayer(x: number, y: number, spec?: Partial<TextSpec>): Layer {
  pushHistory('Text');
  const t = { ...defaultText(x, y), ...spec };
  const l = createLayer(t.text.split('\n')[0].slice(0, 28) || 'Text', doc.width, doc.height);
  l.text = t;
  renderText(l);
  const idx = doc.layers.findIndex((v) => v.id === doc.activeId);
  doc.layers.splice(idx + 1, 0, l);
  doc.activeId = l.id;
  changed();
  return l;
}

/** Change a text layer. `commit` records an undo step (skip it while typing or dragging a slider). */
export function editText(l: Layer, patch: Partial<TextSpec>, commit = true) {
  if (!l.text) return;
  if (commit) pushHistory('Edit text', [l.id]);
  l.text = { ...l.text, ...patch };
  if (patch.text !== undefined) l.name = patch.text.split('\n')[0].slice(0, 28) || 'Text';
  renderText(l);
  changed();
}

/** Topmost text layer whose box contains the point. */
export function textAt(x: number, y: number): Layer | undefined {
  for (let i = doc.layers.length - 1; i >= 0; i--) {
    const l = doc.layers[i];
    if (!l.text || !l.visible) continue;
    const b = textBounds(l.text);
    if (x >= b.x - 6 && x <= b.x + b.w + 6 && y >= b.y - 6 && y <= b.y + b.h + 6) return l;
  }
  return undefined;
}
