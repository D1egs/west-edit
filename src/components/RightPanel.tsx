import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Eye, EyeOff, Plus, Trash2, Copy, Merge, FlipHorizontal2, FlipVertical2, RotateCw, RotateCcw, Check, X, ChevronDown,
  SquarePlus, SquareMinus, SquareSlash, Square,
} from 'lucide-react';
import { useEditor, DEFAULT_ADJUST, isIdentity, BUILTIN_PRESETS, type AdjustParams, type LiquifyMode, type SelMode, type BrushPreset } from '../store';
import { PromptDialog } from './Home';
import FaceOptions from './FaceOptions';
import { TextOptions } from './TextTools';
import {
  doc, BLENDS, addLayer, deleteLayer, duplicateLayer, mergeDown, moveLayer, setLayerProps, setActive, pushHistory, markDirty,
  historyLabels, undo, type Blend,
} from '../engine/doc';
import { flip, rotateCanvas, transformLayer } from '../engine/transform';
import { applyAdjustments } from '../engine/adjust';
import { commitCrop } from '../engine/tools';
import { closePolygon, polygonOpen } from '../engine/selectTools';
import * as sel from '../engine/selection';
import { TOOLS } from './Toolbar';
import ColorPanel from './ColorPanel';
import { Slider, Segmented, Btn, IconBtn } from './ui';
import { Select, useMenu } from './Menu';
import { objectMenu } from './objectMenu';

// ---------------------------------------------------------------- collapsible panel shell

function Panel({ title, children, defaultOpen = true, grow = false, right }: { title: string; children: ReactNode; defaultOpen?: boolean; grow?: boolean; right?: ReactNode }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className={`flex flex-col border-b border-line ${grow && open ? 'min-h-0 flex-1' : ''}`}>
      <div className="flex h-9 shrink-0 items-center gap-1 px-3.5">
        <button onClick={() => setOpen(!open)} className="flex flex-1 items-center gap-1.5 text-left font-medium">
          <ChevronDown className={`h-3.5 w-3.5 text-faint transition-transform duration-150 ${open ? '' : '-rotate-90'}`} />{title}
        </button>
        {open && right}
      </div>
      {open && <div className={grow ? 'flex min-h-0 flex-1 flex-col' : ''}>{children}</div>}
    </section>
  );
}

function Group({ children }: { children: ReactNode }) { return <div className="flex flex-col gap-3 px-3.5 pb-3.5">{children}</div>; }
function Hint({ children }: { children: ReactNode }) { return <div className="rounded-md bg-panel-2 px-2.5 py-2 leading-relaxed text-dim">{children}</div>; }
function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex items-center justify-between text-dim">
      {label}
      <button onClick={() => onChange(!value)} className={`relative h-4 w-7 rounded-full transition-colors ${value ? 'bg-accent' : 'bg-line-2'}`}>
        <span className={`absolute top-0.5 h-3 w-3 rounded-full bg-white transition-all ${value ? 'left-3.5' : 'left-0.5'}`} />
      </button>
    </label>
  );
}

// ---------------------------------------------------------------- tool properties

const LIQUIFY_MODES: { value: LiquifyMode; label: string }[] = [
  { value: 'push', label: 'Push' }, { value: 'pull', label: 'Pull' }, { value: 'bloat', label: 'Expand' }, { value: 'pinch', label: 'Pinch' },
  { value: 'twirlCW', label: 'Twirl ↻' }, { value: 'twirlCCW', label: 'Twirl ↺' }, { value: 'reconstruct', label: 'Restore' }, { value: 'smooth', label: 'Smooth' },
];

