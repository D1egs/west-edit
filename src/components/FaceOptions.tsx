import { useEffect } from 'react';
import { RotateCcw, Check } from 'lucide-react';
import { useEditor, type FaceParams } from '../store';
import { faceSession, updateFace, resetFace, endFace } from '../engine/face';
import { markDirty } from '../engine/doc';
import { Slider, Btn } from './ui';

const GROUPS: { title: string; items: { key: keyof FaceParams; label: string }[] }[] = [
  { title: 'Eyes', items: [{ key: 'eyeSize', label: 'Eye size' }, { key: 'eyeDistance', label: 'Eye distance' }, { key: 'eyeHeight', label: 'Eye height' }] },
  { title: 'Nose', items: [{ key: 'noseWidth', label: 'Nose width' }, { key: 'noseLength', label: 'Nose length' }] },
  { title: 'Mouth', items: [{ key: 'mouthWidth', label: 'Mouth width' }, { key: 'smile', label: 'Smile' }, { key: 'lips', label: 'Lip fullness' }] },
  { title: 'Face shape', items: [{ key: 'faceWidth', label: 'Face width' }, { key: 'jawWidth', label: 'Jaw width' }, { key: 'chin', label: 'Chin length' }, { key: 'forehead', label: 'Forehead height' }] },
];

export default function FaceOptions() {
  const face = useEditor((s) => s.face);
  const set = useEditor((s) => s.set);
  useEffect(() => { faceSession(); markDirty(); }, []);
  const upd = (k: keyof FaceParams, v: number) => { set({ face: { ...useEditor.getState().face, [k]: v } }); updateFace(); };
  const dirty = Object.values(face).some((v) => v !== 0);
  return (
    <div className="flex flex-col gap-3 px-3.5 pb-3.5">
      <div className="rounded-md bg-panel-2 px-2.5 py-2 leading-relaxed text-dim">
        Drag the five guide points on the canvas onto the eyes, nose tip, mouth and chin, then use the sliders. Double-click a slider to reset it.
      </div>
      {GROUPS.map((g) => (
        <div key={g.title} className="flex flex-col gap-3">
          <div className="pt-1 text-[12px] font-medium text-faint">{g.title}</div>
          {g.items.map((it) => (
            <Slider key={it.key} label={it.label} value={face[it.key]} min={-100} max={100} onChange={(v) => upd(it.key, v)} />
          ))}
        </div>
      ))}
      <div className="grid grid-cols-2 gap-2 pt-1">
        <Btn disabled={!dirty} onClick={resetFace}><RotateCcw className="h-3.5 w-3.5" />Reset</Btn>
        <Btn primary disabled={!dirty} onClick={() => { endFace(); faceSession(); markDirty(); }}><Check className="h-3.5 w-3.5" />Apply</Btn>
      </div>
    </div>
  );
}
