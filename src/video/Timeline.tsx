import { useEffect, useMemo, useRef, useState, type DragEvent, type MouseEvent as RME, type PointerEvent as RPE } from 'react';
import {
  Scissors, Trash2, Magnet, Eye, EyeOff, Volume2, VolumeX, Lock, LockOpen, Plus, Minus, Undo2, Redo2, Copy,
  ArrowLeftToLine, AlignHorizontalJustifyStart, AlignHorizontalJustifyEnd, Film, Music, Type, Maximize2, Gauge, Unlink, Layers, Sparkles, SlidersHorizontal,
} from 'lucide-react';
import type { Clip, Media, Track, Prop, TransitionType } from './types';
import { useVideo, begin, live, abandon, select, setTime, toast, undo, redo, settle, addMedia } from './store';
import { clipEnd, snap, snapTargets, isFree, trackAccepts, hasSourceLimit, projectDuration, clamp, mainTrackId } from './model';
import { rt, PEAK_RATE, fetchRemote, stripFrame } from './media';
import {
  splitAtPlayhead, deleteSelected, duplicateSelected, trimToPlayhead, addTrack, removeTrack, placeMedia, toggleTrack,
  setClipSpeed, detachAudio, addText, applyTransitionTo, applyFilterTo, applyEffectTo,
} from './actions';
import { MEDIA_MIME, SOUND_MIME, type Sound } from './sounds';
import { TEXT_MIME, TRANSITIONS, FILTERS, EFFECTS } from './presets';
import { useMenu, type MenuItem } from '../components/Menu';
import { fmt, reducedMotion, FX_MIME, type FxDrag } from './parts';

const HEAD = 190;
const RULER = 28;
const rowH = (t: Track, main: boolean) => (t.kind === 'video' ? (main ? 72 : 60) : t.kind === 'audio' ? 52 : 34);
const MIN_DUR = 1 / 30;
const ZMIN = 4, ZMAX = 600;
const SPEEDS = [0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4];

const zoomToSlider = (z: number) => Math.log(z / ZMIN) / Math.log(ZMAX / ZMIN);
const sliderToZoom = (v: number) => ZMIN * Math.pow(ZMAX / ZMIN, v);

