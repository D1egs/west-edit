import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  ArrowUp, Square, Plus, X, Paperclip, ChevronRight, ChevronDown, Check, CircleAlert, Globe, Image as ImageIcon, KeyRound,
  Search, Copy, ArrowDown, Shapes, Wand2, Type, LogOut, Sparkles, Eye,
} from 'lucide-react';
import { useChat, send, stop, newChat, type Part, type Turn } from '../ai/chat';
import { checkConnection, listModels, pickBest, canGenerate, PRESETS, type ModelInfo, type Provider } from '../ai/provider';
import { Segmented } from './ui';
import { runTool, TOOL_LABEL, type ImageHit } from '../ai/tools';
import { useUI } from '../uiState';
import { useEditor } from '../store';
import { pickFiles } from '../engine/io';

// ---------------------------------------------------------------- small pieces

function Spinner() { return <span className="inline-block h-3 w-3 animate-spin rounded-full border-[1.5px] border-faint border-t-transparent" />; }

/** Minimal, safe markdown: paragraphs, lists, **bold**, `code`, ``` blocks. Rendered as React nodes, never HTML. */
function Md({ text }: { text: string }) {
  const blocks = text.split(/```[a-z]*\n?/);
  return <>{blocks.map((b, i) => i % 2
    ? <pre key={i} className="my-2 overflow-x-auto rounded-lg border border-line bg-bg p-2.5 font-mono text-[12px] leading-relaxed text-dim">{b.replace(/\n$/, '')}</pre>
    : b.split(/\n{2,}/).filter((p) => p.trim()).map((p, j) => {
      const lines = p.split('\n');
      if (lines.every((l) => /^\s*([-*]|\d+\.)\s/.test(l)))
        return <ul key={`${i}-${j}`} className="my-1.5 flex flex-col gap-1 pl-4">{lines.map((l, k) => <li key={k} className="list-disc marker:text-faint">{inline(l.replace(/^\s*([-*]|\d+\.)\s/, ''))}</li>)}</ul>;
      return <p key={`${i}-${j}`} className="my-1.5 first:mt-0 last:mb-0">{lines.map((l, k) => <span key={k}>{k > 0 && <br />}{inline(l)}</span>)}</p>;
    }))}</>;
}
function inline(s: string): ReactNode[] {
  return s.split(/(\*\*[^*]+\*\*|`[^`]+`)/).map((t, i) =>
    t.startsWith('**') ? <strong key={i} className="font-semibold text-fg">{t.slice(2, -2)}</strong>
      : t.startsWith('`') ? <code key={i} className="rounded bg-panel-3 px-1 py-px font-mono text-[12px]">{t.slice(1, -1)}</code>
        : t);
}

// ---------------------------------------------------------------- tool rows

function HitGrid({ hits }: { hits: ImageHit[] }) {
  const [adding, setAdding] = useState<string | null>(null);
  const hasDoc = useEditor((s) => s.hasDoc);
  const add = async (h: ImageHit) => {
    setAdding(h.id);
    try { await runTool('add_image', { id: h.id }, null, new AbortController().signal); } finally { setAdding(null); }
  };
  return (
    <div className="grid grid-cols-3 gap-1.5">
      {hits.map((h, i) => (
        <button key={h.id} disabled={!hasDoc || !!adding} onClick={() => add(h)} title={`${h.title}\n${h.creator} · ${h.license}\nClick to add as a layer`}
          style={{ animationDelay: `${Math.min(i, 8) * 30}ms` }}
          className="ai-in group relative aspect-square overflow-hidden rounded-md bg-panel-3">
          <img src={h.thumb} alt={h.title} loading="lazy" onError={(e) => { (e.currentTarget.parentElement as HTMLElement).style.display = 'none'; }} className="h-full w-full object-cover transition-transform duration-300 ease-out group-hover:scale-105" />
          <span className="absolute inset-0 grid place-items-center bg-black/55 opacity-0 transition-opacity duration-150 group-hover:opacity-100">
            {adding === h.id ? <Spinner /> : <Plus className="h-4 w-4" />}
          </span>
        </button>
      ))}
    </div>
  );
}

