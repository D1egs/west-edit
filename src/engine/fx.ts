import { viewCanvas } from './view';

/**
 * Small, physical feedback effects for the editor. Each works on a snapshot of
 * the canvas on screen, so the real pixels are never delayed: the change is
 * already done, the effect only shows it happening. All respect Reduce motion.
 */

export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.classList.contains('reduce-motion');

/** Copy of what the canvas shows right now, laid over it at the same place. */
function snapshot(): HTMLCanvasElement | null {
  const src = viewCanvas();
  if (!src || calm()) return null;
  const r = src.getBoundingClientRect();
  const c = document.createElement('canvas');
  c.width = src.width; c.height = src.height;
  c.getContext('2d')!.drawImage(src, 0, 0);
  Object.assign(c.style, { position: 'fixed', left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`, pointerEvents: 'none', zIndex: '40' });
  document.body.appendChild(c);
  return c;
}

/** Call before a change; returns a function to call after it. The old image wipes away left to right. */
export function wipe(ms = 520) {
  const s = snapshot();
  return () => {
    if (!s) return;
    const edge = document.createElement('div');
    Object.assign(edge.style, { position: 'fixed', top: s.style.top, height: s.style.height, width: '2px', background: 'rgba(255,255,255,.85)', boxShadow: '0 0 18px 4px rgba(255,255,255,.35)', pointerEvents: 'none', zIndex: '41' });
    document.body.appendChild(edge);
    const left = parseFloat(s.style.left), w = parseFloat(s.style.width), t0 = performance.now();
    const step = (t: number) => {
      const k = Math.min(1, (t - t0) / ms), e = 1 - Math.pow(1 - k, 3);
      s.style.clipPath = `inset(0 0 0 ${e * 100}%)`;
      edge.style.left = `${left + e * w}px`;
      edge.style.opacity = String(1 - Math.max(0, (k - 0.8) / 0.2));
      if (k < 1) requestAnimationFrame(step); else { s.remove(); edge.remove(); }
    };
    requestAnimationFrame(step);
  };
}

/** Undo / redo: the old frame slides and fades in the direction of time. */
export function rewind(dir: -1 | 1) {
  const s = snapshot();
  return () => {
    if (!s) return;
    s.animate([{ opacity: 1, transform: 'none', filter: 'blur(0)' }, { opacity: 0, transform: `translateX(${dir * 14}px) scale(.99)`, filter: 'blur(3px)' }],
      { duration: 260, easing: 'cubic-bezier(.4,0,1,1)' }).onfinish = () => s.remove();
  };
}

/** A deleted object crumples and drops away. `box` is in screen pixels. */
export function crumple(img: CanvasImageSource, box: { x: number; y: number; w: number; h: number }) {
  if (calm() || box.w < 2 || box.h < 2) return;
  const c = document.createElement('canvas');
  const k = Math.min(1, 600 / Math.max(box.w, box.h));
  c.width = Math.max(1, box.w * k); c.height = Math.max(1, box.h * k);
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  Object.assign(c.style, { position: 'fixed', left: `${box.x}px`, top: `${box.y}px`, width: `${box.w}px`, height: `${box.h}px`, pointerEvents: 'none', zIndex: '45', transformOrigin: '50% 60%' });
  document.body.appendChild(c);
  const spin = (Math.random() - 0.5) * 40;
  c.animate([
    { transform: 'none', opacity: 1, filter: 'none' },
    { transform: `scale(.82,.7) rotate(${spin * 0.3}deg) skewX(6deg)`, opacity: 1, offset: 0.25, filter: 'contrast(1.2) brightness(.9)' },
    { transform: `translateY(40px) scale(.35) rotate(${spin}deg)`, opacity: 0.9, offset: 0.6 },
    { transform: `translateY(${innerHeight * 0.5}px) scale(.18) rotate(${spin * 3}deg)`, opacity: 0 },
  ], { duration: 650, easing: 'cubic-bezier(.5,0,.75,0)' }).onfinish = () => c.remove();
}

/** A fresh object drops in with a small squash and bounce. */
export function dropIn() {
  const s = viewCanvas();
  if (!s || calm()) return;
  s.animate([{ transform: 'scale(1.012)', filter: 'brightness(1.12)' }, { transform: 'scale(.997)' }, { transform: 'none', filter: 'none' }], { duration: 320, easing: 'cubic-bezier(.16,1,.3,1)' });
}

/** Export: a small card curls off the canvas and flies to the corner. */
export function flyAway(label: string) {
  const src = viewCanvas();
  if (!src || calm()) return;
  const r = src.getBoundingClientRect();
  const card = document.createElement('div');
  card.textContent = label;
  Object.assign(card.style, {
    position: 'fixed', left: `${r.left + r.width / 2 - 90}px`, top: `${r.top + r.height / 2 - 24}px`, width: '180px', height: '48px', display: 'grid', placeItems: 'center',
    background: '#151515', color: '#f2f2f2', borderRadius: '12px', font: '600 13px Inter, system-ui, sans-serif', zIndex: '60', pointerEvents: 'none',
    boxShadow: '0 0 0 1px rgba(255,255,255,.14), 0 20px 50px rgba(0,0,0,.6)',
  });
  document.body.appendChild(card);
  const dx = innerWidth - 120 - (r.left + r.width / 2), dy = -(r.top + r.height / 2) + 40;
  card.animate([
    { transform: 'scale(.6) rotate(-4deg)', opacity: 0 },
    { transform: 'scale(1.04) rotate(1deg)', opacity: 1, offset: 0.25 },
    { transform: 'scale(1) rotate(0)', opacity: 1, offset: 0.55 },
    { transform: `translate(${dx}px, ${dy}px) scale(.3) rotate(12deg)`, opacity: 0 },
  ], { duration: 1100, easing: 'cubic-bezier(.65,0,.35,1)' }).onfinish = () => card.remove();
}

/** Tool switch: the tool icon pops. */
export function pop(el: Element | null) {
  if (!el || calm()) return;
  el.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.22) rotate(-6deg)' }, { transform: 'scale(.96)' }, { transform: 'none' }], { duration: 360, easing: 'cubic-bezier(.16,1,.3,1)' });
}
