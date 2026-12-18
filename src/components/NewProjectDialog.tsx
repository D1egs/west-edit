import { useState } from 'react';
import Dialog, { Field, inputCls } from './Dialog';
import { createBlank, openProject } from '../engine/projects';

const PRESETS: { label: string; w: number; h: number }[] = [
  { label: 'HD 1920×1080', w: 1920, h: 1080 },
  { label: '4K 3840×2160', w: 3840, h: 2160 },
  { label: 'Square 2048', w: 2048, h: 2048 },
  { label: 'Portrait 1080×1350', w: 1080, h: 1350 },
  { label: 'Story 1080×1920', w: 1080, h: 1920 },
  { label: 'A4 300 dpi', w: 2480, h: 3508 },
];

export default function NewProjectDialog({ onClose, folder = null }: { onClose: () => void; folder?: string | null }) {
  const [name, setName] = useState('Untitled');
  const [w, setW] = useState(1920), [h, setH] = useState(1080);
  const [bg, setBg] = useState<'white' | 'black' | 'transparent'>('white');
  const valid = w >= 1 && h >= 1 && w <= 16384 && h <= 16384;
  const create = async () => {
    if (!valid) return;
    const id = await createBlank(name, w, h, bg === 'transparent' ? null : bg === 'white' ? '#ffffff' : '#000000', folder);
    onClose();
    openProject(id);
  };
  return (
    <Dialog title="New project" onClose={onClose} width={440}>
      <div className="flex flex-col gap-4">
        <Field label="Name"><input autoFocus className={inputCls} value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && create()} /></Field>
        <div className="grid grid-cols-3 gap-1.5">
          {PRESETS.map((p) => (
            <button key={p.label} onClick={() => { setW(p.w); setH(p.h); }}
              className={`rounded-md border px-2 py-2 text-left text-[11px] transition-colors ${w === p.w && h === p.h ? 'border-accent bg-accent-soft text-fg' : 'border-line-2 text-dim hover:border-faint hover:text-fg'}`}>
              {p.label}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Width (px)"><input type="number" min={1} max={16384} className={inputCls} value={w} onChange={(e) => setW(+e.target.value)} /></Field>
          <Field label="Height (px)"><input type="number" min={1} max={16384} className={inputCls} value={h} onChange={(e) => setH(+e.target.value)} /></Field>
        </div>
        <Field label="Background">
          <div className="grid grid-cols-3 gap-1.5">
            {(['white', 'black', 'transparent'] as const).map((b) => (
              <button key={b} onClick={() => setBg(b)}
                className={`flex h-8 items-center gap-2 rounded-md border px-2 capitalize ${bg === b ? 'border-accent bg-accent-soft' : 'border-line-2 text-dim hover:text-fg'}`}>
                <span className="h-3.5 w-3.5 rounded-sm border border-line-2" style={{ background: b === 'transparent' ? 'repeating-conic-gradient(#555 0 25%, #888 0 50%) 0 0/6px 6px' : b }} />{b}
              </button>
            ))}
          </div>
        </Field>
        {!valid && <div className="text-[11px] text-red-400">Dimensions must be between 1 and 16384 px.</div>}
        <div className="flex justify-end gap-2 pt-1">
          <button onClick={onClose} className="h-9 rounded-lg border border-line-2 px-4 hover:bg-panel-3">Cancel</button>
          <button onClick={create} disabled={!valid} className="h-9 rounded-lg bg-accent px-5 font-semibold text-on-accent hover:bg-accent-2 disabled:opacity-40">Create</button>
        </div>
      </div>
    </Dialog>
  );
}
