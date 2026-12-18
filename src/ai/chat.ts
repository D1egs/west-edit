import { create } from 'zustand';
import { loadConfig, saveConfig, resolveModel, streamChat, canGenerate, type AIConfig, type ChatMessage } from './provider';
import { TOOL_DEFS, runTool, type ImageHit } from './tools';
import { doc } from '../engine/doc';

/** What the panel shows. The API conversation (`api`) is kept alongside. */
export type Part =
  | { kind: 'text'; text: string }
  | { kind: 'tool'; id: string; name: string; args: any; status: 'running' | 'done' | 'error'; result?: string; hits?: ImageHit[]; preview?: string };
export interface Turn { id: string; role: 'user' | 'assistant'; text?: string; images?: string[]; parts?: Part[]; error?: string; model?: string }

interface ChatState {
  cfg: AIConfig;
  turns: Turn[];
  busy: boolean;
  modelName: string;
  setCfg: (p: Partial<AIConfig>) => void;
}

export const useChat = create<ChatState>((set, get) => ({
  cfg: loadConfig(),
  turns: [],
  busy: false,
  modelName: '',
  setCfg: (p) => { const cfg = { ...get().cfg, ...p }; saveConfig(cfg); set({ cfg }); },
}));

const SYSTEM = `You are the assistant inside West Edit, a photo editor. You edit the user's open image with tools.
- Work in pixels; the canvas size comes from get_document. Call it before placing anything.
- To find pictures, use search_images, pick the best match and add_image it. Mention the creator and licence of images you add.
- Use draw_svg for vector graphics (logos, shapes, icons, text effects, frames). Write clean, complete SVG sized to the request.
- After visual changes, call view_canvas once to check the result when it matters.
- Every edit can be undone with Ctrl+Z; say so if the user seems unsure.
- Be brief: one or two sentences after you finish. No filler.`;

let api: ChatMessage[] = [];
let abort: AbortController | null = null;
const uid = () => Math.random().toString(36).slice(2, 10);

function patchLast(fn: (t: Turn) => Turn) {
  const turns = useChat.getState().turns.slice();
  turns[turns.length - 1] = fn(turns[turns.length - 1]);
  useChat.setState({ turns });
}

export function newChat() { stop(); api = []; useChat.setState({ turns: [] }); }
export function stop() { abort?.abort(); abort = null; }

export async function send(text: string, images: string[] = [], withCanvas = false) {
  const st = useChat.getState();
  if (st.busy || (!text.trim() && !images.length)) return;
  const imgs = [...images];
  if (withCanvas && doc.width) {
    const shot = (await runTool('view_canvas', {}, null, new AbortController().signal)).image;
    if (shot) imgs.unshift(shot);
  }
  useChat.setState({ busy: true, turns: [...st.turns, { id: uid(), role: 'user', text, images: imgs }, { id: uid(), role: 'assistant', parts: [] }] });
  if (!api.length) api.push({ role: 'system', content: SYSTEM });
  api.push({ role: 'user', content: imgs.length ? [{ type: 'text', text: text || 'See the image.' }, ...imgs.map((url) => ({ type: 'image_url', image_url: { url } }))] : text });

  abort = new AbortController();
  const signal = abort.signal;
  try {
    const model = await resolveModel(st.cfg);
    if (!model.vision) { // text-only model: describe attached pictures instead of sending them
      const last = api[api.length - 1];
      if (last.role === 'user' && Array.isArray(last.content)) {
        const n = last.content.filter((x: any) => x.type === 'image_url').length;
        last.content = `${last.content.find((x: any) => x.type === 'text')?.text ?? ''}\n\n(${n} picture${n > 1 ? 's' : ''} attached, but this model cannot see images.)`;
      }
    }
    const tools = canGenerate(st.cfg) ? TOOL_DEFS : TOOL_DEFS.filter((t) => t.function.name !== 'generate_image');
    useChat.setState({ modelName: model.name });
    patchLast((t) => ({ ...t, model: model.name }));
    for (let step = 0; step < 12; step++) {
      let started = false;
      const { text: out, calls } = await streamChat(useChat.getState().cfg, model.id, api, tools, {
        onText: (d) => patchLast((t) => {
          const parts = [...(t.parts ?? [])];
          const last = parts[parts.length - 1];
          if (last?.kind === 'text' && started) parts[parts.length - 1] = { kind: 'text', text: last.text + d };
          else { parts.push({ kind: 'text', text: d }); started = true; }
          return { ...t, parts };
        }),
      }, signal);
      api.push({ role: 'assistant', content: out, ...(calls.length ? { tool_calls: calls } : {}) });
      if (!calls.length) break;
      const seen: string[] = [];
      for (const c of calls) {
        let args: any = {};
        try { args = JSON.parse(c.function.arguments || '{}'); } catch { /* model sent bad JSON; tool will complain */ }
        patchLast((t) => ({ ...t, parts: [...(t.parts ?? []), { kind: 'tool', id: c.id, name: c.function.name, args, status: 'running' }] }));
        const setPart = (p: Partial<Extract<Part, { kind: 'tool' }>>) => patchLast((t) => ({
          ...t, parts: (t.parts ?? []).map((x) => (x.kind === 'tool' && x.id === c.id ? { ...x, ...p } : x)),
        }));
        try {
          const r = await runTool(c.function.name, args, st.cfg, signal);
          setPart({ status: 'done', result: r.text, hits: r.hits, preview: r.preview });
          api.push({ role: 'tool', tool_call_id: c.id, content: r.text });
          if (r.image) seen.push(r.image);
        } catch (e: any) {
          if (signal.aborted) throw e;
          setPart({ status: 'error', result: e.message });
          api.push({ role: 'tool', tool_call_id: c.id, content: `Error: ${e.message}` });
        }
      }
      if (seen.length && model.vision) api.push({ role: 'user', content: seen.map((url) => ({ type: 'image_url', image_url: { url } })) });
    }
  } catch (e: any) {
    if (!signal.aborted) patchLast((t) => ({ ...t, error: e.message ?? String(e) }));
  } finally {
    abort = null;
    // drop tool calls that never got an answer (stopped mid-way) so the next request stays valid
    for (let m = api[api.length - 1]; m && (m.role === 'tool' || (m.role === 'assistant' && m.tool_calls?.length)); m = api[api.length - 1]) api.pop();
    useChat.setState({ busy: false });
  }
}
