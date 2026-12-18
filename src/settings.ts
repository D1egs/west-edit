import { create } from 'zustand';

/**
 * User preferences. Stored on this device only (localStorage) and applied live:
 * colours go into the CSS theme variables, the rest is read by the engine.
 */
export type ThemeId = 'oled' | 'black' | 'graphite' | 'midnight';
export type AccentId = 'white' | 'blue' | 'green' | 'amber' | 'rose' | 'violet';

export interface Settings {
  theme: ThemeId;
  accent: AccentId;
  uiScale: number;        // 0.85..1.3, applied as webview zoom on desktop
  canvasBg: string;       // backdrop behind the image
  historySteps: number;   // undo depth
  autosaveMs: number;     // delay after the last edit before saving
  showRulers: boolean;
  showGrid: boolean;
  snap: boolean;
  reduceMotion: boolean;
  penPressure: 'size' | 'opacity' | 'both' | 'off'; // what pen pressure controls
}

export const DEFAULT_SETTINGS: Settings = {
  theme: 'black', accent: 'white', uiScale: 1, canvasBg: '#050505',
  historySteps: 40, autosaveMs: 1200, showRulers: true, showGrid: false, snap: true, reduceMotion: false, penPressure: 'size',
};

const THEMES: Record<ThemeId, Record<string, string>> = {
  black: { bg: '#000000', panel: '#0a0a0a', 'panel-2': '#141414', 'panel-3': '#1c1c1c', line: '#1c1c1c', 'line-2': '#2b2b2b', fg: '#f2f2f2', dim: '#a3a3a3', faint: '#6e6e6e' },
  // pure black everywhere, for OLED screens: surfaces are told apart by hairlines, not by grey fills
  oled: { bg: '#000000', panel: '#000000', 'panel-2': '#0a0a0a', 'panel-3': '#141414', line: '#1c1c1c', 'line-2': '#2a2a2a', fg: '#f5f5f5', dim: '#a3a3a3', faint: '#6b6b6b' },
  graphite: { bg: '#161616', panel: '#1e1e1e', 'panel-2': '#262626', 'panel-3': '#2f2f2f', line: '#2a2a2a', 'line-2': '#383838', fg: '#f0f0f0', dim: '#a8a8a8', faint: '#767676' },
  midnight: { bg: '#05070b', panel: '#0b0f16', 'panel-2': '#121823', 'panel-3': '#1a2130', line: '#161c27', 'line-2': '#253044', fg: '#eef2f8', dim: '#9aa5b8', faint: '#64708a' },
};
export const THEME_LABELS: Record<ThemeId, string> = { oled: 'OLED Black', black: 'Black', graphite: 'Graphite', midnight: 'Midnight' };

// accent colour, hover colour, and the text colour that reads on top of it
const ACCENTS: Record<AccentId, [string, string, string]> = {
  white: ['#f2f2f2', '#ffffff', '#000000'],
  blue: ['#3b82f6', '#60a5fa', '#ffffff'],
  green: ['#22c55e', '#4ade80', '#04130a'],
  amber: ['#f59e0b', '#fbbf24', '#160d00'],
  rose: ['#f43f5e', '#fb7185', '#ffffff'],
  violet: ['#8b5cf6', '#a78bfa', '#ffffff'],
};
export const ACCENT_LABELS: Record<AccentId, string> = { white: 'White', blue: 'Blue', green: 'Green', amber: 'Amber', rose: 'Rose', violet: 'Violet' };
export const accentSwatch = (a: AccentId) => ACCENTS[a][0];

const KEY = 'westedit:settings';
const load = (): Settings => {
  try { return { ...DEFAULT_SETTINGS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; } catch { return { ...DEFAULT_SETTINGS }; }
};

export const useSettings = create<Settings>(load);
export const settings = () => useSettings.getState();

export function updateSettings(patch: Partial<Settings>) {
  useSettings.setState(patch);
  localStorage.setItem(KEY, JSON.stringify(useSettings.getState()));
  applySettings();
}
export function resetSettings() {
  useSettings.setState({ ...DEFAULT_SETTINGS });
  localStorage.removeItem(KEY);
  applySettings();
}

/** Push the current settings into the page: theme variables, motion and zoom. */
export function applySettings() {
  const s = settings();
  const root = document.documentElement.style;
  for (const [k, v] of Object.entries(THEMES[s.theme] ?? THEMES.black)) root.setProperty(`--color-${k}`, v);
  const [a, a2, on] = ACCENTS[s.accent] ?? ACCENTS.white;
  root.setProperty('--color-accent', a);
  root.setProperty('--color-accent-2', a2);
  root.setProperty('--color-on-accent', on);
  root.setProperty('--color-accent-soft', s.accent === 'white' ? 'rgba(255,255,255,0.08)' : `${a}29`);
  document.documentElement.classList.toggle('reduce-motion', s.reduceMotion);
  setZoom(s.uiScale);
}

async function setZoom(z: number) {
  if (!('__TAURI_INTERNALS__' in window)) return; // browsers have their own zoom (Ctrl +/-)
  try {
    const { getCurrentWebview } = await import('@tauri-apps/api/webview');
    await getCurrentWebview().setZoom(z);
  } catch { /* older webviews: leave at 100% */ }
}
