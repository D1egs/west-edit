import { useEffect, useState } from 'react';
import MenuBar from './components/MenuBar';
import TopBar, { DocTabs } from './components/TopBar';
import Toolbar, { toolForKey } from './components/Toolbar';
import RightPanel from './components/RightPanel';
import AssetsPanel from './components/AssetsPanel';
import CanvasView, { keys } from './components/CanvasView';
import StatusBar from './components/StatusBar';
import Home from './components/Home';
import { lazy, Suspense } from 'react';
const Dialogs = lazy(() => import('./components/Dialogs')); // rarely needed: loaded on first dialog
const AIPanel = lazy(() => import('./components/AIPanel'));
const VideoWorkspace = lazy(() => import('./video/VideoWorkspace')); // video and GIF workspaces load on first use  // loaded the first time the assistant opens
import { splashProgress, splashDone } from './splash';
import DragGhost from './components/DragGhost';
import { ContextMenuHost } from './components/Menu';
import Logo from './components/Logo';
import { useEditor } from './store';
import { useUI } from './uiState';
import { requestRender } from './engine/view';
import { handleShortcut, comboOf, COMMANDS } from './engine/commands';
import { isBusy } from './engine/tools';
import { initEngine } from './engine/rust';
import { loadWorkspace, markEdited } from './engine/projects';
import { endFace } from './engine/face';

function useShortcuts() {
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if ((t.tagName === 'INPUT' && (t as HTMLInputElement).type !== 'range') || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA') return;
      if (useUI.getState().dialog) return;
      const s = useEditor.getState();
      if (s.view !== 'editor') {
        // the workspace screen only has New, Open and Settings, whatever keys they are bound to
        const c = comboOf(e);
        const hit = ['file.new', 'file.open', 'edit.settings'].find((id) => COMMANDS[id].keys === c);
        if (hit) { e.preventDefault(); COMMANDS[hit].run(); }
        return;
      }
      if (e.code === 'Space') { keys.space = true; e.preventDefault(); return; }
      if (e.key === '\\' && !e.ctrlKey) { if (!s.showBefore) { s.set({ showBefore: true }); requestRender(true); } return; }
      if (!isBusy() && handleShortcut(e)) { e.preventDefault(); return; }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key.toLowerCase();
      const b = s.brushes[s.tool];
      if (b && (k === '[' || k === ']')) {
        const step = Math.max(1, Math.round(b.size * 0.12));
        s.setBrush({ size: Math.min(1000, Math.max(1, b.size + (k === ']' ? step : -step))) });
        requestRender();
        return;
      }
      if (k === 'x') { s.set({ color: s.color2, color2: s.color }); return; }
      const next = toolForKey(e.key, e.shiftKey, s.tool);
      if (next) { e.preventDefault(); s.setTool(next); }
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === 'Space') keys.space = false;
      if (e.key === '\\') { useEditor.getState().set({ showBefore: false }); requestRender(true); }
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); };
  }, []);
}

function DialogsWhenOpen() {
  const open = useUI((u) => !!u.dialog);
  return open ? <Dialogs /> : null;
}

export default function App() {
  const [ready, setReady] = useState<'loading' | 'ok' | string>('loading');
  const view = useEditor((s) => s.view);
  const rev = useEditor((s) => s.rev);
  const tool = useEditor((s) => s.tool);
  const ui = useUI();
  useShortcuts();
  // the editor assembles itself the first time it appears in a session
  const [entered, setEntered] = useState(false);
  const enter = view === 'editor' && !entered;
  useEffect(() => { if (view === 'editor' && !entered) { const t = setTimeout(() => setEntered(true), 900); return () => clearTimeout(t); } }, [view, entered]);

  useEffect(() => {
    let n = 0;
    const step = () => splashProgress(0.15 + (++n / 2) * 0.75);
    Promise.all([initEngine().then(step), loadWorkspace().then(step)])
      .then(() => { setReady('ok'); splashDone(); })
      .catch((e) => { setReady(String(e?.message ?? e)); splashDone(); });
  }, []);
  useEffect(() => { if (rev) markEdited(); }, [rev]);
  useEffect(() => { requestRender(true); }, [tool, ui.showGrid, ui.showRulers, ui.guides, view]);
  useEffect(() => { if (tool !== 'face') endFace(); }, [tool]); // leaving the tool keeps the result

  if (ready === 'loading') return null; // the launch screen in index.html covers this
  if (ready !== 'ok') {
    return (
      <div className="grid h-full place-items-center">
        <div className="flex flex-col items-center gap-3 text-dim">
          <Logo size={40} />
          <span className="text-red-400">Could not start the image engine: {ready}</span>
        </div>
      </div>
    );
  }

  return (
    <div className="app-in flex h-full flex-col" onContextMenu={(e) => e.preventDefault()}>
      {view === 'home' ? <Home /> : view === 'video' ? (
        <Suspense fallback={null}><VideoWorkspace onExit={() => useEditor.getState().set({ view: 'home' })} /></Suspense>
      ) : (<>
        <div className={enter ? 'enter-top' : ''}><MenuBar /><TopBar /></div>
        <div className="flex min-h-0 flex-1">
          <div className={`flex ${enter ? 'enter-left' : ''}`}><Toolbar /></div>
          {ui.panels.assets && <AssetsPanel />}
          <div className="flex min-w-0 flex-1 flex-col">
            <DocTabs />
            <CanvasView />
          </div>
          {ui.panels.right && <div className={`flex ${enter ? 'enter-right' : ''}`}><RightPanel /></div>}
          {ui.panels.ai && <Suspense fallback={null}><AIPanel /></Suspense>}
        </div>
        <StatusBar />
      </>)}
      <Suspense fallback={null}><DialogsWhenOpen /></Suspense>
      <DragGhost />
      <ContextMenuHost />
    </div>
  );
}
