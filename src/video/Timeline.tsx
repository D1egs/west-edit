import { useEffect, useMemo, useRef, useState, type DragEvent, type PointerEvent as RPE } from 'react';
import { Scissors, Trash2, Type, Magnet, Eye, EyeOff, Volume2, VolumeX, Plus, X, ZoomIn, ArrowLeftToLine } from 'lucide-react';
import type { Clip, Media, Track, Prop } from './types';
import { useVideo, begin, live, abandon, select, setTime, edit, toast } from './store';
import { clipEnd, snap, snapTargets, isFree, trackAccepts, hasSourceLimit, projectDuration, clamp } from './model';
import { rt, PEAK_RATE, fetchRemote } from './media';
import { splitAtPlayhead, deleteSelected, addTitle, addTrack, removeTrack, placeMedia } from './actions';
import { MEDIA_MIME, SOUND_MIME, type Sound } from './sounds';
import { IconBtn } from '../components/ui';
import { fmt, reducedMotion } from './parts';
import { addMedia } from './store';

const HEAD = 156;
const RULER = 26;
const rowH = (t: Track) => (t.kind === 'video' ? 58 : t.kind === 'audio' ? 50 : 36);
const MIN_DUR = 1 / 30;

function Wave({ clip, media, width }: { clip: Clip; media: Media; width: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const rev = useVideo((s) => s.mediaRev);
  useEffect(() => {
    const cv = ref.current, peaks = rt(media.id)?.peaks;
    if (!cv || !peaks) return;
    const w = Math.max(1, Math.min(4096, Math.round(width))), h = 30;
    cv.width = w; cv.height = h;
    const x = cv.getContext('2d')!;
    x.clearRect(0, 0, w, h);
    x.fillStyle = 'rgba(242,242,242,0.55)';
    const span = clip.dur * clip.speed;
    for (let i = 0; i < w; i++) {
      const s = clip.in + (i / w) * span, e = clip.in + ((i + 1) / w) * span;
      let m = 0;
      for (let j = Math.floor(s * PEAK_RATE); j <= Math.floor(e * PEAK_RATE) && j < peaks.length; j++) m = Math.max(m, peaks[j]);
      const ph = Math.max(1, m * h * clip.volume);
      x.fillRect(i, (h - ph) / 2, 1, ph);
    }
  }, [clip.in, clip.dur, clip.speed, clip.volume, media.id, width, rev]);
  return <canvas ref={ref} className="pointer-events-none absolute inset-x-0 bottom-1 h-[30px] w-full" />;
}

function KeyMarks({ clip, zoom }: { clip: Clip; zoom: number }) {
  const ts = new Set<number>();
  for (const p of Object.keys(clip.keys) as Prop[]) for (const k of clip.keys[p] ?? []) ts.add(Math.round(k.t * 1000) / 1000);
  return <>{[...ts].map((t) => (
    <span key={t} className="pointer-events-none absolute bottom-0.5 h-2 w-2 -translate-x-1 rotate-45 bg-fg shadow-[0_0_0_1px_#000]" style={{ left: t * zoom }} />
  ))}</>;
}

export default function Timeline() {
  const project = useVideo((s) => s.project);
  const sel = useVideo((s) => s.sel);
  const time = useVideo((s) => s.time);
  const zoom = useVideo((s) => s.zoom);
  const [snapOn, setSnapOn] = useState(true);
  const [guide, setGuide] = useState<number | null>(null);
  const [dragOver, setDragOver] = useState<string | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const zoomTarget = useRef(zoom);

  const dur = projectDuration(project);
  const width = Math.max(dur + 20, 60) * zoom;

  // ctrl/cmd + wheel zooms around the cursor, eased toward the target
  useEffect(() => {
    const el = scroller.current!;
    let raf = 0;
    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const px = e.clientX - rect.left - HEAD;
      const anchorT = (el.scrollLeft + px) / useVideo.getState().zoom;
      zoomTarget.current = clamp(zoomTarget.current * Math.exp(-e.deltaY * 0.0025), 4, 600);
      const step = () => {
        const z = useVideo.getState().zoom;
        const nz = reducedMotion() ? zoomTarget.current : z + (zoomTarget.current - z) * 0.35;
        const done = Math.abs(nz - zoomTarget.current) < 0.05;
        useVideo.setState({ zoom: done ? zoomTarget.current : nz });
        el.scrollLeft = anchorT * (done ? zoomTarget.current : nz) - px;
        if (!done) raf = requestAnimationFrame(step);
      };
      cancelAnimationFrame(raf); raf = requestAnimationFrame(step);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => { el.removeEventListener('wheel', onWheel); cancelAnimationFrame(raf); };
  }, []);

  // keep the playhead in view while playing
  const playing = useVideo((s) => s.playing);
  useEffect(() => {
    const el = scroller.current;
    if (!el || !playing) return;
    const x = time * zoom, vis = el.clientWidth - HEAD;
    if (x < el.scrollLeft || x > el.scrollLeft + vis - 40) el.scrollLeft = x - 40;
  }, [time, playing, zoom]);

  const timeAt = (clientX: number) => {
    const el = scroller.current!;
    return Math.max(0, (clientX - el.getBoundingClientRect().left - HEAD + el.scrollLeft) / zoom);
  };

  const scrub = (e: RPE) => {
    if (e.button !== 0) return;
    setTime(timeAt(e.clientX));
    useVideo.setState({ playing: false });
    const mv = (ev: PointerEvent) => setTime(timeAt(ev.clientX));
    const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
  };

  const startDrag = (e: RPE, clip: Clip, mode: 'move' | 'l' | 'r') => {
    if (e.button !== 0) return;
    e.stopPropagation();
    if (e.shiftKey) { select(sel.includes(clip.id) ? sel.filter((x) => x !== clip.id) : [...sel, clip.id]); return; }
    if (!sel.includes(clip.id) || sel.length > 1) select([clip.id]);
    const p0 = useVideo.getState().project;
    const orig = structuredClone(clip);
    const media = p0.media.find((m) => m.id === clip.mediaId);
    const targets = snapTargets(p0, new Set([clip.id]), useVideo.getState().time);
    const tol = 8 / zoom;
    const x0 = e.clientX;
    const ign = new Set([clip.id]);
    let changed = false;
    begin();
    const sn = (v: number) => {
      if (!snapOn) return { v, hit: null as number | null };
      const s = snap(v, targets, tol);
      return { v: s, hit: s !== v || targets.includes(v) ? s : null };
    };
    const mv = (ev: PointerEvent) => {
      const dt = (ev.clientX - x0) / zoom;
      const p = useVideo.getState().project;
      if (mode === 'move') {
        let start = Math.max(0, orig.start + dt);
        const a = sn(start), b = sn(start + orig.dur);
        let hit: number | null = null;
        if (a.hit !== null && (b.hit === null || Math.abs(a.v - start) <= Math.abs(b.v - start - orig.dur))) { start = a.v; hit = a.hit; }
        else if (b.hit !== null) { start = b.v - orig.dur; hit = b.hit; }
        start = Math.max(0, start);
        let track = orig.track;
        const under = document.elementFromPoint(ev.clientX, ev.clientY)?.closest<HTMLElement>('[data-track]')?.dataset.track;
        const tr = under ? p.tracks.find((t) => t.id === under) : undefined;
        if (tr && trackAccepts(tr, orig.kind)) track = tr.id;
        if (isFree(p, track, start, orig.dur, ign)) {
          live((d) => { const c = d.clips.find((x) => x.id === clip.id)!; c.start = start; c.track = track; });
          changed = true; setGuide(hit);
        }
      } else if (mode === 'l') {
        const end = clipEnd(orig);
        let s = sn(orig.start + dt).v;
        const minS = hasSourceLimit(orig) ? orig.start - orig.in / orig.speed : -Infinity;
        s = clamp(s, Math.max(0, minS), end - MIN_DUR);
        if (isFree(p, orig.track, s, end - s, ign)) {
          live((d) => { const c = d.clips.find((x) => x.id === clip.id)!; c.in = orig.in + (s - orig.start) * orig.speed; c.start = s; c.dur = end - s; });
          changed = true; setGuide(snapOn && targets.includes(s) ? s : null);
        }
      } else {
        let en = sn(clipEnd(orig) + dt).v;
        const maxE = hasSourceLimit(orig) && media ? orig.start + (media.duration - orig.in) / orig.speed : Infinity;
        en = clamp(en, orig.start + MIN_DUR, maxE);
        if (isFree(p, orig.track, orig.start, en - orig.start, ign)) {
          live((d) => { const c = d.clips.find((x) => x.id === clip.id)!; c.dur = en - orig.start; });
          changed = true; setGuide(snapOn && targets.includes(en) ? en : null);
        }
      }
    };
    const up = () => {
      window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up);
      setGuide(null);
      if (!changed) abandon();
    };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
  };

  const onDrop = async (e: DragEvent, track: Track) => {
    e.preventDefault(); setDragOver(null);
    const t = timeAt(e.clientX);
    const mid = e.dataTransfer.getData(MEDIA_MIME);
    if (mid) { placeMedia(mid, t, track.id); return; }
    const s = e.dataTransfer.getData(SOUND_MIME);
    if (s) {
      const sound = JSON.parse(s) as Sound;
      toast(`Downloading ${sound.title}…`);
      try {
        const m = await fetchRemote(sound.url, sound.title, sound.credit);
        addMedia(m);
        placeMedia(m.id, t, track.kind === 'audio' ? track.id : undefined);
        toast(`Added ${sound.title}`);
      } catch (err) { toast(`Could not download: ${(err as Error).message}`); }
    }
  };

  const ticks = useMemo(() => {
    const steps = [0.1, 0.25, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300];
    const major = steps.find((s) => s * zoom >= 70) ?? 600;
    const out: number[] = [];
    for (let t = 0; t * zoom <= width; t += major) out.push(Math.round(t * 1000) / 1000);
    return { major, out };
  }, [zoom, width]);

  const moving = guide !== null;

  return (
    <div className="flex h-full min-h-0 flex-col border-t border-line bg-panel">
      <div className="flex h-10 shrink-0 items-center gap-0.5 border-b border-line px-2">
        <IconBtn title="Split at playhead (S)" onClick={splitAtPlayhead}><Scissors size={15} /></IconBtn>
        <IconBtn title="Delete (Del)" disabled={!sel.length} onClick={() => deleteSelected(false)}><Trash2 size={15} /></IconBtn>
        <IconBtn title="Ripple delete (Shift+Del)" disabled={!sel.length} onClick={() => deleteSelected(true)}><ArrowLeftToLine size={15} /></IconBtn>
        <div className="mx-1.5 h-4 w-px bg-line-2" />
        <IconBtn title="Add title at playhead (T)" onClick={addTitle}><Type size={15} /></IconBtn>
        <IconBtn title="Snapping" active={snapOn} onClick={() => setSnapOn(!snapOn)}><Magnet size={15} /></IconBtn>
        <div className="mx-1.5 h-4 w-px bg-line-2" />
        <button className="press rounded-md px-2 py-1 text-[12px] text-dim hover:bg-panel-2 hover:text-fg" onClick={() => addTrack('video')}><Plus size={12} className="mr-1 inline" />Video</button>
        <button className="press rounded-md px-2 py-1 text-[12px] text-dim hover:bg-panel-2 hover:text-fg" onClick={() => addTrack('text')}><Plus size={12} className="mr-1 inline" />Titles</button>
        <button className="press rounded-md px-2 py-1 text-[12px] text-dim hover:bg-panel-2 hover:text-fg" onClick={() => addTrack('audio')}><Plus size={12} className="mr-1 inline" />Audio</button>
        <div className="ml-auto flex items-center gap-2 text-faint">
          <span className="tabular-nums text-[12px] text-dim">{fmt(time, project.fps)} / {fmt(dur, project.fps)}</span>
          <ZoomIn size={14} />
          <input aria-label="Timeline zoom" className="w-28" type="range" min={0} max={1} step={0.001}
            value={Math.log(zoom / 4) / Math.log(150)}
            onChange={(e) => { const z = 4 * Math.pow(150, Number(e.target.value)); zoomTarget.current = z; useVideo.setState({ zoom: z }); }} />
        </div>
      </div>

      <div ref={scroller} className="relative min-h-0 flex-1 overflow-auto">
        <div className="relative" style={{ width: width + HEAD }}>
          {/* ruler */}
          <div className="sticky top-0 z-20 flex h-[26px] border-b border-line bg-panel" style={{ height: RULER }}>
            <div className="sticky left-0 z-10 shrink-0 border-r border-line bg-panel" style={{ width: HEAD }} />
            <div className="relative flex-1 cursor-ew-resize" onPointerDown={scrub}>
              {ticks.out.map((t) => (
                <div key={t} className="absolute top-0 h-full border-l border-line-2 pl-1 text-[10.5px] leading-[24px] text-faint tabular-nums" style={{ left: t * zoom }}>
                  {ticks.major < 1 ? t.toFixed(2) + 's' : fmt(t, project.fps).slice(0, 5)}
                </div>
              ))}
            </div>
          </div>

          {project.tracks.map((tr) => (
            <div key={tr.id} className="flex border-b border-line" style={{ height: rowH(tr) }}>
              <div className="group sticky left-0 z-10 flex shrink-0 items-center gap-1 border-r border-line bg-panel pl-3 pr-1" style={{ width: HEAD }}>
                <span className="min-w-0 flex-1 truncate text-[12px] text-dim">{tr.name}</span>
                {tr.kind === 'audio'
                  ? <button title={tr.muted ? 'Unmute' : 'Mute'} className="grid h-6 w-6 place-items-center rounded text-faint hover:text-fg" onClick={() => edit((d) => { const t = d.tracks.find((x) => x.id === tr.id)!; t.muted = !t.muted; })}>{tr.muted ? <VolumeX size={13} /> : <Volume2 size={13} />}</button>
                  : <button title={tr.hidden ? 'Show' : 'Hide'} className="grid h-6 w-6 place-items-center rounded text-faint hover:text-fg" onClick={() => edit((d) => { const t = d.tracks.find((x) => x.id === tr.id)!; t.hidden = !t.hidden; })}>{tr.hidden ? <EyeOff size={13} /> : <Eye size={13} />}</button>}
                {tr.kind === 'video' && (
                  <button title={tr.muted ? 'Unmute clip audio' : 'Mute clip audio'} className="grid h-6 w-6 place-items-center rounded text-faint hover:text-fg" onClick={() => edit((d) => { const t = d.tracks.find((x) => x.id === tr.id)!; t.muted = !t.muted; })}>{tr.muted ? <VolumeX size={13} /> : <Volume2 size={13} />}</button>
                )}
                <button title="Remove track" className="grid h-6 w-6 place-items-center rounded text-faint opacity-0 hover:text-fg group-hover:opacity-100" onClick={() => removeTrack(tr.id)}><X size={13} /></button>
              </div>
              <div
                data-track={tr.id}
                className={`relative flex-1 transition-colors ${dragOver === tr.id ? 'bg-accent-soft' : ''} ${tr.hidden ? 'opacity-40' : ''}`}
                onPointerDown={(e) => { if (e.target === e.currentTarget) { select([]); scrub(e); } }}
                onDragOver={(e) => { if (e.dataTransfer.types.includes(MEDIA_MIME) || e.dataTransfer.types.includes(SOUND_MIME)) { e.preventDefault(); setDragOver(tr.id); } }}
                onDragLeave={() => setDragOver(null)}
                onDrop={(e) => onDrop(e, tr)}
              >
                {project.clips.filter((c) => c.track === tr.id).map((c) => {
                  const m = project.media.find((x) => x.id === c.mediaId);
                  const r = rt(c.mediaId);
                  const on = sel.includes(c.id);
                  const w = c.dur * zoom;
                  const tone = c.kind === 'audio' ? 'bg-[#13201a]' : c.kind === 'text' ? 'bg-[#1f1a28]' : c.kind === 'image' ? 'bg-[#1a1f2a]' : 'bg-[#1b1b1b]';
                  return (
                    <div
                      key={c.id}
                      className={`absolute top-1 bottom-1 overflow-hidden rounded-md ${tone} ${on ? 'z-[2] shadow-[inset_0_0_0_1.5px_#f2f2f2]' : 'shadow-[inset_0_0_0_1px_var(--color-line-2)]'} ${moving ? '' : 'transition-[box-shadow]'}`}
                      style={{ left: c.start * zoom, width: Math.max(2, w) }}
                      onPointerDown={(e) => startDrag(e, c, 'move')}
                    >
                      {c.kind === 'video' && r?.thumb && (
                        <div className="pointer-events-none absolute inset-0 opacity-45" style={{ backgroundImage: `url(${r.thumb})`, backgroundSize: 'auto 100%', backgroundRepeat: 'repeat-x' }} />
                      )}
                      {c.kind === 'image' && r?.thumb && (
                        <div className="pointer-events-none absolute inset-0 opacity-45" style={{ backgroundImage: `url(${r.thumb})`, backgroundSize: 'auto 100%', backgroundRepeat: 'repeat-x' }} />
                      )}
                      {c.kind === 'audio' && m && r?.peaks && <Wave clip={c} media={m} width={w} />}
                      {c.transition && (
                        <div className="pointer-events-none absolute inset-y-0 left-0 bg-gradient-to-r from-white/25 to-transparent" style={{ width: c.transition.dur * zoom }} />
                      )}
                      <div className="pointer-events-none relative truncate px-2 pt-1 text-[11px] font-medium text-fg/90 [text-shadow:0_1px_2px_#000]">
                        {c.kind === 'text' ? c.text?.content.split('\n')[0] || 'Title' : m?.name ?? 'Missing media'}
                        {c.speed !== 1 && <span className="ml-1.5 text-faint">{c.speed}×</span>}
                        {!r && c.kind !== 'text' && <span className="ml-1.5 text-[#e5a0a0]">missing</span>}
                      </div>
                      <KeyMarks clip={c} zoom={zoom} />
                      <div className="absolute inset-y-0 left-0 w-1.5 cursor-ew-resize hover:bg-white/40" onPointerDown={(e) => startDrag(e, c, 'l')} />
                      <div className="absolute inset-y-0 right-0 w-1.5 cursor-ew-resize hover:bg-white/40" onPointerDown={(e) => startDrag(e, c, 'r')} />
                    </div>
                  );
                })}
              </div>
            </div>
          ))}

          {/* snap guide and playhead */}
          {guide !== null && <div className="pointer-events-none absolute top-0 bottom-0 z-30 w-px bg-[#7cc4ff]" style={{ left: HEAD + guide * zoom }} />}
          <div className="pointer-events-none absolute top-0 bottom-0 z-30 w-px bg-fg" style={{ left: HEAD + time * zoom }}>
            <div className="absolute -left-[5px] top-0 h-3 w-[11px] rounded-b-sm bg-fg" />
          </div>
        </div>
      </div>
    </div>
  );
}
