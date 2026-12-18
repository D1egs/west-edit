import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, FolderOpen, Save, Upload, Download, Keyboard } from 'lucide-react';
import { useVideo, edit, save, load, toast, undo, redo, setTime, settle } from './store';
import {
  splitAtPlayhead, deleteSelected, addTitle, duplicateSelected, trimToPlayhead, selectAll,
} from './actions';
import { saveBlob } from './export';
import Preview, { togglePlay, step } from './Preview';
import Timeline from './Timeline';
import Library, { pickMedia } from './Library';
import Inspector from './Inspector';
import ExportDialog from './ExportDialog';
import { IconBtn, Btn } from '../components/ui';
import { useMenu, type MenuItem } from '../components/Menu';
import { projectDuration, clamp } from './model';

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

const saveProject = () => saveBlob(new Blob([save()], { type: 'application/json' }), `${useVideo.getState().project.name}.wevideo`, 'West Edit video', 'wevideo');
const zoomBy = (d: number | 'fit') => dispatchEvent(new CustomEvent('westedit-video-zoom', { detail: d }));
const goTo = (t: number) => { useVideo.setState({ playing: false }); setTime(t); };

/** Jump the playhead to the previous or next clip edge. */
function jumpEdge(dir: 1 | -1) {
  const { project, time } = useVideo.getState();
  const edges = [...new Set([0, ...project.clips.flatMap((c) => [c.start, c.start + c.dur])])].sort((a, b) => a - b);
  const t = dir > 0 ? edges.find((e) => e > time + 1e-3) : [...edges].reverse().find((e) => e < time - 1e-3);
  if (t !== undefined) goTo(t);
}

/** Every shortcut, shown in the keyboard menu; each entry also runs its command. */
const SHORTCUTS: { label: string; keys: string; run: () => void }[] = [
  { label: 'Play / pause', keys: 'Space', run: togglePlay },
  { label: 'Split at playhead', keys: 'Ctrl+B', run: splitAtPlayhead },
  { label: 'Trim start to playhead', keys: 'Q', run: () => trimToPlayhead('start') },
  { label: 'Trim end to playhead', keys: 'W', run: () => trimToPlayhead('end') },
  { label: 'Duplicate', keys: 'Ctrl+D', run: duplicateSelected },
  { label: 'Delete', keys: 'Delete', run: () => deleteSelected(false) },
  { label: 'Ripple delete', keys: 'Shift+Delete', run: () => deleteSelected(true) },
  { label: 'Select all', keys: 'Ctrl+A', run: selectAll },
  { label: 'Add text', keys: 'T', run: addTitle },
  { label: 'Previous / next frame', keys: '← →', run: () => step(1) },
  { label: 'Previous / next clip edge', keys: '↑ ↓', run: () => jumpEdge(1) },
  { label: 'Zoom timeline', keys: '+ / -', run: () => zoomBy(1.5) },
  { label: 'Zoom to fit', keys: 'Shift+Z', run: () => zoomBy('fit') },
  { label: 'Toggle snapping', keys: 'N', run: () => useVideo.setState((s) => ({ snap: !s.snap })) },
  { label: 'Toggle main track magnet', keys: 'M', run: () => { useVideo.setState((s) => ({ magnet: !s.magnet })); settle(); } },
  { label: 'Full screen preview', keys: 'F', run: () => dispatchEvent(new Event('westedit-video-fullscreen')) },
  { label: 'Save project', keys: 'Ctrl+S', run: saveProject },
];

