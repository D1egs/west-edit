import { useEffect, useRef, useState, type PointerEvent as RPE } from 'react';
import { Play, Pause, SkipBack, SkipForward, ChevronLeft, ChevronRight } from 'lucide-react';
import type { Aspect, Prop } from './types';
import { ASPECTS } from './types';
import { useVideo, setTime, edit, begin, live, abandon } from './store';
import { Compositor, Sources } from './compositor';
import { projectDuration, propAt, setKey, clipEnd } from './model';
import { Segmented, IconBtn } from '../components/ui';
import { fmt } from './parts';

export function togglePlay() {
  const s = useVideo.getState();
  if (s.playing) { useVideo.setState({ playing: false }); return; }
  const d = projectDuration(s.project);
  if (d <= 0) return;
  if (s.time >= d - 1e-3) useVideo.setState({ time: 0 });
  useVideo.setState({ playing: true });
}

export function step(frames: number) {
  const s = useVideo.getState();
  useVideo.setState({ playing: false });
  setTime(Math.round(s.time * s.project.fps + frames) / s.project.fps);
}

export default function Preview() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const comp = useRef<Compositor | null>(null);
  const [err, setErr] = useState('');
  const [fit, setFit] = useState({ w: 0, h: 0 });
  const project = useVideo((s) => s.project);
  const playing = useVideo((s) => s.playing);
  const time = useVideo((s) => s.time);

  // compositor + render loop
  useEffect(() => {
    let c: Compositor;
    const sources = new Sources(false);
    try { c = new Compositor(canvas.current!, sources); } catch (e) { setErr((e as Error).message); return; }
    comp.current = c;
    let dirty = 30, raf = 0, wall0 = 0, t0 = 0, wasPlaying = false;
    const unsub = useVideo.subscribe(() => { dirty = Math.max(dirty, 12); });
    // a finished seek has a fresh frame to show
    const onSeeked = () => { dirty = Math.max(dirty, 2); };
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const s = useVideo.getState();
      if (s.playing) {
        if (!wasPlaying) { wall0 = now; t0 = s.time; wasPlaying = true; }
        const d = projectDuration(s.project);
        const t = t0 + (now - wall0) / 1000;
        if (t >= d) { useVideo.setState({ playing: false, time: d }); }
        else useVideo.setState({ time: t });
      } else if (wasPlaying) { wasPlaying = false; sources.pauseAll(); }
      const st = useVideo.getState();
      if (!st.playing && dirty <= 0) return;
      dirty--;
      sources.sync(st.project, st.time, st.playing);
      for (const e of sources.els.values()) if (!e.dataset.hooked) { e.dataset.hooked = '1'; e.addEventListener('seeked', onSeeked); e.addEventListener('loadeddata', onSeeked); }
      if (!c.render(st.project, st.time)) dirty = Math.max(dirty, 2);
    };
    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); unsub(); c.dispose(); sources.dispose(); comp.current = null; };
  }, []);

  // letterbox the canvas into the available box
  useEffect(() => {
    const el = box.current!;
    const ro = new ResizeObserver(() => {
      const W = el.clientWidth - 32, H = el.clientHeight - 32, a = project.width / project.height;
      const w = Math.max(10, Math.min(W, H * a));
      setFit({ w, h: w / a });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [project.width, project.height]);

  // drag the selected visual clip in the frame
  const drag = (e: RPE) => {
    const s = useVideo.getState();
    const id = s.sel[0];
    const c = s.project.clips.find((x) => x.id === id && x.kind !== 'audio' && s.time >= x.start && s.time < clipEnd(x));
    if (!c || e.button !== 0) return;
    const x0 = e.clientX, y0 = e.clientY, t = s.time;
    const bx = propAt(c, 'x', t), by = propAt(c, 'y', t);
    let moved = false;
    begin();
    const mv = (ev: PointerEvent) => {
      const nx = bx + (ev.clientX - x0) / fit.w, ny = by + (ev.clientY - y0) / fit.h;
      moved = true;
      live((p) => {
        const d = p.clips.find((x) => x.id === id)!;
        for (const [pr, v] of [['x', nx], ['y', ny]] as [Prop, number][]) {
          if (d.keys[pr]?.length) setKey(d, pr, t, v, p.fps); else d[pr] = v;
        }
      });
    };
    const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); if (!moved) abandon(); };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
  };

  const dur = projectDuration(project);
  return (
    <div className="flex h-full min-h-0 flex-col bg-bg">
      <div ref={box} className="relative grid min-h-0 flex-1 place-items-center">
        {err ? <p className="text-[13px] text-[#e5a0a0]">{err}</p> : (
          <canvas ref={canvas} onPointerDown={drag} width={project.width} height={project.height}
            className="land rounded-sm shadow-[0_0_0_1px_var(--color-line),0_20px_60px_-20px_rgba(0,0,0,.9)]"
            style={{ width: fit.w, height: fit.h, transition: 'width 280ms var(--ease-out), height 280ms var(--ease-out)' }} />
        )}
        {!project.clips.length && !err && (
          <div className="pointer-events-none absolute text-center text-[12.5px] text-faint">Import media and drag it onto the timeline</div>
        )}
      </div>
      <div className="flex h-12 shrink-0 items-center gap-1 border-t border-line px-3">
        <div className="w-40">
          <Segmented<Aspect> value={project.aspect} onChange={(a) => edit((p) => { p.aspect = a; [p.width, p.height] = ASPECTS[a]; })}
            options={[{ value: '16:9', label: '16:9' }, { value: '9:16', label: '9:16' }, { value: '1:1', label: '1:1' }]} />
        </div>
        <div className="flex flex-1 items-center justify-center gap-0.5">
          <IconBtn title="Go to start (Home)" onClick={() => { useVideo.setState({ playing: false }); setTime(0); }}><SkipBack size={15} /></IconBtn>
          <IconBtn title="Previous frame (←)" onClick={() => step(-1)}><ChevronLeft size={16} /></IconBtn>
          <button title={playing ? 'Pause (Space)' : 'Play (Space)'} onClick={togglePlay} disabled={dur <= 0}
            className="press mx-1 grid h-9 w-9 place-items-center rounded-full bg-fg text-bg hover:bg-accent-2 disabled:opacity-30">
            {playing ? <Pause size={15} fill="currentColor" /> : <Play size={15} fill="currentColor" className="translate-x-px" />}
          </button>
          <IconBtn title="Next frame (→)" onClick={() => step(1)}><ChevronRight size={16} /></IconBtn>
          <IconBtn title="Go to end (End)" onClick={() => { useVideo.setState({ playing: false }); setTime(dur); }}><SkipForward size={15} /></IconBtn>
        </div>
        <div className="w-40 text-right text-[12px] tabular-nums text-dim">{fmt(time, project.fps)}</div>
      </div>
    </div>
  );
}
