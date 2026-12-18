import { Diamond, RotateCcw } from 'lucide-react';
import type { Clip, Project, Prop, TitlePreset, TransitionType } from './types';
import { useVideo, edit } from './store';
import { propAt, setKey, keyAt, setSpeed, clamp, clipEnd } from './model';
import { Section, Slider, Segmented } from '../components/ui';
import { Select } from '../components/Menu';
import { useGesture, Toggle, Field, inputCls, fmt } from './parts';

const PROPS: { p: Prop; label: string; min: number; max: number; step: number; f?: (v: number) => string }[] = [
  { p: 'x', label: 'Position X', min: -1, max: 1, step: 0.001, f: (v) => `${Math.round(v * 100)}%` },
  { p: 'y', label: 'Position Y', min: -1, max: 1, step: 0.001, f: (v) => `${Math.round(v * 100)}%` },
  { p: 'scale', label: 'Scale', min: 0.05, max: 4, step: 0.01, f: (v) => `${Math.round(v * 100)}%` },
  { p: 'rotation', label: 'Rotation', min: -180, max: 180, step: 0.5, f: (v) => `${Math.round(v)}°` },
  { p: 'opacity', label: 'Opacity', min: 0, max: 1, step: 0.01, f: (v) => `${Math.round(v * 100)}%` },
];

