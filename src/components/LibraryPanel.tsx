import { useEffect, useRef, useState } from 'react';
import { Search, Loader2, ExternalLink } from 'lucide-react';
import { placeHit, type ImageHit } from '../ai/tools';
import { Segmented } from './ui';
import { useEditor } from '../store';

/**
 * Free picture library: Openverse and Wikimedia Commons, both openly licensed.
 * Click a picture to add it as a layer, or drag it onto the canvas. The layer is
 * named with title, creator and licence so credit is never lost.
 */
type Source = 'openverse' | 'commons';
const SUGGEST = ['mountains', 'texture paper', 'clouds sky', 'flowers', 'city night', 'ocean', 'portrait', 'grain film'];

/* eslint-disable @typescript-eslint/no-explicit-any */
async function search(q: string, src: Source, page: number, signal: AbortSignal): Promise<ImageHit[]> {
  if (src === 'openverse') {
    const r = await fetch(`https://api.openverse.org/v1/images/?q=${encodeURIComponent(q)}&page_size=20&page=${page}&mature=false&license_type=modification`, { signal });
    if (!r.ok) throw new Error(r.status === 429 ? 'Too many searches. Wait a minute.' : `Search failed (${r.status})`);
    return ((await r.json()).results ?? []).map((x: any) => ({
      id: `ov:${x.id}`, title: x.title || 'Untitled', thumb: x.thumbnail, url: x.url, w: x.width ?? 0, h: x.height ?? 0,
      creator: x.creator || 'unknown', license: `${(x.license ?? '').toUpperCase()} ${x.license_version ?? ''}`.trim(), page: x.foreign_landing_url,
    }));
  }
  const u = `https://commons.wikimedia.org/w/api.php?action=query&format=json&origin=*&generator=search&gsrnamespace=6&gsrlimit=20&gsroffset=${(page - 1) * 20}`
    + `&gsrsearch=${encodeURIComponent(`filetype:bitmap ${q}`)}&prop=imageinfo&iiprop=url|size|extmetadata&iiurlwidth=360`;
  const r = await fetch(u, { signal });
  if (!r.ok) throw new Error(`Search failed (${r.status})`);
  const pages = Object.values((await r.json()).query?.pages ?? {}) as any[];
  const strip = (h?: string) => (h ?? '').replace(/<[^>]+>/g, '').trim();
  return pages.sort((a, b) => a.index - b.index).map((p) => {
    const ii = p.imageinfo?.[0] ?? {}, md = ii.extmetadata ?? {};
    return {
      id: `wc:${p.pageid}`, title: strip(md.ObjectName?.value) || p.title.replace(/^File:|\.\w+$/g, ''), thumb: ii.thumburl, url: ii.url, w: ii.width ?? 0, h: ii.height ?? 0,
      creator: strip(md.Artist?.value) || 'unknown', license: strip(md.LicenseShortName?.value) || 'see source', page: ii.descriptionurl,
    } as ImageHit;
  }).filter((h) => h.thumb);
}

