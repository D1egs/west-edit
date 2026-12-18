import { useEffect, useState } from 'react';
import { X, Link2, Unlink2, RectangleHorizontal, RectangleVertical } from 'lucide-react';
import { createBlank, openProject } from '../engine/projects';

interface Preset { name: string; w: number; h: number }
const GROUPS: { title: string; items: Preset[] }[] = [
  { title: 'Photo', items: [
    { name: '2 : 3 portrait', w: 2000, h: 3000 }, { name: '3 : 2 photo', w: 3000, h: 2000 }, { name: '4 : 3 photo', w: 2400, h: 1800 }, { name: 'Square', w: 2048, h: 2048 },
  ] },
  { title: 'Screen', items: [
    { name: 'Full HD', w: 1920, h: 1080 }, { name: '4K UHD', w: 3840, h: 2160 }, { name: 'Desktop wallpaper', w: 2560, h: 1440 }, { name: 'Phone wallpaper', w: 1290, h: 2796 },
  ] },
  { title: 'Social', items: [
    { name: 'Instagram post', w: 1080, h: 1350 }, { name: 'Story / Reel', w: 1080, h: 1920 }, { name: 'YouTube thumbnail', w: 1280, h: 720 }, { name: 'X header', w: 1500, h: 500 },
  ] },
  { title: 'Print · 300 ppi', items: [
    { name: 'A4', w: 2480, h: 3508 }, { name: 'A5', w: 1748, h: 2480 }, { name: 'Letter', w: 2550, h: 3300 }, { name: '4 × 6 in', w: 1200, h: 1800 },
  ] },
];

type Bg = 'white' | 'black' | 'transparent' | 'custom';
const LAST = 'westedit:lastNew';
const MAX = 16384;

/** A rectangle with the preset's proportions, so shapes can be compared at a glance. */
function Shape({ w, h, box, fill = 'transparent', strong }: { w: number; h: number; box: number; fill?: string; strong?: boolean }) {
  const k = box / Math.max(w, h);
  return (
    <span className="grid shrink-0 place-items-center" style={{ width: box, height: box }}>
      <span className={`block rounded-[2px] border ${strong ? 'border-fg/70' : 'border-faint/70'}`}
        style={{ width: Math.max(4, w * k), height: Math.max(4, h * k), background: fill }} />
    </span>
  );
}

function NumberField({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <label className="flex-1">
      <span className="mb-1.5 block text-[12px] text-faint">{label}</span>
      <span className="flex h-9 items-center rounded-lg bg-bg px-3 ring-1 ring-line-2 transition-shadow focus-within:ring-faint">
        <input type="number" min={1} max={MAX} value={value || ''} onChange={(e) => onChange(Math.round(+e.target.value))}
          className="no-spin w-full bg-transparent tabular-nums outline-none" />
        <span className="text-[12px] text-faint">px</span>
      </span>
    </label>
  );
}