function BrushControls() {
  const tool = useEditor((s) => s.tool);
  const b = useEditor((s) => s.brushes[s.tool]);
  const setBrush = useEditor((s) => s.setBrush);
  if (!b) return null;
  const opacity = ['brush', 'eraser', 'clone', 'heal'].includes(tool);
  const flow = ['brush', 'eraser', 'clone'].includes(tool);
  const strength = ['liquify', 'smudge', 'blur', 'sharpen', 'dodge', 'burn', 'sponge'].includes(tool);
  return (<>
    <Slider label="Size" value={b.size} min={1} max={1000} unit=" px" onChange={(v) => setBrush({ size: v })} />
    <Slider label="Hardness" value={Math.round(b.hardness * 100)} min={0} max={100} unit="%" onChange={(v) => setBrush({ hardness: v / 100 })} />
    {opacity && <Slider label="Opacity" value={Math.round(b.opacity * 100)} min={1} max={100} unit="%" onChange={(v) => setBrush({ opacity: v / 100 })} />}
    {flow && <Slider label="Flow" value={Math.round(b.flow * 100)} min={1} max={100} unit="%" onChange={(v) => setBrush({ flow: v / 100 })} />}
    {strength && <Slider label="Strength" value={Math.round(b.strength * 100)} min={1} max={100} unit="%" onChange={(v) => setBrush({ strength: v / 100 })} />}
    <Slider label="Spacing" value={Math.round(b.spacing * 100)} min={1} max={200} unit="%" onChange={(v) => setBrush({ spacing: v / 100 })} />
  </>);
}

/** Brush presets: built-in tips plus your own, saved on this device. */
function Presets() {
  const presets = useEditor((s) => s.presets);
  const b = useEditor((s) => s.brushes[s.tool]);
  const { applyPreset, savePreset, deletePreset } = useEditor.getState();
  const [naming, setNaming] = useState(false);
  if (!b) return null;
  const all = [...BUILTIN_PRESETS, ...presets];
  const isCur = (p: BrushPreset) => p.size === b.size && p.hardness === b.hardness && p.opacity === b.opacity && p.flow === b.flow && p.spacing === b.spacing;
  return (
    <div className="flex flex-col gap-1.5">
      <div className="grid grid-cols-5 gap-1">
        {all.map((p) => (
          <div key={p.id} className="group relative">
            <button onClick={() => applyPreset(p)} title={`${p.name} · ${p.size}px · hardness ${Math.round(p.hardness * 100)}% · flow ${Math.round(p.flow * 100)}%`}
              className={`flex aspect-square w-full flex-col items-center justify-center gap-0.5 rounded-md transition-colors ${isCur(p) ? 'bg-panel-3 ring-1 ring-line-2' : 'hover:bg-panel-2'}`}>
              <span className="grid h-6 place-items-center">
                <span className="rounded-full bg-fg" style={{
                  width: 4 + Math.min(18, Math.log2(p.size + 1) * 2.6), height: 4 + Math.min(18, Math.log2(p.size + 1) * 2.6),
                  opacity: 0.35 + p.opacity * p.flow * 0.65,
                  filter: `blur(${(1 - p.hardness) * 2.5}px)`,
                }} />
              </span>
              <span className="text-[10.5px] tabular-nums text-faint">{p.size}</span>
            </button>
            {!p.builtin && (
              <button title="Delete preset" onClick={() => deletePreset(p.id)}
                className="absolute -right-1 -top-1 hidden h-4 w-4 place-items-center rounded-full bg-panel-3 text-faint ring-1 ring-line-2 hover:text-fg group-hover:grid"><X className="h-2.5 w-2.5" /></button>
            )}
          </div>
        ))}
        <button onClick={() => setNaming(true)} title="Save current settings as a preset"
          className="grid aspect-square w-full place-items-center rounded-md text-faint ring-1 ring-inset ring-line-2 transition-colors hover:text-fg"><Plus className="h-3.5 w-3.5" /></button>
      </div>
      <div className="truncate text-[11.5px] text-faint">{all.find(isCur)?.name ?? 'Custom'}</div>
      {naming && <PromptDialog title="Save brush preset" initial={`Brush ${presets.length + 1}`} onClose={() => setNaming(false)} onSubmit={(v) => v.trim() && savePreset(v.trim())} />}
    </div>
  );
}

const SEL_MODES: { value: SelMode; label: ReactNode; title: string }[] = [
  { value: 'replace', label: <Square className="h-3.5 w-3.5" />, title: 'New selection' },
  { value: 'add', label: <SquarePlus className="h-3.5 w-3.5" />, title: 'Add (Shift)' },
  { value: 'subtract', label: <SquareMinus className="h-3.5 w-3.5" />, title: 'Subtract (Alt)' },
  { value: 'intersect', label: <SquareSlash className="h-3.5 w-3.5" />, title: 'Intersect (Shift+Alt)' },
];

