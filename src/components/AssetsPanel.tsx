import LibraryPanel from './LibraryPanel';
import { useMemo, useState } from 'react';
import { Search, Plus, Folder, ChevronLeft } from 'lucide-react';
import { useWorkspace, openProject, importFiles, projectImage } from '../engine/projects';
import { pickFiles, placeImage } from '../engine/io';

/**
 * Left asset browser. Click opens a project in a tab; drag a thumbnail onto the
 * canvas (or double-click with Alt) to place it into the current document as a layer.
 */
export default function AssetsPanel() {
  const { projects, folders, active } = useWorkspace();
  const [tab, setTab] = useState<'images' | 'projects' | 'folders' | 'library'>('images');
  const [q, setQ] = useState('');
  const [folder, setFolder] = useState<string | null>(null);

  const list = useMemo(() => {
    let l = projects.filter((p) => p.name.toLowerCase().includes(q.toLowerCase()));
    if (tab === 'images') l = l.filter((p) => p.layers === 1);
    if (tab === 'folders') l = folder ? l.filter((p) => p.folder === folder) : [];
    return l;
  }, [projects, q, tab, folder]);

  const tabCls = (on: boolean) => `relative pb-2 transition-colors ${on ? 'text-fg after:absolute after:inset-x-0 after:-bottom-px after:h-0.5 after:rounded after:bg-accent' : 'text-dim hover:text-fg'}`;

  return (
    <div className="flex w-[232px] shrink-0 flex-col border-r border-line bg-panel">
      <div className="flex h-10 items-center justify-between px-3.5">
        <span className="font-medium">Assets</span>
        <button title="Import images" onClick={async () => importFiles(await pickFiles(), folder)} className="grid h-7 w-7 place-items-center rounded-md text-dim hover:bg-panel-2 hover:text-fg"><Plus className="h-4 w-4" /></button>
      </div>
      <div className="flex gap-3 border-b border-line px-3.5">
        <button className={tabCls(tab === 'images')} onClick={() => setTab('images')}>Images</button>
        <button className={tabCls(tab === 'projects')} onClick={() => setTab('projects')}>Projects</button>
        <button className={tabCls(tab === 'folders')} onClick={() => { setTab('folders'); setFolder(null); }}>Folders</button>
        <button className={tabCls(tab === 'library')} onClick={() => setTab('library')}>Library</button>
      </div>
      {tab === 'library' ? <div className="flex min-h-0 flex-1 flex-col pt-2.5"><LibraryPanel /></div> : (<>
      <div className="p-2.5">
        <div className="flex h-8 items-center gap-2 rounded-md border border-line-2 bg-bg px-2.5 focus-within:border-accent">
          <Search className="h-3.5 w-3.5 text-faint" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search assets…" className="min-w-0 flex-1 bg-transparent outline-none placeholder:text-faint" />
        </div>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-2.5 pb-3">
        {tab === 'folders' && !folder && (
          <div className="flex flex-col gap-0.5">
            {folders.length === 0 && <div className="px-1 py-2 text-faint">Create folders from the workspace.</div>}
            {folders.map((f) => (
              <button key={f} onClick={() => setFolder(f)} className="flex h-8 items-center gap-2 rounded-md px-2 text-dim hover:bg-panel-2 hover:text-fg">
                <Folder className="h-4 w-4" /><span className="flex-1 truncate text-left">{f}</span><span className="text-faint">{projects.filter((p) => p.folder === f).length}</span>
              </button>
            ))}
          </div>
        )}
        {tab === 'folders' && folder && (
          <button onClick={() => setFolder(null)} className="mb-2 flex items-center gap-1 text-dim hover:text-fg"><ChevronLeft className="h-3.5 w-3.5" />{folder}</button>
        )}
        <div className="grid grid-cols-2 gap-2">
          {list.map((p) => (
            <button key={p.id} title={`${p.name} — click to open, drag onto the canvas to place as a layer`}
              draggable onDragStart={(e) => e.dataTransfer.setData('text/ilab-project', p.id)}
              onClick={() => openProject(p.id)}
              className={`group aspect-square overflow-hidden rounded-md border transition-colors ${p.id === active ? 'border-accent' : 'border-line hover:border-line-2'}`}
              style={{ background: 'repeating-conic-gradient(#121212 0 25%, #181818 0 50%) 0 0/10px 10px' }}>
              <img src={p.thumb} alt={p.name} className="h-full w-full object-cover" draggable={false} />
            </button>
          ))}
        </div>
        {list.length === 0 && tab !== 'folders' && <div className="px-1 py-2 text-faint">{q ? 'No matches' : 'Nothing here yet'}</div>}
      </div>
      </>)}
    </div>
  );
}

/** Drop handler for the canvas: a dragged asset becomes a new layer in the open document. */
export async function placeProjectAsset(id: string) {
  const c = await projectImage(id);
  const meta = useWorkspace.getState().projects.find((p) => p.id === id);
  if (c) await placeImage(c, meta?.name ?? 'Placed');
}