export default function VideoWorkspace({ onExit }: { onExit: () => void }) {
  const name = useVideo((s) => s.project.name);
  const toastMsg = useVideo((s) => s.toast);
  const [exporting, setExporting] = useState(false);
  const [tlH, setTlH] = useState(() => Math.round(innerHeight * 0.4));
  const menu = useMenu((s) => s.open);
  const body = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (exporting || t.closest('input:not([type=range]), textarea, select, [contenteditable], [role=menu]')) return;
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      if (mod && k === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
      else if (mod && k === 'y') { e.preventDefault(); redo(); }
      else if (mod && k === 's') { e.preventDefault(); saveProject(); }
      else if (mod && k === 'b') { e.preventDefault(); splitAtPlayhead(); }
      else if (mod && k === 'd') { e.preventDefault(); duplicateSelected(); }
      else if (mod && k === 'a') { e.preventDefault(); selectAll(); }
      else if (mod) return;
      else if (e.code === 'Space') { e.preventDefault(); togglePlay(); }
      else if (k === 's') splitAtPlayhead();
      else if (k === 'q') trimToPlayhead('start');
      else if (k === 'w') trimToPlayhead('end');
      else if (k === 't') addTitle();
      else if (k === 'n') useVideo.setState((s) => ({ snap: !s.snap }));
      else if (k === 'm') { useVideo.setState((s) => ({ magnet: !s.magnet })); settle(); }
      else if (k === 'f') dispatchEvent(new Event('westedit-video-fullscreen'));
      else if (k === 'z' && e.shiftKey) zoomBy('fit');
      else if (k === '=' || k === '+') zoomBy(1.5);
      else if (k === '-' || k === '_') zoomBy(1 / 1.5);
      else if (k === 'delete' || k === 'backspace') deleteSelected(e.shiftKey);
      else if (k === 'escape') useVideo.setState({ sel: [] });
      else if (k === 'arrowleft') { e.preventDefault(); step(e.shiftKey ? -10 : -1); }
      else if (k === 'arrowright') { e.preventDefault(); step(e.shiftKey ? 10 : 1); }
      else if (k === 'arrowup') { e.preventDefault(); jumpEdge(-1); }
      else if (k === 'arrowdown') { e.preventDefault(); jumpEdge(1); }
      else if (k === 'home') goTo(0);
      else if (k === 'end') goTo(projectDuration(useVideo.getState().project));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [exporting]);

  // stop playback when leaving
  useEffect(() => () => { useVideo.setState({ playing: false }); }, []);

  const resize = (e: React.PointerEvent) => {
    e.preventDefault();
    const y0 = e.clientY, h0 = tlH, max = (body.current?.clientHeight ?? innerHeight) - 220;
    const mv = (ev: PointerEvent) => setTlH(clamp(h0 - (ev.clientY - y0), 160, max));
    const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); };
    addEventListener('pointermove', mv); addEventListener('pointerup', up);
  };

  const shortcuts = (e: React.MouseEvent) => {
    const r = e.currentTarget.getBoundingClientRect();
    menu(r.left, r.bottom + 4, SHORTCUTS.map((s): MenuItem => ({ label: s.label, keys: s.keys, run: s.run })));
  };

  return (
    <div className="fade-in flex h-full w-full flex-col bg-bg text-fg">
      <header className="flex h-11 shrink-0 items-center gap-1 border-b border-line bg-panel px-2">
        <IconBtn title="Back to home" onClick={onExit}><ArrowLeft size={16} /></IconBtn>
        <input value={name} aria-label="Project name" onChange={(e) => useVideo.setState((s) => ({ project: { ...s.project, name: e.target.value } }))}
          onBlur={(e) => { const v = e.target.value.trim() || 'Untitled video'; edit((p) => { p.name = v; }); }}
          className="ml-1 h-7 w-56 rounded-md bg-transparent px-2 text-[12.5px] font-medium outline-none hover:bg-panel-2 focus:bg-panel-2" />
        <div className="mx-1.5 h-4 w-px bg-line-2" />
        <IconBtn title="Import media" onClick={pickMedia}><Upload size={15} /></IconBtn>
        <IconBtn title="Open project" onClick={openProjectFile}><FolderOpen size={15} /></IconBtn>
        <IconBtn title="Save project (Ctrl+S)" onClick={saveProject}><Save size={15} /></IconBtn>
        <div className="flex-1" />
        <button title="Keyboard shortcuts" aria-label="Keyboard shortcuts" onClick={shortcuts}
          className="grid h-8 w-8 place-items-center rounded-lg text-dim transition-colors hover:bg-panel-2 hover:text-fg"><Keyboard size={15} /></button>
        <Btn primary onClick={() => setExporting(true)} className="ml-1 h-8"><Download size={14} />Export</Btn>
      </header>

      <div ref={body} className="flex min-h-0 flex-1 flex-col">
        <div className="grid min-h-0 flex-1" style={{ gridTemplateColumns: '308px minmax(0,1fr) 300px' }}>
          <div className="min-h-0"><Library /></div>
          <div className="min-h-0 min-w-0"><Preview /></div>
          <div className="min-h-0"><Inspector /></div>
        </div>
        <div role="separator" aria-orientation="horizontal" aria-label="Resize timeline" title="Drag to resize the timeline"
          onPointerDown={resize} className="group relative z-10 h-1 shrink-0 cursor-row-resize bg-line hover:bg-line-2">
          <span className="absolute left-1/2 top-1/2 h-[3px] w-8 -translate-x-1/2 -translate-y-1/2 rounded-full bg-line-2 group-hover:bg-faint" />
        </div>
        <div className="min-h-0 shrink-0" style={{ height: tlH }}><Timeline /></div>
      </div>

      {toastMsg && (
        <div key={toastMsg} role="status" className="ai-in pointer-events-none fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-lg border border-line-2 bg-panel-2 px-3.5 py-2 text-[12.5px] text-fg shadow-xl">{toastMsg}</div>
      )}
      {exporting && <ExportDialog onClose={() => setExporting(false)} />}
    </div>
  );
}