function SelectionOptions() {
  const s = useEditor();
  const t = s.tool;
  useEditor((x) => x.rev);
  return (<>
    <Segmented value={s.selMode} options={SEL_MODES} onChange={(v) => s.set({ selMode: v })} />
    {(t === 'wand' || t === 'quick') && <Slider label="Tolerance" value={s.tolerance} min={0} max={255} onChange={(v) => s.set({ tolerance: v })} />}
    {t === 'wand' && <Toggle label="Contiguous" value={s.contiguous} onChange={(v) => s.set({ contiguous: v })} />}
    {(t === 'wand' || t === 'quick' || t === 'magnetic') && <Toggle label="Sample all layers" value={s.sampleAllLayers} onChange={(v) => s.set({ sampleAllLayers: v })} />}
    <Toggle label="Anti-alias" value={s.selAntiAlias} onChange={(v) => s.set({ selAntiAlias: v })} />
    {!['quick', 'selbrush'].includes(t) && <Slider label="Feather on create" value={s.selFeather} min={0} max={100} unit=" px" onChange={(v) => s.set({ selFeather: v })} />}
    {(t === 'quick' || t === 'selbrush') && <BrushControls />}
    {(t === 'polygon' || t === 'magnetic') && polygonOpen() && <Btn primary onClick={closePolygon}>Close shape (Enter)</Btn>}
    <Hint>
      {t === 'wand' && 'Click to select similar colours. Shift adds, Alt subtracts.'}
      {t === 'quick' && 'Paint over an area; the selection grows to matching edges. Alt to subtract.'}
      {t === 'selbrush' && 'Paint the selection directly. Alt erases from it.'}
      {(t === 'marquee' || t === 'ellipse') && 'Drag to select. Hold Shift while dragging for a square/circle. Click to deselect.'}
      {t === 'lasso' && 'Drag a freehand outline; release to close.'}
      {t === 'polygon' && 'Click to place points. Click the first point, double-click or press Enter to close. Esc cancels.'}
      {t === 'magnetic' && 'Click to start, then hold and trace — points snap to strong edges. Enter closes.'}
    </Hint>
    {doc.selection && <RefineSelection />}
  </>);
}

/** Select and Mask: refine the current selection in place. */
function RefineSelection() {
  const [feather, setFeather] = useState(4), [grow, setGrow] = useState(0), [smooth, setSmooth] = useState(0);
  return (
    <div className="flex flex-col gap-3 rounded-md border border-line p-2.5">
      <div className="text-[12px] font-medium text-faint">Refine selection</div>
      <Slider label="Feather" value={feather} min={0} max={100} unit=" px" onChange={setFeather} />
      <Slider label="Expand / contract" value={grow} min={-50} max={50} unit=" px" onChange={setGrow} />
      <Slider label="Smooth" value={smooth} min={0} max={50} unit=" px" onChange={setSmooth} />
      <div className="grid grid-cols-2 gap-2">
        <Btn onClick={sel.invertSelection}>Invert</Btn>
        <Btn primary onClick={() => { if (grow) sel.growSelection(grow); if (smooth) sel.smoothSelection(smooth); if (feather) sel.featherSelection(feather); setGrow(0); setSmooth(0); }}>Apply</Btn>
      </div>
    </div>
  );
}

