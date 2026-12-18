import { useEffect, useState } from 'react';
import { useEditor } from '../store';
import { doc, memoryUsage } from '../engine/doc';
import { selectionBounds } from '../engine/selection';
import { preview } from '../engine/view';

const mb = (b: number) => (b > 1e9 ? `${(b / 1e9).toFixed(2)} GB` : `${Math.round(b / 1e6)} MB`);

/** Document facts only: size, zoom, pointer, selection, memory, and transient messages. */
export default function StatusBar() {
  const s = useEditor();
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 250); return () => clearInterval(t); }, []);
  if (!s.hasDoc) return null;
  const sb = doc.selection ? selectionBounds() : null;
  const p = preview.pointer;
  return (
    <div className="flex h-7 shrink-0 items-center gap-5 border-t border-line bg-panel px-3.5 text-[12px] tabular-nums text-dim">
      <span>{doc.width} × {doc.height} px</span>
      <span>{Math.round(s.zoom * 100)}%</span>
      {p && p.x >= 0 && p.y >= 0 && p.x < doc.width && p.y < doc.height && <span>X {Math.floor(p.x)} · Y {Math.floor(p.y)}</span>}
      {sb && <span className="text-fg">Selection {sb[2]} × {sb[3]}</span>}
      <span>{doc.layers.length} layer{doc.layers.length > 1 ? 's' : ''}</span>
      {s.status && <span className="text-fg">{s.status}</span>}
      <span className="ml-auto" title="Pixels held by layers and undo history">Memory {mb(memoryUsage())}</span>
    </div>
  );
}
