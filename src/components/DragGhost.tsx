import { useEffect, useRef, useState } from 'react';
import { HandGrab, Images } from 'lucide-react';

/**
 * A physical drag preview. Whatever you drag (a project card, an asset, a layer,
 * or files from outside the app) is picked up by a hand and hangs from the grab
 * point: it trails the pointer on a spring, swings and tilts with your movement,
 * stretches a little when moved fast, and settles with a small jiggle.
 */

const EMPTY = new Image();
EMPTY.src = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
const MAX_W = 220;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.classList.contains('reduce-motion');

interface Body { x: number; y: number; vx: number; vy: number; tx: number; ty: number; r: number; vr: number; s: number; vs: number; ts: number }

export default function DragGhost() {
  const root = useRef<HTMLDivElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const hand = useRef<HTMLDivElement>(null);
  const [files, setFiles] = useState(0); // >0 while files from outside are dragged in
  const [on, setOn] = useState(false);

  useEffect(() => {
    let b: Body | null = null;
    let raf = 0, depth = 0, kind: 'none' | 'el' | 'files' = 'none';
    let origin = { x: 0, y: 0 }; // grab point inside the card, px

    const frame = () => {
      if (!b || !root.current) return;
      const still = calm();
      // position spring: snappy, slightly underdamped so it lags and catches up
      b.vx = (b.vx + (b.tx - b.x) * 0.24) * 0.7;
      b.vy = (b.vy + (b.ty - b.y) * 0.24) * 0.7;
      b.x += b.vx; b.y += b.vy;
      if (still) { b.x = b.tx; b.y = b.ty; }
      // the card swings like it hangs from the grab point; overshoot gives the jiggle
      const swing = still ? 0 : clamp(-b.vx * 1.5, -22, 22);
      b.vr = (b.vr + (swing - b.r) * 0.2) * 0.78; b.r += b.vr;
      // lift scale, with a pop on pickup and a little squash at speed
      b.vs = (b.vs + (b.ts - b.s) * 0.25) * 0.68; b.s += b.vs;
      const speed = Math.hypot(b.vx, b.vy);
      const stretch = still ? 1 : 1 + Math.min(0.07, speed * 0.004);
      root.current.style.transform = `translate3d(${b.x}px, ${b.y}px, 0)`;
      if (card.current) card.current.style.transform =
        `translate(${-origin.x}px, ${-origin.y}px) rotate(${b.r}deg) scale(${b.s * stretch}, ${b.s / stretch})`;
      if (hand.current) hand.current.style.transform = `translate(-30%, -35%) rotate(${b.r * 0.4 - 12}deg) scale(${0.9 + (b.s - 1) * 2})`;
      raf = requestAnimationFrame(frame);
    };

    const begin = (x: number, y: number, k: typeof kind) => {
      kind = k;
      b = { x, y, vx: 0, vy: 0, tx: x, ty: y, r: 0, vr: 0, s: 0.86, vs: 0, ts: 1.06 };
      setOn(true);
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(frame);
    };

    const finish = (dropped: boolean) => {
      if (kind === 'none') return;
      kind = 'none'; depth = 0;
      const r = root.current;
      if (b) b.ts = dropped ? 0.6 : 0.9; // dropped: it squeezes into place; cancelled: it lets go
      r?.classList.add('ghost-out');
      setTimeout(() => {
        cancelAnimationFrame(raf); b = null;
        r?.classList.remove('ghost-out');
        if (card.current) card.current.replaceChildren();
        setOn(false); setFiles(0);
      }, 200);
    };

    const onStart = (e: DragEvent) => {
      const el = (e.target as HTMLElement)?.closest?.('[draggable="true"]') as HTMLElement | null;
      if (!el || !e.dataTransfer || !card.current) return;
      e.dataTransfer.setDragImage(EMPTY, 0, 0);
      const rect = el.getBoundingClientRect();
      const k = Math.min(1, MAX_W / rect.width);
      const clone = el.cloneNode(true) as HTMLElement;
      clone.style.width = `${rect.width}px`; clone.style.height = `${rect.height}px`;
      clone.style.transform = `scale(${k})`; clone.style.transformOrigin = '0 0';
      clone.style.margin = '0'; clone.style.animation = 'none';
      const box = document.createElement('div');
      box.className = 'ghost-card';
      box.style.width = `${rect.width * k}px`; box.style.height = `${rect.height * k}px`;
      box.appendChild(clone);
      card.current.replaceChildren(box);
      origin = { x: (e.clientX - rect.left) * k, y: (e.clientY - rect.top) * k };
      card.current.style.transformOrigin = `${origin.x}px ${origin.y}px`;
      begin(e.clientX, e.clientY, 'el');
    };

    const onEnter = (e: DragEvent) => {
      if (kind === 'el') return;
      if (!e.dataTransfer?.types.includes('Files')) return;
      depth++;
      if (kind === 'none') {
        setFiles(Math.max(1, e.dataTransfer.items.length));
        origin = { x: 22, y: 18 };
        if (card.current) { card.current.replaceChildren(); card.current.style.transformOrigin = '22px 18px'; }
        begin(e.clientX, e.clientY, 'files');
      }
    };
    const onLeave = () => { if (kind === 'files' && --depth <= 0) finish(false); };
    const onOver = (e: DragEvent) => { if (b && (e.clientX || e.clientY)) { b.tx = e.clientX; b.ty = e.clientY; } };
    const onDrop = () => finish(true);
    const onEnd = (e: DragEvent) => finish(e.dataTransfer?.dropEffect !== 'none');

    document.addEventListener('dragstart', onStart, true);
    document.addEventListener('dragenter', onEnter, true);
    document.addEventListener('dragleave', onLeave, true);
    document.addEventListener('dragover', onOver, true);
    document.addEventListener('drop', onDrop, true);
    document.addEventListener('dragend', onEnd, true);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('dragstart', onStart, true);
      document.removeEventListener('dragenter', onEnter, true);
      document.removeEventListener('dragleave', onLeave, true);
      document.removeEventListener('dragover', onOver, true);
      document.removeEventListener('drop', onDrop, true);
      document.removeEventListener('dragend', onEnd, true);
    };
  }, []);

  return (
    <div ref={root} className={`pointer-events-none fixed left-0 top-0 z-[200] ${on ? '' : 'hidden'}`} style={{ willChange: 'transform' }}>
      <div ref={card} className="absolute left-0 top-0">
        {files > 0 && (
          <div className="ghost-card flex items-center gap-2.5 px-3.5 py-2.5">
            <Images className="h-4 w-4 text-dim" />
            <span className="whitespace-nowrap text-[12.5px] font-medium">{files === 1 ? '1 file' : `${files} files`}</span>
          </div>
        )}
      </div>
      <div ref={hand} className="ghost-hand absolute left-0 top-0">
        <HandGrab className="h-7 w-7" strokeWidth={1.6} />
      </div>
    </div>
  );
}