function Properties() {
  const s = useEditor();
  const t = s.tool;
  switch (t) {
    case 'marquee': case 'ellipse': case 'lasso': case 'polygon': case 'magnetic': case 'wand': case 'quick': case 'selbrush':
      return <Group><SelectionOptions /></Group>;
    case 'liquify':
      return <Group>
        <Segmented value={s.liquifyMode} options={LIQUIFY_MODES} onChange={(v) => s.set({ liquifyMode: v })} />
        <BrushControls />
        <Hint>Drag to warp real pixels. Expand, pinch, twirl and restore keep working while held still.</Hint>
      </Group>;
    case 'clone': case 'heal':
      return <Group>
        <Segmented value={s.cloneAligned ? 'a' : 'n'} onChange={(v) => s.set({ cloneAligned: v === 'a' })} options={[{ value: 'a', label: 'Aligned' }, { value: 'n', label: 'Non-aligned' }]} />
        <BrushControls />
        <Hint><b className="text-fg">Alt + click</b> sets the source.{t === 'heal' && ' Texture comes from the source; colour and light match the target.'}</Hint>
      </Group>;
    case 'brush': case 'eraser':
      return <Group><Presets /><BrushControls />{doc.selection && <Hint>Painting is limited to the selection.</Hint>}</Group>;
    case 'face': return <FaceOptions />;
    case 'text': return <TextOptions />;
    case 'smudge': case 'blur': case 'sharpen': case 'dodge': case 'burn': case 'sponge':
      return <Group><BrushControls />{doc.selection && <Hint>Painting is limited to the selection.</Hint>}</Group>;
    case 'crop':
      return <Group>{s.cropRect && s.cropRect.w > 0 ? (<>
        <div className="tabular-nums text-dim">{s.cropRect.w} × {s.cropRect.h} px</div>
        <div className="grid grid-cols-2 gap-2">
          <Btn onClick={() => { s.set({ cropRect: null }); markDirty(); }}><X className="h-3.5 w-3.5" />Cancel</Btn>
          <Btn primary onClick={commitCrop}><Check className="h-3.5 w-3.5" />Apply</Btn>
        </div></>) : <Hint>Drag on the image to set the crop. Drag edges to adjust; Enter applies.</Hint>}
      </Group>;
    case 'transform': return <TransformOptions />;
    case 'adjust': return <Group><Hint>Adjustments are open below. Changes preview live and apply to the active layer{doc.selection ? ' inside the selection' : ''}.</Hint></Group>;
    case 'move': return <Group><Hint>Drag to move the active layer.</Hint></Group>;
    case 'hand': return <Group><Hint>Drag to pan. Hold Space with any tool to pan.</Hint></Group>;
    case 'zoom': return <Group><Hint>Click to zoom in, Alt-click to zoom out.</Hint></Group>;
  }
}

function TransformOptions() {
  const [angle, setAngle] = useState(0), [scale, setScale] = useState(100);
  return (
    <Group>
      <div className="grid grid-cols-4 gap-1">
        <IconBtn title="Rotate canvas 90° left" onClick={() => rotateCanvas(-90)}><RotateCcw className="h-4 w-4" /></IconBtn>
        <IconBtn title="Rotate canvas 90° right" onClick={() => rotateCanvas(90)}><RotateCw className="h-4 w-4" /></IconBtn>
        <IconBtn title="Flip layer horizontally" onClick={() => flip('h', 'layer')}><FlipHorizontal2 className="h-4 w-4" /></IconBtn>
        <IconBtn title="Flip layer vertically" onClick={() => flip('v', 'layer')}><FlipVertical2 className="h-4 w-4" /></IconBtn>
      </div>
      <Slider label="Rotate layer" value={angle} min={-180} max={180} unit="°" onChange={setAngle} />
      <Slider label="Scale layer" value={scale} min={5} max={400} unit="%" onChange={setScale} />
      <Btn primary disabled={!angle && scale === 100} onClick={() => { transformLayer(angle, scale); setAngle(0); setScale(100); }}>Apply transform</Btn>
    </Group>
  );
}

// ---------------------------------------------------------------- adjustments

const LIGHT: { key: keyof AdjustParams; label: string; min: number; max: number; step?: number; unit?: string }[] = [
  { key: 'exposure', label: 'Exposure', min: -3, max: 3, step: 0.01, unit: ' EV' },
  { key: 'brightness', label: 'Brightness', min: -100, max: 100 },
  { key: 'contrast', label: 'Contrast', min: -100, max: 100 },
];
const COLOR: typeof LIGHT = [
  { key: 'temperature', label: 'Temperature', min: -100, max: 100 },
  { key: 'tint', label: 'Tint', min: -100, max: 100 },
  { key: 'saturation', label: 'Saturation', min: -100, max: 100 },
  { key: 'vibrance', label: 'Vibrance', min: -100, max: 100 },
  { key: 'hue', label: 'Hue', min: -180, max: 180, unit: '°' },
];
const EFFECTS: typeof LIGHT = [
  { key: 'skin', label: 'Skin smoothing', min: 0, max: 100, unit: '%' },
  { key: 'blur', label: 'Blur', min: 0, max: 50, step: 0.5, unit: ' px' },
  { key: 'sharpen', label: 'Sharpen', min: 0, max: 200, unit: '%' },
  { key: 'vignette', label: 'Vignette', min: -100, max: 100 },
  { key: 'grain', label: 'Grain', min: 0, max: 100 },
];

