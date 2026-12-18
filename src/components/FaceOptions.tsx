import { useEffect } from 'react';
import { RotateCcw, Check, ScanFace, Eye } from 'lucide-react';
import { useEditor } from '../store';
import { faceSession, updateFace, resetFace, endFace, resetMesh, faceCompare, faceHasEdits, FRONT_SLIDERS, PROFILE_SLIDERS, PRESETS } from '../engine/face';
import { markDirty } from '../engine/doc';
import { requestRender } from '../engine/view';
import { Slider, Btn, Segmented } from './ui';

export default function FaceOptions() {
  const face = useEditor((s) => s.face);
  const mode = useEditor((s) => s.faceMode);
  const sculpt = useEditor((s) => s.faceSculpt);
  const mirror = useEditor((s) => s.faceMirror);
  const set = useEditor((s) => s.set);
  useEffect(() => { faceSession(); markDirty(); }, [mode]);
  const upd = (k: string, v: number) => { set({ face: { ...useEditor.getState().face, [k]: v } }); updateFace(); };
  const sliders = mode === 'front' ? FRONT_SLIDERS : PROFILE_SLIDERS;
  const groups = [...new Set(sliders.map((s) => s.group))];
  useEditor((s) => s.rev); // sculpt drags change the document, not the sliders
  const dirty = faceHasEdits();
  const compare = (on: boolean) => { faceCompare(on); requestRender(true); };
  return (
    <div className="flex flex-col gap-3 px-3.5 pb-3.5">
      <Segmented value={mode} onChange={(m) => { endFace(); set({ faceMode: m }); }}
        options={[{ value: 'front', label: 'Front' }, { value: 'profile', label: 'Side profile' }]} />
      <Segmented value={sculpt ? 's' : 'p'} onChange={(v) => { set({ faceSculpt: v === 's' }); markDirty(); }}
        options={[{ value: 'p', label: 'Place points', title: 'Drag points onto the features' }, { value: 's', label: 'Sculpt', title: 'Drag features to reshape the face' }]} />
      <div className="rounded-md bg-panel-2 px-2.5 py-2 leading-relaxed text-dim">
        {sculpt
          ? 'Drag any point to reshape the face around it. The picture follows smoothly.'
          : mode === 'front'
            ? 'Drag the mesh points onto the brows, eyes, nose, mouth and jaw line. Then use the sliders or Sculpt.'
            : 'Drag the labelled points onto the profile: forehead, nose, lips, chin and the corner of the jaw.'}
      </div>
      {mode === 'front' && (
        <label className="flex items-center justify-between text-dim">Mirror left and right
          <input type="checkbox" checked={mirror} onChange={(e) => set({ faceMirror: e.target.checked })} className="accent-white" />
        </label>
      )}
      <div className="flex flex-wrap gap-1.5">
        {PRESETS[mode].map((p) => (
          <button key={p.name} onClick={() => { set({ face: { ...p.values } }); updateFace(); }}
            className="press rounded-full px-2.5 py-1 text-[12px] text-dim ring-1 ring-line-2 hover:bg-panel-2 hover:text-fg">{p.name}</button>
        ))}
      </div>
      {groups.map((g) => (
        <div key={g} className="flex flex-col gap-3">
          <div className="pt-1 text-[12px] font-medium text-faint">{g}</div>
          {sliders.filter((s) => s.group === g).map((it) => (
            <Slider key={it.key} label={it.label} value={face[it.key] ?? 0} min={-100} max={100} onChange={(v) => upd(it.key, v)} />
          ))}
        </div>
      ))}
      <button onPointerDown={() => compare(true)} onPointerUp={() => compare(false)} onPointerLeave={() => compare(false)}
        className="press flex h-8 items-center justify-center gap-2 rounded-md text-dim ring-1 ring-line-2 hover:text-fg">
        <Eye className="h-3.5 w-3.5" />Hold to see the original
      </button>
      <div className="grid grid-cols-3 gap-2 pt-1">
        <Btn onClick={resetMesh} title="Put the mesh back in the middle"><ScanFace className="h-3.5 w-3.5" />Mesh</Btn>
        <Btn disabled={!dirty} onClick={resetFace}><RotateCcw className="h-3.5 w-3.5" />Reset</Btn>
        <Btn primary disabled={!dirty} onClick={() => { endFace(); faceSession(); set({ faceSculpt: false }); markDirty(); }}><Check className="h-3.5 w-3.5" />Apply</Btn>
      </div>
    </div>
  );
}
