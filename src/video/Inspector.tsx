import { useEffect, useState } from 'react';
import { Diamond, RotateCcw, Unlink, Film, Music, Type, Image as ImageIcon, Lock } from 'lucide-react';
import type { Clip, Project, Prop, TitlePreset, TransitionType, Aspect } from './types';
import { ASPECTS } from './types';
import { useVideo, edit } from './store';
import { propAt, setKey, keyAt, setSpeed, clamp, clipEnd, projectDuration } from './model';
import { Section, Slider, Segmented } from '../components/ui';
import { Select } from '../components/Menu';
import { useGesture, Toggle, Field, inputCls, fmt } from './parts';
import { detachAudio, setClipSpeed } from './actions';
import { FILTERS, TRANSITIONS, applyFilter } from './presets';

const PROPS: { p: Prop; label: string; min: number; max: number; step: number; f?: (v: number) => string }[] = [
  { p: 'x', label: 'Position X', min: -1, max: 1, step: 0.001, f: (v) => `${Math.round(v * 100)}%` },
  { p: 'y', label: 'Position Y', min: -1, max: 1, step: 0.001, f: (v) => `${Math.round(v * 100)}%` },
  { p: 'scale', label: 'Scale', min: 0.05, max: 4, step: 0.01, f: (v) => `${Math.round(v * 100)}%` },
  { p: 'rotation', label: 'Rotation', min: -180, max: 180, step: 0.5, f: (v) => `${Math.round(v)}°` },
  { p: 'opacity', label: 'Opacity', min: 0, max: 1, step: 0.01, f: (v) => `${Math.round(v * 100)}%` },
];
const SPEEDS = [0.25, 0.5, 1, 1.5, 2, 4];