function Adjustments() {
  const adjust = useEditor((s) => s.adjust);
  const set = useEditor((s) => s.set);
  const tool = useEditor((s) => s.tool);
  const upd = (patch: Partial<AdjustParams>) => { set({ adjust: { ...adjust, ...patch }, tool: 'adjust' }); markDirty(); };
  const dirty = !isIdentity(adjust);
  const rows = (list: typeof LIGHT) => list.map((a) => (
    <Slider key={a.key} label={a.label} value={adjust[a.key] as number} min={a.min} max={a.max} step={a.step} unit={a.unit} onChange={(v) => upd({ [a.key]: v })} />
  ));
  const sub = (t: string) => <div className="pt-1 text-[12px] font-medium text-faint">{t}</div>;
  return (
    <Group>
      {tool !== 'adjust' && dirty && <Hint>Preview is shown while the Adjustments tool (A) is active.</Hint>}
      {sub('Light')}{rows(LIGHT)}
      {sub('Levels')}
      <Slider label="Black point" value={adjust.levelsBlack} min={0} max={254} onChange={(v) => upd({ levelsBlack: Math.min(v, adjust.levelsWhite - 1) })} />
      <Slider label="Midtones (gamma)" value={adjust.levelsGamma} min={0.1} max={5} step={0.01} onChange={(v) => upd({ levelsGamma: v })} />
      <Slider label="White point" value={adjust.levelsWhite} min={1} max={255} onChange={(v) => upd({ levelsWhite: Math.max(v, adjust.levelsBlack + 1) })} />
      {sub('Curves')}<CurveEditor points={adjust.curve} onChange={(curve) => upd({ curve })} />
      {sub('Color')}{rows(COLOR)}
      {sub('Effects')}{rows(EFFECTS)}
      {sub('Gradient map')}
      <div className="flex items-center gap-2">
        <input type="color" value={adjust.gradFrom} onChange={(e) => upd({ gradFrom: e.target.value })} className="h-6 w-8 rounded border border-line-2 bg-transparent" />
        <div className="h-3 flex-1 rounded" style={{ background: `linear-gradient(to right, ${adjust.gradFrom}, ${adjust.gradTo})` }} />
        <input type="color" value={adjust.gradTo} onChange={(e) => upd({ gradTo: e.target.value })} className="h-6 w-8 rounded border border-line-2 bg-transparent" />
      </div>
      <Slider label="Amount" value={adjust.gradientMap} min={0} max={100} unit="%" onChange={(v) => upd({ gradientMap: v })} />
      <div className="sticky bottom-0 grid grid-cols-2 gap-2 bg-panel pt-1">
        <Btn disabled={!dirty} onClick={() => { set({ adjust: { ...DEFAULT_ADJUST } }); markDirty(); }}>Reset</Btn>
        <Btn primary disabled={!dirty} onClick={applyAdjustments}>Apply{doc.selection ? ' to selection' : ''}</Btn>
      </div>
    </Group>
  );
}

