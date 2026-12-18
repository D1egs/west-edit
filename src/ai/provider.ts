/**
 * Assistant model provider: OpenRouter, or any OpenAI-compatible endpoint
 * (Ollama, LM Studio, OpenAI, Groq, a company gateway…). Requests go straight
 * from this device to the provider; West Edit runs no server in between.
 */

const OPENROUTER = 'https://openrouter.ai/api/v1';
const KEY = 'westedit:ai';

export type Provider = 'openrouter' | 'custom';
export interface AIConfig {
  provider: Provider;
  key: string;          // optional for custom (local servers usually need none)
  baseUrl: string;      // custom only, e.g. http://localhost:11434/v1
  connected: boolean;
  model: string;        // 'auto' or a model id
  web: boolean;         // OpenRouter web search
}
export const loadConfig = (): AIConfig => {
  const c = { provider: 'openrouter', key: '', baseUrl: '', connected: false, model: 'auto', web: false, ...JSON.parse(localStorage.getItem(KEY) || '{}') } as AIConfig;
  if (c.provider === 'openrouter' && c.key) c.connected = true; // configs saved before providers existed
  return c;
};
export const saveConfig = (c: AIConfig) => localStorage.setItem(KEY, JSON.stringify(c));

/** Endpoint presets for the custom provider. */
export const PRESETS = [
  { name: 'Ollama', url: 'http://localhost:11434/v1', key: false },
  { name: 'LM Studio', url: 'http://localhost:1234/v1', key: false },
  { name: 'OpenAI', url: 'https://api.openai.com/v1', key: true },
  { name: 'Groq', url: 'https://api.groq.com/openai/v1', key: true },
];

const isOR = (c: Pick<AIConfig, 'provider'>) => c.provider === 'openrouter';
const base = (c: Pick<AIConfig, 'provider' | 'baseUrl'>) => (isOR(c) ? OPENROUTER : c.baseUrl.trim().replace(/\/+$/, ''));
const headers = (c: Pick<AIConfig, 'provider' | 'key'>): Record<string, string> => ({
  'Content-Type': 'application/json',
  ...(c.key ? { Authorization: `Bearer ${c.key}` } : {}),
  ...(isOR(c) ? { 'HTTP-Referer': 'https://github.com/D1egs/west-edit', 'X-Title': 'West Edit' } : {}),
});
/** Image generation and web search exist only on OpenRouter. */
export const canGenerate = (c: AIConfig) => isOR(c);

async function fail(r: Response, c: Pick<AIConfig, 'provider'>): Promise<never> {
  let msg = `${r.status} ${r.statusText}`;
  try { const j = await r.json(); msg = j?.error?.message ?? (typeof j?.error === 'string' ? j.error : msg); } catch { /* keep status */ }
  const who = isOR(c) ? 'OpenRouter' : 'The server';
  if (r.status === 401 || r.status === 403) msg = `${who} rejected this key.`;
  if (r.status === 402) msg = 'Your credits have run out.';
  throw new Error(msg);
}

/** Checks the connection before saving it. */
export async function checkConnection(c: Pick<AIConfig, 'provider' | 'key' | 'baseUrl'>): Promise<void> {
  if (!isOR(c) && !/^https?:\/\/[^/]+/.test(c.baseUrl.trim())) throw new Error('Enter the server address, starting with http:// or https://');
  let r: Response;
  try { r = await fetch(`${base(c)}${isOR(c) ? '/key' : '/models'}`, { headers: headers(c) }); }
  catch { throw new Error(isOR(c) ? 'Could not reach OpenRouter.' : 'Could not reach that address. Is the server running?'); }
  if (!r.ok) await fail(r, c);
}

export interface ModelInfo { id: string; name: string; vision: boolean; created: number; price: number /* $ per 1M input tokens */; ctx: number }

let modelCache: { at: string; list: ModelInfo[] } | null = null;
// a custom server's model list does not say which models see images; judge by name
const LOOKS_VISION = /vision|-vl|vl-|llava|gpt-4o|gpt-4\.1|gpt-5|o3|o4|claude|gemini|gemma-?3|pixtral|qwen.*vl|llama-?4|minicpm-v|moondream/i;
/** Models that can call tools (the assistant needs them to edit the canvas). */
export async function listModels(c: AIConfig): Promise<ModelInfo[]> {
  const at = `${c.provider}|${base(c)}`;
  if (modelCache?.at === at) return modelCache.list;
  const r = await fetch(`${base(c)}/models${isOR(c) ? '?supported_parameters=tools' : ''}`, { headers: headers(c) });
  if (!r.ok) await fail(r, c);
  const data: any[] = (await r.json()).data ?? [];
  if (!isOR(c)) {
    const list = data.map((m) => ({ id: m.id, name: String(m.id).split('/').pop()!, created: m.created ?? 0, ctx: m.context_length ?? 0, vision: LOOKS_VISION.test(m.id), price: 0 }));
    modelCache = { at, list };
    return list;
  }
  const list: ModelInfo[] = data
    .filter((m) => (m.architecture?.output_modalities ?? ['text']).includes('text') && !m.expiration_date)
    .map((m) => ({
      id: m.id, name: cleanName(m.name ?? m.id), created: m.created ?? 0, ctx: m.context_length ?? 0,
      vision: (m.architecture?.input_modalities ?? []).includes('image'),
      price: Number(m.pricing?.prompt ?? 0) * 1e6,
    }));
  modelCache = { at, list };
  return list;
}