const hex = (c: [number, number, number]) => '#' + c.map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('');
const unhex = (h: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as [number, number, number];

type Tab = 'video' | 'text' | 'audio' | 'speed' | 'animation';

function tabsFor(c: Clip): { id: Tab; label: string }[] {
  if (c.kind === 'text') return [{ id: 'text', label: 'Text' }, { id: 'video', label: 'Transform' }, { id: 'animation', label: 'Animation' }];
  if (c.kind === 'audio') return [{ id: 'audio', label: 'Audio' }, { id: 'speed', label: 'Speed' }];
  if (c.kind === 'image') return [{ id: 'video', label: 'Video' }, { id: 'animation', label: 'Animation' }];
  return [{ id: 'video', label: 'Video' }, { id: 'audio', label: 'Audio' }, { id: 'speed', label: 'Speed' }, { id: 'animation', label: 'Animation' }];
}

export default function Inspector() {
  const project = useVideo((s) => s.project);
  const sel = useVideo((s) => s.sel);
  const time = useVideo((s) => s.time);
  const g = useGesture();
  const clip = sel.length === 1 ? project.clips.find((c) => c.id === sel[0]) : undefined;
  const [tab, setTab] = useState<Tab>('video');
  const tabs = clip ? tabsFor(clip) : [];
  const kind = clip?.kind;
  // keep the chosen tab when it exists for the new clip, else fall back to the first
  useEffect(() => { if (clip && !tabs.some((t) => t.id === tab)) setTab(tabs[0].id); }, [kind]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!clip) {
    return (
      <div className="flex h-full flex-col border-l border-line bg-panel">
        <div className="flex h-9 shrink-0 items-center border-b border-line px-4 text-[12px] font-medium text-fg">Project</div>
        <ProjectPanel project={project} />
        <div className="grid flex-1 place-items-center px-8 text-center text-[12px] leading-relaxed text-faint">
          {sel.length > 1 ? `${sel.length} clips selected` : 'Select a clip to edit its properties'}
        </div>
      </div>
    );
  }

  const active = tabs.some((t) => t.id === tab) ? tab : tabs[0].id;
  const locked = !!project.tracks.find((t) => t.id === clip.track)?.locked;
  const id = clip.id;
  const mut = (fn: (c: Clip, p: Project) => void) => g.change((p) => fn(p.clips.find((c) => c.id === id)!, p));
  const once = (fn: (c: Clip, p: Project) => void) => edit((p) => fn(p.clips.find((c) => c.id === id)!, p));
  const inside = time >= clip.start && time <= clipEnd(clip);
  const media = project.media.find((m) => m.id === clip.mediaId);
  const KindIcon = clip.kind === 'video' ? Film : clip.kind === 'audio' ? Music : clip.kind === 'text' ? Type : ImageIcon;

  const setProp = (pr: Prop, v: number) => mut((c, p) => {
    if (c.keys[pr]?.length) { if (inside) setKey(c, pr, time, v, p.fps); }
    else c[pr] = v;
  });

  return (
    <div className="flex h-full min-h-0 flex-col border-l border-line bg-panel">
      <div role="tablist" aria-label="Clip properties" className="flex h-9 shrink-0 items-end gap-3 border-b border-line px-4">
        {tabs.map((t) => (
          <button key={t.id} role="tab" aria-selected={active === t.id} onClick={() => setTab(t.id)}
            className={`relative pb-2 text-[12px] transition-colors ${active === t.id ? 'font-medium text-fg' : 'text-faint hover:text-dim'}`}>
            {t.label}
            {active === t.id && <span className="absolute inset-x-0 -bottom-px h-[2px] rounded-full bg-fg" />}
          </button>
        ))}
      </div>
      <div className="flex items-center gap-2 border-b border-line px-4 py-2.5">
        <KindIcon size={13} className="shrink-0 text-faint" />
        <div className="min-w-0 flex-1">
          <div className="truncate text-[12px] font-medium text-fg">{clip.kind === 'text' ? (clip.text?.content.split('\n')[0] || 'Text') : media?.name}</div>
          <div className="text-[10.5px] tabular-nums text-faint">{fmt(clip.start, project.fps)} – {fmt(clipEnd(clip), project.fps)} · {clip.dur.toFixed(2)}s</div>
        </div>
        {locked && <span title="Track is locked" className="text-faint"><Lock size={12} /></span>}
      </div>

      <fieldset disabled={locked} className={`ai-panel min-h-0 flex-1 overflow-y-auto ${locked ? 'opacity-50' : ''}`} key={clip.id + active}>
        {active === 'text' && clip.text && (
          <Section title="Text">
            <textarea value={clip.text.content} rows={2} aria-label="Text content" onChange={(e) => mut((c) => { c.text!.content = e.target.value; })} onBlur={g.commit}
              className={`${inputCls} h-auto resize-none py-2 leading-snug`} />
            <div className="grid grid-cols-[1fr_auto] items-end gap-2">
              <Slider label="Size" value={clip.text.size} min={16} max={400} onChange={(v) => mut((c) => { c.text!.size = v; })} onCommit={g.commit} unit="px" />
              <input type="color" aria-label="Text colour" value={clip.text.color} onChange={(e) => mut((c) => { c.text!.color = e.target.value; })} onBlur={g.commit}
                className="h-8 w-9 cursor-pointer rounded-md border border-line-2 bg-bg p-0.5" />
            </div>
            <Segmented value={String(clip.text.weight) as '400' | '600' | '800'} onChange={(v) => once((c) => { c.text!.weight = Number(v); })}
              options={[{ value: '400', label: 'Regular' }, { value: '600', label: 'Semibold' }, { value: '800', label: 'Heavy' }]} />
            <Toggle label="Background box" on={clip.text.box} onChange={(v) => once((c) => { c.text!.box = v; })} />
          </Section>
        )}

        {active === 'video' && (
          <>
            <Section title="Transform" right={
              <div className="flex gap-0.5">
                {([['↖', -1, -1], ['↗', 1, -1], ['↙', -1, 1], ['↘', 1, 1]] as const).map(([l, sx, sy]) => (
                  <button key={l} title="Picture in picture in this corner" className="press grid h-6 w-6 place-items-center rounded text-[12px] text-faint hover:bg-panel-2 hover:text-fg"
                    onClick={() => once((c) => { c.keys = {}; c.scale = 0.33; c.x = sx * (0.5 - 0.33 / 2 - 0.03); c.y = sy * (0.5 - 0.33 / 2 - 0.05); })}>{l}</button>
                ))}
                <button title="Reset transform" aria-label="Reset transform" className="press grid h-6 w-6 place-items-center rounded text-faint hover:bg-panel-2 hover:text-fg"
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
                    <button disabled={!inside} title={onKey ? 'Remove keyframe' : 'Add keyframe at playhead'} aria-label={`${onKey ? 'Remove' : 'Add'} ${label} keyframe`}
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

            {clip.kind !== 'text' && (
              <>
                <Section title="Filter">
                  <Select value={FILTERS.find((f) => f.label === clip.filter)?.id ?? (clip.filter ? 'custom' : 'none')} className="w-full"
                    onChange={(v) => { const f = FILTERS.find((x) => x.id === v); if (f) once((c) => applyFilter(c, f)); }}
                    options={[...FILTERS.map((f) => ({ value: f.id, label: f.label })), ...(clip.filter && !FILTERS.some((f) => f.label === clip.filter) ? [{ value: 'custom', label: clip.filter }] : [])]} />
                </Section>
                <Section title="Adjust" right={
                  <button title="Reset adjustments" aria-label="Reset adjustments" className="press grid h-6 w-6 place-items-center rounded text-faint hover:bg-panel-2 hover:text-fg"
                    onClick={() => once((c) => { c.color = { exposure: 0, contrast: 0, saturation: 0, temperature: 0 }; c.blur = 0; c.vignette = 0; c.filter = undefined; })}><RotateCcw size={12} /></button>
                }>
                  <Slider label="Exposure" value={clip.color.exposure} min={-2} max={2} step={0.01} onChange={(v) => mut((c) => { c.color.exposure = v; })} onCommit={g.commit} />
                  <Slider label="Contrast" value={clip.color.contrast} min={-1} max={1} step={0.01} onChange={(v) => mut((c) => { c.color.contrast = v; })} onCommit={g.commit} />
                  <Slider label="Saturation" value={clip.color.saturation} min={-1} max={1} step={0.01} onChange={(v) => mut((c) => { c.color.saturation = v; })} onCommit={g.commit} />
                  <Slider label="Temperature" value={clip.color.temperature} min={-1} max={1} step={0.01} onChange={(v) => mut((c) => { c.color.temperature = v; })} onCommit={g.commit} />
                  <Slider label="Vignette" value={clip.vignette ?? 0} min={0} max={1} step={0.01} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => mut((c) => { c.vignette = v; })} onCommit={g.commit} />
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
          </>
        )}

        {active === 'audio' && (
          <>
            <Section title="Volume">
              <Slider label="Volume" value={clip.volume} min={0} max={1} step={0.01} format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => mut((c) => { c.volume = v; })} onCommit={g.commit} />
              <Slider label="Fade in" value={clip.fadeIn} min={0} max={Math.min(10, clip.dur)} step={0.05} unit="s" onChange={(v) => mut((c) => { c.fadeIn = v; })} onCommit={g.commit} />
              <Slider label="Fade out" value={clip.fadeOut} min={0} max={Math.min(10, clip.dur)} step={0.05} unit="s" onChange={(v) => mut((c) => { c.fadeOut = v; })} onCommit={g.commit} />
            </Section>
            {clip.kind === 'video' && (
              <Section title="Audio track">
                <button onClick={() => detachAudio(clip.id)} disabled={clip.volume <= 0}
                  className="press flex h-8 items-center justify-center gap-2 rounded-md bg-panel-2 text-[12px] text-fg ring-1 ring-line-2 hover:ring-faint disabled:opacity-40">
                  <Unlink size={13} />{clip.volume <= 0 ? 'Audio is detached or muted' : 'Detach audio to its own clip'}
                </button>
              </Section>
            )}
            {media?.credit && (
              <Section title="Credit">
                <p className="text-[12px] leading-relaxed text-dim">
                  “{media.credit.title}” by {media.credit.creator}, <a className="underline decoration-line-2 hover:text-fg" href={media.credit.licenseUrl} target="_blank" rel="noreferrer">{media.credit.license}</a>
                  {media.credit.landing && <> · <a className="underline decoration-line-2 hover:text-fg" href={media.credit.landing} target="_blank" rel="noreferrer">source</a></>}
                </p>
              </Section>
            )}
          </>
        )}

        {active === 'speed' && (
          <Section title="Speed">
            <div className="grid grid-cols-6 gap-1">
              {SPEEDS.map((s) => (
                <button key={s} onClick={() => setClipSpeed(clip.id, s)}
                  className={`h-7 rounded-md text-[11.5px] tabular-nums transition-colors ${Math.abs(clip.speed - s) < 1e-3 ? 'bg-fg text-bg' : 'bg-panel-2 text-dim hover:text-fg'}`}>{s}×</button>
              ))}
            </div>
            <Slider label="Custom" value={clip.speed} min={0.25} max={4} step={0.05} format={(v) => `${v.toFixed(2)}×`}
              onChange={(v) => mut((c, p) => {
                const m = p.media.find((x) => x.id === c.mediaId);
                const old = c.dur;
                setSpeed(c, v);
                if (m && m.duration) c.dur = Math.min(c.dur, (m.duration - c.in) / c.speed);
                // keep the clip from running into the next one on its track
                const next = p.clips.filter((o) => o.track === c.track && o.id !== c.id && o.start >= c.start + old - 1e-4).sort((a, b) => a.start - b.start)[0];
                if (next) c.dur = Math.min(c.dur, next.start - c.start);
              })} onCommit={g.commit} />
            <div className="text-[11px] tabular-nums text-faint">Duration {clip.dur.toFixed(2)}s · source {(clip.dur * clip.speed).toFixed(2)}s</div>
          </Section>
        )}

        {active === 'animation' && (
          <>
            {clip.kind === 'text' && clip.text && (
              <Section title="Text animation">
                <Field label="In and out">
                  <Select<TitlePreset> value={clip.text.preset} className="w-full" onChange={(v) => once((c) => { c.text!.preset = v; })}
                    options={[{ value: 'none', label: 'None' }, { value: 'fade', label: 'Fade' }, { value: 'rise', label: 'Rise' },
                      { value: 'pop', label: 'Pop (spring)' }, { value: 'type', label: 'Typewriter' }, { value: 'slide', label: 'Slide in' }]} />
                </Field>
                {clip.text.preset !== 'none' && <Slider label="Length" value={clip.text.animDur} min={0.1} max={2} step={0.05} unit="s" onChange={(v) => mut((c) => { c.text!.animDur = v; })} onCommit={g.commit} />}
              </Section>
            )}
            <Section title="Transition in">
              <Select<TransitionType | 'none'> value={clip.transition?.type ?? 'none'} className="w-full"
                onChange={(v) => once((c) => { c.transition = v === 'none' ? undefined : { type: v, dur: c.transition?.dur ?? Math.min(0.75, c.dur / 2) }; })}
                options={[{ value: 'none', label: 'None' }, ...TRANSITIONS.map((t) => ({ value: t.type, label: t.label }))]} />
              {clip.transition && <Slider label="Duration" value={clip.transition.dur} min={0.1} max={Math.max(0.1, Math.min(3, clip.dur))} step={0.05} unit="s"
                onChange={(v) => mut((c) => { c.transition!.dur = v; })} onCommit={g.commit} />}
            </Section>
          </>
        )}
      </fieldset>
    </div>
  );
}

function ProjectPanel({ project }: { project: Project }) {
  return (
    <Section title="Format">
      <Field label="Aspect ratio">
        <Segmented<Aspect> value={project.aspect} onChange={(a) => edit((p) => { p.aspect = a; [p.width, p.height] = ASPECTS[a]; })}
          options={[{ value: '16:9', label: '16:9' }, { value: '9:16', label: '9:16' }, { value: '1:1', label: '1:1' }]} />
      </Field>
      <Field label="Frame rate">
        <Select value={String(project.fps)} className="w-full" onChange={(v) => edit((p) => { p.fps = Number(v); })}
          options={[...new Set([10, 12, 15, 24, 25, 30, 50, 60, project.fps])].sort((a, b) => a - b).map((f) => ({ value: String(f), label: `${f} fps` }))} />
      </Field>
      <div className="flex justify-between text-[11.5px] tabular-nums text-faint">
        <span>{project.width} × {project.height}</span>
        <span>{fmt(projectDuration(project), project.fps)}</span>
      </div>
    </Section>
  );
}
