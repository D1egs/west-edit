import { useState, type ComponentType } from 'react';
import {
  Move, SquareDashed, CircleDashed, Lasso, LassoSelect, Magnet, WandSparkles, Sparkle, PaintbrushVertical, Crop,
  Bandage, Stamp, Brush, Eraser, Waves, Droplet, Sparkles, Pointer, Sun, Moon, Palette, Hand, ZoomIn,
  SlidersHorizontal, Scaling, Type, ArrowLeftRight, Smile, PanelLeftOpen, PanelLeftClose,
} from 'lucide-react';
import { useEditor, type ToolId } from '../store';
import { pop } from '../engine/fx';

type Icon = ComponentType<{ className?: string; strokeWidth?: number }>;
export interface ToolDef { id: ToolId; label: string; key: string; icon: Icon }

/** Tools grouped like established editors: one slot per group, the rest in a flyout. */
export const GROUPS: ToolDef[][] = [
  [{ id: 'move', label: 'Move', key: 'V', icon: Move }],
  [{ id: 'marquee', label: 'Rectangular Marquee', key: 'M', icon: SquareDashed }, { id: 'ellipse', label: 'Elliptical Marquee', key: 'M', icon: CircleDashed }],
  [{ id: 'lasso', label: 'Lasso', key: 'L', icon: Lasso }, { id: 'polygon', label: 'Polygonal Lasso', key: 'L', icon: LassoSelect }, { id: 'magnetic', label: 'Magnetic Lasso', key: 'L', icon: Magnet }],
  [{ id: 'wand', label: 'Magic Wand', key: 'W', icon: WandSparkles }, { id: 'quick', label: 'Quick Selection', key: 'W', icon: Sparkle }, { id: 'selbrush', label: 'Selection Brush', key: 'W', icon: PaintbrushVertical }],
  [{ id: 'crop', label: 'Crop', key: 'C', icon: Crop }],
  [{ id: 'heal', label: 'Healing Brush', key: 'J', icon: Bandage }, { id: 'clone', label: 'Clone Stamp', key: 'S', icon: Stamp }],
  [{ id: 'brush', label: 'Brush', key: 'B', icon: Brush }],
  [{ id: 'eraser', label: 'Eraser', key: 'E', icon: Eraser }],
  [{ id: 'liquify', label: 'Liquify', key: 'Y', icon: Waves }, { id: 'face', label: 'Face Reshape', key: 'Y', icon: Smile }],
  [{ id: 'blur', label: 'Blur', key: 'R', icon: Droplet }, { id: 'sharpen', label: 'Sharpen', key: 'R', icon: Sparkles }, { id: 'smudge', label: 'Smudge', key: 'R', icon: Pointer }],
  [{ id: 'dodge', label: 'Dodge', key: 'O', icon: Sun }, { id: 'burn', label: 'Burn', key: 'O', icon: Moon }, { id: 'sponge', label: 'Sponge', key: 'O', icon: Palette }],
  [{ id: 'text', label: 'Text', key: 'T', icon: Type }, { id: 'transform', label: 'Transform', key: 'T', icon: Scaling }],
  [{ id: 'adjust', label: 'Adjustments', key: 'A', icon: SlidersHorizontal }],
  [{ id: 'hand', label: 'Hand', key: 'H', icon: Hand }, { id: 'zoom', label: 'Zoom', key: 'Z', icon: ZoomIn }],
];
export const TOOLS: ToolDef[] = GROUPS.flat();
const SEPARATE_AFTER = new Set([0, 4, 8, 10, 12]);

/** Single key selects the group's current tool; Shift+key cycles within the group. */
export function toolForKey(key: string, shift: boolean, current: ToolId): ToolId | null {
  const k = key.toUpperCase();
  const matches = TOOLS.filter((t) => t.key === k);
  if (!matches.length) return null;
  const group = GROUPS.find((g) => g.some((t) => t.id === matches[0].id))!;
  const inGroup = group.filter((t) => t.key === k);
  const idx = inGroup.findIndex((t) => t.id === current);
  if (idx >= 0) return shift ? inGroup[(idx + 1) % inGroup.length].id : current;
  return (inGroup.find((t) => t.id === lastInGroup.get(group)) ?? inGroup[0]).id;
}
const lastInGroup = new Map<ToolDef[], ToolId>();

const EXPAND_KEY = 'ilab:toolbarExpanded';

