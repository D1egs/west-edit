import { Copy, ClipboardPaste, CopyPlus, Trash2, ArrowUp, ArrowDown, ChevronsUp, ChevronsDown, FlipHorizontal2, FlipVertical2, RotateCw, Maximize, Crosshair, Layers, Blend, Sparkles, MessageSquare, Download, Merge, Eye, EyeOff, Scan } from 'lucide-react';
import { doc, BLENDS, setLayerProps, type Layer } from '../engine/doc';
import { FILTER_GROUPS } from '../engine/commands';
import { useUI } from '../uiState';
import { cmd, type MenuItem } from './Menu';

/** Right-click menu for an object (a layer's content), used on the canvas and the layers list. */
export function objectMenu(l: Layer | undefined): MenuItem[] {
  const filters: MenuItem[] = [cmd('filter.gallery', undefined), { sep: true }, ...FILTER_GROUPS.map((g) => ({ label: g.name, items: g.items.map((id) => cmd(id, undefined)) }))];
  if (!l) return [cmd('edit.paste', <ClipboardPaste />), { sep: true }, cmd('layer.new', <Layers />), cmd('select.all', <Scan />)];
  return [
    cmd('edit.copy', <Copy />, 'Copy'),
    cmd('edit.paste', <ClipboardPaste />, 'Paste'),
    cmd('layer.duplicate', <CopyPlus />, 'Duplicate'),
    { sep: true },
    { label: 'Arrange', icon: <Layers />, items: [cmd('layer.front', <ChevronsUp />), cmd('layer.forward', <ArrowUp />), cmd('layer.backward', <ArrowDown />), cmd('layer.back', <ChevronsDown />)] },
    { label: 'Transform', icon: <RotateCw />, items: [
      cmd('layer.rotCW', <RotateCw />), cmd('layer.flipH', <FlipHorizontal2 />, 'Flip horizontal'), cmd('layer.flipV', <FlipVertical2 />, 'Flip vertical'),
      { sep: true }, cmd('layer.center', <Crosshair />), cmd('layer.fit', <Maximize />), cmd('layer.transform', undefined),
    ] },
    { label: 'Blend mode', icon: <Blend />, items: BLENDS.map((b) => ({ label: b.label, checked: l.blend === b.value, run: () => setLayerProps(l.id, { blend: b.value }) })) },
    { label: 'Opacity', icon: <Eye />, items: [100, 75, 50, 25, 10].map((v) => ({ label: `${v}%`, checked: Math.round(l.opacity * 100) === v, run: () => setLayerProps(l.id, { opacity: v / 100 }) })) },
    { label: 'Filters', icon: <Sparkles />, items: filters },
    { sep: true },
    { label: 'Ask assistant about this', icon: <MessageSquare />, run: () => useUI.setState((s) => ({ panels: { ...s.panels, ai: true } })) },
    cmd('layer.export', <Download />),
    { label: l.visible ? 'Hide' : 'Show', icon: l.visible ? <EyeOff /> : <Eye />, run: () => setLayerProps(l.id, { visible: !l.visible }) },
    cmd('layer.mergeDown', <Merge />),
    { sep: true },
    { ...cmd('layer.delete', <Trash2 />, 'Delete'), danger: true, disabled: doc.layers.length <= 1 },
  ];
}