export default function LibraryPanel() {
  const [q, setQ] = useState('');
  const [src, setSrc] = useState<Source>('openverse');
  const [hits, setHits] = useState<ImageHit[]>([]);
  const [page, setPage] = useState(1);
  const [state, setState] = useState<'idle' | 'busy' | 'more' | string>('idle');
  const [adding, setAdding] = useState<string | null>(null);
  const ctl = useRef<AbortController | null>(null);
  const hasDoc = useEditor((s) => s.hasDoc);

  const run = async (query: string, p = 1) => {
    if (!query.trim()) return;
    ctl.current?.abort(); ctl.current = new AbortController();
    setState(p === 1 ? 'busy' : 'more');
    try {
      const r = await search(query.trim(), src, p, ctl.current.signal);
      setHits((old) => (p === 1 ? r : [...old, ...r])); setPage(p); setState(r.length ? 'idle' : p === 1 ? 'Nothing found. Try other words.' : 'idle');
    } catch (e) { if ((e as Error).name !== 'AbortError') setState((e as Error).message); }
  };
  useEffect(() => { if (q) run(q); }, [src]); // eslint-disable-line react-hooks/exhaustive-deps

  const add = async (h: ImageHit) => {
    if (!hasDoc) { useEditor.getState().set({ status: 'Open or create a document first' }); return; }
    setAdding(h.id);
    try { await placeHit(h); } catch (e) { useEditor.getState().set({ status: (e as Error).message }); }
    setAdding(null);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <form className="px-3 pb-2" onSubmit={(e) => { e.preventDefault(); run(q); }}>
        <label className="flex h-8 items-center gap-2 rounded-md bg-bg px-2.5 ring-1 ring-line-2 focus-within:ring-faint">
          <Search className="h-3.5 w-3.5 text-faint" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search free pictures" className="min-w-0 flex-1 bg-transparent text-[12.5px] outline-none placeholder:text-faint" />
          {state === 'busy' && <Loader2 className="h-3.5 w-3.5 animate-spin text-faint" />}
        </label>
        <div className="mt-2"><Segmented value={src} onChange={(v) => setSrc(v as Source)} options={[{ value: 'openverse', label: 'Openverse' }, { value: 'commons', label: 'Wikimedia' }]} /></div>
      </form>
      <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-3" onScroll={(e) => {
        const el = e.currentTarget;
        if (state === 'idle' && hits.length && el.scrollTop + el.clientHeight > el.scrollHeight - 200) run(q, page + 1);
      }}>
        {!hits.length && state === 'idle' && (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {SUGGEST.map((s) => <button key={s} onClick={() => { setQ(s); run(s); }} className="press rounded-full px-2.5 py-1 text-[12px] text-dim ring-1 ring-line-2 hover:text-fg">{s}</button>)}
          </div>
        )}
        {state !== 'idle' && state !== 'busy' && state !== 'more' && <div className="py-2 text-[12.5px] text-dim">{state}</div>}
        <div className="columns-2 gap-2">
          {hits.map((h, i) => (
            <button key={h.id} title={`${h.title}\n${h.creator} · ${h.license}\nClick to add, or drag onto the canvas`}
              draggable onDragStart={(e) => e.dataTransfer.setData('text/westedit-hit', JSON.stringify(h))}
              onClick={() => add(h)}
              style={{ animationDelay: `${Math.min(i % 24, 12) * 25}ms` }}
              className="ai-in group relative mb-2 block w-full overflow-hidden rounded-md bg-panel-2 ring-1 ring-line">
              <img src={h.thumb} alt={h.title} loading="lazy" referrerPolicy="no-referrer" className="block w-full transition-transform duration-300 group-hover:scale-[1.04]"
                style={h.w && h.h ? { aspectRatio: `${h.w}/${h.h}` } : undefined}
                onError={(e) => { (e.currentTarget.parentElement as HTMLElement).style.display = 'none'; }} />
              <div className="pointer-events-none absolute inset-x-0 bottom-0 translate-y-1 bg-gradient-to-t from-black/85 to-transparent px-2 pb-1.5 pt-5 text-left opacity-0 transition-all duration-200 group-hover:translate-y-0 group-hover:opacity-100">
                <div className="truncate text-[11px] text-fg">{h.creator}</div>
                <div className="truncate text-[10.5px] text-dim">{h.license}</div>
              </div>
              {adding === h.id && <div className="absolute inset-0 grid place-items-center bg-black/50"><Loader2 className="h-4 w-4 animate-spin" /></div>}
            </button>
          ))}
        </div>
        {state === 'more' && <div className="grid place-items-center py-3"><Loader2 className="h-4 w-4 animate-spin text-faint" /></div>}
        {hits.length > 0 && (
          <a href={src === 'openverse' ? 'https://openverse.org' : 'https://commons.wikimedia.org'} target="_blank" rel="noreferrer"
            className="mt-1 flex items-center gap-1 text-[11.5px] text-faint hover:text-dim">Openly licensed. Check each picture's licence before you publish <ExternalLink className="h-3 w-3" /></a>
        )}
      </div>
    </div>
  );
}
