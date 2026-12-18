import { useEditor } from '../store';
import { useEffect, useMemo, useState } from 'react';
import {
  Plus, Upload, Home, Clapperboard, ImagePlay, LayoutGrid, Folder, FolderPlus, Search, MoreVertical, Pencil, Copy, Trash2, FolderInput,
  ArrowDownUp, History, X, ImageIcon, ChevronRight, Settings,
} from 'lucide-react';
import Logo from './Logo';
import NewProjectDialog from './NewProjectDialog';
import Dialog, { inputCls } from './Dialog';
import {
  useWorkspace, openProject, importFiles, renameProject, deleteProject, duplicateProject, moveToFolder,
  createFolder, deleteFolder, type ProjectMeta,
} from '../engine/projects';
import { pickFiles } from '../engine/io';
import { openDialog } from '../engine/commands';
import { Select } from './Menu';

type Section = { kind: 'recent' } | { kind: 'all' } | { kind: 'folder'; name: string };
type Sort = 'updated' | 'name' | 'created' | 'size';

const ago = (t: number) => {
  const s = (Date.now() - t) / 1000;
  if (s < 60) return 'Just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)} d ago`;
  return new Date(t).toLocaleDateString();
};

let entered = false;

export default function HomeScreen() {
  const { projects, folders, tabs, lastTabs } = useWorkspace();
  const [section, setSection] = useState<Section>({ kind: 'recent' });
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<Sort>('updated');
  const [newOpen, setNewOpen] = useState(false);
  const [menu, setMenu] = useState<string | null>(null);
  const [rename, setRename] = useState<ProjectMeta | null>(null);
  const [folderDlg, setFolderDlg] = useState(false);
  const [dropping, setDropping] = useState(false);
  const [first] = useState(() => { const f = !entered; entered = true; return f; }); // assemble once per launch
  // cards rise in on first view only, never on search or sort
  const [intro, setIntro] = useState(true);
  useEffect(() => { const t = setTimeout(() => setIntro(false), 700); return () => clearTimeout(t); }, []);
  const [busy, setBusy] = useState(false);
  const [dismissRecovery, setDismissRecovery] = useState(false);

  const folder = section.kind === 'folder' ? section.name : null;
  const list = useMemo(() => {
    let l = projects.filter((p) => p.name.toLowerCase().includes(query.trim().toLowerCase()));
    if (section.kind === 'folder') l = l.filter((p) => p.folder === section.name);
    const by: Record<Sort, (a: ProjectMeta, b: ProjectMeta) => number> = {
      updated: (a, b) => b.updated - a.updated, created: (a, b) => b.created - a.created,
      name: (a, b) => a.name.localeCompare(b.name), size: (a, b) => b.width * b.height - a.width * a.height,
    };
    l = [...l].sort(by[sort]);
    if (section.kind === 'recent') l = l.slice(0, 24);
    return l;
  }, [projects, query, section, sort]);

  const doImport = async (files: File[]) => {
    if (!files.length) return;
    setBusy(true);
    const ids = await importFiles(files, folder);
    setBusy(false);
    if (ids.length === 1) openProject(ids[0]);
  };

  const recovery = !dismissRecovery && !tabs.length && lastTabs.length > 0;
  const isHome = section.kind === 'recent';
  const title = isHome ? 'Home' : section.kind === 'all' ? 'All projects' : section.name;
  const shown = isHome ? list.slice(0, 10) : list;

  const nav = (active: boolean) => `flex h-9 w-full items-center gap-3 rounded-lg px-3 text-left text-[13px] transition-colors ${active ? 'bg-panel-3 text-fg' : 'text-dim hover:bg-panel-2 hover:text-fg'}`;

  const openMotion = async (gif: boolean) => {
    const { startProject } = await import('../video/store');
    startProject(gif);
    useEditor.getState().set({ view: 'video' });
  };
  const quick = [
    { icon: Plus, title: 'New image', sub: 'Blank canvas, any size', run: () => setNewOpen(true) },
    { icon: ImagePlay, title: 'New GIF', sub: 'Frames, titles, loop, export GIF', run: () => openMotion(true) },
    { icon: Clapperboard, title: 'New video', sub: 'Timeline, titles, sound, MP4', run: () => openMotion(false) },
    { icon: Upload, title: 'Open images', sub: 'PNG, JPG, WebP, .wedit', run: async () => doImport(await pickFiles()) },
    ...(recovery ? [{ icon: History, title: 'Continue editing', sub: `${lastTabs.length} document${lastTabs.length > 1 ? 's' : ''} from last session`, run: async () => { for (const id of lastTabs) await openProject(id); } }] : []),
  ];

  return (
    <div
      className="flex h-full bg-bg"
      onDragOver={(e) => { e.preventDefault(); setDropping(true); }}
      onDragLeave={(e) => { if (e.currentTarget === e.target) setDropping(false); }}
      onDrop={(e) => { e.preventDefault(); setDropping(false); doImport([...e.dataTransfer.files]); }}
    >
      {/* sidebar */}
      <aside className={`${first ? 'enter-left' : ''} flex w-[232px] shrink-0 flex-col border-r border-line bg-panel`}>
        <div className="flex h-16 items-center gap-3 px-5">
          <Logo size={28} />
          <span className="font-display text-[15px] font-semibold">West Edit</span>
        </div>
        <nav className="flex flex-col gap-0.5 px-3 pt-2">
          <button className={nav(section.kind === 'recent')} onClick={() => setSection({ kind: 'recent' })}><Home className="h-[18px] w-[18px]" strokeWidth={1.75} />Home</button>
          <button className={nav(section.kind === 'all')} onClick={() => setSection({ kind: 'all' })}><LayoutGrid className="h-[18px] w-[18px]" strokeWidth={1.75} />All projects<span className="ml-auto text-[12px] text-faint">{projects.length}</span></button>
        </nav>
        <div className="mt-6 flex items-center justify-between px-6 pb-2 text-[12px] font-medium text-faint">
          Folders
          <button title="New folder" onClick={() => setFolderDlg(true)} className="grid h-6 w-6 place-items-center rounded-md hover:bg-panel-2 hover:text-fg"><FolderPlus className="h-4 w-4" strokeWidth={1.75} /></button>
        </div>
        <div className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto px-3">
          {folders.length === 0 && <div className="px-3 py-1 text-[12.5px] text-faint">No folders yet</div>}
          {folders.map((f) => (
            <div key={f} className="group relative"
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => { const id = e.dataTransfer.getData('text/ilab-project'); if (id) { e.stopPropagation(); moveToFolder(id, f); } }}>
              <button className={nav(section.kind === 'folder' && section.name === f)} onClick={() => setSection({ kind: 'folder', name: f })}>
                <Folder className="h-[18px] w-[18px]" strokeWidth={1.75} /><span className="truncate">{f}</span>
                <span className="ml-auto text-[12px] text-faint group-hover:hidden">{projects.filter((p) => p.folder === f).length}</span>
              </button>
              <button title="Delete folder (projects are kept)" onClick={() => { deleteFolder(f); if (folder === f) setSection({ kind: 'all' }); }}
                className="absolute right-2 top-2 hidden h-5 w-5 place-items-center rounded text-faint hover:text-fg group-hover:grid"><X className="h-3.5 w-3.5" /></button>
            </div>
          ))}
        </div>
        <div className="border-t border-line p-3">
          <button className={nav(false)} onClick={() => openDialog('settings')}><Settings className="h-[18px] w-[18px]" strokeWidth={1.75} />Settings<span className="ml-auto text-[11px] text-faint">Ctrl+,</span></button>
        </div>
      </aside>

      {/* main */}
      <main className={`${first ? 'enter-up' : ''} relative flex min-w-0 flex-1 flex-col`}>
        <header className="flex h-16 shrink-0 items-center gap-3 px-10">
          <h1 className="text-[22px] font-semibold">{title}</h1>
          <div className="ml-auto flex h-9 w-80 items-center gap-2.5 rounded-lg border border-line-2 bg-panel px-3 transition-colors focus-within:border-faint">
            <Search className="h-4 w-4 text-faint" strokeWidth={1.75} />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search projects" className="min-w-0 flex-1 bg-transparent text-[13px] outline-none placeholder:text-faint" />
          </div>
          <div className="flex items-center gap-2 text-dim">
            <ArrowDownUp className="h-4 w-4" strokeWidth={1.75} />
            <Select<Sort> value={sort} onChange={setSort} className="h-9 w-[150px] text-[13px]" title="Sort projects"
              options={[{ value: 'updated', label: 'Last edited' }, { value: 'created', label: 'Date created' }, { value: 'name', label: 'Name' }, { value: 'size', label: 'Dimensions' }]} />
          </div>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto px-10 pb-10 pt-4">
          {isHome && !query && (
            <section className="mb-10">
              <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))' }}>
                {quick.map((q, i) => (
                  <button key={q.title} onClick={q.run} style={intro ? { animationDelay: `${i * 30}ms` } : undefined}
                    className={`${intro ? 'ai-in' : ''} press group flex items-center gap-4 rounded-xl border border-line bg-panel p-4 text-left hover:border-line-2 hover:bg-panel-2`}>
                    <span className="grid h-11 w-11 shrink-0 place-items-center rounded-lg bg-panel-3 text-fg transition-colors group-hover:bg-accent group-hover:text-on-accent">
                      <q.icon className="h-5 w-5" strokeWidth={1.75} />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-[14px] font-semibold">{q.title}</span>
                      <span className="mt-0.5 block truncate text-[12.5px] text-dim">{q.sub}</span>
                    </span>
                  </button>
                ))}
              </div>
              {recovery && (
                <button onClick={() => setDismissRecovery(true)} className="mt-2 text-[12px] text-faint hover:text-dim">Dismiss last session</button>
              )}
            </section>
          )}

          {isHome && shown.length > 0 && (
            <div className="mb-4 flex items-center">
              <h2 className="text-[16px] font-semibold">Recent projects</h2>
              {projects.length > shown.length && (
                <button onClick={() => setSection({ kind: 'all' })} className="ml-auto flex items-center gap-1 text-[13px] text-dim hover:text-fg">See all<ChevronRight className="h-4 w-4" /></button>
              )}
            </div>
          )}

          {shown.length === 0 ? (
            <div className="grid place-items-center rounded-xl border border-dashed border-line-2 py-20">
              <div className="flex max-w-sm flex-col items-center gap-3 text-center">
                <ImageIcon className="h-9 w-9 text-faint" strokeWidth={1.5} />
                <div className="text-[15px] font-semibold">{query ? 'No matching projects' : 'Drop images here to start'}</div>
                <div className="text-[13px] leading-relaxed text-dim">PNG, JPG, WebP or .wedit files. Drop several at once; each becomes its own project.</div>
              </div>
            </div>
          ) : (
            <div className="grid gap-4" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))' }}>
              {shown.map((p, i) => (
                <div key={p.id} style={intro ? { animationDelay: `${60 + Math.min(i, 8) * 30}ms` } : undefined} className={`${intro ? 'ai-in' : ''} group relative overflow-visible rounded-xl border border-line bg-panel transition-colors hover:border-line-2`} draggable onDragStart={(e) => e.dataTransfer.setData('text/ilab-project', p.id)}>
                  <button onClick={() => openProject(p.id)}
                    className="block aspect-[16/10] w-full overflow-hidden rounded-t-xl"
                    style={{ background: 'repeating-conic-gradient(#121212 0 25%, #181818 0 50%) 0 0/14px 14px' }}>
                    <img src={p.thumb} alt="" className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]" draggable={false} />
                  </button>
                  <div className="flex items-center gap-2 px-3.5 py-3">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[13.5px] font-medium">{p.name}</div>
                      <div className="mt-1 flex items-center gap-1.5 text-[12px] text-faint">
                        <ImageIcon className="h-3.5 w-3.5" strokeWidth={1.75} />{p.width}×{p.height} · {ago(p.updated)}
                      </div>
                    </div>
                    <button title="More" onClick={() => setMenu(menu === p.id ? null : p.id)} className="grid h-8 w-8 place-items-center rounded-md text-dim hover:bg-panel-3 hover:text-fg">
                      <MoreVertical className="h-4 w-4" />
                    </button>
                  </div>
                  {p.folder && section.kind !== 'folder' && <div className="absolute left-2.5 top-2.5 rounded-md bg-black/70 px-2 py-0.5 text-[11px] text-dim backdrop-blur">{p.folder}</div>}
                  {menu === p.id && (<>
                    <div className="fixed inset-0 z-30" onClick={() => setMenu(null)} />
                    <div className="animate-pop absolute right-2 top-full z-40 -mt-1 w-52 rounded-lg border border-line-2 bg-panel-2 p-1 shadow-2xl shadow-black">
                      {[
                        { icon: Pencil, label: 'Rename', run: () => setRename(p) },
                        { icon: Copy, label: 'Duplicate', run: () => duplicateProject(p.id) },
                      ].map((it) => (
                        <button key={it.label} onClick={() => { setMenu(null); it.run(); }} className="flex h-8 w-full items-center gap-2.5 rounded-md px-2.5 hover:bg-panel-3"><it.icon className="h-4 w-4 text-dim" />{it.label}</button>
                      ))}
                      {(folders.length > 0 || p.folder) && <div className="my-1 border-t border-line-2" />}
                      {folders.filter((f) => f !== p.folder).map((f) => (
                        <button key={f} onClick={() => { setMenu(null); moveToFolder(p.id, f); }} className="flex h-8 w-full items-center gap-2.5 rounded-md px-2.5 hover:bg-panel-3"><FolderInput className="h-4 w-4 text-dim" /><span className="truncate">Move to {f}</span></button>
                      ))}
                      {p.folder && <button onClick={() => { setMenu(null); moveToFolder(p.id, null); }} className="flex h-8 w-full items-center gap-2.5 rounded-md px-2.5 hover:bg-panel-3"><FolderInput className="h-4 w-4 text-dim" />Remove from folder</button>}
                      <div className="my-1 border-t border-line-2" />
                      <button onClick={() => { setMenu(null); if (confirm(`Delete "${p.name}"? This cannot be undone.`)) deleteProject(p.id); }} className="flex h-8 w-full items-center gap-2.5 rounded-md px-2.5 text-red-400 hover:bg-panel-3"><Trash2 className="h-4 w-4" />Delete</button>
                    </div>
                  </>)}
                </div>
              ))}
            </div>
          )}
        </div>

        {(dropping || busy) && (
          <div className="drop-zone bg-black/60">
            <div className="flex flex-col items-center gap-2">
              <Upload className="h-5 w-5 text-dim" strokeWidth={1.5} />
              <div className="text-[14px] font-medium">{busy ? 'Importing…' : 'Drop to import'}</div>
              {!busy && <div className="text-[12px] text-faint">Each image becomes its own project</div>}
            </div>
          </div>
        )}
      </main>

      {newOpen && <NewProjectDialog onClose={() => setNewOpen(false)} folder={folder} />}
      {rename && <PromptDialog title="Rename project" initial={rename.name} onClose={() => setRename(null)} onSubmit={(v) => renameProject(rename.id, v)} />}
      {folderDlg && <PromptDialog title="New folder" initial="" onClose={() => setFolderDlg(false)} onSubmit={(v) => createFolder(v)} />}
    </div>
  );
}

export function PromptDialog({ title, initial, onClose, onSubmit, type = 'text', label }: {
  title: string; initial: string; onClose: () => void; onSubmit: (v: string) => void; type?: string; label?: string;
}) {
  const [v, setV] = useState(initial);
  const ok = () => { onSubmit(v); onClose(); };
  return (
    <Dialog title={title} onClose={onClose}>
      {label && <div className="mb-1.5 text-dim">{label}</div>}
      <input autoFocus type={type} className={inputCls} value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && ok()} onFocus={(e) => e.target.select()} />
      <div className="mt-4 flex justify-end gap-2">
        <button onClick={onClose} className="h-9 rounded-lg border border-line-2 px-4 hover:bg-panel-3">Cancel</button>
        <button onClick={ok} className="h-9 rounded-lg bg-accent px-5 font-medium text-on-accent hover:bg-accent-2">OK</button>
      </div>
    </Dialog>
  );
}
