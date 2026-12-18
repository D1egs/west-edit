import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Upload, Film, Music, Image as ImageIcon, Search, Play, Pause, Plus, Loader2, ExternalLink, Type, Layers, SlidersHorizontal, Sparkles, X, Check,
} from 'lucide-react';
import type { MediaKind } from './types';
import { useVideo, importFiles, addMedia, toast, edit } from './store';
import { rt, fetchRemote, forget } from './media';
import { appendMedia, placeMedia, addText, applyTransition, applyFilterSel, applyEffectSel } from './actions';
import { searchSounds, SOUND_MIME, MEDIA_MIME, type Sound } from './sounds';
import { TEXT_PRESETS, FILTERS, EFFECTS, TRANSITIONS, TEXT_MIME } from './presets';
import { fmt, inputCls, FX_MIME, type FxDrag } from './parts';

function pick(accept: string, multiple = true) {
  return new Promise<File[]>((res) => {
    const i = document.createElement('input');
    i.type = 'file'; i.accept = accept; i.multiple = multiple;
    i.onchange = () => res([...(i.files ?? [])]);
    i.click();
  });
}

export const pickMedia = async () => importFiles(await pick('video/*,audio/*,image/*'));

const fxDrag = (e: React.DragEvent, d: FxDrag) => { e.dataTransfer.setData(FX_MIME, JSON.stringify(d)); e.dataTransfer.effectAllowed = 'copy'; };

function Chips<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="flex flex-wrap gap-1">
      {options.map((o) => (
        <button key={o.value} onClick={() => onChange(o.value)}
          className={`h-6 rounded-full px-2.5 text-[11.5px] transition-colors ${value === o.value ? 'bg-fg text-bg' : 'bg-panel-2 text-dim hover:text-fg'}`}>{o.label}</button>
      ))}
    </div>
  );
}

