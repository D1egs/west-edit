import type { ReactNode } from 'react';
import { Check } from 'lucide-react';
import Dialog from './Dialog';
import { Slider, Segmented } from './ui';
import {
  useSettings, updateSettings, resetSettings, THEME_LABELS, ACCENT_LABELS, accentSwatch, type ThemeId, type AccentId,
} from '../settings';
import { useUI } from '../uiState';
import { requestRender } from '../engine/view';

function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-6 py-2.5">
      <div className="min-w-0">
        <div className="text-[13px]">{label}</div>
        {hint && <div className="mt-0.5 text-[12px] text-faint">{hint}</div>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

function Switch({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) {
  return (
    <button role="switch" aria-checked={value} onClick={() => onChange(!value)}
      className={`relative h-5 w-9 rounded-full transition-colors ${value ? 'bg-accent' : 'bg-line-2'}`}>
      <span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${value ? 'left-[18px]' : 'left-0.5'}`} />
    </button>
  );
}

const Heading = ({ children }: { children: ReactNode }) => <div className="mt-4 border-b border-line pb-2 text-[12px] font-medium text-faint first:mt-0">{children}</div>;

export default function SettingsDialog({ onClose }: { onClose: () => void }) {
  const s = useSettings();
  return (
    <Dialog title="Settings" onClose={onClose} width={540}>
      <div className="max-h-[64vh] overflow-y-auto pr-1">
        <Heading>Appearance</Heading>
        <Row label="Theme">
          <div className="flex gap-1.5">
            {(Object.keys(THEME_LABELS) as ThemeId[]).map((t) => (
              <button key={t} onClick={() => updateSettings({ theme: t })}
                className={`h-8 rounded-lg border px-3 text-[12.5px] transition-colors ${s.theme === t ? 'border-accent bg-panel-3 text-fg' : 'border-line-2 text-dim hover:text-fg'}`}>{THEME_LABELS[t]}</button>
            ))}
          </div>
        </Row>
        <Row label="Accent colour" hint="Buttons, switches and highlights">
          <div className="flex gap-1.5">
            {(Object.keys(ACCENT_LABELS) as AccentId[]).map((a) => (
              <button key={a} title={ACCENT_LABELS[a]} onClick={() => updateSettings({ accent: a })}
                className="grid h-7 w-7 place-items-center rounded-full ring-1 ring-line-2" style={{ background: accentSwatch(a) }}>
                {s.accent === a && <Check className="h-3.5 w-3.5" style={{ color: a === 'white' ? '#000' : '#fff' }} />}
              </button>
            ))}
          </div>
        </Row>
        <Row label="Interface scale" hint="Desktop app; in a browser use Ctrl + / −">
          <div className="w-40"><Slider label="" value={Math.round(s.uiScale * 100)} min={85} max={130} step={5} unit="%" onChange={(v) => updateSettings({ uiScale: v / 100 })} /></div>
        </Row>
        <Row label="Canvas backdrop">
          <input type="color" value={s.canvasBg} onChange={(e) => { updateSettings({ canvasBg: e.target.value }); requestRender(true); }}
            className="h-8 w-12 cursor-pointer rounded-md border border-line-2 bg-transparent" />
        </Row>
        <Row label="Reduce motion" hint="Turn off animations">
          <Switch value={s.reduceMotion} onChange={(v) => updateSettings({ reduceMotion: v })} />
        </Row>

        <Heading>Canvas</Heading>
        <Row label="Show rulers by default"><Switch value={s.showRulers} onChange={(v) => { updateSettings({ showRulers: v }); useUI.setState({ showRulers: v }); }} /></Row>
        <Row label="Show grid by default"><Switch value={s.showGrid} onChange={(v) => { updateSettings({ showGrid: v }); useUI.setState({ showGrid: v }); }} /></Row>
        <Row label="Snap to guides and edges"><Switch value={s.snap} onChange={(v) => { updateSettings({ snap: v }); useUI.setState({ snap: v }); }} /></Row>

        <Heading>Pen</Heading>
        <Row label="Pen pressure controls" hint="Graphics tablets and styluses">
          <div className="w-64"><Segmented value={s.penPressure} onChange={(v) => updateSettings({ penPressure: v })}
            options={[{ value: 'size', label: 'Size' }, { value: 'opacity', label: 'Opacity' }, { value: 'both', label: 'Both' }, { value: 'off', label: 'Off' }]} /></div>
        </Row>

        <Heading>Performance</Heading>
        <Row label="Undo steps" hint="More steps use more memory">
          <div className="w-40"><Slider label="" value={s.historySteps} min={5} max={200} step={5} onChange={(v) => updateSettings({ historySteps: v })} /></div>
        </Row>
        <Row label="Autosave delay" hint="Saved this long after your last change">
          <div className="w-40"><Slider label="" value={s.autosaveMs / 1000} min={0.5} max={10} step={0.5} unit=" s" onChange={(v) => updateSettings({ autosaveMs: v * 1000 })} /></div>
        </Row>
      </div>
      <div className="mt-4 flex justify-between border-t border-line pt-4">
        <button onClick={resetSettings} className="h-9 rounded-lg px-3 text-dim hover:bg-panel-3 hover:text-fg">Restore defaults</button>
        <button onClick={onClose} className="h-9 rounded-lg bg-accent px-5 font-semibold text-on-accent hover:bg-accent-2">Done</button>
      </div>
    </Dialog>
  );
}
