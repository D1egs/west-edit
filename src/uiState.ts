import { create } from 'zustand';
import { settings } from './settings';

/** View/UI state shared by the renderer, menus and panels. */
export type DialogKind =
  | null | 'new' | 'settings' | 'export' | 'resize' | 'canvasSize' | 'shortcuts' | 'about'
  | { prompt: 'feather' | 'expand' | 'contract' | 'smooth' | 'colorRange' }
  | { fx: number };

interface UIState {
  dialog: DialogKind;
  showRulers: boolean;
  showGrid: boolean;
  snap: boolean;
  guides: { axis: 'h' | 'v'; pos: number }[];
  panels: { assets: boolean; right: boolean; ai: boolean };
}
export const useUI = create<UIState>(() => ({
  dialog: null, showRulers: settings().showRulers, showGrid: settings().showGrid, snap: settings().snap, guides: [], panels: { assets: true, right: true, ai: false },
}));
export const ui = () => useUI.getState();
