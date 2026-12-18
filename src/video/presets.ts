// Ready-made looks for the asset panel. Every preset maps onto real clip fields
// the compositor renders, so what the panel shows is what export produces.
import type { Clip, Color, TitleStyle, TransitionType } from './types';
import { setKey } from './model';

export interface TextPreset { id: string; label: string; style: Partial<TitleStyle>; y: number; dur: number }
export const TEXT_PRESETS: TextPreset[] = [
  { id: 'title', label: 'Title', style: { content: 'Title', size: 140, weight: 800, preset: 'rise' }, y: 0, dur: 4 },
  { id: 'subtitle', label: 'Subtitle', style: { content: 'Subtitle', size: 72, weight: 600, preset: 'fade' }, y: 0.12, dur: 4 },
  { id: 'lower', label: 'Lower third', style: { content: 'Name Surname', size: 64, weight: 600, preset: 'slide', box: true }, y: 0.34, dur: 5 },
  { id: 'caption', label: 'Caption', style: { content: 'Caption text', size: 54, weight: 600, preset: 'none', box: true }, y: 0.4, dur: 3 },
  { id: 'type', label: 'Typewriter', style: { content: 'Typing…', size: 96, weight: 600, preset: 'type', animDur: 1 }, y: 0, dur: 4 },
  { id: 'pop', label: 'Pop', style: { content: 'WOW', size: 220, weight: 800, preset: 'pop', color: '#ffd84a' }, y: 0, dur: 2.5 },
  { id: 'quiet', label: 'Quiet', style: { content: 'chapter one', size: 56, weight: 400, preset: 'fade', animDur: 1.2 }, y: 0, dur: 4 },
  { id: 'banner', label: 'Banner', style: { content: 'BREAKING', size: 90, weight: 800, preset: 'pop', box: true, color: '#ffffff' }, y: -0.32, dur: 3 },
];

export interface FilterPreset { id: string; label: string; color: Color; vignette?: number; css: string }
const C = (exposure: number, contrast: number, saturation: number, temperature: number): Color => ({ exposure, contrast, saturation, temperature });
export const FILTERS: FilterPreset[] = [
  { id: 'none', label: 'None', color: C(0, 0, 0, 0), css: 'none' },
  { id: 'vivid', label: 'Vivid', color: C(0.05, 0.15, 0.35, 0), css: 'contrast(1.15) saturate(1.35)' },
  { id: 'warm', label: 'Warm', color: C(0.05, 0.05, 0.1, 0.55), css: 'sepia(.25) saturate(1.1)' },
  { id: 'cool', label: 'Cool', color: C(0, 0.05, 0, -0.55), css: 'hue-rotate(-12deg) saturate(.95)' },
  { id: 'mono', label: 'Mono', color: C(0, 0.12, -1, 0), css: 'grayscale(1) contrast(1.12)' },
  { id: 'noir', label: 'Noir', color: C(-0.2, 0.45, -1, 0), vignette: 0.5, css: 'grayscale(1) contrast(1.45) brightness(.85)' },
  { id: 'fade', label: 'Faded', color: C(0.15, -0.3, -0.3, 0.1), css: 'contrast(.7) saturate(.7) brightness(1.1)' },
  { id: 'film', label: 'Film', color: C(0, 0.1, -0.2, 0.25), vignette: 0.35, css: 'sepia(.2) contrast(1.1) saturate(.8)' },
  { id: 'punch', label: 'Punch', color: C(0, 0.35, 0.2, 0), css: 'contrast(1.35) saturate(1.2)' },
  { id: 'dusk', label: 'Dusk', color: C(-0.25, 0.1, -0.1, 0.35), vignette: 0.25, css: 'brightness(.8) sepia(.3)' },
  { id: 'bright', label: 'Bright', color: C(0.35, -0.05, 0.05, 0), css: 'brightness(1.25)' },
  { id: 'teal', label: 'Teal', color: C(0, 0.15, 0.1, -0.3), css: 'hue-rotate(-20deg) contrast(1.1)' },
];

export function applyFilter(c: Clip, f: FilterPreset) {
  c.color = { ...f.color };
  c.vignette = f.vignette ?? 0;
  c.filter = f.id === 'none' ? undefined : f.label;
}

export interface EffectPreset { id: string; label: string; hint: string; apply: (c: Clip, fps: number) => void }
export const EFFECTS: EffectPreset[] = [
  { id: 'zoomin', label: 'Slow zoom in', hint: 'Scale 100% → 115% over the clip', apply: (c, fps) => kb(c, fps, 1, 1.15) },
  { id: 'zoomout', label: 'Slow zoom out', hint: 'Scale 115% → 100% over the clip', apply: (c, fps) => kb(c, fps, 1.15, 1) },
  { id: 'panr', label: 'Pan right', hint: 'Drift left to right at 112%', apply: (c, fps) => pan(c, fps, -0.05, 0.05) },
  { id: 'panl', label: 'Pan left', hint: 'Drift right to left at 112%', apply: (c, fps) => pan(c, fps, 0.05, -0.05) },
  { id: 'fadeinout', label: 'Fade in & out', hint: 'Opacity ramps at both ends', apply: (c, fps) => {
    const e = Math.min(0.5, c.dur / 4);
    c.keys = { ...c.keys, opacity: undefined };
    for (const [t, v] of [[0, 0], [e, 1], [c.dur - e, 1], [c.dur, 0]]) setKey(c, 'opacity', c.start + t, v, fps);
  } },
  { id: 'vignette', label: 'Vignette', hint: 'Darken the frame edges', apply: (c) => { c.vignette = 0.6; } },
  { id: 'soft', label: 'Soft focus', hint: 'Light blur', apply: (c) => { c.blur = 3; } },
  { id: 'dream', label: 'Dream', hint: 'Blur, brighten and lift', apply: (c) => { c.blur = 6; c.color = { ...c.color, exposure: 0.3, contrast: -0.2 }; } },
  { id: 'clear', label: 'Remove effects', hint: 'Clear keyframes, blur and vignette', apply: (c) => { c.keys = {}; c.blur = 0; c.vignette = 0; c.scale = 1; c.x = 0; c.y = 0; c.opacity = 1; } },
];

function kb(c: Clip, fps: number, a: number, b: number) {
  const { scale: _s, ...rest } = c.keys;
  c.keys = rest;
  setKey(c, 'scale', c.start, a, fps);
  setKey(c, 'scale', c.start + c.dur, b, fps);
}
function pan(c: Clip, fps: number, a: number, b: number) {
  const { x: _x, scale: _s, ...rest } = c.keys;
  c.keys = rest;
  c.scale = 1.12;
  setKey(c, 'x', c.start, a, fps);
  setKey(c, 'x', c.start + c.dur, b, fps);
}

export const TRANSITIONS: { type: TransitionType; label: string }[] = [
  { type: 'crossfade', label: 'Crossfade' },
  { type: 'wipe', label: 'Wipe' },
  { type: 'slide', label: 'Slide' },
  { type: 'zoom', label: 'Zoom' },
];

export const TEXT_MIME = 'application/x-westedit-text';
