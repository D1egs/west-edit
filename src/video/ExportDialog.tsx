import { useEffect, useRef, useState } from 'react';
import { X, Check } from 'lucide-react';
import { useVideo } from './store';
import { exportVideo, exportFrames, hasWebCodecs, saveBlob, type ExportResult } from './export';
import { projectDuration } from './model';
import { gifEncode } from '../engine/rust';
import { Btn, Segmented } from '../components/ui';
import { fmt } from './parts';

type Phase = { k: 'ready' } | { k: 'run'; p: number; label: string } | { k: 'done'; r: ExportResult; url: string; secs: number } | { k: 'error'; msg: string };
type Format = 'video' | 'gif';

const GIF_WIDTHS = [240, 360, 480, 640];
const GIF_FPS = [10, 15, 20, 25];

export default function ExportDialog({ onClose }: { onClose: () => void }) {
  const project = useVideo((s) => s.project);
  const [format, setFormat] = useState<Format>(project.gif ? 'gif' : 'video');
  const [gw, setGw] = useState(480);
  const [gfps, setGfps] = useState(Math.min(25, project.fps) >= 15 ? 15 : 10);
  const [phase, setPhase] = useState<Phase>({ k: 'ready' });
  const [measured, setMeasured] = useState<number | null>(null);
  const ac = useRef<AbortController | null>(null);
  const dur = projectDuration(project);
  const mp4 = hasWebCodecs();
  const gh = Math.round((gw / project.width) * project.height);
  const frames = Math.ceil(dur * gfps);
  const tooBig = format === 'gif' && frames * gw * gh * 4 > 900e6; // keep the frame buffer inside wasm memory

  useEffect(() => () => { ac.current?.abort(); }, []);
  useEffect(() => () => { if (phase.k === 'done') URL.revokeObjectURL(phase.url); }, [phase]);

  const start = async () => {
    const c = new AbortController(); ac.current = c;
    useVideo.setState({ playing: false });
    setPhase({ k: 'run', p: 0, label: 'Rendering' });
    const t0 = performance.now();
    try {
      let r: ExportResult;
      if (format === 'gif') {
        const fr = await exportFrames(gfps, { signal: c.signal, maxWidth: gw, onProgress: (p) => setPhase({ k: 'run', p: p * 0.85, label: 'Rendering frames' }) });
        setPhase({ k: 'run', p: 0.9, label: 'Building palettes' });
        await new Promise((res) => setTimeout(res, 30));
        r = { blob: gifEncode(fr, 1000 / gfps), ext: 'gif', mime: 'image/gif' };
      } else {
        r = await exportVideo({ signal: c.signal, onProgress: (p) => setPhase({ k: 'run', p, label: 'Rendering' }) });
      }
      setMeasured(null);
      setPhase({ k: 'done', r, url: URL.createObjectURL(r.blob), secs: (performance.now() - t0) / 1000 });
    } catch (e) {
      if ((e as Error).name === 'AbortError') setPhase({ k: 'ready' });
      else setPhase({ k: 'error', msg: (e as Error).message });
    }
  };

  const name = `${project.name.replace(/[\\/:*?"<>|]+/g, '').trim() || 'video'}`;
  const pick = (opts: number[], v: number, set: (n: number) => void, unit: string) => (
    <div className="flex gap-1">
      {opts.map((o) => (
        <button key={o} onClick={() => set(o)} disabled={phase.k === 'run'}
          className={`press h-7 rounded-md px-2 text-[12px] tabular-nums ring-1 ${v === o ? 'bg-panel-3 text-fg ring-faint' : 'text-dim ring-line-2 hover:text-fg'}`}>{o}{unit}</button>
      ))}
    </div>
  );

  return (
    <div className="fade-in fixed inset-0 z-50 grid place-items-center bg-black/60 backdrop-blur-sm" onPointerDown={(e) => { if (e.target === e.currentTarget && phase.k !== 'run') onClose(); }}>
      <div className="land w-[440px] rounded-xl border border-line-2 bg-panel p-5 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-[15px] font-semibold">Export</h2>
          {phase.k !== 'run' && <button onClick={onClose} className="text-faint hover:text-fg" aria-label="Close"><X size={16} /></button>}
        </div>
        <div className="mb-4">
          <Segmented value={format} onChange={(f) => { setFormat(f); setPhase({ k: 'ready' }); }}
            options={[{ value: 'video', label: mp4 ? 'Video · MP4' : 'Video · WebM' }, { value: 'gif', label: 'Animated GIF' }]} />
        </div>
        {format === 'video' ? (
          <dl className="mb-5 grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5 text-[12.5px]">
            <dt className="text-faint">Format</dt><dd className="text-dim">{mp4 ? 'MP4 · H.264 + AAC' : 'WebM (real time; this system has no WebCodecs)'}</dd>
            <dt className="text-faint">Size</dt><dd className="tabular-nums text-dim">{project.width} × {project.height} · {project.fps} fps</dd>
            <dt className="text-faint">Length</dt><dd className="tabular-nums text-dim">{fmt(dur, project.fps)}</dd>
          </dl>
        ) : (
          <div className="mb-5 grid grid-cols-[auto_1fr] items-center gap-x-6 gap-y-2.5 text-[12.5px]">
            <span className="text-faint">Width</span>{pick(GIF_WIDTHS, gw, setGw, ' px')}
            <span className="text-faint">Frame rate</span>{pick(GIF_FPS, gfps, setGfps, ' fps')}
            <span className="text-faint">Result</span>
            <span className={`tabular-nums ${tooBig ? 'text-[#e5a0a0]' : 'text-dim'}`}>{gw} × {gh} · {frames} frames · loops forever{tooBig ? ' · too long, pick a smaller size' : ''}</span>
          </div>
        )}

        {phase.k === 'run' && (
          <div className="mb-5">
            <div className="mb-1.5 flex justify-between text-[12px] text-dim"><span>{phase.label}</span><span className="tabular-nums">{Math.round(phase.p * 100)}%</span></div>
            <div className="h-1.5 overflow-hidden rounded-full bg-line-2">
              <div className="h-full origin-left rounded-full bg-fg transition-transform duration-150" style={{ transform: `scaleX(${phase.p})` }} />
            </div>
          </div>
        )}
        {phase.k === 'error' && <p className="mb-5 text-[12.5px] text-[#e5a0a0]">{phase.msg}</p>}
        {phase.k === 'done' && (
          <div className="ai-in mb-5">
            {phase.r.ext === 'gif'
              ? <img src={phase.url} alt="Exported GIF" className="mx-auto max-h-64 rounded-md bg-bg" data-testid="export-result" />
              : <video src={phase.url} controls className="aspect-video w-full rounded-md bg-bg" data-testid="export-result"
                onLoadedMetadata={(e) => setMeasured(e.currentTarget.duration)} />}
            <p className="mt-2 flex items-center gap-1.5 text-[12px] text-dim">
              <Check size={13} /> {(phase.r.blob.size / 1e6).toFixed(1)} MB in {phase.secs.toFixed(1)}s
              {measured !== null && Number.isFinite(measured) && <span className="tabular-nums text-faint">· plays {measured.toFixed(2)}s</span>}
            </p>
          </div>
        )}

        <div className="flex justify-end gap-2">
          {phase.k === 'run'
            ? <Btn onClick={() => ac.current?.abort()}>Cancel</Btn>
            : phase.k === 'done'
              ? <><Btn onClick={start}>Export again</Btn><Btn primary onClick={() => saveBlob(phase.r.blob, `${name}.${phase.r.ext}`, phase.r.ext.toUpperCase(), phase.r.ext)}>Save {phase.r.ext.toUpperCase()}</Btn></>
              : <Btn primary disabled={dur <= 0 || tooBig} onClick={start}>Export</Btn>}
        </div>
      </div>
    </div>
  );
}
