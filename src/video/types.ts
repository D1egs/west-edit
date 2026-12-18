// Video workspace data model. Everything in `Project` is plain JSON.

export type MediaKind = 'video' | 'audio' | 'image';
export type TrackKind = 'video' | 'text' | 'audio';
export type ClipKind = 'video' | 'image' | 'text' | 'audio';
export type Prop = 'x' | 'y' | 'scale' | 'rotation' | 'opacity';
export type TransitionType = 'crossfade' | 'wipe' | 'slide' | 'zoom';
export type TitlePreset = 'none' | 'fade' | 'rise' | 'pop' | 'type' | 'slide';
export type Aspect = '16:9' | '9:16' | '1:1';

export interface MediaCredit { title: string; creator: string; license: string; licenseUrl: string; landing: string }

export interface Media {
  id: string;
  name: string;
  kind: MediaKind;
  /** seconds; images report 0 */
  duration: number;
  width: number;
  height: number;
  /** remote source that can be fetched again after `load()` (Openverse) */
  remoteUrl?: string;
  credit?: MediaCredit;
}

export interface Key { t: number; v: number }

export interface Color { exposure: number; contrast: number; saturation: number; temperature: number }
export interface Crop { l: number; t: number; r: number; b: number }
export interface Chroma { on: boolean; color: [number, number, number]; similarity: number; smoothness: number }
export interface Transition { type: TransitionType; dur: number }
export interface TitleStyle {
  content: string; size: number; color: string; weight: number; preset: TitlePreset; box: boolean; animDur: number;
}

export interface Clip {
  id: string;
  track: string;
  kind: ClipKind;
  mediaId?: string;
  /** timeline seconds */
  start: number;
  dur: number;
  /** source offset in seconds */
  in: number;
  speed: number;
  // transform: x/y offset as a fraction of the frame, scale 1 = fit, rotation degrees
  x: number; y: number; scale: number; rotation: number; opacity: number;
  /** keyframes, t relative to clip start */
  keys: Partial<Record<Prop, Key[]>>;
  volume: number; fadeIn: number; fadeOut: number;
  color: Color; blur: number; crop: Crop; chroma: Chroma;
  /** transition from the previous clip on the same track into this one */
  transition?: Transition;
  text?: TitleStyle;
  /** 0..1 darkening toward the frame edges */
  vignette?: number;
  /** name of the filter preset last applied (display only) */
  filter?: string;
}

export interface Track { id: string; kind: TrackKind; name: string; muted: boolean; hidden: boolean; locked?: boolean }

export interface Project {
  version: 1;
  name: string;
  aspect: Aspect;
  /** GIF workspace project: square, lower frame rate, exports GIF by default. */
  gif?: boolean;
  width: number;
  height: number;
  fps: number;
  /** top to bottom; upper visual tracks draw on top */
  tracks: Track[];
  clips: Clip[];
  media: Media[];
}

export const ASPECTS: Record<Aspect, [number, number]> = { '16:9': [1920, 1080], '9:16': [1080, 1920], '1:1': [1080, 1080] };
