import FilterGallery from './FilterGallery';
import { useEffect, useState } from 'react';
import Dialog, { Field, inputCls } from './Dialog';
import NewProjectDialog from './NewProjectDialog';
import SettingsDialog from './SettingsDialog';
import Logo from './Logo';
import { PromptDialog } from './Home';
import { useUI, openDialog, COMMANDS, MENUS, DEFAULT_KEYS, setBinding, resetBindings, comboOf, keyLabel, menuIds } from '../engine/commands';
import { exportImage, type ExportFormat } from '../engine/io';
import { resizeImage } from '../engine/transform';
import * as sel from '../engine/selection';
import { doc } from '../engine/doc';
import { preview } from '../engine/view';
import { useEditor } from '../store';
import { Segmented } from './ui';

export default function Dialogs() {
  const d = useUI((u) => u.dialog);
  const close = () => openDialog(null);
  if (!d) return null;
  if (d === 'new') return <NewProjectDialog onClose={close} />;
  if (d === 'settings') return <SettingsDialog onClose={close} />;
  if (d === 'export') return <ExportDialog onClose={close} />;
  if (d === 'resize') return <ResizeDialog onClose={close} />;
  if (d === 'shortcuts') return <ShortcutsDialog onClose={close} />;
  if (d === 'about') return (
    <Dialog title="About" onClose={close}>
      <div className="flex items-center gap-3">
        <Logo size={44} />
        <div><div className="text-[14px] font-semibold">West Edit</div><div className="text-dim">Version 0.2 · Rust engine (WebAssembly + native)</div></div>
      </div>
    </Dialog>
  );
  if (typeof d === 'object' && d && 'fx' in d) return <FilterGallery onClose={close} initial={d.fx} />;
  if (typeof d === 'object') {
    const p = d.prompt;
    const meta = {
      feather: { title: 'Feather selection', label: 'Radius (px)', init: '8', run: (v: number) => sel.featherSelection(v) },
      expand: { title: 'Expand selection', label: 'Expand by (px)', init: '4', run: (v: number) => sel.growSelection(v) },
      contract: { title: 'Contract selection', label: 'Contract by (px)', init: '4', run: (v: number) => sel.growSelection(-v) },
      smooth: { title: 'Smooth selection', label: 'Radius (px)', init: '4', run: (v: number) => sel.smoothSelection(v) },
      colorRange: {
        title: 'Color range', label: 'Fuzziness (0–255). Selects every pixel similar to the colour under the last pointer position.', init: '40',
        run: (v: number) => { const pt = preview.pointer ?? { x: doc.width / 2, y: doc.height / 2 }; sel.colorRange(pt.x, pt.y, v); },
      },
    }[p];
    return <PromptDialog title={meta.title} label={meta.label} type="number" initial={meta.init} onClose={close}
      onSubmit={(v) => { const n = Math.max(0, Number(v) || 0); if (n || p === 'colorRange') meta.run(n); }} />;
  }
  return null;
}

function ExportDialog({ onClose }: { onClose: () => void }) {
  const [fmt, setFmt] = useState<ExportFormat>('png');
  const [q, setQ] = useState(90);
  const [scale, setScale] = useState(100);
  const name = useEditor((s) => s.fileName);
  return (
    <Dialog title="Export image" onClose={onClose}>
      <div className="flex flex-col gap-4">
        <Segmented value={fmt} onChange={setFmt} options={[{ value: 'png', label: 'PNG' }, { value: 'jpeg', label: 'JPG' }, { value: 'webp', label: 'WebP' }]} />
        {fmt !== 'png' && (
          <label><div className="mb-1.5 flex justify-between text-[12.5px] text-dim"><span>Quality</span><span className="text-fg">{q}%</span></div>
            <input type="range" min={10} max={100} value={q} onChange={(e) => setQ(+e.target.value)} /></label>
        )}
        <Field label="Scale (%)"><input type="number" min={1} max={400} className={inputCls} value={scale} onChange={(e) => setScale(+e.target.value)} /></Field>
        <div className="text-dim">{name} · {Math.round(doc.width * scale / 100)} × {Math.round(doc.height * scale / 100)} px{fmt === 'jpeg' ? ' · transparency becomes white' : ''}</div>
        <div className="flex justify-end gap-2">
          <button onClick={onClose} className="h-9 rounded-lg border border-line-2 px-4 hover:bg-panel-3">Cancel</button>
          <button onClick={() => { exportImage(fmt, q / 100, Math.max(0.01, scale / 100)); onClose(); }} className="h-9 rounded-lg bg-accent px-5 font-semibold text-on-accent hover:bg-accent-2">Export</button>
        </div>
      </div>
    </Dialog>
  );
}

