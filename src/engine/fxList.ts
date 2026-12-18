/** The creative filter catalogue. `px` marks parameters measured in pixels, which scale with the preview. */
export interface FxParam { key: 'a' | 'b' | 'c'; label: string; min: number; max: number; step?: number; def: number; px?: boolean; unit?: string }
export interface FxDef { id: number; name: string; cat: 'Blur' | 'Artistic' | 'Distort' | 'Color' | 'Light' | 'Noise'; params: FxParam[] }

export const FX: FxDef[] = [
  { id: 0, name: 'Motion blur', cat: 'Blur', params: [{ key: 'a', label: 'Angle', min: -180, max: 180, def: 0, unit: '°' }, { key: 'b', label: 'Distance', min: 1, max: 200, def: 24, px: true, unit: ' px' }] },
  { id: 5, name: 'Pixelate', cat: 'Blur', params: [{ key: 'a', label: 'Cell size', min: 2, max: 120, def: 12, px: true, unit: ' px' }] },
  { id: 6, name: 'Oil paint', cat: 'Artistic', params: [{ key: 'a', label: 'Brush radius', min: 1, max: 10, def: 4, px: true }, { key: 'b', label: 'Detail', min: 4, max: 48, def: 20 }] },
  { id: 7, name: 'Halftone', cat: 'Artistic', params: [{ key: 'a', label: 'Dot size', min: 3, max: 60, def: 10, px: true, unit: ' px' }, { key: 'b', label: 'Screen angle', min: 0, max: 90, def: 45, unit: '°' }] },
  { id: 1, name: 'Emboss', cat: 'Artistic', params: [{ key: 'a', label: 'Light angle', min: -180, max: 180, def: 135, unit: '°' }, { key: 'b', label: 'Depth', min: 0.2, max: 6, step: 0.1, def: 2 }] },
  { id: 2, name: 'Edge detect', cat: 'Artistic', params: [{ key: 'a', label: 'Strength', min: 0.2, max: 6, step: 0.1, def: 2 }] },
  { id: 3, name: 'Posterize', cat: 'Color', params: [{ key: 'a', label: 'Levels', min: 2, max: 32, def: 6 }] },
  { id: 4, name: 'Threshold', cat: 'Color', params: [{ key: 'a', label: 'Level', min: 0, max: 255, def: 128 }] },
  { id: 14, name: 'Invert', cat: 'Color', params: [] },
  { id: 15, name: 'Solarize', cat: 'Color', params: [{ key: 'a', label: 'Threshold', min: 0, max: 255, def: 128 }] },
  { id: 16, name: 'Sepia', cat: 'Color', params: [{ key: 'a', label: 'Amount', min: 0, max: 1, step: 0.01, def: 0.8 }] },
  { id: 8, name: 'Glow', cat: 'Light', params: [{ key: 'a', label: 'Radius', min: 1, max: 80, def: 18, px: true, unit: ' px' }, { key: 'b', label: 'Strength', min: 0, max: 3, step: 0.05, def: 1.2 }] },
  { id: 9, name: 'Chromatic aberration', cat: 'Light', params: [{ key: 'a', label: 'Shift', min: 0, max: 40, def: 6, px: true, unit: ' px' }] },
  { id: 10, name: 'Wave', cat: 'Distort', params: [{ key: 'a', label: 'Amplitude', min: 0, max: 60, def: 8, px: true, unit: ' px' }, { key: 'b', label: 'Wavelength', min: 4, max: 400, def: 80, px: true, unit: ' px' }] },
  { id: 11, name: 'Ripple', cat: 'Distort', params: [{ key: 'a', label: 'Amplitude', min: 0, max: 40, def: 6, px: true, unit: ' px' }, { key: 'b', label: 'Wavelength', min: 4, max: 300, def: 40, px: true, unit: ' px' }] },
  { id: 12, name: 'Twirl', cat: 'Distort', params: [{ key: 'a', label: 'Angle', min: -720, max: 720, def: 180, unit: '°' }, { key: 'b', label: 'Radius', min: 0.1, max: 1.5, step: 0.01, def: 0.8 }] },
  { id: 17, name: 'Pinch / bulge', cat: 'Distort', params: [{ key: 'c', label: 'Amount', min: -1, max: 1, step: 0.01, def: 0.5 }, { key: 'b', label: 'Radius', min: 0.1, max: 1.5, step: 0.01, def: 0.8 }] },
  { id: 13, name: 'Add noise', cat: 'Noise', params: [{ key: 'a', label: 'Amount', min: 0, max: 120, def: 24 }, { key: 'b', label: 'Monochrome', min: 0, max: 1, def: 1 }] },
];
export const FX_CATS = ['Blur', 'Artistic', 'Distort', 'Color', 'Light', 'Noise'] as const;