function ToolRow({ p }: { p: Extract<Part, { kind: 'tool' }> }) {
  const [open, setOpen] = useState(!!p.hits);
  useEffect(() => { if (p.hits) setOpen(true); }, [p.hits]);
  const label = (TOOL_LABEL[p.name] ?? (() => p.name))(p.args ?? {});
  const hasBody = !!(p.hits?.length || p.preview || p.result);
  return (
    <div className="ai-in -mx-1.5">
      <button onClick={() => hasBody && setOpen(!open)}
        className="flex h-7 w-full items-center gap-2 rounded-md px-1.5 text-left text-[12.5px] text-dim transition-colors hover:bg-panel-2 hover:text-fg">
        <span className="grid w-3.5 place-items-center">
          {p.status === 'running' ? <Spinner /> : p.status === 'error' ? <CircleAlert className="h-3.5 w-3.5 text-red-400" /> : <Check className="h-3.5 w-3.5 text-faint" />}
        </span>
        <span className={`min-w-0 flex-1 truncate ${p.status === 'running' ? 'ai-shimmer' : ''}`}>{label}</span>
        {hasBody && <ChevronRight className={`h-3.5 w-3.5 shrink-0 text-faint transition-transform duration-150 ${open ? 'rotate-90' : ''}`} />}
      </button>
      <div className={`grid transition-[grid-template-rows,opacity] duration-200 ease-out ${open ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'}`}>
        <div className="overflow-hidden">
          <div className="mx-1.5 mb-1 mt-1 flex flex-col gap-2 rounded-lg border border-line bg-bg/60 p-2">
            {p.hits?.length ? <HitGrid hits={p.hits} /> : null}
            {p.preview && !p.hits && <img src={p.preview} alt="" className="max-h-40 w-full rounded-md bg-[repeating-conic-gradient(#1a1a1a_0_25%,#111_0_50%)] bg-[length:12px_12px] object-contain" />}
            {p.result && !p.hits && <div className={`whitespace-pre-wrap text-[12px] leading-relaxed ${p.status === 'error' ? 'text-red-300' : 'text-faint'}`}>{p.result}</div>}
          </div>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- messages

function UserMsg({ t }: { t: Turn }) {
  return (
    <div className="ai-in flex flex-col items-end gap-1.5">
      {!!t.images?.length && <div className="flex flex-wrap justify-end gap-1.5">{t.images.map((u, i) => <img key={i} src={u} alt="" className="h-14 w-14 rounded-md border border-line object-cover" />)}</div>}
      {t.text && <div className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md border border-line-2 bg-panel-3 px-3.5 py-2 leading-[1.55] text-fg select-text">{t.text}</div>}
    </div>
  );
}

function AssistantMsg({ t, live }: { t: Turn; live: boolean }) {
  const parts = t.parts ?? [];
  const text = parts.filter((p) => p.kind === 'text').map((p) => (p as any).text).join('\n\n');
  return (
    <div className="ai-in group flex flex-col gap-1 leading-[1.65] text-[#d4d4d4] select-text">
      <div className="mb-0.5 flex items-center gap-2 text-[11.5px] font-medium text-faint"><Mark name="Auto" size="h-5 w-5" />West Edit</div>
      {parts.map((p, i) => p.kind === 'text' ? <div key={i}><Md text={p.text} /></div> : <ToolRow key={p.id || i} p={p} />)}
      {live && !parts.length && <div className="flex items-center gap-1 py-1" aria-label="Thinking">{[0, 1, 2].map((i) => <span key={i} className="ai-dot h-1.5 w-1.5 rounded-full bg-faint" style={{ animationDelay: `${i * 140}ms` }} />)}</div>}
      {t.error && (
        <div className="flex items-start gap-2 rounded-lg border border-red-500/25 bg-red-500/[0.06] px-2.5 py-2 text-[12.5px] text-red-200">
          <CircleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />{t.error}
        </div>
      )}
      {!live && text && (
        <div className="flex h-6 items-center gap-1 opacity-0 transition-opacity duration-150 group-hover:opacity-100">
          <button title="Copy" onClick={() => navigator.clipboard.writeText(text)} className="grid h-6 w-6 place-items-center rounded text-faint hover:bg-panel-2 hover:text-fg"><Copy className="h-3.5 w-3.5" /></button>
          {t.model && <span className="text-[11px] text-faint">{t.model}</span>}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- key onboarding

function Connect() {
  const { cfg, setCfg } = useChat();
  const [provider, setProvider] = useState<Provider>(cfg.provider);
  const [key, setKey] = useState('');
  const [url, setUrl] = useState(cfg.baseUrl || PRESETS[0].url);
  const [state, setState] = useState<'idle' | 'checking' | string>('idle');
  const or = provider === 'openrouter';
  const ok = or ? !!key.trim() : !!url.trim();
  const go = async () => {
    if (!ok) return;
    setState('checking');
    const c = { provider, key: key.trim(), baseUrl: url.trim() };
    try { await checkConnection(c); setCfg({ ...c, connected: true, model: 'auto', web: or && cfg.web }); }
    catch (e: any) { setState(e.message ?? 'Could not connect'); }
  };
  const field = 'h-9 rounded-lg border border-line-2 bg-bg px-3 font-mono text-[12px] outline-none transition-colors focus:border-faint';
  return (
    <div className="ai-in m-auto flex w-full max-w-[300px] flex-col gap-3 px-4">
      <div className="grid h-9 w-9 place-items-center rounded-lg border border-line-2 text-dim"><KeyRound className="h-4 w-4" /></div>
      <div>
        <h2 className="text-[15px] font-semibold">Connect a model</h2>
        <p className="mt-1 leading-relaxed text-dim">{or
          ? 'Use your own OpenRouter key. You pay OpenRouter directly for what you use.'
          : 'Any OpenAI-compatible server: a local model in Ollama or LM Studio, OpenAI, Groq or your own gateway.'}</p>
      </div>
      <Segmented value={provider} onChange={(v) => { setProvider(v); setState('idle'); }}
        options={[{ value: 'openrouter', label: 'OpenRouter' }, { value: 'custom', label: 'Custom endpoint' }]} />
      {!or && <>
        <div className="flex flex-wrap gap-1.5">
          {PRESETS.map((p) => (
            <button key={p.name} onClick={() => { setUrl(p.url); setState('idle'); }}
              className={`press rounded-full px-2.5 py-1 text-[12px] ring-1 ${url === p.url ? 'text-fg ring-faint' : 'text-dim ring-line-2 hover:text-fg'}`}>{p.name}</button>
          ))}
        </div>
        <input value={url} onChange={(e) => { setUrl(e.target.value); setState('idle'); }} placeholder="http://localhost:11434/v1" spellCheck={false} className={field} />
      </>}
      <input autoFocus={or} type="password" value={key} onChange={(e) => { setKey(e.target.value); setState('idle'); }} onKeyDown={(e) => e.key === 'Enter' && go()}
        placeholder={or ? 'sk-or-v1-…' : 'API key (if the server needs one)'} spellCheck={false} className={field} />
      {state !== 'idle' && state !== 'checking' && <div className="text-[12px] text-red-300">{state}</div>}
      <button onClick={go} disabled={!ok || state === 'checking'}
        className="flex h-9 items-center justify-center gap-2 rounded-lg bg-accent font-semibold text-on-accent transition-[background-color,transform] duration-100 hover:bg-accent-2 active:scale-[0.98] disabled:opacity-40">
        {state === 'checking' ? <><Spinner />Checking…</> : 'Connect'}
      </button>
      <p className="text-[12px] leading-relaxed text-faint">{or
        ? <>Create a key at <span className="select-text text-dim">openrouter.ai/keys</span>. It is stored only on this computer and sent only to OpenRouter.</>
        : 'The key is stored only on this computer and sent only to this address. Pick a model that supports tool calling; one that can see images works best.'}</p>
    </div>
  );
}

// ---------------------------------------------------------------- model picker

const VENDORS: [string, RegExp][] = [
  ['Anthropic', /anthropic|claude/i], ['OpenAI', /openai|gpt|\bo[134]\b|o[134]-/i], ['Google', /google|gemini|gemma/i],
  ['Meta', /meta|llama/i], ['Mistral', /mistral|pixtral|codestral/i], ['xAI', /x-ai|grok/i], ['DeepSeek', /deepseek/i],
  ['Qwen', /qwen/i], ['Moonshot', /moonshot|kimi/i],
];
const vendorOf = (m: ModelInfo) => VENDORS.find(([, re]) => re.test(m.id))?.[0] ?? 'Other';
const shortName = (m: ModelInfo) => m.name.split(': ').pop()!.replace(/\s*\(.*\)$/, '');

function Mark({ name, size = 'h-6 w-6 text-[10px]' }: { name: string; size?: string }) {
  return <span className={`grid shrink-0 place-items-center rounded-md bg-panel-3 font-semibold text-dim ring-1 ring-line-2 ${size}`}>{name === 'Auto' ? <Sparkles className="h-3 w-3" /> : name.slice(0, 2)}</span>;
}

function ModelPicker() {
  const { cfg, setCfg, modelName } = useChat();
  const [open, setOpen] = useState(false);
  const [models, setModels] = useState<ModelInfo[] | null>(null);
  const [q, setQ] = useState('');
  const [vendor, setVendor] = useState<string | null>(null);
  useEffect(() => { if (open && !models) listModels(cfg).then(setModels).catch(() => setModels([])); }, [open, models, cfg]);
  useEffect(() => { if (!open) { setQ(''); setVendor(null); } }, [open]);
  const or = cfg.provider === 'openrouter';
  const best = useMemo(() => (models ? (or ? pickBest(models) : models.find((m) => m.vision) ?? models[0]) : undefined), [models, or]);
  // two more honest picks next to Auto: the cheapest recent model that can see, and the newest free one
  const picks = useMemo(() => {
    if (!models || !or) return [];
    const year = Date.now() / 1000 - 365 * 86400;
    const seeing = models.filter((m) => m.vision && m.created > year && !/preview|beta|exp/i.test(m.id));
    const budget = seeing.filter((m) => m.price > 0 && m.id !== best?.id).sort((a, b) => a.price - b.price)[0];
    const free = seeing.filter((m) => m.price === 0).sort((a, b) => b.created - a.created)[0];
    return [budget && { m: budget, tag: 'Cheapest' }, free && { m: free, tag: 'Free' }].filter(Boolean) as { m: ModelInfo; tag: string }[];
  }, [models, or, best]);
  const vendors = useMemo(() => {
    const n = new Map<string, number>();
    for (const m of models ?? []) n.set(vendorOf(m), (n.get(vendorOf(m)) ?? 0) + 1);
    return [...n.entries()].sort((a, b) => (a[0] === 'Other' ? 1 : b[0] === 'Other' ? -1 : b[1] - a[1])).map(([v]) => v);
  }, [models]);
  const shown = useMemo(() => (models ?? [])
    .filter((m) => (!vendor || vendorOf(m) === vendor) && (m.name + m.id).toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => b.created - a.created).slice(0, 50), [models, q, vendor]);
  const picked = models?.find((m) => m.id === cfg.model);
  const current = cfg.model === 'auto' ? (modelName ? `Auto · ${modelName.split(': ').pop()}` : 'Auto') : (picked ? shortName(picked) : cfg.model.split('/').pop());
  const choose = (id: string) => { setCfg({ model: id }); setOpen(false); };
  const meta = (m: ModelInfo) => [m.ctx && `${Math.round(m.ctx / 1000)}k context`, or && (m.price ? `$${m.price.toFixed(2)} / M` : 'Free')].filter(Boolean).join(' · ');
  return (
    <div className="relative min-w-0">
      <button onClick={() => setOpen(!open)} title="Choose model"
        className={`flex h-7 max-w-[180px] items-center gap-1.5 rounded-full px-2.5 text-[12px] ring-1 transition-colors ${open ? 'bg-panel-3 text-fg ring-line-2' : 'text-dim ring-transparent hover:bg-panel-3 hover:text-fg'}`}>
        <span className="truncate">{current}</span><ChevronDown className={`h-3 w-3 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && <>
        <div className="fixed inset-0 z-20" onClick={() => setOpen(false)} />
        <div className="animate-pop absolute bottom-9 right-0 z-30 flex max-h-[440px] w-[320px] origin-bottom-right flex-col overflow-hidden rounded-xl border border-line-2 bg-panel-2 shadow-2xl shadow-black/60">
          <div className="p-1.5">
            <ModelRow active={cfg.model === 'auto'} onClick={() => choose('auto')} mark="Auto" title="Auto" tag="Recommended"
              sub={best ? `Uses ${shortName(best)}, the strongest model that sees images and uses tools` : 'Picks the strongest model that sees images and uses tools'} />
            {picks.map(({ m, tag }) => <ModelRow key={tag} active={cfg.model === m.id} onClick={() => choose(m.id)} mark={vendorOf(m)} title={shortName(m)} tag={tag} sub={`${vendorOf(m)} · ${meta(m)}`} />)}
          </div>
          <div className="border-t border-line">
            <div className="flex items-center gap-2 px-3">
              <Search className="h-3.5 w-3.5 text-faint" />
              <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={models ? `Search ${models.length} models` : 'Search models'} className="h-9 flex-1 bg-transparent text-[12.5px] outline-none placeholder:text-faint" />
            </div>
            {vendors.length > 1 && (
              <div className="flex gap-1 overflow-x-auto px-2.5 pb-2 [scrollbar-width:none]">
                {[null, ...vendors].map((v) => (
                  <button key={v ?? 'all'} onClick={() => setVendor(v)}
                    className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11.5px] ring-1 transition-colors ${vendor === v ? 'bg-fg text-bg ring-fg' : 'text-dim ring-line-2 hover:text-fg'}`}>{v ?? 'All'}</button>
                ))}
              </div>
            )}
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto border-t border-line p-1.5">
            {!models && <div className="flex items-center gap-2 px-2.5 py-2 text-faint"><Spinner />Loading models…</div>}
            {models && !shown.length && <div className="px-2.5 py-2 text-[12px] text-faint">No model matches.</div>}
            {shown.map((m) => <ModelRow key={m.id} active={cfg.model === m.id} onClick={() => choose(m.id)} mark={vendorOf(m)} title={shortName(m)} vision={m.vision} sub={meta(m) || m.id} />)}
          </div>
        </div>
      </>}
    </div>
  );
}
function ModelRow({ title, sub, active, onClick, mark, tag, vision }: { title: string; sub: string; active: boolean; onClick: () => void; mark: string; tag?: string; vision?: boolean }) {
  return (
    <button onClick={onClick} className={`flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition-colors ${active ? 'bg-panel-3' : 'hover:bg-panel-3'}`}>
      <Mark name={mark} />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5">
          <span className="truncate text-[12.5px] text-fg">{title}</span>
          {vision && <Eye className="h-3 w-3 shrink-0 text-faint" aria-label="Sees images" />}
          {tag && <span className="shrink-0 rounded px-1 text-[10px] font-medium uppercase tracking-wide text-faint ring-1 ring-line-2">{tag}</span>}
        </span>
        <span className="block truncate text-[11px] text-faint">{sub}</span>
      </span>
      {active && <Check className="h-3.5 w-3.5 shrink-0 text-fg" />}
    </button>
  );
}

// ---------------------------------------------------------------- composer

const readAsDataURL = (f: Blob) => new Promise<string>((res) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.readAsDataURL(f); });