/** Master tone curve: drag points, click to add, double-click a point to remove it. */
function CurveEditor({ points, onChange }: { points: [number, number][]; onChange: (p: [number, number][]) => void }) {
  const ref = useRef<SVGSVGElement>(null);
  const S = 200;
  const toLocal = (e: { clientX: number; clientY: number }) => {
    const r = ref.current!.getBoundingClientRect();
    return [Math.round(Math.min(255, Math.max(0, ((e.clientX - r.left) / r.width) * 255))), Math.round(Math.min(255, Math.max(0, (1 - (e.clientY - r.top) / r.height) * 255)))] as [number, number];
  };
  const startDrag = (idx: number, pts: [number, number][]) => {
    const mv = (ev: PointerEvent) => {
      const [x, y] = toLocal(ev);
      const next = pts.map((p) => [...p] as [number, number]);
      const lo = idx === 0 ? 0 : next[idx - 1][0] + 1, hi = idx === next.length - 1 ? 255 : next[idx + 1][0] - 1;
      next[idx] = [idx === 0 ? 0 : idx === next.length - 1 ? 255 : Math.min(hi, Math.max(lo, x)), y];
      pts = next; onChange(next);
    };
    const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
  };
  // preview polyline using a monotone-ish linear interpolation (the exact curve is computed in Rust)
  const path = points.map(([x, y], i) => `${i ? 'L' : 'M'}${(x / 255) * S},${S - (y / 255) * S}`).join(' ');
  return (
    <svg ref={ref} viewBox={`0 0 ${S} ${S}`} className="aspect-square w-full touch-none rounded-md border border-line bg-bg"
      onPointerDown={(e) => {
        if ((e.target as Element).tagName === 'circle') return;
        const [x, y] = toLocal(e);
        const next = [...points, [x, y] as [number, number]].sort((a, b) => a[0] - b[0]);
        onChange(next); startDrag(next.findIndex((p) => p[0] === x && p[1] === y), next);
      }}>
      {[1, 2, 3].map((i) => <g key={i} stroke="#222222"><line x1={(S * i) / 4} y1={0} x2={(S * i) / 4} y2={S} /><line x1={0} y1={(S * i) / 4} x2={S} y2={(S * i) / 4} /></g>)}
      <line x1={0} y1={S} x2={S} y2={0} stroke="#333333" strokeDasharray="3 3" />
      <path d={path} fill="none" stroke="#f2f2f2" strokeWidth={1.5} />
      {points.map(([x, y], i) => (
        <circle key={i} cx={(x / 255) * S} cy={S - (y / 255) * S} r={4.5} fill="#000" stroke="#fff" strokeWidth={1.5}
          onPointerDown={(e) => { e.stopPropagation(); startDrag(i, points); }}
          onDoubleClick={() => { if (i > 0 && i < points.length - 1) onChange(points.filter((_, j) => j !== i)); }} />
      ))}
    </svg>
  );
}

// ---------------------------------------------------------------- layers

function Layers() {
  useEditor((s) => s.rev);
  const [drag, setDrag] = useState<number | null>(null);
  const blendBase = useRef<Blend | null>(null);
  const opacityStart = useRef(false);
  const active = doc.layers.find((l) => l.id === doc.activeId);
  const rows = doc.layers.map((l, i) => ({ l, i })).reverse();
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {active && (
        <div className="grid grid-cols-[1fr_96px] items-end gap-2 px-3.5 pb-2.5">
          <Slider label="Opacity" value={Math.round(active.opacity * 100)} min={0} max={100} unit="%"
            onChange={(v) => { if (!opacityStart.current) { pushHistory('Layer opacity'); opacityStart.current = true; } setLayerProps(active.id, { opacity: v / 100 }, false); }}
            onCommit={() => { opacityStart.current = false; }} />
          <Select<Blend> value={active.blend} options={BLENDS} title="Blend mode"
            onChange={(v) => { blendBase.current = null; setLayerProps(active.id, { blend: v }); }}
            preview={(v) => { // hovering a mode previews it on the canvas, like Photoshop
              if (v) { if (blendBase.current === null) blendBase.current = active.blend; setLayerProps(active.id, { blend: v }, false); }
              else if (blendBase.current !== null) { setLayerProps(active.id, { blend: blendBase.current }, false); blendBase.current = null; }
            }} />
        </div>
      )}
      <div className="min-h-[96px] flex-1 overflow-y-auto px-2 pb-1">
        {rows.map(({ l, i }) => (
          <div key={l.id} draggable onDragStart={() => setDrag(i)} onDragEnd={() => setDrag(null)}
            onDragOver={(e) => e.preventDefault()} onDrop={() => { if (drag !== null) moveLayer(drag, i); setDrag(null); }}
            onClick={() => setActive(l.id)}
            onContextMenu={(e) => { e.preventDefault(); setActive(l.id); useMenu.getState().open(e.clientX, e.clientY, objectMenu(l)); }}
            className={`group mb-0.5 flex h-11 items-center gap-2.5 rounded-md px-2 transition-colors ${l.id === doc.activeId ? 'bg-accent-soft' : 'hover:bg-panel-2'} ${drag === i ? 'opacity-40' : ''}`}>
            <button onClick={(e) => { e.stopPropagation(); setLayerProps(l.id, { visible: !l.visible }); }} className="text-dim hover:text-fg" title={l.visible ? 'Hide' : 'Show'}>
              {l.visible ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5 text-faint" />}
            </button>
            <Thumb canvas={l.canvas} />
            <input defaultValue={l.name} key={l.name}
              onBlur={(e) => e.target.value !== l.name && setLayerProps(l.id, { name: e.target.value || l.name })}
              onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); e.stopPropagation(); }}
              className={`min-w-0 flex-1 truncate bg-transparent outline-none ${l.visible ? '' : 'text-faint'}`} />
            <span className="text-[10px] text-faint">{l.blend !== 'source-over' ? BLENDS.find((b) => b.value === l.blend)?.label : ''}</span>
          </div>
        ))}
      </div>
      <div className="flex shrink-0 justify-end gap-0.5 border-t border-line px-2 py-1">
        <IconBtn title="New layer (Ctrl+Shift+N)" onClick={addLayer}><Plus className="h-4 w-4" /></IconBtn>
        <IconBtn title="Duplicate layer" onClick={() => duplicateLayer()}><Copy className="h-3.5 w-3.5" /></IconBtn>
        <IconBtn title="Merge down" onClick={() => mergeDown()} disabled={doc.layers[0]?.id === doc.activeId}><Merge className="h-3.5 w-3.5" /></IconBtn>
        <IconBtn title="Delete layer" onClick={() => deleteLayer()} disabled={doc.layers.length <= 1}><Trash2 className="h-3.5 w-3.5" /></IconBtn>
      </div>
    </div>
  );
}