const cleanName = (n: string) => n.replace(/^[^:]+:\s*/, '').replace(/\s*\(.*?\)\s*$/, '');

/**
 * "Auto" picks the strongest current model that can both see images and call
 * tools: newest of the preferred families first, else the newest capable model.
 */
const PREFERRED = [/^anthropic\/claude-sonnet/, /^anthropic\/claude-opus/, /^openai\/gpt-5(?!.*(nano|mini))/, /^google\/gemini-[\d.]+-pro/, /^anthropic\/claude/, /^openai\/gpt/, /^google\/gemini/];
export function pickBest(models: ModelInfo[]): ModelInfo | undefined {
  const ok = models.filter((m) => m.vision && !m.id.endsWith(':free') && !/preview|beta|exp/i.test(m.id));
  for (const re of PREFERRED) {
    const hit = ok.filter((m) => re.test(m.id)).sort((a, b) => b.created - a.created)[0];
    if (hit) return hit;
  }
  return [...ok].sort((a, b) => b.created - a.created)[0] ?? models[0];
}

export async function resolveModel(cfg: AIConfig): Promise<ModelInfo> {
  const models = await listModels(cfg);
  const auto = isOR(cfg) ? pickBest(models) : models.find((x) => x.vision) ?? models[0];
  const m = cfg.model === 'auto' ? auto : models.find((x) => x.id === cfg.model) ?? auto;
  if (!m) throw new Error(isOR(cfg) ? 'No suitable model is available for this key.' : 'The server lists no models. Load or pull a model first.');
  return m;
}

// ---------------------------------------------------------------- chat

export type ChatMessage =
  | { role: 'system' | 'user'; content: string | any[] }
  | { role: 'assistant'; content: string; tool_calls?: ToolCall[] }
  | { role: 'tool'; tool_call_id: string; content: string };
export interface ToolCall { id: string; type: 'function'; function: { name: string; arguments: string } }

export interface StreamHandlers { onText: (t: string) => void; onToolStart?: (index: number, name: string) => void }

/** One streamed completion. Resolves with the text and any tool calls requested. */
export async function streamChat(cfg: AIConfig, model: string, messages: ChatMessage[], tools: any[], h: StreamHandlers, signal: AbortSignal) {
  const allTools = cfg.web && isOR(cfg) ? [...tools, { type: 'openrouter:web_search', parameters: { max_results: 4 } }] : tools;
  const r = await fetch(`${base(cfg)}/chat/completions`, {
    method: 'POST', headers: headers(cfg), signal,
    body: JSON.stringify({ model, messages, tools: allTools, stream: true }),
  });
  if (!r.ok || !r.body) await fail(r, cfg);
  const reader = r.body!.getReader();
  const dec = new TextDecoder();
  let buf = '', text = '';
  const calls: ToolCall[] = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let nl: number;
    while ((nl = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, nl).trim();
      buf = buf.slice(nl + 1);
      if (!line.startsWith('data:')) continue;
      const data = line.slice(5).trim();
      if (data === '[DONE]') return { text, calls };
      let chunk: any;
      try { chunk = JSON.parse(data); } catch { continue; }
      if (chunk.error) throw new Error(chunk.error.message ?? 'The model returned an error.');
      const d = chunk.choices?.[0]?.delta;
      if (!d) continue;
      if (d.content) { text += d.content; h.onText(d.content); }
      for (const tc of d.tool_calls ?? []) {
        const i = tc.index ?? 0;
        if (!calls[i]) { calls[i] = { id: '', type: 'function', function: { name: '', arguments: '' } }; }
        const c = calls[i];
        if (tc.id) c.id = tc.id;
        if (tc.function?.name) { c.function.name += tc.function.name; h.onToolStart?.(i, c.function.name); }
        if (tc.function?.arguments) c.function.arguments += tc.function.arguments;
      }
    }
  }
  return { text, calls: calls.filter(Boolean) };
}

/** Image generation with an image-output model. Returns a data URL. */
export async function generateImage(cfg: AIConfig, prompt: string, signal: AbortSignal): Promise<string> {
  if (!isOR(cfg)) throw new Error('Image generation needs OpenRouter.');
  const r0 = await fetch(`${OPENROUTER}/models?output_modalities=image`, { headers: headers(cfg), signal });
  if (!r0.ok) await fail(r0, cfg);
  const ms: any[] = (await r0.json()).data ?? [];
  const pick = ms.filter((m) => /gemini.*image|gpt.*image/i.test(m.id) && !m.id.endsWith(':free')).sort((a, b) => b.created - a.created)[0] ?? ms[0];
  if (!pick) throw new Error('No image model is available.');
  const r = await fetch(`${OPENROUTER}/chat/completions`, {
    method: 'POST', headers: headers(cfg), signal,
    body: JSON.stringify({ model: pick.id, modalities: ['image', 'text'], messages: [{ role: 'user', content: prompt }] }),
  });
  if (!r.ok) await fail(r, cfg);
  const url = (await r.json()).choices?.[0]?.message?.images?.[0]?.image_url?.url;
  if (!url) throw new Error('The image model returned no image.');
  return url;
}