export default function NewProjectDialog({ onClose, folder = null }: { onClose: () => void; folder?: string | null }) {
  const last = (() => { try { return JSON.parse(localStorage.getItem(LAST) ?? 'null'); } catch { return null; } })();
  const [name, setName] = useState('Untitled');
  const [w, setW] = useState<number>(last?.w ?? 1920), [h, setH] = useState<number>(last?.h ?? 1080);
  const [bg, setBg] = useState<Bg>(last?.bg ?? 'white');
  const [custom, setCustom] = useState<string>(last?.custom ?? '#1c1c1c');
  const [linked, setLinked] = useState(false);
  const [pick, setPick] = useState<string | null>(null);
  const valid = w >= 1 && h >= 1 && w <= MAX && h <= MAX;
  const fill = bg === 'custom' ? custom : bg === 'transparent' ? 'repeating-conic-gradient(#2a2a2a 0 25%, #1a1a1a 0 50%) 0 0/10px 10px' : bg;
  const mb = (w * h * 4) / 1048576;

  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    window.addEventListener('keydown', k, true);
    return () => window.removeEventListener('keydown', k, true);
  }, [onClose]);

  const setWidth = (v: number) => { if (linked && w) setH(Math.max(1, Math.round((v * h) / w))); setW(v); };
  const setHeight = (v: number) => { if (linked && h) setW(Math.max(1, Math.round((v * w) / h))); setH(v); };
  const create = async () => {
    if (!valid) return;
    localStorage.setItem(LAST, JSON.stringify({ w, h, bg, custom }));
    const color = bg === 'transparent' ? null : bg === 'white' ? '#ffffff' : bg === 'black' ? '#000000' : custom;
    const id = await createBlank(name.trim() || 'Untitled', w, h, color, folder);
    onClose();
    openProject(id);
  };

  return (
    <div className="fade-in fixed inset-0 z-50 grid place-items-center bg-black/60" onMouseDown={onClose}>
      <div onMouseDown={(e) => e.stopPropagation()} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT' && create()}
        className="ai-pop flex h-[520px] w-[760px] overflow-hidden rounded-xl border border-line-2 bg-panel shadow-[0_32px_80px_rgba(0,0,0,.6)]">

        {/* presets */}
        <div className="flex w-[264px] shrink-0 flex-col border-r border-line bg-bg/50">
          <div className="flex h-12 shrink-0 items-center px-5 text-[14px] font-semibold">New document</div>
          <div className="min-h-0 flex-1 overflow-y-auto px-2.5 pb-3">
            {GROUPS.map((g) => (
              <div key={g.title} className="mb-2">
                <div className="px-2.5 pb-1 pt-2 text-[11px] font-medium uppercase tracking-[0.06em] text-faint">{g.title}</div>
                {g.items.map((p) => {
                  const key = g.title + p.name;
                  const on = pick ? pick === key && w === p.w && h === p.h : w === p.w && h === p.h && GROUPS.flatMap((x) => x.items).find((q) => q.w === w && q.h === h) === p;
                  return (
                    <button key={key} onClick={() => { setW(p.w); setH(p.h); setPick(key); }}
                      className={`flex w-full items-center gap-3 rounded-md px-2.5 py-1.5 text-left transition-colors ${on ? 'bg-panel-3' : 'hover:bg-panel-2'}`}>
                      <Shape w={p.w} h={p.h} box={22} strong={on} />
                      <span className="min-w-0 flex-1">
                        <span className={`block truncate text-[12.5px] ${on ? 'text-fg' : 'text-dim'}`}>{p.name}</span>
                        <span className="block text-[11px] tabular-nums text-faint">{p.w} × {p.h}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            ))}
          </div>
        </div>

        {/* settings */}
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex h-12 shrink-0 items-center justify-end px-3">
            <button onClick={onClose} title="Close (Esc)" className="grid h-7 w-7 place-items-center rounded-md text-faint hover:bg-panel-2 hover:text-fg"><X className="h-4 w-4" /></button>
          </div>

          <div className="flex min-h-0 flex-1 flex-col gap-5 px-7">
            {/* live preview of the canvas shape */}
            <div className="grid h-[150px] shrink-0 place-items-center rounded-lg bg-bg">
              {valid && (() => {
                const k = Math.min(260 / w, 118 / h);
                return <div className="rounded-[3px] shadow-[0_0_0_1px_rgba(255,255,255,.12),0_8px_24px_rgba(0,0,0,.5)] transition-[width,height] duration-200 ease-out"
                  style={{ width: Math.max(6, w * k), height: Math.max(6, h * k), background: fill }} />;
              })()}
            </div>

            <label>
              <span className="mb-1.5 block text-[12px] text-faint">Name</span>
              <input autoFocus value={name} onChange={(e) => setName(e.target.value)} onFocus={(e) => e.currentTarget.select()}
                className="h-9 w-full rounded-lg bg-bg px-3 outline-none ring-1 ring-line-2 transition-shadow focus:ring-faint" />
            </label>

            <div className="flex items-end gap-2">
              <NumberField label="Width" value={w} onChange={setWidth} />
              <button title={linked ? 'Unlink proportions' : 'Keep proportions'} onClick={() => setLinked(!linked)}
                className={`mb-1 grid h-7 w-7 shrink-0 place-items-center rounded-md transition-colors ${linked ? 'text-fg' : 'text-faint hover:text-dim'}`}>
                {linked ? <Link2 className="h-4 w-4" /> : <Unlink2 className="h-4 w-4" />}
              </button>
              <NumberField label="Height" value={h} onChange={setHeight} />
              <div className="ml-1 flex h-9 shrink-0 items-center rounded-lg bg-bg p-0.5 ring-1 ring-line-2">
                {[{ land: true, I: RectangleHorizontal }, { land: false, I: RectangleVertical }].map(({ land, I }) => {
                  const on = land ? w >= h : h > w;
                  return (
                    <button key={String(land)} title={land ? 'Landscape' : 'Portrait'} onClick={() => { if (!on) { setW(h); setH(w); } }}
                      className={`grid h-8 w-8 place-items-center rounded-md transition-colors ${on ? 'bg-panel-3 text-fg' : 'text-faint hover:text-dim'}`}>
                      <I className="h-4 w-4" strokeWidth={1.75} />
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <span className="mb-1.5 block text-[12px] text-faint">Background</span>
              <div className="flex items-center gap-2">
                {(['white', 'black', 'transparent'] as const).map((b) => (
                  <button key={b} title={b[0].toUpperCase() + b.slice(1)} onClick={() => setBg(b)}
                    className={`h-7 w-7 rounded-full transition-shadow ${bg === b ? 'ring-2 ring-fg ring-offset-2 ring-offset-panel' : 'ring-1 ring-line-2 hover:ring-faint'}`}
                    style={{ background: b === 'transparent' ? 'repeating-conic-gradient(#555 0 25%, #888 0 50%) 0 0/8px 8px' : b }} />
                ))}
                <label title="Custom colour"
                  className={`relative h-7 w-7 cursor-default overflow-hidden rounded-full transition-shadow ${bg === 'custom' ? 'ring-2 ring-fg ring-offset-2 ring-offset-panel' : 'ring-1 ring-line-2 hover:ring-faint'}`}
                  style={{ background: bg === 'custom' ? custom : 'conic-gradient(#f43f5e,#f59e0b,#22c55e,#3b82f6,#8b5cf6,#f43f5e)' }}>
                  <input type="color" value={custom} onChange={(e) => { setCustom(e.target.value); setBg('custom'); }} onClick={() => setBg('custom')}
                    className="absolute inset-0 h-full w-full cursor-default opacity-0" />
                </label>
                <span className="ml-2 text-[12px] capitalize text-dim">{bg === 'custom' ? custom.toUpperCase() : bg}</span>
              </div>
            </div>
          </div>

          <div className="flex h-16 shrink-0 items-center gap-2 border-t border-line px-7">
            <span className={`flex-1 text-[12px] tabular-nums ${valid ? 'text-faint' : 'text-red-300'}`}>
              {valid ? `${w} × ${h} px · ${(w * h / 1e6).toFixed(1)} MP · ${mb < 1024 ? `${mb.toFixed(1)} MB` : `${(mb / 1024).toFixed(2)} GB`} per layer` : `Size must be 1–${MAX} px`}
            </span>
            <button onClick={onClose} className="press h-9 rounded-lg px-4 text-dim hover:bg-panel-2 hover:text-fg">Cancel</button>
            <button onClick={create} disabled={!valid} className="press h-9 rounded-lg bg-accent px-5 font-semibold text-on-accent hover:bg-accent-2 disabled:opacity-40">Create</button>
          </div>
        </div>
      </div>
    </div>
  );
}
