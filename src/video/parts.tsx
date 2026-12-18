import { useRef, type ReactNode } from 'react';
import type { Project } from './types';
import { begin, live, settle } from './store';

export const fmt = (t: number, fps = 30) => {
  const s = Math.max(0, t);
  const m = Math.floor(s / 60), sec = Math.floor(s % 60), f = Math.floor((s % 1) * fps + 1e-6);
  return `${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}:${String(f).padStart(2, '0')}`;
};

export const reducedMotion = () =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.classList.contains('reduce-motion');

/** Slider-style edits: the first change opens one history entry, release closes it. */
export function useGesture() {
  const open = useRef(false);
  return {
    change(fn: (p: Project) => void) { if (!open.current) { begin(); open.current = true; } live(fn); },
    commit() { if (open.current) settle(); open.current = false; },
  };
}

export function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button onClick={() => onChange(!on)} className="flex items-center justify-between text-[12.5px] text-dim hover:text-fg" role="switch" aria-checked={on}>
      <span>{label}</span>
      <span className={`relative h-[18px] w-8 rounded-full transition-colors ${on ? 'bg-fg' : 'bg-line-2'}`}>
        <span className={`absolute top-[3px] h-3 w-3 rounded-full transition-transform duration-200 [transition-timing-function:var(--ease-out)] ${on ? 'translate-x-[17px] bg-bg' : 'translate-x-[3px] bg-dim'}`} />
      </span>
    </button>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <div className="mb-1.5 text-[12.5px] text-dim">{label}</div>
      {children}
    </label>
  );
}

/** Drag payload for transitions, filters and effects dropped onto a clip. */
export const FX_MIME = 'application/x-westedit-fx';
export interface FxDrag { kind: 'transition' | 'filter' | 'effect'; id: string }

export const inputCls = 'h-8 w-full rounded-md border border-line-2 bg-bg px-2.5 text-[12.5px] text-fg outline-none focus:border-faint';