const hex = (c: [number, number, number]) => '#' + c.map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('');
const unhex = (h: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as [number, number, number];

export default function Inspector() {
  const project = useVideo((s) => s.project);
  const sel = useVideo((s) => s.sel);
  const time = useVideo((s) => s.time);
  const g = useGesture();
  const clip = sel.length === 1 ? project.clips.find((c) => c.id === sel[0]) : undefined;

  if (!clip) {
    return (
      <div className="flex h-full flex-col border-l border-line bg-panel">
        <ProjectPanel project={project} />
        <div className="grid flex-1 place-items-center px-8 text-center text-[12.5px] leading-relaxed text-faint">
          {sel.length > 1 ? `${sel.length} clips selected` : 'Select a clip to edit it'}
        </div>
      </div>
    );
  }

  const id = clip.id;
  const mut = (fn: (c: Clip, p: Project) => void) => g.change((p) => fn(p.clips.find((c) => c.id === id)!, p));
  const once = (fn: (c: Clip, p: Project) => void) => edit((p) => fn(p.clips.find((c) => c.id === id)!, p));
  const inside = time >= clip.start && time <= clipEnd(clip);
  const visual = clip.kind !== 'audio';
  const hasAudio = clip.kind === 'audio' || clip.kind === 'video';

  const setProp = (pr: Prop, v: number) => mut((c, p) => {
    if (c.keys[pr]?.length) { if (inside) setKey(c, pr, time, v, p.fps); }
    else c[pr] = v;
  });

  return (
    <div className="ai-panel h-full overflow-y-auto border-l border-line bg-panel" key={clip.id}>
      <div className="border-b border-line px-4 py-3">
        <div className="truncate text-[13px] font-medium text-fg">
          {clip.kind === 'text' ? 'Title' : project.media.find((m) => m.id === clip.mediaId)?.name}
        </div>
        <div className="mt-0.5 text-[11.5px] tabular-nums text-faint">{fmt(clip.start, project.fps)} → {fmt(clipEnd(clip), project.fps)} · {clip.dur.toFixed(2)}s</div>
      </div>

      {clip.kind === 'text' && clip.text && (
        <Section title="Title">
          <textarea value={clip.text.content} rows={2} onChange={(e) => mut((c) => { c.text!.content = e.target.value; })} onBlur={g.commit}
            className={`${inputCls} h-auto resize-none py-2 leading-snug`} />
          <div className="grid grid-cols-[1fr_auto] items-end gap-2">
            <Slider label="Size" value={clip.text.size} min={16} max={400} onChange={(v) => mut((c) => { c.text!.size = v; })} onCommit={g.commit} unit="px" />
            <input type="color" aria-label="Text colour" value={clip.text.color} onChange={(e) => mut((c) => { c.text!.color = e.target.value; })} onBlur={g.commit}
              className="h-8 w-9 cursor-pointer rounded-md border border-line-2 bg-bg p-0.5" />
          </div>
          <Segmented value={String(clip.text.weight) as '400' | '600' | '800'} onChange={(v) => once((c) => { c.text!.weight = Number(v); })}
            options={[{ value: '400', label: 'Regular' }, { value: '600', label: 'Semibold' }, { value: '800', label: 'Heavy' }]} />
          <Toggle label="Backing box" on={clip.text.box} onChange={(v) => once((c) => { c.text!.box = v; })} />
          <Field label="Animation">
            <Select<TitlePreset> value={clip.text.preset} className="w-full" onChange={(v) => once((c) => { c.text!.preset = v; })}
              options={[{ value: 'none', label: 'None' }, { value: 'fade', label: 'Fade' }, { value: 'rise', label: 'Rise' },
                { value: 'pop', label: 'Pop (spring)' }, { value: 'type', label: 'Typewriter' }, { value: 'slide', label: 'Slide in' }]} />
          </Field>
          {clip.text.preset !== 'none' && <Slider label="Animation length" value={clip.text.animDur} min={0.1} max={2} step={0.05} unit="s" onChange={(v) => mut((c) => { c.text!.animDur = v; })} onCommit={g.commit} />}
        </Section>
      )}

      {hasAudio && clip.kind !== 'text' && (
        <Section title="Timing">
          <Slider label="Speed" value={clip.speed} min={0.25} max={4} step={0.05} format={(v) => `${v.toFixed(2)}×`}
            onChange={(v) => mut((c, p) => {
              const m = p.media.find((x) => x.id === c.mediaId);
              const old = c.dur;
              setSpeed(c, v);
              if (m && m.duration) c.dur = Math.min(c.dur, (m.duration - c.in) / c.speed);
              // keep the clip from running into the next one on its track
              const next = p.clips.filter((o) => o.track === c.track && o.id !== c.id && o.start >= c.start + old - 1e-4).sort((a, b) => a.start - b.start)[0];
              if (next) c.dur = Math.min(c.dur, next.start - c.start);
            })} onCommit={g.commit} />
        </Section>
      )}

      {visual && (
        <Section title="Transform" right={
          <div className="flex gap-1">
            {([['↖', -1, -1], ['↗', 1, -1], ['↙', -1, 1], ['↘', 1, 1]] as const).map(([l, sx, sy]) => (
              <button key={l} title="Picture in picture" className="press grid h-6 w-6 place-items-center rounded text-[12px] text-faint hover:bg-panel-2 hover:text-fg"
                onClick={() => once((c) => { c.keys = {}; c.scale = 0.33; c.x = sx * (0.5 - 0.33 / 2 - 0.03); c.y = sy * (0.5 - 0.33 / 2 - 0.05); })}>{l}</button>
            ))}
            <button title="Reset transform" className="press grid h-6 w-6 place-items-center rounded text-faint hover:bg-panel-2 hover:text-fg"
              onClick={() => once((c) => { c.keys = {}; c.x = 0; c.y = 0; c.scale = 1; c.rotation = 0; c.opacity = 1; })}><RotateCcw size={12} /></button>
          </div>
        }>
          {PROPS.map(({ p: pr, label, min, max, step, f }) => {
            const keyed = !!clip.keys[pr]?.length;
            const onKey = keyAt(clip, pr, time, project.fps) >= 0;
            return (
              <div key={pr} className="grid grid-cols-[1fr_auto] items-end gap-2">
                <Slider label={label} value={propAt(clip, pr, inside ? time : clip.start)} min={min} max={max} step={step} format={f}
                  onChange={(v) => setProp(pr, v)} onCommit={g.commit} />
                <button disabled={!inside} title={onKey ? 'Remove keyframe' : 'Add keyframe at playhead'}
                  onClick={() => once((c, p) => {
                    if (onKey) { const cur = propAt(c, pr, time); const ks = (c.keys[pr] ?? []).filter((_, i) => i !== keyAt(c, pr, time, p.fps)); const keys = { ...c.keys }; if (ks.length) keys[pr] = ks; else { delete keys[pr]; c[pr] = cur; } c.keys = keys; }
                    else setKey(c, pr, time, propAt(c, pr, time), p.fps);
                  })}
                  className={`mb-[1px] grid h-6 w-6 place-items-center rounded disabled:opacity-25 ${onKey ? 'text-fg' : keyed ? 'text-dim' : 'text-faint'} hover:bg-panel-2`}>
                  <Diamond size={12} fill={onKey ? 'currentColor' : 'none'} />
                </button>
              </div>
            );
          })}
        </Section>
      )}

      {visual && clip.kind !== 'text' && (
        <>
          <Section title="Color">
            <Slider label="Exposure" value={clip.color.exposure} min={-2} max={2} step={0.01} onChange={(v) => mut((c) => { c.color.exposure = v; })} onCommit={g.commit} />
            <Slider label="Contrast" value={clip.color.contrast} min={-1} max={1} step={0.01} onChange={(v) => mut((c) => { c.color.contrast = v; })} onCommit={g.commit} />
            <Slider label="Saturation" value={clip.color.saturation} min={-1} max={1} step={0.01} onChange={(v) => mut((c) => { c.color.saturation = v; })} onCommit={g.commit} />
            <Slider label="Temperature" value={clip.color.temperature} min={-1} max={1} step={0.01} onChange={(v) => mut((c) => { c.color.temperature = v; })} onCommit={g.commit} />
            <Slider label="Blur" value={clip.blur} min={0} max={40} step={0.5} unit="px" onChange={(v) => mut((c) => { c.blur = v; })} onCommit={g.commit} />
          </Section>
          <Section title="Crop">
            {(['l', 't', 'r', 'b'] as const).map((k) => (
              <Slider key={k} label={{ l: 'Left', t: 'Top', r: 'Right', b: 'Bottom' }[k]} value={clip.crop[k]} min={0} max={0.95} step={0.005}
                format={(v) => `${Math.round(v * 100)}%`}
                onChange={(v) => mut((c) => { const o = k === 'l' ? 'r' : k === 'r' ? 'l' : k === 't' ? 'b' : 't'; c.crop[k] = clamp(v, 0, 0.98 - c.crop[o]); })} onCommit={g.commit} />
            ))}
          </Section>
          <Section title="Chroma key">
            <Toggle label="Remove a colour" on={clip.chroma.on} onChange={(v) => once((c) => { c.chroma.on = v; })} />
            {clip.chroma.on && (
              <>
                <div className="flex items-center justify-between text-[12.5px] text-dim">
                  <span>Key colour</span>
                  <input type="color" aria-label="Key colour" value={hex(clip.chroma.color)} onChange={(e) => mut((c) => { c.chroma.color = unhex(e.target.value); })} onBlur={g.commit}
                    className="h-7 w-9 cursor-pointer rounded-md border border-line-2 bg-bg p-0.5" />
                </div>
                <Slider label="Similarity" value={clip.chroma.similarity} min={0} max={1} step={0.005} onChange={(v) => mut((c) => { c.chroma.similarity = v; })} onCommit={g.commit} />
                <Slider label="Smoothness" value={clip.chroma.smoothness} min={0} max={0.5} step={0.005} onChange={(v) => mut((c) => { c.chroma.smoothness = v; })} onCommit={g.commit} />
              </>
            )}
          </Section>
        </>
      )}

      {visual && (
        <Section title="Transition in">
          <Select<TransitionType | 'none'> value={clip.transition?.type ?? 'none'} className="w-full"
            onChange={(v) => once((c) => { c.transition = v === 'none' ? undefined : { type: v, dur: c.transition?.dur ?? Math.min(0.75, c.dur / 2) }; })}
            options={[{ value: 'none', label: 'None' }, { value: 'crossfade', label: 'Crossfade' }, { value: 'wipe', label: 'Wipe' },
              { value: 'slide', label: 'Slide' }, { value: 'zoom', label: 'Zoom' }]} />
          {clip.transition && <Slider label="Duration" value={clip.transition.dur} min={0.1} max={Math.max(0.1, Math.min(3, clip.dur))} step={0.05} unit="s"
            onChange={(v) => mut((c) => { c.transition!.dur = v; })} onCommit={g.commit} />}
        </Section>
      )}

      {hasAudio && (
        <Section title="Audio">
          <Slider label="Volume" value={clip.volume} min={0} max={1} step={0.01} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => mut((c) => { c.volume = v; })} onCommit={g.commit} />
          <Slider label="Fade in" value={clip.fadeIn} min={0} max={Math.min(10, clip.dur)} step={0.05} unit="s" onChange={(v) => mut((c) => { c.fadeIn = v; })} onCommit={g.commit} />
          <Slider label="Fade out" value={clip.fadeOut} min={0} max={Math.min(10, clip.dur)} step={0.05} unit="s" onChange={(v) => mut((c) => { c.fadeOut = v; })} onCommit={g.commit} />
        </Section>
      )}

      {clip.kind === 'audio' && (() => {
        const m = project.media.find((x) => x.id === clip.mediaId);
        return m?.credit ? (
          <Section title="Credit">
            <p className="text-[12px] leading-relaxed text-dim">
              “{m.credit.title}” by {m.credit.creator}, <a className="underline decoration-line-2 hover:text-fg" href={m.credit.licenseUrl} target="_blank" rel="noreferrer">{m.credit.license}</a>
              {m.credit.landing && <> · <a className="underline decoration-line-2 hover:text-fg" href={m.credit.landing} target="_blank" rel="noreferrer">source</a></>}
            </p>
          </Section>
        ) : null;
      })()}
    </div>
  );
}

function ProjectPanel({ project }: { project: Project }) {
  return (
    <Section title="Project">
      <Field label="Frame rate">
        <Select value={String(project.fps)} className="w-full" onChange={(v) => edit((p) => { p.fps = Number(v); })}
          options={[...new Set([10, 12, 15, 24, 25, 30, 50, 60, project.fps])].sort((a, b) => a - b).map((f) => ({ value: String(f), label: `${f} fps` }))} />
      </Field>
      <div className="text-[12px] tabular-nums text-faint">{project.width} × {project.height}</div>
    </Section>
  );
}
