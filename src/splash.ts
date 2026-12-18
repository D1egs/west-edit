/** Drives the launch screen in index.html: real progress, then a quick hand-off. */
const el = () => document.getElementById('splash');
const INTRO = 950; // let the logo reveal finish once per launch

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches
  || (() => { try { return JSON.parse(localStorage.getItem('westedit:settings') ?? '{}').reduceMotion; } catch { return false; } })();

export function splashProgress(f: number) {
  const fill = el()?.querySelector<HTMLElement>('.fill');
  if (fill) fill.style.transform = `scaleX(${Math.max(0.08, Math.min(1, f))})`;
}

export function splashDone() {
  const s = el();
  if (!s) return;
  splashProgress(1);
  const wait = reduced() ? 0 : Math.max(150, INTRO - performance.now());
  setTimeout(() => { s.classList.add('done'); setTimeout(() => s.remove(), 340); }, wait);
}
