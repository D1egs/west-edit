import {
  Undo2, Redo2, Home, FolderOpen, Download, ZoomIn, ZoomOut, Maximize, SplitSquareHorizontal, X, Plus, Circle, PanelLeft, PanelRight, MessageSquare,
} from 'lucide-react';
import { useEditor } from '../store';
import { undo, redo } from '../engine/doc';
import { setZoom, fitView, view, requestRender } from '../engine/view';
import { openDialog, useUI } from '../engine/commands';
import { pickAndOpen } from '../engine/io';
import { useWorkspace, openProject, closeTab, goHome } from '../engine/projects';
import { IconBtn } from './ui';
import { useMenu } from './Menu';

export default function TopBar() {
  const s = useEditor();
  const panels = useUI((u) => u.panels);
  const zoomPresets = [0.25, 0.5, 1, 2, 4];
  return (
    <div className="flex h-11 shrink-0 items-center gap-1 border-b border-line bg-panel px-2.5">
      <IconBtn title="Workspace" onClick={goHome}><Home className="h-4 w-4" /></IconBtn>
      <IconBtn title="Open (Ctrl+O)" onClick={pickAndOpen}><FolderOpen className="h-4 w-4" /></IconBtn>
      <div className="mx-1.5 h-5 w-px bg-line" />
      <IconBtn title="Undo (Ctrl+Z)" onClick={undo} disabled={!s.canUndo}><Undo2 className="h-4 w-4" /></IconBtn>
      <IconBtn title="Redo (Ctrl+Shift+Z)" onClick={redo} disabled={!s.canRedo}><Redo2 className="h-4 w-4" /></IconBtn>
      <div className="mx-1.5 h-5 w-px bg-line" />
      <IconBtn title="Zoom out (Ctrl+-)" onClick={() => setZoom(view.zoom / 1.25)} disabled={!s.hasDoc}><ZoomOut className="h-4 w-4" /></IconBtn>
      <button disabled={!s.hasDoc} title="Zoom"
        onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); useMenu.getState().open(r.left, r.bottom + 4, [
          ...zoomPresets.map((z) => ({ label: `${z * 100}%`, checked: Math.abs(s.zoom - z) < 0.001, run: () => setZoom(z) })),
          { sep: true }, { label: 'Fit on screen', keys: 'Ctrl+0', run: fitView },
        ]); }}
        className="press h-8 w-[64px] rounded-md bg-panel-2 text-center text-[12.5px] tabular-nums ring-1 ring-line-2 transition-colors hover:ring-faint disabled:opacity-40">
        {Math.round(s.zoom * 100)}%
      </button>
      <IconBtn title="Zoom in (Ctrl+=)" onClick={() => setZoom(view.zoom * 1.25)} disabled={!s.hasDoc}><ZoomIn className="h-4 w-4" /></IconBtn>
      <IconBtn title="Fit on screen (Ctrl+0)" onClick={fitView} disabled={!s.hasDoc}><Maximize className="h-3.5 w-3.5" /></IconBtn>
      <IconBtn title="Compare with original (hold \)" active={s.showBefore} disabled={!s.hasDoc}
        onClick={() => { s.set({ showBefore: !s.showBefore }); requestRender(true); }}>
        <SplitSquareHorizontal className="h-4 w-4" />
      </IconBtn>
      <div className="ml-auto flex items-center gap-1">
        <IconBtn title="Toggle assets panel" active={panels.assets} onClick={() => useUI.setState({ panels: { ...panels, assets: !panels.assets } })}><PanelLeft className="h-4 w-4" /></IconBtn>
        <IconBtn title="Toggle right panels (Tab)" active={panels.right} onClick={() => useUI.setState({ panels: { ...panels, right: !panels.right } })}><PanelRight className="h-4 w-4" /></IconBtn>
        <IconBtn title="Assistant (Ctrl+K)" active={panels.ai} onClick={() => useUI.setState({ panels: { ...panels, ai: !panels.ai } })}><MessageSquare className="h-4 w-4" /></IconBtn>
        <div className="mx-1 h-5 w-px bg-line" />
        <button disabled={!s.hasDoc} onClick={() => openDialog('export')}
          className="press flex h-8 items-center gap-2 rounded-lg bg-accent px-4 font-semibold text-on-accent transition-colors hover:bg-accent-2 disabled:opacity-40">
          <Download className="h-3.5 w-3.5" />Export
        </button>
      </div>
    </div>
  );
}

/** Open documents. A dot marks unsaved changes (autosave clears it within a second or two). */
export function DocTabs() {
  const { tabs, active, projects, saving } = useWorkspace();
  return (
    <div className="flex h-9 shrink-0 items-end gap-px overflow-x-auto border-b border-line bg-bg px-2">
      {tabs.map((id) => {
        const p = projects.find((x) => x.id === id);
        const on = id === active;
        return (
          <div key={id} onMouseDown={(e) => { if (e.button === 1) { e.preventDefault(); closeTab(id); } else openProject(id); }}
            className={`group flex h-8 max-w-[220px] items-center gap-2 rounded-t-lg text-[13px] border border-b-0 pl-3 pr-1.5 transition-colors ${on ? 'border-line bg-panel text-fg' : 'border-transparent text-dim hover:bg-panel/60 hover:text-fg'}`}>
            <span className="truncate">{p?.name ?? 'Untitled'}</span>
            <button title="Close (Ctrl+W)" onMouseDown={(e) => { e.stopPropagation(); closeTab(id); }}
              className="grid h-5 w-5 shrink-0 place-items-center rounded hover:bg-panel-3">
              {saving.has(id) ? <Circle className="h-2 w-2 fill-current group-hover:hidden" /> : null}
              <X className={`h-3.5 w-3.5 ${saving.has(id) ? 'hidden group-hover:block' : ''}`} />
            </button>
          </div>
        );
      })}
      <button title="New project (Ctrl+N)" onClick={() => openDialog('new')} className="mb-1 ml-1 grid h-7 w-7 place-items-center rounded-md text-dim hover:bg-panel hover:text-fg"><Plus className="h-4 w-4" /></button>
    </div>
  );
}
