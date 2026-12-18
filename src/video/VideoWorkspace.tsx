import { useEffect, useState } from 'react';
import { ArrowLeft, Undo2, Redo2, FolderOpen, Save, Upload, Download } from 'lucide-react';
import { useVideo, undo, redo, edit, save, load, toast } from './store';
import { splitAtPlayhead, deleteSelected, addTitle } from './actions';
import { saveBlob } from './export';
import Preview, { togglePlay, step } from './Preview';
import Timeline from './Timeline';
import Library, { pickMedia } from './Library';
import Inspector from './Inspector';
import ExportDialog from './ExportDialog';
import { IconBtn, Btn } from '../components/ui';
import { setTime } from './store';
import { projectDuration } from './model';

export { save, load } from './store';
export { exportFrames, exportVideo, exportMp4, exportWebm, mixAudio } from './export';
export { useVideo } from './store';

async function openProjectFile() {
  const i = document.createElement('input');
  i.type = 'file'; i.accept = '.json,.wevideo,application/json';
  i.onchange = async () => {
    const f = i.files?.[0];
    if (!f) return;
    try { await load(await f.text()); toast(`Opened ${f.name}`); } catch (e) { toast((e as Error).message); }
  };
  i.click();
}

export default function VideoWorkspace({ onExit }: { onExit: () => void }) {
  const name = useVideo((s) => s.project.name);
  const canUndo = useVideo((s) => s.past.length > 0);
  const canRedo = useVideo((s) => s.future.length > 0);
  const toastMsg = useVideo((s) => s.toast);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (exporting || t.closest('input, textarea, select, [contenteditable]')) return;
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      if (mod && k === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
      else if (mod && k === 'y') { e.preventDefault(); redo(); }
      else if (mod && k === 's') { e.preventDefault(); saveBlob(new Blob([save()], { type: 'application/json' }), `${useVideo.getState().project.name}.wevideo`, 'West Edit video', 'wevideo'); }
      else if (mod) return;
      else if (e.code === 'Space') { e.preventDefault(); togglePlay(); }
      else if (k === 's' || k === 'c') splitAtPlayhead();
      else if (k === 't') addTitle();
      else if (k === 'delete' || k === 'backspace') deleteSelected(e.shiftKey);
      else if (k === 'arrowleft') step(e.shiftKey ? -10 : -1);
      else if (k === 'arrowright') step(e.shiftKey ? 10 : 1);
      else if (k === 'home') setTime(0);
      else if (k === 'end') setTime(projectDuration(useVideo.getState().project));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [exporting]);

  // stop playback when leaving
  useEffect(() => () => { useVideo.setState({ playing: false }); }, []);

  return (
    <div className="fade-in flex h-full w-full flex-col bg-bg text-fg">
      <header className="flex h-12 shrink-0 items-center gap-1 border-b border-line bg-panel px-2">
        <IconBtn title="Back to home" onClick={onExit}><ArrowLeft size={16} /></IconBtn>
        <input value={name} aria-label="Project name" onChange={(e) => useVideo.setState((s) => ({ project: { ...s.project, name: e.target.value } }))}
          onBlur={(e) => { const v = e.target.value.trim() || 'Untitled video'; edit((p) => { p.name = v; }); }}
          className="ml-1 h-8 w-56 rounded-md bg-transparent px-2 text-[13px] font-medium outline-none hover:bg-panel-2 focus:bg-panel-2" />
        <div className="mx-1.5 h-4 w-px bg-line-2" />
        <IconBtn title="Undo (Ctrl+Z)" disabled={!canUndo} onClick={undo}><Undo2 size={15} /></IconBtn>
        <IconBtn title="Redo (Ctrl+Shift+Z)" disabled={!canRedo} onClick={redo}><Redo2 size={15} /></IconBtn>
        <div className="mx-1.5 h-4 w-px bg-line-2" />
        <IconBtn title="Import media" onClick={pickMedia}><Upload size={15} /></IconBtn>
        <IconBtn title="Open project" onClick={openProjectFile}><FolderOpen size={15} /></IconBtn>
        <IconBtn title="Save project (Ctrl+S)" onClick={() => saveBlob(new Blob([save()], { type: 'application/json' }), `${name}.wevideo`, 'West Edit video', 'wevideo')}><Save size={15} /></IconBtn>
        <div className="flex-1" />
        <Btn primary onClick={() => setExporting(true)} className="h-8"><Download size={14} />Export</Btn>
      </header>

      <div className="grid min-h-0 flex-1" style={{ gridTemplateColumns: '288px minmax(0,1fr) 288px', gridTemplateRows: 'minmax(0,1fr) minmax(220px, 38%)' }}>
        <div className="min-h-0"><Library /></div>
        <div className="min-h-0 min-w-0"><Preview /></div>
        <div className="min-h-0"><Inspector /></div>
        <div className="col-span-3 min-h-0"><Timeline /></div>
      </div>

      {toastMsg && (
        <div key={toastMsg} className="ai-in pointer-events-none fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-lg border border-line-2 bg-panel-2 px-3.5 py-2 text-[12.5px] text-fg shadow-xl">{toastMsg}</div>
      )}
      {exporting && <ExportDialog onClose={() => setExporting(false)} />}
    </div>
  );
}
