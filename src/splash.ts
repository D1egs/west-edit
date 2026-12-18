/** Drives the launch screen in index.html: real progress, then a quick hand-off. */
const el = () => document.getElementById('splash');
const SHOW_AT = 250;   // ms after navigation before the splash becomes visible
const MIN_SHOWN = 500; // once visible, stay long enough not to flicker

export function splashProgress(f: number) {
  const fill = el()?.querySelector<HTMLElement>('.fill');
  if (fill) fill.style.transform = `scaleX(${Math.max(0.08, Math.min(1, f))})`;
}

export function splashDone() {
  const s = el();
  if (!s) return;
  const now = performance.now();
  if (now < SHOW_AT) { s.remove(); return; } // never seen: no fade needed
  splashProgress(1);
  const wait = Math.max(120, SHOW_AT + MIN_SHOWN - now);
  setTimeout(() => { s.classList.add('done'); setTimeout(() => s.remove(), 260); }, wait);
}
