import { useState } from 'react';
import Dialog, { Field, inputCls } from './Dialog';
import NewProjectDialog from './NewProjectDialog';
import SettingsDialog from './SettingsDialog';
import Logo from './Logo';
import { PromptDialog } from './Home';
import { useUI, openDialog, COMMANDS, MENUS } from '../engine/commands';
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
    ['Healing brush', 'J'], ['Clone stamp', 'S'], ['Brush', 'B'], ['Eraser', 'E'], ['Liquify', 'Y'], ['Blur / Sharpen / Smudge', 'R'],
    ['Dodge / Burn / Sponge', 'O'], ['Adjustments', 'A'], ['Transform', 'T'], ['Hand (or hold Space)', 'H'], ['Zoom', 'Z'],
    ['Brush size', '[ ]'], ['Swap colours', 'X'], ['Compare with original', 'hold \\'],
  ];
  const cmds = MENUS.flatMap((m) => m.items).filter((i) => i !== '-' && COMMANDS[i].keys && COMMANDS[i].keys!.length > 1).map((i) => [COMMANDS[i].label, COMMANDS[i].keys!]);
  const row = ([a, b]: string[]) => <div key={a} className="flex justify-between py-1"><span className="text-dim">{a}</span><span className="tabular-nums">{b}</span></div>;
  return (
    <Dialog title="Keyboard shortcuts" onClose={onClose} width={640}>
      <div className="grid max-h-[60vh] grid-cols-2 gap-8 overflow-y-auto">
        <div>{tools.map(row)}</div><div>{cmds.map(row)}</div>
      </div>
    </Dialog>
  );
}