function Composer() {
  const { busy, cfg, setCfg } = useChat();
  const hasDoc = useEditor((s) => s.hasDoc);
  const [text, setText] = useState('');
  const [imgs, setImgs] = useState<string[]>([]);
  const [canvas, setCanvas] = useState(true);
  const ta = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => { const el = ta.current; if (el) { el.style.height = '0px'; el.style.height = `${Math.min(180, el.scrollHeight)}px`; } }, [text]);
  useEffect(() => { const f = () => ta.current?.focus(); window.addEventListener('westedit:ai-focus', f); return () => window.removeEventListener('westedit:ai-focus', f); }, []);
  const addFiles = async (files: File[]) => {
    const urls = await Promise.all(files.filter((f) => f.type.startsWith('image/')).slice(0, 4).map(readAsDataURL));
    setImgs((v) => [...v, ...urls].slice(0, 4));
  };
  const go = () => {
    if (busy || (!text.trim() && !imgs.length)) return;
    send(text.trim(), imgs, canvas && hasDoc);
    setText(''); setImgs([]);
  };
  const ready = !!(text.trim() || imgs.length);
  return (
    <div className="p-3 pt-1.5">
      <div onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); e.stopPropagation(); addFiles([...e.dataTransfer.files]); }}
        className="rounded-2xl border border-line-2 bg-panel-2 shadow-[0_8px_30px_-12px_rgba(0,0,0,.8)] transition-colors focus-within:border-[#3a3a3a]">
        {!!imgs.length && (
          <div className="flex gap-1.5 px-2.5 pt-2.5">
            {imgs.map((u, i) => (
              <div key={i} className="ai-pop group relative h-12 w-12">
                <img src={u} alt="" className="h-full w-full rounded-md border border-line object-cover" />
                <button onClick={() => setImgs(imgs.filter((_, j) => j !== i))} className="absolute -right-1.5 -top-1.5 hidden h-4 w-4 place-items-center rounded-full bg-fg text-bg group-hover:grid"><X className="h-2.5 w-2.5" /></button>
              </div>
            ))}
          </div>
        )}
        <textarea ref={ta} value={text} rows={1} onChange={(e) => setText(e.target.value)}
          onPaste={(e) => { const f = [...e.clipboardData.files]; if (f.length) { e.preventDefault(); addFiles(f); } }}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); go(); } if (e.key === 'Escape' && busy) stop(); }}
          placeholder={hasDoc ? 'Ask for an edit, a photo, a drawing…' : 'Open an image to start editing'}
          className="block max-h-[180px] w-full resize-none bg-transparent px-3.5 pb-1.5 pt-3 leading-[1.5] outline-none placeholder:text-faint" />
        <div className="flex items-center gap-0.5 px-1.5 pb-1.5">
          <button title="Attach images" onClick={async () => addFiles(await pickFiles('image/*'))} className="grid h-7 w-7 place-items-center rounded-md text-faint hover:bg-panel-3 hover:text-fg"><Paperclip className="h-3.5 w-3.5" /></button>
          <Chip on={canvas && hasDoc} disabled={!hasDoc} onClick={() => setCanvas(!canvas)} title="Send a picture of the canvas with your message"><ImageIcon className="h-3 w-3" />Canvas</Chip>
          {canGenerate(cfg) && <Chip on={cfg.web} onClick={() => setCfg({ web: !cfg.web })} title="Let the model search the web (uses extra credits)"><Globe className="h-3 w-3" />Web</Chip>}
          <div className="flex-1" />
          <ModelPicker />
          {busy
            ? <button title="Stop (Esc)" onClick={stop} className="ai-pop grid h-7 w-7 place-items-center rounded-full bg-fg text-bg"><Square className="h-2.5 w-2.5 fill-current" /></button>
            : <button title="Send (Enter)" onClick={go} disabled={!ready}
              className={`grid h-7 w-7 place-items-center rounded-full transition-[background-color,color,transform] duration-150 active:scale-90 ${ready ? 'bg-fg text-bg' : 'bg-panel-3 text-faint'}`}>
              <ArrowUp className="h-4 w-4" /></button>}
        </div>
      </div>
    </div>
  );
}
function Chip({ on, disabled, onClick, title, children }: { on: boolean; disabled?: boolean; onClick: () => void; title: string; children: ReactNode }) {
  return (
    <button title={title} disabled={disabled} onClick={onClick}
      className={`flex h-7 items-center gap-1 rounded-full px-2.5 text-[12px] ring-1 transition-colors disabled:opacity-40 ${on ? 'bg-panel-3 text-fg ring-line-2' : 'text-faint ring-transparent hover:text-dim'}`}>
      {children}
    </button>
  );
}

