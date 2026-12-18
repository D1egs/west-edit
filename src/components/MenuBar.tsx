import { useEffect, useState } from 'react';
import { Check, ChevronRight } from 'lucide-react';
import { MENUS, COMMANDS, useUI, keyLabel } from '../engine/commands';

import { useEditor } from '../store';
import Logo from './Logo';

const ROW = 'flex h-8 w-full items-center gap-2 rounded-md px-2 text-left text-[13px] hover:bg-panel-3 hover:text-fg disabled:pointer-events-none disabled:text-faint';

/** File / Edit / Image / Layer / Select / Filter / View / Window / Help. Hover-to-switch once open. */
export default function MenuBar() {
  const [open, setOpen] = useState<string | null>(null);
  const [group, setGroup] = useState<string | null>(null);
  useEffect(() => setGroup(null), [open]);
  useEditor((s) => s.rev); // refresh enabled states
  useUI();
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(null); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [open]);

  return (
    <div className="relative z-40 flex h-9 shrink-0 items-center gap-0.5 border-b border-line bg-panel px-2">
      <Logo size={18} className="mx-1.5" />
      {MENUS.map((m) => (
        <div key={m.name} className="relative">
          <button
            onMouseDown={() => setOpen(open === m.name ? null : m.name)}
            onMouseEnter={() => open && setOpen(m.name)}
            className={`h-7 rounded-md px-2.5 text-[13px] transition-colors ${open === m.name ? 'bg-panel-3 text-fg' : 'text-dim hover:text-fg'}`}
          >{m.name}</button>
          {open === m.name && (
            <div className="animate-pop absolute left-0 top-8 min-w-[260px] rounded-lg border border-line-2 bg-panel-2 p-1 shadow-[0_16px_40px_rgba(0,0,0,.5)]">
              {m.items.map((id, i) => {
                if (typeof id !== 'string') return (
                  <div key={id.group} className="relative" onMouseEnter={() => setGroup(id.group)}>
                    <div className={`${ROW} cursor-default ${group === id.group ? 'bg-panel-3 text-fg' : ''}`}>
                      <span className="w-4" /><span className="flex-1">{id.group}</span><ChevronRight className="h-3.5 w-3.5 text-faint" />
                    </div>
                    {group === id.group && (
                      <div className="animate-pop absolute left-full top-[-4px] ml-1 min-w-[230px] rounded-lg border border-line-2 bg-panel-2 p-1 shadow-[0_16px_40px_rgba(0,0,0,.5)]">
                        {id.items.map((cid) => { const c = COMMANDS[cid]; return (
                          <button key={cid} disabled={!!c.enabled && !c.enabled()} onClick={() => { setOpen(null); c.run(); }} className={ROW}>
                            <span className="w-4" /><span className="flex-1">{c.label}</span>
                            {c.keys && <span className="text-[12px] tabular-nums text-faint">{keyLabel(c.keys)}</span>}
                          </button>); })}
                      </div>
                    )}
                  </div>
                );
                if (id === '-') return <div key={i} className="mx-1 my-1 border-t border-line" />;
                const c = COMMANDS[id];
                const enabled = !c.enabled || c.enabled();
                const checked = m.checked?.[id]?.();
                return (
                  <button key={id} disabled={!enabled} onMouseEnter={() => setGroup(null)}
                    onClick={() => { setOpen(null); c.run(); }} className={ROW}>
                    <span className="grid w-4 place-items-center">{checked && <Check className="h-3.5 w-3.5" />}</span>
                    <span className="flex-1">{c.label}</span>
                    {c.keys && <span className="text-[12px] tabular-nums text-faint">{keyLabel(c.keys)}</span>}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      ))}
      {open && <div className="fixed inset-0 -z-10" onMouseDown={() => setOpen(null)} />}
    </div>
  );
}
