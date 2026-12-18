import { useEffect, type ReactNode } from 'react';
import { X } from 'lucide-react';

export default function Dialog({ title, onClose, children, width = 380 }: { title: string; onClose: () => void; children: ReactNode; width?: number }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    window.addEventListener('keydown', k, true);
    return () => window.removeEventListener('keydown', k, true);
  }, [onClose]);
  return (
    <div className="fade-in fixed inset-0 z-50 grid place-items-center bg-black/60" onMouseDown={onClose}>
      <div className="ai-pop rounded-xl border border-line-2 bg-panel shadow-[0_32px_80px_rgba(0,0,0,.6)]" style={{ width }} onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex h-12 items-center justify-between pl-5 pr-3">
          <div className="text-[14px] font-semibold">{title}</div>
          <button onClick={onClose} className="grid h-7 w-7 place-items-center rounded-md text-dim hover:bg-panel-3 hover:text-fg"><X className="h-4 w-4" /></button>
        </div>
        <div className="px-5 pb-5 pt-1">{children}</div>
      </div>
    </div>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="block"><div className="mb-1.5 text-[12px] text-faint">{label}</div>{children}</label>;
}

export const inputCls = 'h-9 w-full rounded-lg bg-bg px-3 tabular-nums text-fg outline-none ring-1 ring-line-2 transition-shadow focus:ring-faint';
