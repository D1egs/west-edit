import { useEffect, useRef } from 'react';
import { AlignLeft, AlignCenter, AlignRight, Bold, Italic, Type } from 'lucide-react';
import { doc, activeLayer, deleteLayer } from '../engine/doc';
import { view, requestRender } from '../engine/view';
import { editText, textBounds, FONTS, addTextLayer, type TextSpec } from '../engine/text';
import { useEditor } from '../store';
import { Slider, Btn } from './ui';
import { Select } from './Menu';

/**
 * Type directly on the canvas: an invisible textarea sits exactly over the text,
 * so the caret and selection line up with the real rendered type underneath.
 */
export function TextEditorOverlay() {
  const id = useEditor((s) => s.editingText);
  useEditor((s) => s.rev);
  useEditor((s) => s.zoom);
  const ref = useRef<HTMLTextAreaElement>(null);
  const first = useRef(true);
  const l = doc.layers.find((x) => x.id === id);
  useEffect(() => { // focus after the click that created it has finished, or the click would steal focus back
    first.current = true;
    const h = setTimeout(() => { const t = ref.current; if (t) { t.focus(); t.select(); } }, 30);
    return () => clearTimeout(h);
  }, [id]);
  if (!l?.text) return null;
  const t = l.text, b = textBounds(t), z = view.zoom;
  const done = () => {
    useEditor.getState().set({ editingText: null });
    if (!l.text?.text.trim()) deleteLayer(l.id); // nothing typed: leave no empty layer behind
    requestRender();
  };
  return (
    <textarea ref={ref} value={t.text} spellCheck={false}
      onChange={(e) => { editText(l, { text: e.target.value }, first.current); first.current = false; }}
      onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) { e.preventDefault(); done(); } }}
      onBlur={done}
      className="absolute z-10 resize-none overflow-hidden bg-transparent p-0 text-transparent outline-none ring-1 ring-white/60 ring-offset-0 selection:bg-white/25"
      style={{
        left: b.x * z + view.panX - 2, top: b.y * z + view.panY - 2, width: b.w * z + 40, height: b.h * z + 6,
        font: `${t.italic ? 'italic ' : ''}${t.weight} ${t.size * z}px ${t.font}`, lineHeight: t.leading, letterSpacing: `${t.tracking * z}px`,
        textAlign: t.align, caretColor: t.color === '#ffffff' || t.color.toLowerCase() === '#fff' ? '#fff' : t.color, whiteSpace: 'pre',
      }} />
  );
}

/** Right panel for the Text tool: style of the selected text layer. */
export function TextOptions() {
  useEditor((s) => s.rev);
  const l = activeLayer();
  const t = l?.text;
  const drag = useRef(false);
  if (!l || !t) return (
    <div className="flex flex-col gap-3 px-3.5 pb-3.5">
      <div className="rounded-md bg-panel-2 px-2.5 py-2 leading-relaxed text-dim">Click on the canvas to add text. Click existing text to edit it.</div>
      <Btn onClick={() => { const n = addTextLayer(doc.width / 2 - doc.width / 6, doc.height / 2); useEditor.getState().set({ editingText: n.id }); }}><Type className="h-3.5 w-3.5" />Add text in the middle</Btn>
    </div>
  );
  const set = (p: Partial<TextSpec>, commit = true) => editText(l, p, commit);
  const slide = (p: Partial<TextSpec>) => { set(p, !drag.current); drag.current = true; };
  const end = () => { drag.current = false; };
  const seg = 'grid h-8 place-items-center rounded-md transition-colors';
  return (
    <div className="flex flex-col gap-3 px-3.5 pb-3.5">
      <Select value={FONTS.find((f) => f.css === t.font)?.css ?? t.font} options={FONTS.map((f) => ({ value: f.css, label: f.label }))} onChange={(v) => set({ font: v })} className="w-full" title="Font" />
      <div className="grid grid-cols-[1fr_auto] items-center gap-2">
        <label className="flex h-8 items-center gap-2 rounded-md bg-panel-2 px-2.5 ring-1 ring-line-2">
          <input type="color" value={t.color} onChange={(e) => slide({ color: e.target.value })} onBlur={end} className="h-4 w-4 cursor-pointer appearance-none rounded-sm border-0 bg-transparent p-0" />
          <span className="text-[12px] uppercase tabular-nums text-dim">{t.color}</span>
        </label>
        <div className="flex gap-1 rounded-md bg-panel-2 p-0.5 ring-1 ring-line-2">
          <button title="Bold" onClick={() => set({ weight: t.weight >= 600 ? 400 : 700 })} className={`${seg} w-7 ${t.weight >= 600 ? 'bg-panel-3 text-fg' : 'text-dim'}`}><Bold className="h-3.5 w-3.5" /></button>
          <button title="Italic" onClick={() => set({ italic: !t.italic })} className={`${seg} w-7 ${t.italic ? 'bg-panel-3 text-fg' : 'text-dim'}`}><Italic className="h-3.5 w-3.5" /></button>
          {(['left', 'center', 'right'] as const).map((a) => {
            const I = a === 'left' ? AlignLeft : a === 'center' ? AlignCenter : AlignRight;
            return <button key={a} title={`Align ${a}`} onClick={() => set({ align: a })} className={`${seg} w-7 ${t.align === a ? 'bg-panel-3 text-fg' : 'text-dim'}`}><I className="h-3.5 w-3.5" /></button>;
          })}
        </div>
      </div>
      <Slider label="Size" value={Math.round(t.size)} min={6} max={600} unit=" px" onChange={(v) => slide({ size: v })} onCommit={end} />
      <Slider label="Weight" value={t.weight} min={100} max={900} step={100} onChange={(v) => slide({ weight: v })} onCommit={end} />
      <Slider label="Letter spacing" value={t.tracking} min={-20} max={80} unit=" px" onChange={(v) => slide({ tracking: v })} onCommit={end} />
      <Slider label="Line height" value={t.leading} min={0.7} max={3} step={0.05} onChange={(v) => slide({ leading: v })} onCommit={end} />
      <div className="pt-1 text-[12px] font-medium text-faint">Outline</div>
      <div className="grid grid-cols-[1fr_auto] items-end gap-2">
        <Slider label="Width" value={t.stroke} min={0} max={40} unit=" px" onChange={(v) => slide({ stroke: v })} onCommit={end} />
        <input type="color" value={t.strokeColor} onChange={(e) => slide({ strokeColor: e.target.value })} onBlur={end} title="Outline colour" className="mb-0.5 h-7 w-7 cursor-pointer rounded-md bg-transparent" />
      </div>
      <Slider label="Shadow" value={t.shadow} min={0} max={80} unit=" px" onChange={(v) => slide({ shadow: v })} onCommit={end} />
      <Btn onClick={() => useEditor.getState().set({ editingText: l.id })}><Type className="h-3.5 w-3.5" />Edit text on canvas</Btn>
    </div>
  );
}
