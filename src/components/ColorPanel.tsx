import { useEffect, useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import { useEditor } from '../store';

function hexToHsv(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  const r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let h = 0;
  if (d) h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [((h * 60) + 360) % 360, max ? d / max : 0, max];
}
function hsvToHex(h: number, s: number, v: number) {
  const f = (n: number) => { const k = (n + h / 60) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); };
  return '#' + [f(5), f(3), f(1)].map((x) => Math.round(x * 255).toString(16).padStart(2, '0')).join('');
}

function drag(e: React.PointerEvent, el: HTMLElement, cb: (x: number, y: number) => void) {
  const r = el.getBoundingClientRect();
  const go = (ev: PointerEvent | React.PointerEvent) => cb(Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (ev.clientY - r.top) / r.height)));
  go(e);
  const mv = (ev: PointerEvent) => go(ev);
  const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); };
  window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
}

export default function ColorPanel() {
  const color = useEditor((s) => s.color);
  const swatches = useEditor((s) => s.swatches);
  const set = useEditor((s) => s.set);
  const [tab, setTab] = useState<'color' | 'swatches'>('color');
  const [hsv, setHsv] = useState(() => hexToHsv(color));
  const sv = useRef<HTMLDivElement>(null), hue = useRef<HTMLDivElement>(null);
  const [hex, setHex] = useState(color);

  // follow external colour changes (eyedropper, swatches) without losing hue on greys
  useEffect(() => {
    setHex(color);
    if (hsvToHex(...hsv) !== color) { const n = hexToHsv(color); setHsv(n[1] === 0 ? [hsv[0], n[1], n[2]] : n); }
  }, [color]); // eslint-disable-line react-hooks/exhaustive-deps

  const update = (n: [number, number, number]) => { setHsv(n); set({ color: hsvToHex(...n) }); };
  const tabCls = (on: boolean) => `${on ? 'text-fg' : 'text-dim hover:text-fg'}`;

  return (
    <div className="px-3.5 pb-3.5">
      <div className="mb-2.5 flex gap-4 text-[12px]">
        <button className={tabCls(tab === 'color')} onClick={() => setTab('color')}>Color</button>
        <button className={tabCls(tab === 'swatches')} onClick={() => setTab('swatches')}>Swatches</button>
      </div>
      {tab === 'color' ? (
        <div className="flex gap-2.5">
          <div ref={sv} className="relative h-24 flex-1 cursor-crosshair rounded-[4px]"
            style={{ background: `linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, hsl(${hsv[0]} 100% 50%))` }}
            onPointerDown={(e) => drag(e, sv.current!, (x, y) => update([hsv[0], x, 1 - y]))}>
            <div className="pointer-events-none absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-[0_0_0_1px_rgba(0,0,0,.5)]"
              style={{ left: `${hsv[1] * 100}%`, top: `${(1 - hsv[2]) * 100}%` }} />
          </div>
          <div ref={hue} className="relative w-2.5 cursor-ns-resize rounded-[4px]"
            style={{ background: 'linear-gradient(to bottom, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00)' }}
            onPointerDown={(e) => drag(e, hue.current!, (_x, y) => update([y * 360, hsv[1], hsv[2]]))}>
            <div className="pointer-events-none absolute -left-0.5 -right-0.5 h-1.5 -translate-y-1/2 rounded-sm border border-white shadow" style={{ top: `${(hsv[0] / 360) * 100}%` }} />
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-8 gap-1.5">
          {swatches.map((c, i) => (
            <button key={i} title={`${c} — right-click to remove`} onClick={() => set({ color: c })}
              onContextMenu={(e) => { e.preventDefault(); set({ swatches: swatches.filter((_, j) => j !== i) }); }}
              className={`aspect-square rounded border ${c === color ? 'border-white' : 'border-line-2'}`} style={{ background: c }} />
          ))}
          <button title="Add current colour" onClick={() => !swatches.includes(color) && set({ swatches: [...swatches, color] })}
            className="grid aspect-square place-items-center rounded border border-dashed border-line-2 text-dim hover:text-fg"><Plus className="h-3 w-3" /></button>
        </div>
      )}
      <div className="mt-2.5 flex items-center gap-2">
        <div className="h-6 w-6 rounded border border-line-2" style={{ background: color }} />
        <input value={hex} onChange={(e) => { setHex(e.target.value); if (/^#[0-9a-f]{6}$/i.test(e.target.value)) set({ color: e.target.value.toLowerCase() }); }}
          className="h-7 w-24 rounded-md border border-line-2 bg-bg px-2 font-mono text-[11px] uppercase outline-none focus:border-accent" />
      </div>
    </div>
  );
}
