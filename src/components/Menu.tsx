import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { create } from 'zustand';
import { Check, ChevronDown, ChevronRight } from 'lucide-react';
import { COMMANDS, keyLabel } from '../engine/commands';

/**
 * One popover system for right-click menus and dropdowns. Menus open from the
 * pointer with a small scale-in, sub-menus open on hover, and everything is
 * reachable with the keyboard (arrows, Enter, Esc).
 */

export interface MenuItem {
  label?: string;
  icon?: ReactNode;
  keys?: string;
  danger?: boolean;
  checked?: boolean;
  disabled?: boolean;
  run?: () => void;
  items?: MenuItem[];   // sub-menu
  sep?: boolean;        // separator
}

/** A menu item that runs a command from the command table. */
export const cmd = (id: string, icon?: ReactNode, label?: string): MenuItem => {
  const c = COMMANDS[id];
  return { label: label ?? c?.label.replace(/…$/, '…'), icon, keys: c?.keys, disabled: !!c?.enabled && !c.enabled(), run: () => c?.run() };
};

interface MenuState { at: { x: number; y: number } | null; items: MenuItem[]; open: (x: number, y: number, items: MenuItem[]) => void; close: () => void }
export const useMenu = create<MenuState>((set) => ({
  at: null, items: [],
  open: (x, y, items) => set({ at: { x, y }, items }),
  close: () => set({ at: null }),
}));

function Panel({ items, x, y, onDone, origin = 'top left' }: { items: MenuItem[]; x: number; y: number; onDone: () => void; origin?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ x, y });
  const [hover, setHover] = useState(-1);
  const [sub, setSub] = useState<{ i: number; x: number; y: number } | null>(null);
  const live = items.map((it, i) => (it.sep || it.disabled ? -1 : i)).filter((i) => i >= 0);

  useLayoutEffect(() => { // keep inside the window
    const r = ref.current!.getBoundingClientRect();
    setPos({ x: Math.min(x, innerWidth - r.width - 6), y: Math.min(y, innerHeight - r.height - 6) });
  }, [x, y]);

  useEffect(() => { ref.current?.focus(); }, []);

  const activate = (i: number, el?: HTMLElement) => {
    const it = items[i];
    if (!it || it.disabled || it.sep) return;
    if (it.items) { const r = (el ?? ref.current!.children[i] as HTMLElement).getBoundingClientRect(); setSub({ i, x: r.right - 2, y: r.top - 5 }); return; }
    onDone(); it.run?.();
  };

  return (
    <>
      <div ref={ref} tabIndex={-1} role="menu" style={{ left: pos.x, top: pos.y, transformOrigin: origin }}
        className="menu-pop fixed z-[300] min-w-[220px] rounded-lg bg-panel-2/95 p-1 text-[13px] shadow-[0_0_0_1px_rgba(255,255,255,.1),0_18px_48px_rgba(0,0,0,.6)] outline-none backdrop-blur-xl"
        onKeyDown={(e) => {
          const at = live.indexOf(hover);
          if (e.key === 'ArrowDown') { setHover(live[(at + 1) % live.length]); e.preventDefault(); }
          else if (e.key === 'ArrowUp') { setHover(live[(at - 1 + live.length) % live.length]); e.preventDefault(); }
          else if (e.key === 'Enter' || e.key === 'ArrowRight') { activate(hover); e.preventDefault(); }
          else if (e.key === 'Escape' || e.key === 'ArrowLeft') { onDone(); e.preventDefault(); }
          e.stopPropagation();
        }}>
        {items.map((it, i) => it.sep
          ? <div key={i} className="mx-2 my-1 h-px bg-line" />
          : (
            <button key={i} role="menuitem" disabled={it.disabled}
              onPointerEnter={(e) => { setHover(i); if (it.items) activate(i, e.currentTarget); else setSub(null); }}
              onClick={(e) => activate(i, e.currentTarget)}
              className={`flex h-8 w-full items-center gap-2.5 rounded-md px-2.5 text-left transition-colors disabled:opacity-35 ${hover === i ? 'bg-white/[.08]' : ''} ${it.danger ? 'text-[#ff8f8f]' : ''}`}>
              <span className="grid w-4 place-items-center text-dim [&>svg]:h-[15px] [&>svg]:w-[15px]">{it.checked ? <Check className="h-3.5 w-3.5 text-fg" /> : it.icon}</span>
              <span className="flex-1 truncate">{it.label}</span>
              {it.keys && <span className="text-[11.5px] text-faint">{keyLabel(it.keys)}</span>}
              {it.items && <ChevronRight className="h-3.5 w-3.5 text-faint" />}
            </button>
          ))}
      </div>
      {sub && items[sub.i]?.items && <Panel items={items[sub.i].items!} x={sub.x} y={sub.y} onDone={onDone} />}
    </>
  );
}

