import { useEffect, useMemo, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import { doc, activeLayer, pushHistory, changed, makeCanvas, rasterize } from '../engine/doc';
import { fxApply } from '../engine/rust';
import { FX, FX_CATS, type FxDef } from '../engine/fxList';
import { wipe } from '../engine/fx';
import { Slider, Btn } from './ui';

/**
 * Filter gallery: pick a filter on the left, tune it on the right. The preview
 * runs the real Rust filter on a downscaled copy (drag across it to compare with
 * the original); Apply runs it on the full layer, inside the selection if any.
 */
const PREVIEW = 520;

export function applyFx(def: FxDef, vals: Record<string, number>) {
  const l = activeLayer(); if (!l) return;
  const after = wipe();
  pushHistory(def.name, [l.id]);
  rasterize(l);
  const { width: w, height: h } = l.canvas;
  const img = l.ctx.getImageData(0, 0, w, h);
  fxApply(img.data, w, h, def.id, vals.a ?? 0, vals.b ?? 0, vals.c ?? 0, doc.selection);
  l.ctx.putImageData(img, 0, 0);
  changed();
  requestAnimationFrame(() => requestAnimationFrame(after));
}

const defaults = (d: FxDef) => Object.fromEntries(d.params.map((p) => [p.key, p.def]));

export default function FilterGallery({ onClose, initial = 0 }: { onClose: () => void; initial?: number }) {
  const [cur, setCur] = useState<FxDef>(FX.find((f) => f.id === initial) ?? FX[0]);
  const [vals, setVals] = useState<Record<string, number>>(() => defaults(cur));
  const [q, setQ] = useState('');
  const [cmp, setCmp] = useState(0); // 0 = not comparing, else fraction of the original shown on the left
  const [busy, setBusy] = useState(false);
  const out = useRef<HTMLCanvasElement>(null);

  // downscaled source, made once
  const src = useMemo(() => {
    const l = activeLayer(); if (!l) return null;
    const k = Math.min(1, PREVIEW / Math.max(l.canvas.width, l.canvas.height));
    const c = makeCanvas(l.canvas.width * k, l.canvas.height * k);
    const g = c.getContext('2d')!; g.imageSmoothingQuality = 'high'; g.drawImage(l.canvas, 0, 0, c.width, c.height);
    return { c, k, data: g.getImageData(0, 0, c.width, c.height) };
  }, []);

  useEffect(() => { // run the real filter on the preview, debounced to the next frame
    if (!src || !out.current) return;
    const id = requestAnimationFrame(() => {
      const img = new ImageData(new Uint8ClampedArray(src.data.data), src.data.width, src.data.height);
      const v = (key: 'a' | 'b' | 'c') => { const p = cur.params.find((x) => x.key === key); const x = vals[key] ?? 0; return p?.px ? x * src.k : x; };
      fxApply(img.data, img.width, img.height, cur.id, v('a'), v('b'), v('c'));
      const o = out.current!; o.width = img.width; o.height = img.height;
      o.getContext('2d')!.putImageData(img, 0, 0);
    });
    return () => cancelAnimationFrame(id);
  }, [cur, vals, src]);

  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    addEventListener('keydown', k, true); return () => removeEventListener('keydown', k, true);
  }, [onClose]);

  const list = FX.filter((f) => f.name.toLowerCase().includes(q.toLowerCase()));
  const pick = (f: FxDef) => { setCur(f); setVals(defaults(f)); };

  return (
    <div className="fade-in fixed inset-0 z-50 grid place-items-center bg-black/60" onMouseDown={onClose}>
      <div className="ai-pop flex h-[min(620px,90vh)] w-[min(980px,94vw)] overflow-hidden rounded-xl border border-line-2 bg-panel shadow-[0_32px_80px_rgba(0,0,0,.6)]" onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex w-[230px] shrink-0 flex-col border-r border-line">
          <div className="px-4 pb-2 pt-4 text-[14px] font-semibold">Filters</div>
          <label className="mx-3 mb-2 flex h-8 items-center gap-2 rounded-md bg-bg px-2.5 ring-1 ring-line-2 focus-within:ring-faint">
            <Search className="h-3.5 w-3.5 text-faint" />
            <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search filters" className="min-w-0 flex-1 bg-transparent text-[12.5px] outline-none placeholder:text-faint" />
          </label>
          <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
            {FX_CATS.map((cat) => {
              const items = list.filter((f) => f.cat === cat);
              if (!items.length) return null;
              return (
                <div key={cat} className="mb-1">
                  <div className="px-2 pb-1 pt-2.5 text-[11px] font-medium uppercase tracking-wide text-faint">{cat}</div>
                  {items.map((f) => (
                    <button key={f.id} onClick={() => pick(f)} onDoubleClick={() => { applyFx(f, vals); onClose(); }}
                      className={`flex h-8 w-full items-center rounded-md px-2.5 text-left text-[13px] transition-colors ${f.id === cur.id ? 'bg-panel-3 text-fg' : 'text-dim hover:bg-panel-2 hover:text-fg'}`}>{f.name}</button>
                  ))}
                </div>
              );
            })}
          </div>
        </div>
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="relative grid min-h-0 flex-1 place-items-center bg-bg p-5"
            onPointerMove={(e) => { if (e.buttons !== 1) return; const r = e.currentTarget.querySelector('canvas')!.getBoundingClientRect(); setCmp(Math.min(1, Math.max(0.001, (e.clientX - r.left) / r.width))); }}
            onPointerUp={() => setCmp(0)} onPointerLeave={() => setCmp(0)}>
            {src ? (
              <div className="relative max-h-full max-w-full" style={{ aspectRatio: `${src.c.width}/${src.c.height}` }}>
                <canvas ref={out} className="block h-full max-h-[calc(min(620px,90vh)-150px)] w-auto max-w-full rounded-md" />
                <img alt="" src={src.c.toDataURL()} className="pointer-events-none absolute inset-0 h-full w-full rounded-md" style={{ clipPath: `inset(0 ${(1 - cmp) * 100}% 0 0)` }} />
                {cmp > 0 && <div className="pointer-events-none absolute inset-y-0 w-px bg-white" style={{ left: `${cmp * 100}%` }} />}
              </div>
            ) : <div className="text-dim">Open an image first.</div>}
            <div className="pointer-events-none absolute bottom-2 text-[11.5px] text-faint">Press and drag across the preview to compare with the original</div>
          </div>
          <div className="flex items-end gap-6 border-t border-line px-5 py-4">
            <div className="grid flex-1 grid-cols-2 gap-x-6 gap-y-3">
              {cur.params.length ? cur.params.map((p) => (
                <Slider key={cur.id + p.key} label={p.label} value={vals[p.key] ?? p.def} min={p.min} max={p.max} step={p.step ?? 1} unit={p.unit ?? ''}
                  onChange={(v) => setVals((o) => ({ ...o, [p.key]: v }))} />
              )) : <div className="text-[12.5px] text-dim">{cur.name} has no settings.</div>}
            </div>
            <div className="flex gap-2">
              <Btn onClick={onClose}>Cancel</Btn>
              <Btn primary disabled={!src || busy} onClick={() => { setBusy(true); setTimeout(() => { applyFx(cur, vals); onClose(); }, 16); }}>{busy ? 'Applying…' : 'Apply'}</Btn>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