export default function Toolbar() {
  const tool = useEditor((s) => s.tool);
  const setTool = useEditor((s) => s.setTool);
  const color = useEditor((s) => s.color);
  const color2 = useEditor((s) => s.color2);
  const set = useEditor((s) => s.set);
  const [fly, setFly] = useState<number | null>(null);
  const [expanded, setExpanded] = useState(() => localStorage.getItem(EXPAND_KEY) === '1');
  const toggle = () => { setExpanded(!expanded); localStorage.setItem(EXPAND_KEY, expanded ? '0' : '1'); };

  const colors = (
    <div className={`mt-auto flex items-center gap-2 pt-2 ${expanded ? 'w-full px-3' : 'flex-col'}`}>
      <div className="relative h-10 w-10 shrink-0">
        <label title="Foreground colour" className="absolute left-1 top-1 z-10 h-6 w-6 cursor-pointer rounded border-2 border-panel shadow ring-1 ring-line-2" style={{ background: color }}>
          <input type="color" value={color} onChange={(e) => set({ color: e.target.value })} className="invisible h-0 w-0" />
        </label>
        <label title="Background colour" className="absolute bottom-0.5 right-0.5 h-6 w-6 cursor-pointer rounded border-2 border-panel ring-1 ring-line-2" style={{ background: color2 }}>
          <input type="color" value={color2} onChange={(e) => set({ color2: e.target.value })} className="invisible h-0 w-0" />
        </label>
      </div>
      <button title="Swap colours (X)" onClick={() => set({ color: color2, color2: color })} className="flex h-6 items-center gap-1.5 text-[12px] text-faint hover:text-fg">
        <ArrowLeftRight className="h-3 w-3" />{expanded && 'Swap'}
      </button>
    </div>
  );

  if (expanded) {
    return (
      <div className="relative z-30 flex w-52 shrink-0 flex-col border-r border-line bg-panel py-2">
        <div className="flex items-center justify-between px-3 pb-1.5">
          <span className="text-[12px] font-medium text-faint">Tools</span>
          <button title="Collapse toolbar" onClick={toggle} className="grid h-7 w-7 place-items-center rounded-md text-dim hover:bg-panel-2 hover:text-fg"><PanelLeftClose className="h-4 w-4" strokeWidth={1.75} /></button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-2">
          {GROUPS.map((g, gi) => (
            <div key={gi} className={SEPARATE_AFTER.has(gi) ? 'mb-1.5 border-b border-line pb-1.5' : ''}>
              {g.map((t) => (
                <button key={t.id} onClick={(e) => { lastInGroup.set(g, t.id); setTool(t.id); pop(e.currentTarget.querySelector('svg')); }}
                  className={`flex h-8 w-full items-center gap-2.5 rounded-lg px-2 text-left text-[13px] transition-colors ${t.id === tool ? 'bg-panel-3 text-fg' : 'text-dim hover:bg-panel-2 hover:text-fg'}`}>
                  <t.icon className="h-[17px] w-[17px] shrink-0" strokeWidth={1.6} />
                  <span className="flex-1 truncate">{t.label}</span>
                  <span className="text-[11px] text-faint">{t.key}</span>
                </button>
              ))}
            </div>
          ))}
        </div>
        {colors}
      </div>
    );
  }

  return (
    <div className="relative z-30 flex w-12 shrink-0 flex-col items-center gap-0.5 border-r border-line bg-panel py-2">
      <button title="Expand toolbar (show tool names)" onClick={toggle} className="mb-1.5 grid h-8 w-8 place-items-center rounded-lg text-faint hover:bg-panel-2 hover:text-fg"><PanelLeftOpen className="h-4 w-4" strokeWidth={1.75} /></button>
      {GROUPS.map((g, gi) => {
        const cur = g.find((t) => t.id === tool) ?? g.find((t) => t.id === lastInGroup.get(g)) ?? g[0];
        const active = g.some((t) => t.id === tool);
        const Icon = cur.icon;
        return (
          <div key={gi} className={`relative ${SEPARATE_AFTER.has(gi) ? 'mb-1.5 after:absolute after:-bottom-1 after:left-1.5 after:right-1.5 after:h-px after:bg-line' : ''}`}>
            <button
              title={`${cur.label} (${cur.key})`}
              onClick={(e) => { lastInGroup.set(g, cur.id); setTool(cur.id); setFly(null); pop(e.currentTarget.querySelector('svg')); }}
              onContextMenu={(e) => { e.preventDefault(); if (g.length > 1) setFly(gi); }}
              onPointerDown={(e) => {
                if (g.length < 2) return;
                const t = window.setTimeout(() => setFly(gi), 350); // long-press opens the group
                const up = () => { clearTimeout(t); window.removeEventListener('pointerup', up); };
                window.addEventListener('pointerup', up);
                e.stopPropagation();
              }}
              className={`relative grid h-9 w-9 place-items-center rounded-lg transition-colors ${active ? 'bg-panel-3 text-fg ring-1 ring-line-2' : 'text-dim hover:bg-panel-2 hover:text-fg'}`}
            >
              <Icon className="h-[17px] w-[17px]" strokeWidth={1.6} />
              {g.length > 1 && <span className="absolute bottom-0.5 right-0.5 h-0 w-0 border-l-[3px] border-t-[3px] border-l-transparent border-t-transparent border-b-[3px] border-r-[3px] border-b-current border-r-current opacity-50" />}
            </button>
            {fly === gi && (<>
              <div className="fixed inset-0 z-30" onMouseDown={() => setFly(null)} />
              <div className="animate-pop absolute left-10 top-0 z-40 w-56 rounded-lg border border-line-2 bg-panel-2 p-1 shadow-2xl">
                {g.map((t) => (
                  <button key={t.id} onClick={(e) => { lastInGroup.set(g, t.id); setTool(t.id); setFly(null); pop(e.currentTarget.querySelector('svg')); }}
                    className={`flex h-8 w-full items-center gap-2.5 rounded-md px-2 ${t.id === tool ? 'bg-panel-3' : ''} hover:bg-panel-3`}>
                    <t.icon className="h-4 w-4" strokeWidth={1.6} /><span className="flex-1 text-left">{t.label}</span><span className="text-faint">{t.key}</span>
                  </button>
                ))}
              </div>
            </>)}
          </div>
        );
      })}

      {colors}
    </div>
  );
}
