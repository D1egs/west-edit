/**
 * OpenRouter client. Requests go straight from this device to openrouter.ai with
 * the user's own key; West Edit runs no server in between.
 */

const API = 'https://openrouter.ai/api/v1';
const KEY = 'westedit:ai';

export interface AIConfig { key: string; model: string /* 'auto' or a model id */; web: boolean }
export const loadConfig = (): AIConfig => ({ key: '', model: 'auto', web: false, ...JSON.parse(localStorage.getItem(KEY) || '{}') });
export const saveConfig = (c: AIConfig) => localStorage.setItem(KEY, JSON.stringify(c));

const headers = (key: string) => ({
  Authorization: `Bearer ${key}`,
  'Content-Type': 'application/json',
  'HTTP-Referer': 'https://github.com/D1egs/west-edit',
  'X-Title': 'West Edit',
});

async function fail(r: Response): Promise<never> {
  let msg = `${r.status} ${r.statusText}`;
  try { const j = await r.json(); msg = j?.error?.message ?? msg; } catch { /* keep status */ }
  if (r.status === 401) msg = 'OpenRouter rejected this key.';
  if (r.status === 402) msg = 'Your OpenRouter credits have run out.';
  throw new Error(msg);
}

/** Validates a key and returns remaining credit, if the key has a limit. */
export async function checkKey(key: string): Promise<{ remaining: number | null; free: boolean }> {
  const r = await fetch(`${API}/key`, { headers: headers(key) });
  if (!r.ok) await fail(r);
  const d = (await r.json()).data ?? {};
  return { remaining: d.limit_remaining ?? null, free: !!d.is_free_tier };
}

export interface ModelInfo { id: string; name: string; vision: boolean; created: number; price: number /* $ per 1M input tokens */; ctx: number }

let modelCache: ModelInfo[] | null = null;
/** Models that can call tools (the assistant needs them to edit the canvas). */
export async function listModels(key: string): Promise<ModelInfo[]> {
  if (modelCache) return modelCache;
  const r = await fetch(`${API}/models?supported_parameters=tools`, { headers: headers(key) });
  if (!r.ok) await fail(r);
  const data: any[] = (await r.json()).data ?? [];
  modelCache = data
    .filter((m) => (m.architecture?.output_modalities ?? ['text']).includes('text') && !m.expiration_date)
    .map((m) => ({
      id: m.id, name: cleanName(m.name ?? m.id), created: m.created ?? 0, ctx: m.context_length ?? 0,
      vision: (m.architecture?.input_modalities ?? []).includes('image'),
      price: Number(m.pricing?.prompt ?? 0) * 1e6,
    }));
  return modelCache;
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
  const models = await listModels(cfg.key);
  const m = cfg.model === 'auto' ? pickBest(models) : models.find((x) => x.id === cfg.model) ?? pickBest(models);
  if (!m) throw new Error('No suitable model is available for this key.');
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
  const allTools = cfg.web ? [...tools, { type: 'openrouter:web_search', parameters: { max_results: 4 } }] : tools;
  const r = await fetch(`${API}/chat/completions`, {
    method: 'POST', headers: headers(cfg.key), signal,
    body: JSON.stringify({ model, messages, tools: allTools, stream: true }),
  });
  if (!r.ok || !r.body) await fail(r);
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
export async function generateImage(key: string, prompt: string, signal: AbortSignal): Promise<string> {
  const r0 = await fetch(`${API}/models?output_modalities=image`, { headers: headers(key), signal });
  if (!r0.ok) await fail(r0);
  const ms: any[] = (await r0.json()).data ?? [];
  const pick = ms.filter((m) => /gemini.*image|gpt.*image/i.test(m.id) && !m.id.endsWith(':free')).sort((a, b) => b.created - a.created)[0] ?? ms[0];
  if (!pick) throw new Error('No image model is available.');
  const r = await fetch(`${API}/chat/completions`, {
    method: 'POST', headers: headers(key), signal,
    body: JSON.stringify({ model: pick.id, modalities: ['image', 'text'], messages: [{ role: 'user', content: prompt }] }),
  });
  if (!r.ok) await fail(r);
  const url = (await r.json()).choices?.[0]?.message?.images?.[0]?.image_url?.url;
  if (!url) throw new Error('The image model returned no image.');
  return url;
}
