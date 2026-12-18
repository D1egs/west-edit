import type { ReactNode } from 'react';

export function Section({ title, children, right }: { title: string; children: ReactNode; right?: ReactNode }) {
  return (
    <div className="border-b border-line px-4 py-3.5">
      <div className="mb-3 flex items-center justify-between">
        <div className="text-[12px] font-medium text-faint">{title}</div>
        {right}
      </div>
      <div className="flex flex-col gap-3">{children}</div>
    </div>
  );
}

export function Slider({ label, value, min, max, step = 1, unit = '', onChange, onCommit, format }: {
  label: string; value: number; min: number; max: number; step?: number; unit?: string;
  onChange: (v: number) => void; onCommit?: () => void; format?: (v: number) => string;
}) {
  return (
    <label className="block" onDoubleClick={() => { if (min < 0) { onChange(0); onCommit?.(); } }}>
      <div className="mb-1.5 flex justify-between text-[12.5px] text-dim">
        <span>{label}</span>
        <span className="tabular-nums text-fg">{format ? format(value) : `${Math.round(value * 100) / 100}${unit}`}</span>
      </div>
      <input
        type="range" min={min} max={max} step={step} value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        onPointerUp={onCommit} onKeyUp={onCommit}
      />
    </label>
  );
}

export function Segmented<T extends string>({ value, options, onChange }: {
  value: T; options: { value: T; label: ReactNode; title?: string }[]; onChange: (v: T) => void;
}) {
  return (
    <div className="grid gap-1 rounded-md bg-bg p-1" style={{ gridTemplateColumns: `repeat(${Math.min(options.length, 4)}, minmax(0,1fr))` }}>
      {options.map((o) => (
        <button
          key={o.value} title={o.title} onClick={() => onChange(o.value)}
          className={`flex h-7 items-center justify-center gap-1 rounded-md px-1.5 text-[12px] transition-colors ${
            value === o.value ? 'bg-panel-3 text-fg shadow-[inset_0_0_0_1px_var(--color-line-2)]' : 'text-dim hover:text-fg'}`}
        >{o.label}</button>
      ))}
    </div>
  );
}

export function Btn({ children, onClick, primary, disabled, title, className = '' }: {
  children: ReactNode; onClick?: () => void; primary?: boolean; disabled?: boolean; title?: string; className?: string;
}) {
  return (
    <button
      title={title} disabled={disabled} onClick={onClick}
      className={`flex h-9 items-center justify-center gap-1.5 rounded-lg px-3.5 text-[13px] transition-colors disabled:opacity-35 disabled:pointer-events-none ${
        primary ? 'bg-accent font-semibold text-on-accent hover:bg-accent-2' : 'border border-line-2 text-fg hover:bg-panel-2'} ${className}`}
    >{children}</button>
  );
}

export function IconBtn({ children, onClick, title, active, disabled }: {
  children: ReactNode; onClick?: () => void; title?: string; active?: boolean; disabled?: boolean;
}) {
  return (
    <button
      title={title} onClick={onClick} disabled={disabled}
      className={`grid h-8 w-8 place-items-center rounded-lg transition-colors disabled:opacity-30 disabled:pointer-events-none ${
        active ? 'bg-panel-3 text-fg' : 'text-dim hover:bg-panel-2 hover:text-fg'}`}
    >{children}</button>
  );
}