function ResizeDialog({ onClose }: { onClose: () => void }) {
  const [w, setW] = useState(doc.width), [h, setH] = useState(doc.height), [lock, setLock] = useState(true);
  return (
    <Dialog title="Image size" onClose={onClose}>
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Width (px)"><input type="number" min={1} className={inputCls} value={w} onChange={(e) => { const v = +e.target.value; setW(v); if (lock) setH(Math.round(v * doc.height / doc.width)); }} /></Field>
          <Field label="Height (px)"><input type="number" min={1} className={inputCls} value={h} onChange={(e) => { const v = +e.target.value; setH(v); if (lock) setW(Math.round(v * doc.width / doc.height)); }} /></Field>
        </div>
        <label className="flex items-center gap-2 text-dim"><input type="checkbox" checked={lock} onChange={(e) => setLock(e.target.checked)} className="accent-white" />Constrain proportions</label>
        <div className="flex justify-end gap-2">
          <button onClick={onClose} className="h-9 rounded-lg border border-line-2 px-4 hover:bg-panel-3">Cancel</button>
          <button disabled={w < 1 || h < 1 || w > 16384 || h > 16384} onClick={() => { resizeImage(w, h); onClose(); }} className="h-9 rounded-lg bg-accent px-5 font-semibold text-on-accent hover:bg-accent-2 disabled:opacity-40">Resize</button>
        </div>
      </div>
    </Dialog>
  );
}

function ShortcutsDialog({ onClose }: { onClose: () => void }) {
  const tools = [
    ['Move', 'V'], ['Marquee (Shift+M cycles)', 'M'], ['Lasso tools', 'L'], ['Wand / Quick / Selection brush', 'W'], ['Crop', 'C'],
    ['Healing brush', 'J'], ['Clone stamp', 'S'], ['Brush', 'B'], ['Eraser', 'E'], ['Liquify / Face Reshape', 'Y'], ['Blur / Sharpen / Smudge', 'R'],
    ['Dodge / Burn / Sponge', 'O'], ['Adjustments', 'A'], ['Transform', 'T'], ['Hand (or hold Space)', 'H'], ['Zoom', 'Z'],
    ['Brush size', '[ ]'], ['Swap colours', 'X'], ['Compare with original', 'hold \\'],
  ];
  const [, force] = useState(0);
  const [editing, setEditing] = useState<string | null>(null);
  const [q, setQ] = useState('');
  useEffect(() => {
    if (!editing) return;
    const key = (e: KeyboardEvent) => {
      e.preventDefault(); e.stopImmediatePropagation();
      if (['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) return;
      if (e.key === 'Escape') { setEditing(null); return; }
      if (e.key === 'Backspace' || e.key === 'Delete') setBinding(editing, '');
      else setBinding(editing, comboOf(e));
      setEditing(null); force((n) => n + 1);
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, [editing]);
  const ids = [...new Set(MENUS.flatMap((m) => menuIds(m.items)))].filter((i) => i !== '-' && COMMANDS[i] && COMMANDS[i].label.toLowerCase().includes(q.toLowerCase()));
  const kbd = (k: string) => <span className="rounded-md border border-line-2 bg-panel-2 px-1.5 py-0.5 font-mono text-[11.5px] tabular-nums">{k}</span>;
  return (
    <Dialog title="Keyboard shortcuts" onClose={onClose} width={720}>
      <div className="mb-3 flex items-center gap-2">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search commands" className={inputCls} />
        <button onClick={() => { resetBindings(); force((n) => n + 1); }} className="press h-9 shrink-0 rounded-lg px-3 text-dim hover:bg-panel-3 hover:text-fg">Reset all</button>
      </div>
      <div className="grid max-h-[60vh] grid-cols-[1fr_1.3fr] gap-8 overflow-y-auto pr-1">
        <div>
          <div className="mb-1.5 text-[12px] font-medium text-faint">Tools</div>
          {tools.map(([a, b]) => <div key={a} className="flex h-8 items-center justify-between"><span className="text-dim">{a}</span>{kbd(b)}</div>)}
        </div>
        <div>
          <div className="mb-1.5 text-[12px] font-medium text-faint">Commands · click a shortcut to change it</div>
          {ids.map((id) => {
            const c = COMMANDS[id];
            const changed = (c.keys ?? '') !== (DEFAULT_KEYS[id] ?? '');
            return (
              <div key={id} className="group flex h-8 items-center justify-between gap-3">
                <span className="truncate text-dim">{c.label}{changed && <span className="ml-1.5 text-[11px] text-faint">edited</span>}</span>
                <button onClick={() => setEditing(id)} title="Click, then press the new keys. Backspace removes it, Esc cancels."
                  className={`flex h-7 min-w-[64px] items-center justify-end rounded-md px-1 ${editing === id ? 'bg-accent-soft' : 'hover:bg-panel-2'}`}>
                  {editing === id ? <span className="ai-shimmer px-1 text-[12px]">Press keys…</span> : c.keys ? kbd(keyLabel(c.keys)) : <span className="px-1 text-[12px] text-faint opacity-0 group-hover:opacity-100">Add</span>}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </Dialog>
  );
}