function Heading({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return <div className="mb-2 mt-1 flex items-center justify-between px-0.5 text-[11.5px] font-medium text-faint">{children}{right}</div>;
}

/** Which clips the panel's presets act on; shown so clicks are never a surprise. */
function Target({ need }: { need: 'visual' | 'any' }) {
  const project = useVideo((s) => s.project);
  const sel = useVideo((s) => s.sel);
  const cs = sel.map((id) => project.clips.find((c) => c.id === id)).filter((c) => c && (need === 'any' ? c.kind !== 'audio' : c.kind === 'video' || c.kind === 'image'));
  return (
    <div className={`mb-3 rounded-md px-2.5 py-2 text-[11.5px] leading-snug ${cs.length ? 'bg-panel-2 text-dim' : 'bg-panel-2/60 text-faint'}`}>
      {cs.length ? <>Click to apply to <span className="text-fg">{cs.length} selected clip{cs.length > 1 ? 's' : ''}</span>, or drag onto any clip.</>
        : <>Select a {need === 'visual' ? 'video or image' : 'visual'} clip to apply with a click, or drag onto a clip in the timeline.</>}
    </div>
  );
}

// ------------------------------------------------------------------ media

function MediaTab() {
  const media = useVideo((s) => s.project.media);
  const clips = useVideo((s) => s.project.clips);
  useVideo((s) => s.mediaRev);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const [kind, setKind] = useState<'all' | MediaKind>('all');

  const run = async (files: File[]) => { setBusy(true); try { await importFiles(files); } finally { setBusy(false); } };
  const shown = media.filter((m) => kind === 'all' || m.kind === kind);

  return (
    <div
      className="relative flex min-h-0 flex-1 flex-col"
      onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setOver(true); } }}
      onDragLeave={(e) => { if (e.currentTarget === e.target) setOver(false); }}
      onDrop={(e) => { if (!e.dataTransfer.files.length) return; e.preventDefault(); setOver(false); run([...e.dataTransfer.files]); }}
    >
      <div className="flex flex-col gap-2.5 p-3 pb-2">
        <button onClick={async () => run(await pick('video/*,audio/*,image/*'))}
          className="press flex h-9 w-full items-center justify-center gap-2 rounded-lg bg-fg text-[12.5px] font-semibold text-bg hover:bg-accent-2">
          {busy ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />} Import
        </button>
        {media.length > 0 && (
          <Chips value={kind} onChange={setKind} options={[{ value: 'all', label: 'All' }, { value: 'video', label: 'Video' }, { value: 'image', label: 'Images' }, { value: 'audio', label: 'Audio' }]} />
        )}
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
        {!media.length && (
          <div className="mt-2 grid place-items-center rounded-lg border border-dashed border-line-2 px-4 py-10 text-center">
            <Upload size={18} className="mb-2 text-faint" />
            <p className="text-[12px] leading-relaxed text-faint">Drop video, audio or image files here.<br />Drag them to the timeline, or press + to add.</p>
          </div>
        )}
        <div className="grid grid-cols-2 gap-2">
          {shown.map((m) => {
            const r = rt(m.id);
            const used = clips.some((c) => c.mediaId === m.id);
            return (
              <div key={m.id} draggable={!!r} title={m.credit ? `${m.credit.title} — ${m.credit.creator} (${m.credit.license})` : m.name}
                onDragStart={(e) => { e.dataTransfer.setData(MEDIA_MIME, m.id); e.dataTransfer.effectAllowed = 'copy'; }}
                onDoubleClick={() => r && appendMedia(m.id)}
                className="ai-pop group relative cursor-grab overflow-hidden rounded-md bg-panel-2 ring-1 ring-line hover:ring-line-2 active:cursor-grabbing">
                <div className="relative grid aspect-video place-items-center bg-bg">
                  {r?.thumb ? <img src={r.thumb} alt="" className="h-full w-full object-cover" draggable={false} />
                    : m.kind === 'audio' && r?.peaks ? <MiniWave peaks={r.peaks} /> : m.kind === 'audio' ? <Music size={18} className="text-faint" /> : <Film size={18} className="text-faint" />}
                  <span className="absolute left-1 top-1 grid h-[18px] w-[18px] place-items-center rounded bg-black/70 text-dim">
                    {m.kind === 'video' ? <Film size={10} /> : m.kind === 'audio' ? <Music size={10} /> : <ImageIcon size={10} />}
                  </span>
                  {used && <span title="Used in the timeline" className="absolute right-1 top-1 grid h-[18px] w-[18px] place-items-center rounded bg-black/70 text-fg"><Check size={10} /></span>}
                  {m.duration > 0 && <span className="absolute bottom-1 left-1 rounded bg-black/70 px-1 text-[10px] tabular-nums text-dim">{fmt(m.duration).slice(0, 5)}</span>}
                  {r && (
                    <button title="Add to timeline" aria-label={`Add ${m.name} to timeline`} onClick={() => appendMedia(m.id)}
                      className="absolute bottom-1 right-1 grid h-6 w-6 place-items-center rounded-md bg-fg text-bg opacity-0 transition-opacity focus:opacity-100 group-hover:opacity-100"><Plus size={14} /></button>
                  )}
                  {!r && <span className="absolute inset-0 grid place-items-center bg-black/70 text-[11px] text-[#e5a0a0]">Missing — import again</span>}
                </div>
                <div className="flex items-center gap-1 px-1.5 py-1">
                  <span className="min-w-0 flex-1 truncate text-[11px] text-dim">{m.name}</span>
                  {!used && (
                    <button title="Remove from project" aria-label={`Remove ${m.name}`} className="grid h-4 w-4 place-items-center text-faint opacity-0 hover:text-fg group-hover:opacity-100"
                      onClick={() => { edit((p) => { p.media = p.media.filter((x) => x.id !== m.id); }); forget(m.id); }}><X size={11} /></button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
      {over && <div className="drop-zone"><div className="text-[13px] text-dim">Drop to import</div></div>}
    </div>
  );
}

function MiniWave({ peaks }: { peaks: Float32Array }) {
  const n = 40, step = peaks.length / n;
  const bars = Array.from({ length: n }, (_, i) => { let m = 0; for (let j = Math.floor(i * step); j < Math.floor((i + 1) * step); j++) m = Math.max(m, peaks[j]); return m; });
  return (
    <div className="flex h-10 w-full items-center gap-px px-2">
      {bars.map((b, i) => <span key={i} className="flex-1 rounded-full bg-[#5ed6a0]/70" style={{ height: `${Math.max(4, b * 100)}%` }} />)}
    </div>
  );
}

// ------------------------------------------------------------------ audio

let player: HTMLAudioElement | null = null;
const QUICK = ['Cinematic', 'Lo-fi', 'Ambient', 'Upbeat', 'Piano', 'Whoosh', 'Click', 'Applause', 'Rain', 'Birds'];

function AudioTab() {
  const [q, setQ] = useState('');
  const [results, setResults] = useState<Sound[]>([]);
  const [state, setState] = useState<'idle' | 'loading' | 'error'>('idle');
  const [err, setErr] = useState('');
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [adding, setAdding] = useState<string | null>(null);
  const ac = useRef<AbortController | null>(null);
  const mine = useVideo((s) => s.project.media).filter((m) => m.kind === 'audio');

  useEffect(() => () => { player?.pause(); }, []);

  const search = async (query: string) => {
    if (!query.trim()) return;
    setQ(query);
    ac.current?.abort();
    const c = new AbortController(); ac.current = c;
    setState('loading');
    try { setResults(await searchSounds(query, c.signal)); setState('idle'); }
    catch (e) { if ((e as Error).name !== 'AbortError') { setErr((e as Error).message); setState('error'); } }
  };

  const toggle = (s: Sound) => {
    if (playingId === s.id) { player?.pause(); setPlayingId(null); return; }
    player?.pause();
    player = new Audio(s.url);
    player.onended = () => setPlayingId(null);
    player.onerror = () => { setPlayingId(null); toast('Preview unavailable for this sound'); };
    player.play().catch(() => {});
    setPlayingId(s.id);
  };

  const add = async (s: Sound) => {
    setAdding(s.id);
    try {
      const m = await fetchRemote(s.url, s.title, s.credit);
      addMedia(m);
      placeMedia(m.id, useVideo.getState().time);
    } catch (e) { toast(`Could not download: ${(e as Error).message}`); }
    finally { setAdding(null); }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-col gap-2 p-3 pb-2">
        <form className="relative" onSubmit={(e) => { e.preventDefault(); search(q); }}>
          <Search size={13} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-faint" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search music and sound effects" aria-label="Search sounds" className={`${inputCls} pl-8`} />
        </form>
        <div className="flex flex-wrap gap-1">
          {QUICK.map((k) => (
            <button key={k} onClick={() => search(k)} className={`h-6 rounded-full px-2.5 text-[11.5px] transition-colors ${q === k ? 'bg-fg text-bg' : 'bg-panel-2 text-dim hover:text-fg'}`}>{k}</button>
          ))}
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
        {mine.length > 0 && !results.length && state === 'idle' && (
          <>
            <div className="px-1.5"><Heading>In this project</Heading></div>
            {mine.map((m) => (
              <div key={m.id} draggable={!!rt(m.id)} onDragStart={(e) => { e.dataTransfer.setData(MEDIA_MIME, m.id); e.dataTransfer.effectAllowed = 'copy'; }}
                className="group flex cursor-grab items-center gap-2 rounded-md px-1.5 py-1.5 hover:bg-panel-2">
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-md bg-[#0f2a22] text-[#5ed6a0]"><Music size={12} /></span>
                <span className="min-w-0 flex-1 truncate text-[12px] text-fg">{m.name}</span>
                <span className="text-[10.5px] tabular-nums text-faint">{fmt(m.duration).slice(0, 5)}</span>
                <button title="Add at playhead" onClick={() => placeMedia(m.id, useVideo.getState().time)} className="grid h-6 w-6 place-items-center rounded-md text-faint hover:bg-panel-3 hover:text-fg"><Plus size={13} /></button>
              </div>
            ))}
          </>
        )}
        {state === 'loading' && <div className="flex justify-center py-6 text-faint"><Loader2 size={16} className="animate-spin" /></div>}
        {state === 'error' && <p className="px-2 py-4 text-[12px] text-[#e5a0a0]">{err}</p>}
        {state === 'idle' && !results.length && !mine.length && (
          <p className="px-3 pt-6 text-center text-[12px] leading-relaxed text-faint">Openly licensed music and effects from Openverse. Search or pick a category, then drag a result onto the timeline.</p>
        )}
        {state !== 'loading' && results.map((s, i) => (
          <div key={s.id} draggable onDragStart={(e) => { e.dataTransfer.setData(SOUND_MIME, JSON.stringify(s)); e.dataTransfer.effectAllowed = 'copy'; }}
            className="ai-in group flex cursor-grab items-center gap-2 rounded-md px-1.5 py-1.5 hover:bg-panel-2" style={{ animationDelay: `${Math.min(i, 12) * 18}ms` }}>
            <button onClick={() => toggle(s)} title={playingId === s.id ? 'Stop preview' : 'Preview'} aria-label={playingId === s.id ? 'Stop preview' : `Preview ${s.title}`}
              className={`press grid h-7 w-7 shrink-0 place-items-center rounded-md transition-colors ${playingId === s.id ? 'bg-fg text-bg' : 'bg-[#0f2a22] text-[#5ed6a0] hover:bg-[#14382d]'}`}>
              {playingId === s.id ? <Pause size={12} /> : <Play size={12} className="translate-x-px" />}
            </button>
            <div className="min-w-0 flex-1">
              <div className="truncate text-[12px] text-fg">{s.title}</div>
              <div className="flex items-center gap-1 truncate text-[10.5px] text-faint">
                <span className="truncate">{s.credit.creator}</span>
                <span>·</span>
                <a href={s.credit.licenseUrl || s.credit.landing} target="_blank" rel="noreferrer" className="inline-flex shrink-0 items-center gap-0.5 hover:text-fg" onClick={(e) => e.stopPropagation()}>
                  {s.credit.license}<ExternalLink size={9} />
                </a>
                {s.duration > 0 && <><span>·</span><span className="tabular-nums">{fmt(s.duration).slice(0, 5)}</span></>}
              </div>
            </div>
            <button title="Add at playhead" aria-label={`Add ${s.title} at playhead`} onClick={() => add(s)} className="grid h-7 w-7 shrink-0 place-items-center rounded-md text-faint hover:bg-panel-3 hover:text-fg">
              {adding === s.id ? <Loader2 size={13} className="animate-spin" /> : <Plus size={14} />}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ text

function TextTab() {
  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-3">
      <button onClick={() => addText('title')}
        className="press mb-3 flex h-9 w-full items-center justify-center gap-2 rounded-lg bg-fg text-[12.5px] font-semibold text-bg hover:bg-accent-2"><Plus size={14} />Add text</button>
      <Heading>Styles</Heading>
      <div className="grid grid-cols-2 gap-2">
        {TEXT_PRESETS.map((p) => {
          const s = p.style;
          return (
            <button key={p.id} draggable onDragStart={(e) => { e.dataTransfer.setData(TEXT_MIME, p.id); e.dataTransfer.effectAllowed = 'copy'; }}
              onClick={() => addText(p.id)} title={`Add ${p.label} at the playhead`}
              className="press group relative grid aspect-video cursor-grab place-items-center overflow-hidden rounded-md bg-panel-2 ring-1 ring-line hover:ring-line-2 active:cursor-grabbing">
              <span className={`max-w-[90%] truncate leading-none ${s.box ? 'rounded bg-black/70 px-1.5 py-1' : ''}`}
                style={{ fontWeight: s.weight ?? 800, color: s.color ?? '#fff', fontSize: Math.max(10, Math.min(22, (s.size ?? 120) / 7)) }}>
                {(s.content ?? 'Title').split('\n')[0]}
              </span>
              <span className="absolute bottom-1 left-1.5 text-[10px] text-faint">{p.label}</span>
              <Plus size={12} className="absolute right-1.5 top-1.5 text-faint opacity-0 group-hover:opacity-100" />
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ transitions

function TransitionTab() {
  const project = useVideo((s) => s.project);
  const sel = useVideo((s) => s.sel);
  const cur = sel.length === 1 ? project.clips.find((c) => c.id === sel[0])?.transition?.type : undefined;
  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-3">
      <Target need="any" />
      <div className="grid grid-cols-2 gap-2">
        {TRANSITIONS.map((t) => (
          <button key={t.type} draggable onDragStart={(e) => fxDrag(e, { kind: 'transition', id: t.type })} onClick={() => applyTransition(t.type)}
            className={`press group relative aspect-video cursor-grab overflow-hidden rounded-md bg-panel-2 ring-1 hover:ring-line-2 active:cursor-grabbing ${cur === t.type ? 'ring-fg' : 'ring-line'}`}>
            <TransitionDemo type={t.type} />
            <span className="absolute bottom-1 left-1.5 text-[10.5px] text-fg [text-shadow:0_1px_2px_#000]">{t.label}</span>
            {cur === t.type && <Check size={12} className="absolute right-1.5 top-1.5 text-fg" />}
          </button>
        ))}
      </div>
      {cur && <button onClick={() => applyTransition('none')} className="mt-3 h-8 w-full rounded-md bg-panel-2 text-[12px] text-dim hover:text-fg">Remove transition</button>}
      <p className="mt-3 text-[11px] leading-relaxed text-faint">A transition plays at the start of a clip, blending from the clip that ends right before it on the same track.</p>
    </div>
  );
}

/** Two-tone preview that plays the transition on hover (static under reduced motion). */
function TransitionDemo({ type }: { type: string }) {
  const b = 'absolute inset-0';
  const cls: Record<string, string> = {
    crossfade: 'opacity-0 group-hover:opacity-100 transition-opacity duration-700',
    wipe: '[clip-path:inset(0_100%_0_0)] group-hover:[clip-path:inset(0_0_0_0)] transition-[clip-path] duration-700',
    slide: 'translate-x-full group-hover:translate-x-0 transition-transform duration-700',
    zoom: 'scale-50 opacity-0 group-hover:scale-100 group-hover:opacity-100 transition-[transform,opacity] duration-700',
  };
  return (
    <>
      <div className={`${b} bg-gradient-to-br from-[#2a3a4a] to-[#101820]`} />
      <div className={`${b} bg-gradient-to-br from-[#5a4a2a] to-[#20180c] ease-out motion-reduce:translate-x-0 motion-reduce:scale-100 motion-reduce:opacity-60 motion-reduce:[clip-path:none] ${cls[type]}`} />
    </>
  );
}

// ------------------------------------------------------------------ filters

function FilterTab() {
  const project = useVideo((s) => s.project);
  const sel = useVideo((s) => s.sel);
  useVideo((s) => s.mediaRev);
  const selClip = sel.map((id) => project.clips.find((c) => c.id === id)).find((c) => c && (c.kind === 'video' || c.kind === 'image'));
  const sample = rt(selClip?.mediaId)?.thumb ?? project.media.map((m) => rt(m.id)?.thumb).find(Boolean);
  const cur = selClip ? (selClip.filter ?? 'None') : null;
  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-3">
      <Target need="visual" />
      <div className="grid grid-cols-3 gap-2">
        {FILTERS.map((f) => (
          <button key={f.id} draggable onDragStart={(e) => fxDrag(e, { kind: 'filter', id: f.id })} onClick={() => applyFilterSel(f.id)} title={f.label}
            className="press group flex cursor-grab flex-col gap-1 active:cursor-grabbing">
            <div className={`relative aspect-square w-full overflow-hidden rounded-md ring-1 ${cur === f.label ? 'ring-2 ring-fg' : 'ring-line group-hover:ring-line-2'}`}>
              {sample ? <img src={sample} alt="" draggable={false} className="h-full w-full object-cover" style={{ filter: f.css }} />
                : <div className="h-full w-full bg-[linear-gradient(135deg,#d9a35b,#3d6f8f_55%,#1b2a33)]" style={{ filter: f.css }} />}
            </div>
            <span className={`truncate text-center text-[11px] ${cur === f.label ? 'text-fg' : 'text-dim'}`}>{f.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ effects

function EffectTab() {
  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-3">
      <Target need="any" />
      <div className="flex flex-col gap-1">
        {EFFECTS.map((f) => (
          <button key={f.id} draggable onDragStart={(e) => fxDrag(e, { kind: 'effect', id: f.id })} onClick={() => applyEffectSel(f.id)}
            className="press flex cursor-grab items-center gap-2.5 rounded-md px-2 py-2 text-left hover:bg-panel-2 active:cursor-grabbing">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-md bg-panel-2 text-dim"><Sparkles size={13} /></span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[12px] text-fg">{f.label}</span>
              <span className="block truncate text-[10.5px] text-faint">{f.hint}</span>
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ panel

type Tab = 'media' | 'audio' | 'text' | 'transitions' | 'filters' | 'effects';
const TABS: { id: Tab; label: string; icon: ReactNode }[] = [
  { id: 'media', label: 'Media', icon: <Film size={15} /> },
  { id: 'audio', label: 'Audio', icon: <Music size={15} /> },
  { id: 'text', label: 'Text', icon: <Type size={15} /> },
  { id: 'transitions', label: 'Transitions', icon: <Layers size={15} /> },
  { id: 'filters', label: 'Filters', icon: <SlidersHorizontal size={15} /> },
  { id: 'effects', label: 'Effects', icon: <Sparkles size={15} /> },
];

export default function Library() {
  const [tab, setTab] = useState<Tab>('media');
  return (
    <div className="flex h-full min-h-0 flex-col border-r border-line bg-panel">
      <div role="tablist" aria-label="Assets" className="grid shrink-0 grid-cols-6 border-b border-line px-1 pt-1">
        {TABS.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)} title={t.label}
            className={`relative flex flex-col items-center gap-1 px-0.5 pb-2 pt-1.5 text-[10.5px] transition-colors ${tab === t.id ? 'text-fg' : 'text-faint hover:text-dim'}`}>
            {t.icon}
            <span className="max-w-full truncate">{t.label}</span>
            {tab === t.id && <span className="absolute inset-x-2 bottom-0 h-[2px] rounded-full bg-fg" />}
          </button>
        ))}
      </div>
      {tab === 'media' && <MediaTab />}
      {tab === 'audio' && <AudioTab />}
      {tab === 'text' && <TextTab />}
      {tab === 'transitions' && <TransitionTab />}
      {tab === 'filters' && <FilterTab />}
      {tab === 'effects' && <EffectTab />}
    </div>
  );
}