function Thumb({ canvas }: { canvas: HTMLCanvasElement }) {
  const rev = useEditor((s) => s.rev);
  const [url, setUrl] = useState('');
  useEffect(() => {
    const t = setTimeout(() => {
      const k = 64 / Math.max(canvas.width, canvas.height);
      const c = document.createElement('canvas');
      c.width = Math.max(1, canvas.width * k); c.height = Math.max(1, canvas.height * k);
      c.getContext('2d')!.drawImage(canvas, 0, 0, c.width, c.height);
      setUrl(c.toDataURL());
    }, 300);
    return () => clearTimeout(t);
  }, [canvas, rev]);
  return (
    <div className="grid h-8 w-10 shrink-0 place-items-center overflow-hidden rounded border border-line-2"
      style={{ background: 'repeating-conic-gradient(#1f1f1f 0 25%, #292929 0 50%) 0 0/8px 8px' }}>
      {url && <img src={url} className="max-h-full max-w-full" alt="" />}
    </div>
  );
}

function HistoryList() {
  useEditor((s) => s.rev);
  const labels = historyLabels();
  return (
    <div className="max-h-44 overflow-y-auto px-2 pb-2">
      <button onClick={() => { for (let i = 0; i < labels.length; i++) undo(); }} className="flex h-7 w-full items-center rounded-md px-2 text-left text-dim hover:bg-panel-2">Open</button>
      {labels.map((l, i) => (
        <button key={i} onClick={() => { for (let k = labels.length - 1; k > i; k--) undo(); }}
          className={`flex h-7 w-full items-center rounded-md px-2 text-left capitalize ${i === labels.length - 1 ? 'bg-accent-soft text-fg' : 'text-dim hover:bg-panel-2'}`}>{l}</button>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- shell

export default function RightPanel() {
  const tool = useEditor((s) => s.tool);
  const hasDoc = useEditor((s) => s.hasDoc);
  const [width, setWidth] = useState(300);
  const label = TOOLS.find((t) => t.id === tool)?.label ?? '';
  const resize = (e: React.PointerEvent) => {
    const x0 = e.clientX, w0 = width;
    const mv = (ev: PointerEvent) => setWidth(Math.min(460, Math.max(248, w0 - (ev.clientX - x0))));
    const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
  };
  return (
    <div className="relative flex shrink-0 flex-col border-l border-line bg-panel" style={{ width }}>
      <div onPointerDown={resize} className="absolute -left-1 top-0 z-10 h-full w-2 cursor-col-resize" />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <Panel title="Color"><ColorPanel /></Panel>
        {hasDoc && <>
          <Panel title={`Properties · ${label}`}><Properties /></Panel>
          <Panel key={tool === 'adjust' ? 'adj-open' : 'adj'} title="Adjustments" defaultOpen={tool === 'adjust'}><Adjustments /></Panel>
          <Panel title="History" defaultOpen={false}><HistoryList /></Panel>
        </>}
      </div>
      {hasDoc && <div className="flex max-h-[44%] min-h-[180px] flex-col border-t border-line"><Panel title="Layers" grow><Layers /></Panel></div>}
    </div>
  );
}