/** Mounted once in App: the active context menu. */
export function ContextMenuHost() {
  const { at, items, close } = useMenu();
  useEffect(() => {
    if (!at) return;
    const off = (e: PointerEvent) => { if (!(e.target as HTMLElement).closest('[role=menu]')) close(); };
    const t = setTimeout(() => addEventListener('pointerdown', off, true));
    addEventListener('blur', close); addEventListener('resize', close);
    return () => { clearTimeout(t); removeEventListener('pointerdown', off, true); removeEventListener('blur', close); removeEventListener('resize', close); };
  }, [at, close]);
  if (!at) return null;
  return <Panel key={`${at.x},${at.y}`} items={items} x={at.x} y={at.y} onDone={close} />;
}

/** Styled replacement for a native <select>. */
export function Select<T extends string>({ value, options, onChange, className = '', title, preview }: {
  value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; className?: string; title?: string;
  preview?: (v: T | null) => void; // live preview while hovering options
}) {
  const btn = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState<{ x: number; y: number } | null>(null);
  const cur = options.find((o) => o.value === value);
  useEffect(() => {
    if (!open) return;
    const off = (e: PointerEvent) => { if (!(e.target as HTMLElement).closest('[role=menu]') && e.target !== btn.current) { setOpen(null); preview?.(null); } };
    addEventListener('pointerdown', off, true);
    return () => removeEventListener('pointerdown', off, true);
  }, [open, preview]);
  const items: MenuItem[] = options.map((o) => ({ label: o.label, checked: o.value === value, run: () => onChange(o.value) }));
  return (
    <>
      <button ref={btn} type="button" title={title}
        onClick={() => { if (open) { setOpen(null); return; } const r = btn.current!.getBoundingClientRect(); setOpen({ x: r.left, y: r.bottom + 4 }); }}
        onKeyDown={(e) => {
          if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
          e.preventDefault();
          const i = options.findIndex((o) => o.value === value), n = options.length;
          onChange(options[(i + (e.key === 'ArrowDown' ? 1 : -1) + n) % n].value);
        }}
        className={`press flex h-8 items-center justify-between gap-2 rounded-md bg-panel-2 px-2.5 text-[12.5px] text-fg ring-1 ring-line-2 transition-colors hover:ring-faint ${open ? 'ring-faint' : ''} ${className}`}>
        <span className="truncate">{cur?.label ?? value}</span>
        <ChevronDown className={`h-3.5 w-3.5 shrink-0 text-faint transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div onPointerOver={(e) => {
          if (!preview) return;
          const b = (e.target as HTMLElement).closest('button'); const i = b ? Array.from(b.parentElement!.children).indexOf(b) : -1;
          if (i >= 0 && options[i]) preview(options[i].value);
        }}>
          <Panel items={items} x={open.x} y={open.y} onDone={() => { setOpen(null); preview?.(null); }} />
        </div>
      )}
    </>
  );
}