// ---------------------------------------------------------------- panel

const SUGGESTIONS = [
  { icon: Search, text: 'Find a mountain sunset photo and add it as a layer' },
  { icon: Shapes, text: 'Draw a minimal round logo with my initials as SVG' },
  { icon: Wand2, text: 'Give this a warm, faded film look' },
  { icon: Type, text: 'Add a bold title at the top' },
];

export default function AIPanel() {
  const { cfg, turns, busy, setCfg } = useChat();
  const [width, setWidth] = useState(380);
  const list = useRef<HTMLDivElement>(null);
  const [pinned, setPinned] = useState(true);
  useEffect(() => { const el = list.current; if (el && pinned) el.scrollTop = el.scrollHeight; }, [turns, pinned]);
  const resize = (e: React.PointerEvent) => {
    const x0 = e.clientX, w0 = width;
    const mv = (ev: PointerEvent) => setWidth(Math.min(620, Math.max(300, w0 - (ev.clientX - x0))));
    const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
  };
  const close = () => useUI.setState({ panels: { ...useUI.getState().panels, ai: false } });
  return (
    <aside className="ai-panel relative flex shrink-0 flex-col border-l border-line bg-panel" style={{ width }}>
      <div onPointerDown={resize} className="absolute -left-1 top-0 z-10 h-full w-2 cursor-col-resize" />
      <header className="flex h-10 shrink-0 items-center gap-1 border-b border-line pl-3.5 pr-1.5">
        <span className="flex min-w-0 flex-1 items-center gap-2">
          <span className="truncate font-medium">{turns.length ? (turns[0].text || 'Image').slice(0, 40) : 'Assistant'}</span>
          {cfg.connected && <span title={cfg.provider === 'openrouter' ? 'Connected to OpenRouter' : `Connected to ${cfg.baseUrl}`} className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400/80" />}
        </span>
        {cfg.connected && <button title="New chat" onClick={newChat} className="grid h-7 w-7 place-items-center rounded-md text-faint hover:bg-panel-2 hover:text-fg"><Plus className="h-4 w-4" /></button>}
        {cfg.connected && <button title="Disconnect" onClick={() => { newChat(); setCfg({ key: '', connected: false }); }} className="grid h-7 w-7 place-items-center rounded-md text-faint hover:bg-panel-2 hover:text-fg"><LogOut className="h-3.5 w-3.5" /></button>}
        <button title="Close (Ctrl+K)" onClick={close} className="grid h-7 w-7 place-items-center rounded-md text-faint hover:bg-panel-2 hover:text-fg"><X className="h-4 w-4" /></button>
      </header>
      {!cfg.connected ? <Connect /> : <>
        <div ref={list} onScroll={(e) => { const el = e.currentTarget; setPinned(el.scrollHeight - el.scrollTop - el.clientHeight < 40); }}
          className="relative min-h-0 flex-1 overflow-y-auto px-4 py-4">
          {!turns.length ? (
            <div className="flex h-full flex-col justify-center gap-5 pb-4">
              <div className="ai-in flex flex-col items-center gap-3 text-center">
                <span className="grid h-11 w-11 place-items-center rounded-2xl bg-panel-2 ring-1 ring-line-2"><Sparkles className="h-5 w-5 text-fg" /></span>
                <div>
                  <h2 className="text-[17px] font-semibold tracking-tight">What are we making?</h2>
                  <p className="mt-1 text-[12.5px] text-faint">It can see your canvas, find photos, draw and edit layers. Every change can be undone.</p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {SUGGESTIONS.map(({ icon: I, text }, i) => (
                  <button key={text} onClick={() => send(text, [], useEditor.getState().hasDoc)} style={{ animationDelay: `${60 + i * 40}ms` }}
                    className="ai-in press flex flex-col gap-2 rounded-xl border border-line bg-panel-2/60 p-3 text-left text-[12px] leading-snug text-dim transition-colors hover:border-line-2 hover:bg-panel-2 hover:text-fg">
                    <I className="h-4 w-4 text-faint" />{text}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-5">
              {turns.map((t, i) => t.role === 'user' ? <UserMsg key={t.id} t={t} /> : <AssistantMsg key={t.id} t={t} live={busy && i === turns.length - 1} />)}
            </div>
          )}
        </div>
        {!pinned && (
          <button onClick={() => setPinned(true)} title="Jump to latest"
            className="ai-pop absolute bottom-[118px] left-1/2 grid h-7 w-7 -translate-x-1/2 place-items-center rounded-full border border-line-2 bg-panel-2 text-dim shadow-lg hover:text-fg">
            <ArrowDown className="h-3.5 w-3.5" />
          </button>
        )}
        <Composer />
      </>}
    </aside>
  );
}
