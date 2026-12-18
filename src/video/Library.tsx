import { useEffect, useRef, useState } from 'react';
import { Upload, Film, Music, Image as ImageIcon, Search, Play, Pause, Plus, Loader2, ExternalLink } from 'lucide-react';
import { useVideo, importFiles, addMedia, toast, edit } from './store';
import { rt, fetchRemote, forget } from './media';
import { appendMedia, placeMedia } from './actions';
import { searchSounds, SOUND_MIME, MEDIA_MIME, type Sound } from './sounds';
import { Segmented } from '../components/ui';
import { fmt, inputCls } from './parts';

function pick(accept: string, multiple = true) {
  return new Promise<File[]>((res) => {
    const i = document.createElement('input');
    i.type = 'file'; i.accept = accept; i.multiple = multiple;
    i.onchange = () => res([...(i.files ?? [])]);
    i.click();
  });
}

export const pickMedia = async () => importFiles(await pick('video/*,audio/*,image/*'));

function Bin() {
  const media = useVideo((s) => s.project.media);
  const clips = useVideo((s) => s.project.clips);
  useVideo((s) => s.mediaRev);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);

  const run = async (files: File[]) => { setBusy(true); try { await importFiles(files); } finally { setBusy(false); } };

  return (
    <div
      className="relative flex min-h-0 flex-1 flex-col"
      onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); setOver(true); } }}
      onDragLeave={(e) => { if (e.currentTarget === e.target) setOver(false); }}
      onDrop={(e) => { e.preventDefault(); setOver(false); run([...e.dataTransfer.files]); }}
    >
      <div className="p-3">
        <button onClick={async () => run(await pick('video/*,audio/*,image/*'))}
          className="press flex h-9 w-full items-center justify-center gap-2 rounded-lg border border-line-2 text-[13px] text-fg hover:bg-panel-2">
          {busy ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />} Import media
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
        {!media.length && <p className="px-1 pt-6 text-center text-[12.5px] leading-relaxed text-faint">Drop video, audio or image files here.<br />Drag them onto the timeline, or double-click to append.</p>}
        <div className="grid grid-cols-2 gap-2">
          {media.map((m) => {
            const r = rt(m.id);
            const used = clips.some((c) => c.mediaId === m.id);
            return (
              <div key={m.id} draggable={!!r} title={m.credit ? `${m.credit.title} — ${m.credit.creator} (${m.credit.license})` : m.name}
                onDragStart={(e) => { e.dataTransfer.setData(MEDIA_MIME, m.id); e.dataTransfer.effectAllowed = 'copy'; }}
                onDoubleClick={() => r && appendMedia(m.id)}
                className="ai-pop group relative overflow-hidden rounded-lg border border-line bg-bg hover:border-line-2">
                <div className="relative grid aspect-video place-items-center bg-panel-2">
                  {r?.thumb ? <img src={r.thumb} alt="" className="h-full w-full object-cover" draggable={false} />
                    : m.kind === 'audio' && r?.peaks ? <MiniWave peaks={r.peaks} /> : m.kind === 'audio' ? <Music size={18} className="text-faint" /> : <Film size={18} className="text-faint" />}
                  <span className="absolute left-1.5 top-1.5 grid h-5 w-5 place-items-center rounded bg-black/70 text-dim">
                    {m.kind === 'video' ? <Film size={11} /> : m.kind === 'audio' ? <Music size={11} /> : <ImageIcon size={11} />}
                  </span>
                  {m.duration > 0 && <span className="absolute bottom-1 right-1.5 rounded bg-black/70 px-1 text-[10.5px] tabular-nums text-dim">{fmt(m.duration).slice(0, 5)}</span>}
                  {!r && <span className="absolute inset-0 grid place-items-center bg-black/70 text-[11px] text-[#e5a0a0]">Missing</span>}
                </div>
                <div className="flex items-center gap-1 px-2 py-1.5">
                  <span className="min-w-0 flex-1 truncate text-[11.5px] text-dim">{m.name}</span>
                  {!used && (
                    <button title="Remove from bin" className="text-[11px] text-faint opacity-0 hover:text-fg group-hover:opacity-100"
                      onClick={() => { edit((p) => { p.media = p.media.filter((x) => x.id !== m.id); }); forget(m.id); }}>✕</button>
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
  const n = 48, step = peaks.length / n;
  const bars = Array.from({ length: n }, (_, i) => { let m = 0; for (let j = Math.floor(i * step); j < Math.floor((i + 1) * step); j++) m = Math.max(m, peaks[j]); return m; });
  return (
    <div className="flex h-10 w-full items-center gap-px px-2">
      {bars.map((b, i) => <span key={i} className="flex-1 rounded-full bg-dim/70" style={{ height: `${Math.max(4, b * 100)}%` }} />)}
    </div>
  );
}

let player: HTMLAudioElement | null = null;

function Sounds() {
  const [q, setQ] = useState('');
  const [results, setResults] = useState<Sound[]>([]);
  const [state, setState] = useState<'idle' | 'loading' | 'error'>('idle');
  const [err, setErr] = useState('');
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [adding, setAdding] = useState<string | null>(null);
  const ac = useRef<AbortController | null>(null);

  useEffect(() => () => { player?.pause(); }, []);

  const search = async (query: string) => {
    if (!query.trim()) return;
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
      <form className="relative p-3" onSubmit={(e) => { e.preventDefault(); search(q); }}>
        <Search size={13} className="pointer-events-none absolute left-5.5 top-1/2 -translate-y-1/2 text-faint" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search Openverse sounds" className={`${inputCls} pl-8`} />
      </form>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
        {state === 'loading' && <div className="flex justify-center py-6 text-faint"><Loader2 size={16} className="animate-spin" /></div>}
        {state === 'error' && <p className="px-2 py-4 text-[12.5px] text-[#e5a0a0]">{err}</p>}
        {state === 'idle' && !results.length && <p className="px-3 pt-6 text-center text-[12.5px] leading-relaxed text-faint">Openly licensed music and effects from Openverse. Drag a result onto an audio track.</p>}
        {state !== 'loading' && results.map((s, i) => (
          <div key={s.id} draggable onDragStart={(e) => { e.dataTransfer.setData(SOUND_MIME, JSON.stringify(s)); e.dataTransfer.effectAllowed = 'copy'; }}
            className="ai-in group flex items-center gap-2 rounded-lg px-1.5 py-1.5 hover:bg-panel-2" style={{ animationDelay: `${Math.min(i, 12) * 18}ms` }}>
            <button onClick={() => toggle(s)} title={playingId === s.id ? 'Stop preview' : 'Preview'}
              className="press grid h-7 w-7 shrink-0 place-items-center rounded-full border border-line-2 text-dim hover:text-fg">
              {playingId === s.id ? <Pause size={12} /> : <Play size={12} className="translate-x-px" />}
            </button>
            <div className="min-w-0 flex-1">
              <div className="truncate text-[12.5px] text-fg">{s.title}</div>
              <div className="flex items-center gap-1 truncate text-[11px] text-faint">
                <span className="truncate">{s.credit.creator}</span>
                <span>·</span>
                <a href={s.credit.licenseUrl || s.credit.landing} target="_blank" rel="noreferrer" className="inline-flex shrink-0 items-center gap-0.5 hover:text-fg" onClick={(e) => e.stopPropagation()}>
                  {s.credit.license}<ExternalLink size={9} />
                </a>
                {s.duration > 0 && <><span>·</span><span className="tabular-nums">{fmt(s.duration).slice(0, 5)}</span></>}
              </div>
            </div>
            <button title="Add at playhead" onClick={() => add(s)} className="grid h-7 w-7 shrink-0 place-items-center rounded-md text-faint hover:bg-panel-3 hover:text-fg">
              {adding === s.id ? <Loader2 size={13} className="animate-spin" /> : <Plus size={14} />}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function Library() {
  const [tab, setTab] = useState<'media' | 'sounds'>('media');
  return (
    <div className="flex h-full min-h-0 flex-col border-r border-line bg-panel">
      <div className="border-b border-line p-2">
        <Segmented value={tab} onChange={setTab} options={[{ value: 'media', label: 'Media' }, { value: 'sounds', label: 'Sounds' }]} />
      </div>
      {tab === 'media' ? <Bin /> : <Sounds />}
    </div>
  );
}