function Wave({ clip, width, height, color }: { clip: Clip; width: number; height: number; color: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const rev = useVideo((s) => s.mediaRev);
  useEffect(() => {
    const cv = ref.current, peaks = rt(clip.mediaId)?.peaks;
    if (!cv || !peaks) return;
    const w = Math.max(1, Math.min(4096, Math.round(width))), h = height;
    cv.width = w; cv.height = h;
    const x = cv.getContext('2d')!;
    x.clearRect(0, 0, w, h);
    x.fillStyle = color;
    const span = clip.dur * clip.speed;
    for (let i = 0; i < w; i++) {
      const s = clip.in + (i / w) * span, e = clip.in + ((i + 1) / w) * span;
      let m = 0;
      for (let j = Math.floor(s * PEAK_RATE); j <= Math.floor(e * PEAK_RATE) && j < peaks.length; j++) m = Math.max(m, peaks[j]);
      const ph = Math.max(1, Math.min(1, m * Math.max(0.15, clip.volume)) * h);
      x.fillRect(i, h - ph, 1, ph);
    }
  }, [clip.in, clip.dur, clip.speed, clip.volume, clip.mediaId, width, height, color, rev]);
  return <canvas ref={ref} className="pointer-events-none absolute inset-x-0 bottom-0 w-full" style={{ height }} />;
}

/** Thumbnails along a video or image clip, each taken from the source time under it. */
function Filmstrip({ clip, media, width, height, zoom }: { clip: Clip; media?: Media; width: number; height: number; zoom: number }) {
  useVideo((s) => s.mediaRev);
  const r = rt(clip.mediaId);
  if (!r?.thumb) return null;
  const aspect = media && media.width && media.height ? media.width / media.height : 16 / 9;
  const tw = Math.max(24, height * aspect);
  const n = Math.min(200, Math.ceil(width / tw));
  return (
    <div className="pointer-events-none absolute inset-x-0 top-0 flex overflow-hidden" style={{ height }}>
      {Array.from({ length: n }, (_, i) => {
        const url = clip.kind === 'image' ? r.thumb : stripFrame(r, clip.in + ((i + 0.5) * tw / zoom) * clip.speed);
        return <div key={i} className="h-full shrink-0 border-r border-black/40 bg-cover bg-center" style={{ width: tw, backgroundImage: `url(${url})` }} />;
      })}
    </div>
  );
}

function KeyMarks({ clip, zoom }: { clip: Clip; zoom: number }) {
  const ts = new Set<number>();
  for (const p of Object.keys(clip.keys) as Prop[]) for (const k of clip.keys[p] ?? []) ts.add(Math.round(k.t * 1000) / 1000);
  return <>{[...ts].map((t) => (
    <span key={t} className="pointer-events-none absolute bottom-1 z-[1] h-[7px] w-[7px] -translate-x-[3.5px] rotate-45 bg-fg shadow-[0_0_0_1px_#000]" style={{ left: t * zoom }} />
  ))}</>;
}

function Tool({ title, onClick, disabled, active, children }: { title: string; onClick: () => void; disabled?: boolean; active?: boolean; children: React.ReactNode }) {
  return (
    <button title={title} aria-label={title} onClick={onClick} disabled={disabled} aria-pressed={active}
      className={`grid h-7 w-7 place-items-center rounded-md transition-colors disabled:pointer-events-none disabled:opacity-30 ${active ? 'bg-panel-3 text-fg' : 'text-dim hover:bg-panel-2 hover:text-fg'}`}>
      {children}
    </button>
  );
}

export default function Timeline() {
  const project = useVideo((s) => s.project);
  const sel = useVideo((s) => s.sel);
  const time = useVideo((s) => s.time);
  const zoom = useVideo((s) => s.zoom);
  const snapOn = useVideo((s) => s.snap);
  const magnet = useVideo((s) => s.magnet);
  const canUndo = useVideo((s) => s.past.length > 0);
  const canRedo = useVideo((s) => s.future.length > 0);
  const [guide, setGuide] = useState<number | null>(null);
  const [drop, setDrop] = useState<{ track: string; t: number } | null>(null);
  const [dragging, setDragging] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const zoomTarget = useRef(zoom);
  const menu = useMenu((s) => s.open);

  const dur = projectDuration(project);
  const width = Math.max(dur + 30, 60) * zoom;
  const main = mainTrackId(project);

  const zoomTo = (z: number, anchorClientX?: number) => {
    const el = scroller.current!;
    const px = anchorClientX === undefined ? (useVideo.getState().time * useVideo.getState().zoom - el.scrollLeft) : anchorClientX - el.getBoundingClientRect().left - HEAD;
    const anchorT = (el.scrollLeft + px) / useVideo.getState().zoom;
    const nz = clamp(z, ZMIN, ZMAX);
    zoomTarget.current = nz;
    useVideo.setState({ zoom: nz });
    requestAnimationFrame(() => { el.scrollLeft = anchorT * nz - px; });
  };
  const fit = () => { const el = scroller.current!; zoomTo(dur > 0 ? (el.clientWidth - HEAD - 48) / dur : 80); el.scrollLeft = 0; };

  // keyboard zoom from the workspace
  useEffect(() => {
    const on = (e: Event) => { const d = (e as CustomEvent<number | 'fit'>).detail; if (d === 'fit') fit(); else zoomTo(useVideo.getState().zoom * d); };
    addEventListener('westedit-video-zoom', on);
    return () => removeEventListener('westedit-video-zoom', on);
  });

  // ctrl/cmd + wheel zooms around the cursor, eased toward the target
  useEffect(() => {
    const el = scroller.current!;
    let raf = 0;
    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return; // plain wheel scrolls; shift+wheel scrolls sideways
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const px = e.clientX - rect.left - HEAD;
      const anchorT = (el.scrollLeft + px) / useVideo.getState().zoom;
      zoomTarget.current = clamp(zoomTarget.current * Math.exp(-e.deltaY * 0.0025), ZMIN, ZMAX);
      const stepZ = () => {
        const z = useVideo.getState().zoom;
        const nz = reducedMotion() ? zoomTarget.current : z + (zoomTarget.current - z) * 0.35;
        const done = Math.abs(nz - zoomTarget.current) < 0.05;
        useVideo.setState({ zoom: done ? zoomTarget.current : nz });
        el.scrollLeft = anchorT * (done ? zoomTarget.current : nz) - px;
        if (!done) raf = requestAnimationFrame(stepZ);
      };
      cancelAnimationFrame(raf); raf = requestAnimationFrame(stepZ);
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
    const targets = snapTargets(useVideo.getState().project, new Set(), -1);
    const at = (x: number) => { const t = timeAt(x); return snapOn ? snap(t, targets, 6 / zoom) : t; };
    setTime(at(e.clientX));
    useVideo.setState({ playing: false });
    const mv = (ev: PointerEvent) => setTime(at(ev.clientX));
    const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); };
    addEventListener('pointermove', mv); addEventListener('pointerup', up);
  };

  const isLocked = (trackId: string) => !!project.tracks.find((t) => t.id === trackId)?.locked;

  const startDrag = (e: RPE, clip: Clip, mode: 'move' | 'l' | 'r') => {
    if (e.button !== 0) return;
    e.stopPropagation();
    if (e.shiftKey || e.ctrlKey || e.metaKey) { select(sel.includes(clip.id) ? sel.filter((x) => x !== clip.id) : [...sel, clip.id]); return; }
    if (!sel.includes(clip.id) || sel.length > 1) select([clip.id]);
    if (isLocked(clip.track)) return;
    const p0 = useVideo.getState().project;
    const mainId = mainTrackId(p0);
    const orig = structuredClone(clip);
    const media = p0.media.find((m) => m.id === clip.mediaId);
    const targets = snapTargets(p0, new Set([clip.id]), useVideo.getState().time);
    const tol = 8 / zoom;
    const x0 = e.clientX;
    const ign = new Set([clip.id]);
    let changed = false;
    begin();
    setDragging(true);
    const sn = (v: number) => {
      if (!snapOn) return { v, hit: null as number | null };
      const s = snap(v, targets, tol);
      return { v: s, hit: s !== v || targets.includes(v) ? s : null };
    };
    const mv = (ev: PointerEvent) => {
      const dt = (ev.clientX - x0) / zoom;
      if (!changed && Math.abs(ev.clientX - x0) < 3) return;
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
        if (tr && !tr.locked && trackAccepts(tr, orig.kind)) track = tr.id;
        // the magnetic main track reorders instead of refusing overlaps
        if ((useVideo.getState().magnet && track === mainId) || isFree(p, track, start, orig.dur, ign)) {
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
        const ride = useVideo.getState().magnet && orig.track === mainId;
        if (ride || isFree(p, orig.track, orig.start, en - orig.start, ign)) {
          live((d) => {
            const c = d.clips.find((x) => x.id === clip.id)!;
            const delta = en - orig.start - c.dur;
            c.dur = en - orig.start;
            // on the magnetic main track, later clips ride along with the trimmed end
            if (ride) for (const o of d.clips) if (o.track === c.track && o.id !== c.id && o.start > orig.start) o.start += delta;
          });
          changed = true; setGuide(snapOn && targets.includes(en) ? en : null);
        }
      }
    };
    const up = () => {
      removeEventListener('pointermove', mv); removeEventListener('pointerup', up);
      setGuide(null); setDragging(false);
      if (!changed) abandon(); else settle();
    };
    addEventListener('pointermove', mv); addEventListener('pointerup', up);
  };

  const accepts = (e: DragEvent) => [MEDIA_MIME, SOUND_MIME, TEXT_MIME].some((m) => e.dataTransfer.types.includes(m));

  const onDrop = async (e: DragEvent, track: Track) => {
    e.preventDefault(); setDrop(null);
    const t = timeAt(e.clientX);
    const mid = e.dataTransfer.getData(MEDIA_MIME);
    if (mid) { placeMedia(mid, t, track.id); return; }
    const tp = e.dataTransfer.getData(TEXT_MIME);
    if (tp) { addText(tp, t, track.kind === 'text' ? track.id : undefined); return; }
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

  /** Transitions, filters and effects dropped straight onto a clip. */
  const onClipDrop = (e: DragEvent, c: Clip) => {
    const raw = e.dataTransfer.getData(FX_MIME);
    if (!raw) return;
    e.preventDefault(); e.stopPropagation(); setDrop(null);
    if (isLocked(c.track)) return toast('That track is locked');
    const fx = JSON.parse(raw) as FxDrag;
    select([c.id]);
    if (fx.kind === 'transition') applyTransitionTo([c.id], fx.id as TransitionType);
    else if (fx.kind === 'filter') applyFilterTo([c.id], fx.id);
    else applyEffectTo([c.id], fx.id);
  };

  const clipMenu = (e: RME, c: Clip) => {
    e.preventDefault(); e.stopPropagation();
    if (!sel.includes(c.id)) select([c.id]);
    const lockedTrack = isLocked(c.track);
    const inside = time > c.start && time < clipEnd(c);
    const visual = c.kind === 'video' || c.kind === 'image';
    const items: MenuItem[] = [
      { label: 'Split at playhead', icon: <Scissors />, keys: 'Ctrl+B', disabled: lockedTrack || !inside, run: splitAtPlayhead },
      { label: 'Trim start to playhead', icon: <AlignHorizontalJustifyStart />, keys: 'Q', disabled: lockedTrack || !inside, run: () => trimToPlayhead('start') },
      { label: 'Trim end to playhead', icon: <AlignHorizontalJustifyEnd />, keys: 'W', disabled: lockedTrack || !inside, run: () => trimToPlayhead('end') },
      { label: 'Duplicate', icon: <Copy />, keys: 'Ctrl+D', disabled: lockedTrack, run: duplicateSelected },
      { sep: true },
    ];
    if (c.kind === 'video' || c.kind === 'audio') items.push({ label: 'Speed', icon: <Gauge />, disabled: lockedTrack, items: SPEEDS.map((s) => ({ label: `${s}×`, checked: Math.abs(c.speed - s) < 1e-3, run: () => setClipSpeed(c.id, s) })) });
    if (c.kind === 'video') items.push({ label: 'Detach audio', icon: <Unlink />, disabled: lockedTrack || c.volume <= 0 || !rt(c.mediaId)?.audio, run: () => detachAudio(c.id) });
    if (c.kind !== 'audio') items.push({ label: 'Transition in', icon: <Layers />, disabled: lockedTrack, items: [
      { label: 'None', checked: !c.transition, run: () => applyTransitionTo([c.id], 'none') },
      ...TRANSITIONS.map((t) => ({ label: t.label, checked: c.transition?.type === t.type, run: () => applyTransitionTo([c.id], t.type) })),
    ] });
    if (visual) {
      items.push({ label: 'Filter', icon: <SlidersHorizontal />, disabled: lockedTrack, items: FILTERS.map((f) => ({ label: f.label, checked: (c.filter ?? 'None') === f.label, run: () => applyFilterTo([c.id], f.id) })) });
      items.push({ label: 'Effect', icon: <Sparkles />, disabled: lockedTrack, items: EFFECTS.map((f) => ({ label: f.label, run: () => applyEffectTo([c.id], f.id) })) });
    }
    items.push({ sep: true },
      { label: 'Delete', icon: <Trash2 />, keys: 'Delete', danger: true, disabled: lockedTrack, run: () => deleteSelected(false) },
      { label: 'Ripple delete', icon: <ArrowLeftToLine />, keys: 'Shift+Delete', danger: true, disabled: lockedTrack, run: () => deleteSelected(true) });
    menu(e.clientX, e.clientY, items);
  };

  const trackMenu = (e: RME, tr: Track) => {
    e.preventDefault();
    const t = timeAt(e.clientX);
    menu(e.clientX, e.clientY, [
      ...(tr.kind === 'text' ? [{ label: 'Add text here', icon: <Type />, run: () => addText('title', t, tr.id) }] : []),
      { label: tr.locked ? 'Unlock track' : 'Lock track', icon: tr.locked ? <LockOpen /> : <Lock />, run: () => toggleTrack(tr.id, 'locked') },
      ...(tr.kind !== 'audio' ? [{ label: tr.hidden ? 'Show track' : 'Hide track', icon: tr.hidden ? <Eye /> : <EyeOff />, run: () => toggleTrack(tr.id, 'hidden') }] : []),
      ...(tr.kind !== 'text' ? [{ label: tr.muted ? 'Unmute track' : 'Mute track', icon: tr.muted ? <Volume2 /> : <VolumeX />, run: () => toggleTrack(tr.id, 'muted') }] : []),
      { sep: true },
      { label: 'Add video track', icon: <Film />, run: () => addTrack('video') },
      { label: 'Add text track', icon: <Type />, run: () => addTrack('text') },
      { label: 'Add audio track', icon: <Music />, run: () => addTrack('audio') },
      { sep: true },
      { label: 'Remove track', icon: <Trash2 />, danger: true, disabled: tr.id === main, run: () => removeTrack(tr.id) },
    ]);
  };

  const ticks = useMemo(() => {
    const steps = [1 / 30, 0.1, 0.25, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300];
    const major = steps.find((s) => s * zoom >= 80) ?? 600;
    const minorN = major >= 1 && major * zoom >= 160 ? 10 : 5;
    const out: number[] = [], minor: number[] = [];
    for (let i = 0; i * major * zoom <= width; i++) {
      const t = i * major;
      out.push(Math.round(t * 1000) / 1000);
      for (let k = 1; k < minorN; k++) minor.push(t + (k * major) / minorN);
    }
    return { major, out, minor };
  }, [zoom, width]);

  const label = (t: number) => {
    if (ticks.major < 1) return `${Math.floor(t)}:${String(Math.round((t % 1) * project.fps)).padStart(2, '0')}f`;
    const m = Math.floor(t / 60), s = Math.round(t % 60);
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const selClips = sel.map((id) => project.clips.find((c) => c.id === id)).filter(Boolean) as Clip[];
  const canEdit = selClips.some((c) => !isLocked(c.track));

  return (
    <div className="flex h-full min-h-0 flex-col border-t border-line bg-panel">
      {/* toolbar */}
      <div className="flex h-9 shrink-0 items-center gap-0.5 border-b border-line px-2">
        <Tool title="Undo (Ctrl+Z)" onClick={undo} disabled={!canUndo}><Undo2 size={14} /></Tool>
        <Tool title="Redo (Ctrl+Shift+Z)" onClick={redo} disabled={!canRedo}><Redo2 size={14} /></Tool>
        <div className="mx-1.5 h-4 w-px bg-line-2" />
        <Tool title="Split at playhead (Ctrl+B)" onClick={splitAtPlayhead}><Scissors size={14} /></Tool>
        <Tool title="Trim start to playhead (Q)" onClick={() => trimToPlayhead('start')} disabled={!canEdit}><AlignHorizontalJustifyStart size={14} /></Tool>
        <Tool title="Trim end to playhead (W)" onClick={() => trimToPlayhead('end')} disabled={!canEdit}><AlignHorizontalJustifyEnd size={14} /></Tool>
        <Tool title="Duplicate (Ctrl+D)" onClick={duplicateSelected} disabled={!canEdit}><Copy size={14} /></Tool>
        <Tool title="Delete (Del)" onClick={() => deleteSelected(false)} disabled={!canEdit}><Trash2 size={14} /></Tool>
        <Tool title="Ripple delete (Shift+Del)" onClick={() => deleteSelected(true)} disabled={!canEdit}><ArrowLeftToLine size={14} /></Tool>
        {selClips.length === 1 && selClips[0].kind === 'video' && (
          <Tool title="Detach audio" onClick={() => detachAudio(selClips[0].id)} disabled={!canEdit || selClips[0].volume <= 0}><Unlink size={14} /></Tool>
        )}
        <div className="ml-auto flex items-center gap-0.5">
          <Tool title={magnet ? 'Main track magnet on: the main track closes gaps' : 'Main track magnet off'} active={magnet}
            onClick={() => { const on = !magnet; useVideo.setState({ magnet: on }); if (on) settle(); }}><Magnet size={14} /></Tool>
          <Tool title={snapOn ? 'Snapping on' : 'Snapping off'} active={snapOn} onClick={() => useVideo.setState({ snap: !snapOn })}>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M12 3v18" /><path d="M4 8h5M4 16h5M15 8h5M15 16h5" /></svg>
          </Tool>
          <div className="mx-1.5 h-4 w-px bg-line-2" />
          <Tool title="Zoom out (-)" onClick={() => zoomTo(zoom / 1.5)}><Minus size={14} /></Tool>
          <input aria-label="Timeline zoom" className="mx-1 w-28" type="range" min={0} max={1} step={0.001} value={zoomToSlider(zoom)}
            onChange={(e) => zoomTo(sliderToZoom(Number(e.target.value)))} />
          <Tool title="Zoom in (+)" onClick={() => zoomTo(zoom * 1.5)}><Plus size={14} /></Tool>
          <Tool title="Zoom to fit (Shift+Z)" onClick={fit} disabled={dur <= 0}><Maximize2 size={13} /></Tool>
        </div>
      </div>

      <div ref={scroller} className="relative min-h-0 flex-1 overflow-auto">
        <div className="relative" style={{ width: width + HEAD, minHeight: '100%' }}>
          {/* ruler */}
          <div className="sticky top-0 z-20 flex border-b border-line bg-panel" style={{ height: RULER }}>
            <div className="sticky left-0 z-10 flex shrink-0 items-center gap-1 border-r border-line bg-panel px-2" style={{ width: HEAD }}>
              <button title="Add track" className="flex h-6 items-center gap-1 rounded px-1.5 text-[11px] text-faint hover:bg-panel-2 hover:text-fg"
                onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); menu(r.left, r.bottom + 4, [
                  { label: 'Video track', icon: <Film />, run: () => addTrack('video') },
                  { label: 'Text track', icon: <Type />, run: () => addTrack('text') },
                  { label: 'Audio track', icon: <Music />, run: () => addTrack('audio') },
                ]); }}><Plus size={12} />Track</button>
              <span className="ml-auto font-mono text-[11px] tabular-nums text-dim">{fmt(time, project.fps)}</span>
            </div>
            <div className="relative flex-1 cursor-text" onPointerDown={scrub}>
              {ticks.minor.map((t, i) => <div key={i} className="pointer-events-none absolute bottom-0 h-1.5 w-px bg-line-2" style={{ left: t * zoom }} />)}
              {ticks.out.map((t) => (
                <div key={t} className="pointer-events-none absolute bottom-0 h-full border-l border-line-2 pl-1 text-[10px] leading-[16px] text-faint tabular-nums" style={{ left: t * zoom }}>
                  {label(t)}
                </div>
              ))}
            </div>
          </div>

          {project.tracks.map((tr) => {
            const isMain = tr.id === main;
            const h = rowH(tr, isMain);
            const KindIcon = tr.kind === 'video' ? Film : tr.kind === 'audio' ? Music : Type;
            return (
              <div key={tr.id} className={`flex border-b border-line ${isMain ? 'bg-white/[.015]' : ''}`} style={{ height: h }}>
                <div className="group sticky left-0 z-10 flex shrink-0 items-center gap-0.5 border-r border-line bg-panel pl-2.5 pr-1" style={{ width: HEAD }}
                  onContextMenu={(e) => trackMenu(e, tr)}>
                  <KindIcon size={12} className="shrink-0 text-faint" />
                  <span className="ml-1 min-w-0 flex-1 truncate text-[11.5px] text-dim">{tr.name}</span>
                  {isMain && <Magnet size={11} className="mr-0.5 shrink-0 text-faint" aria-label="Main track" />}
                  <HeadBtn title={tr.locked ? 'Unlock track' : 'Lock track'} on={!!tr.locked} onClick={() => toggleTrack(tr.id, 'locked')}>{tr.locked ? <Lock size={12} /> : <LockOpen size={12} />}</HeadBtn>
                  {tr.kind !== 'audio' && <HeadBtn title={tr.hidden ? 'Show track' : 'Hide track'} on={tr.hidden} onClick={() => toggleTrack(tr.id, 'hidden')}>{tr.hidden ? <EyeOff size={12} /> : <Eye size={12} />}</HeadBtn>}
                  {tr.kind !== 'text' && <HeadBtn title={tr.muted ? 'Unmute track' : 'Mute track'} on={tr.muted} onClick={() => toggleTrack(tr.id, 'muted')}>{tr.muted ? <VolumeX size={12} /> : <Volume2 size={12} />}</HeadBtn>}
                </div>
                <div
                  data-track={tr.id}
                  className={`relative flex-1 ${tr.hidden ? 'opacity-40' : ''} ${tr.locked ? 'bg-[repeating-linear-gradient(135deg,transparent_0_6px,rgba(255,255,255,.025)_6px_12px)]' : ''}`}
                  onPointerDown={(e) => { if (e.target === e.currentTarget) { select([]); scrub(e); } }}
                  onContextMenu={(e) => { if (e.target === e.currentTarget) trackMenu(e, tr); }}
                  onDragOver={(e) => {
                    if (e.dataTransfer.types.includes(FX_MIME)) return;
                    if (accepts(e) && !tr.locked) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; setDrop({ track: tr.id, t: timeAt(e.clientX) }); }
                  }}
                  onDragLeave={(e) => { if (e.currentTarget === e.target) setDrop(null); }}
                  onDrop={(e) => onDrop(e, tr)}
                >
                  {drop?.track === tr.id && <div className="pointer-events-none absolute inset-0 bg-white/[.04] shadow-[inset_0_0_0_1px_rgba(255,255,255,.15)]" />}
                  {project.clips.filter((c) => c.track === tr.id).map((c) => {
                    const m = project.media.find((x) => x.id === c.mediaId);
                    const r = rt(c.mediaId);
                    const on = sel.includes(c.id);
                    const w = Math.max(2, c.dur * zoom);
                    const inner = h - 6;
                    const tone = c.kind === 'audio' ? 'bg-[#0f2a22]' : c.kind === 'text' ? 'bg-[#3a2a12]' : c.kind === 'image' ? 'bg-[#16212e]' : 'bg-[#151c24]';
                    const showVideoWave = c.kind === 'video' && r?.peaks && c.volume > 0 && inner > 40;
                    const stripH = c.kind === 'video' || c.kind === 'image' ? (showVideoWave ? inner - 14 : inner) : 0;
                    return (
                      <div
                        key={c.id}
                        className={`group/clip absolute top-[3px] overflow-hidden rounded-[5px] ${tone} ${on ? 'z-[2] shadow-[inset_0_0_0_2px_#f2f2f2]' : 'shadow-[inset_0_0_0_1px_rgba(255,255,255,.1)]'} ${tr.locked ? 'cursor-not-allowed' : 'cursor-grab active:cursor-grabbing'}`}
                        style={{ left: c.start * zoom, width: w, height: inner }}
                        onPointerDown={(e) => startDrag(e, c, 'move')}
                        onContextMenu={(e) => clipMenu(e, c)}
                        onDragOver={(e) => { if (e.dataTransfer.types.includes(FX_MIME) && c.kind !== 'audio') { e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = 'copy'; } }}
                        onDrop={(e) => onClipDrop(e, c)}
                        title={c.kind === 'text' ? c.text?.content : m?.name}
                      >
                        {(c.kind === 'video' || c.kind === 'image') && <Filmstrip clip={c} media={m} width={w} height={stripH} zoom={zoom} />}
                        {showVideoWave && <div className="absolute inset-x-0 bottom-0 h-[14px] bg-[#0f2a22]"><Wave clip={c} width={w} height={14} color="rgba(94,214,160,.7)" /></div>}
                        {c.kind === 'audio' && <Wave clip={c} width={w} height={inner - 16} color="rgba(94,214,160,.75)" />}
                        {c.transition && (
                          <div className="pointer-events-none absolute inset-y-0 left-0 z-[1] border-r border-white/40 bg-gradient-to-r from-white/30 to-white/5" style={{ width: Math.max(4, c.transition.dur * zoom) }} />
                        )}
                        <div className="pointer-events-none relative z-[1] flex items-center gap-1 truncate px-1.5 pt-[3px] text-[10.5px] font-medium leading-none text-fg [text-shadow:0_1px_2px_#000]">
                          {c.kind === 'text' && <Type size={10} className="shrink-0 opacity-80" />}
                          <span className="truncate">{c.kind === 'text' ? c.text?.content.split('\n')[0] || 'Text' : m?.name ?? 'Missing media'}</span>
                          {w > 70 && c.kind !== 'text' && <span className="shrink-0 font-normal text-fg/60 tabular-nums">{fmt(c.dur, project.fps).slice(0, 5)}</span>}
                          {c.speed !== 1 && <span className="shrink-0 rounded bg-black/60 px-1 py-px text-[9.5px]">{c.speed}×</span>}
                          {c.filter && <span className="shrink-0 rounded bg-black/60 px-1 py-px text-[9.5px]">{c.filter}</span>}
                          {c.kind === 'video' && c.volume <= 0 && <VolumeX size={10} className="shrink-0" />}
                          {!r && c.kind !== 'text' && <span className="shrink-0 text-[#e5a0a0]">missing</span>}
                        </div>
                        <KeyMarks clip={c} zoom={zoom} />
                        {!tr.locked && <>
                          <div className="absolute inset-y-0 left-0 z-[2] w-2 cursor-ew-resize rounded-l-[5px] bg-white/0 hover:bg-white/50 group-hover/clip:bg-white/20" onPointerDown={(e) => startDrag(e, c, 'l')} />
                          <div className="absolute inset-y-0 right-0 z-[2] w-2 cursor-ew-resize rounded-r-[5px] bg-white/0 hover:bg-white/50 group-hover/clip:bg-white/20" onPointerDown={(e) => startDrag(e, c, 'r')} />
                        </>}
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}

          {!project.clips.length && (
            <div className="pointer-events-none sticky left-0 py-6 text-center text-[12px] text-faint" style={{ paddingLeft: HEAD }}>
              Drag media, text or sounds here from the left panel
            </div>
          )}

          {/* drop position, snap guide and playhead */}
          {drop && <div className="pointer-events-none absolute bottom-0 z-30 w-px bg-fg/60" style={{ top: RULER, left: HEAD + drop.t * zoom }} />}
          {guide !== null && (
            <div className="pointer-events-none absolute bottom-0 top-0 z-30 w-px bg-[#ffd84a] shadow-[0_0_6px_#ffd84a]" style={{ left: HEAD + guide * zoom }} />
          )}
          <div className={`pointer-events-none absolute bottom-0 top-0 z-30 w-px bg-fg ${dragging ? 'opacity-60' : ''}`} style={{ left: HEAD + time * zoom }}>
            <svg className="absolute -left-[6px] top-[14px]" width="13" height="14" viewBox="0 0 13 14"><path d="M1 0h11a1 1 0 0 1 1 1v6.5L6.5 14 0 7.5V1a1 1 0 0 1 1-1z" fill="#f2f2f2" /></svg>
          </div>
        </div>
      </div>
    </div>
  );
}

function HeadBtn({ title, on, onClick, children }: { title: string; on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button title={title} aria-label={title} aria-pressed={on} onClick={onClick}
      className={`grid h-6 w-6 shrink-0 place-items-center rounded transition-colors hover:bg-panel-2 ${on ? 'text-fg' : 'text-faint hover:text-fg'}`}>{children}</button>
  );
}
