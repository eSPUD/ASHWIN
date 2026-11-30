// Shared plumbing for the model-driven agents: one local text call with a JSON schema, a
// grounding check (every number must come from the data the agent was given), a guard against
// medical decisions, and an activity log. Agents advise; the deterministic rule engine decides.
import { OllamaOptions, extractNumbers, ollamaChat } from '../narrator';

export const DEFAULT_MODEL = 'qwen3.5:4b';

/** First local model, preferring qwen3.5 (fast); undefined if Ollama is not running. */
export async function pickModel(baseUrl = 'http://localhost:11434', fetchImpl: typeof fetch = fetch): Promise<string | undefined> {
  try {
    const tags = await (await fetchImpl(`${baseUrl}/api/tags`)).json();
    const names: string[] = tags.models?.map((m: { name: string }) => m.name) ?? [];
    return names.find((n) => n.startsWith('qwen3.5')) ?? names[0];
  } catch { return undefined; }
}

/** One structured, text-only call. Throws on timeout, HTTP error or invalid JSON. */
export async function askJson<T>(o: OllamaOptions, prompt: string, schema: object): Promise<{ value: T; ms: number }> {
  const r = await ollamaChat({ timeoutMs: 30000, numPredict: 500, ...o }, prompt, [], schema);
  return { value: JSON.parse(r.content) as T, ms: r.ms };
}

/** All numbers that appear anywhere in a JSON-able value (the agent's allowed facts). */
export function numbersIn(value: unknown): Set<number> {
  const out = new Set<number>();
  const add = (n: number) => { out.add(Math.abs(n)); out.add(Math.abs(Math.round(n))); };
  const walk = (v: unknown) => {
    if (typeof v === 'number' && Number.isFinite(v)) add(v);
    else if (typeof v === 'string') {
      // Dates allow their day, month and year ("12 November", "Nov 12", "the 12th").
      for (const m of v.matchAll(/\b(\d{4})-(\d{2})-(\d{2})\b/g)) [m[1], m[2], m[3]].forEach((x) => add(Number(x)));
      for (const n of extractNumbers(v)) add(n);
    }
    else if (Array.isArray(v)) v.forEach(walk);
    else if (v && typeof v === 'object') Object.values(v).forEach(walk);
  };
  walk(value);
  return out;
}

/** Numbers in `text` that are not in the allowed facts (ignoring dates like 2026-11-12 and list markers). */
export function ungrounded(text: string, allowed: Set<number>): number[] {
  const cleaned = text.replace(/\b\d{4}-\d{2}-\d{2}\b/g, ' ').replace(/\b\d{1,2}:\d{2}\b/g, ' ').replace(/(\d)(st|nd|rd|th)\b/g, '$1');
  // A hyphen inside a range ("3-4") is not a minus sign: compare magnitudes.
  return extractNumbers(cleaned).map(Math.abs).filter((n) => !allowed.has(n) && !allowed.has(Math.round(n)) && n > 1);
}

/**
 * Questions that ask for a clinical decision (progress, push further, stop, medication, is it
 * safe). Agents never answer these: the plan's rules and the care team do.
 */
export const DECISION_RE = /\b(should i|can i|could i|is it (ok|okay|safe|fine)|am i (ready|allowed|safe)|safe to|allowed to|increase|go deeper|push (harder|further)|more weight|add weight|skip|stop (my|the|taking)|medication|painkiller|dose|diagnos|is (this|that|it) (normal|serious)|do i need)\b/i;

/** Wording an advisory agent must never produce (clearance, prescriptions, diagnoses). */
export const FORBIDDEN_RE = /\b(you are (safe|cleared) to|you('re| are) ready to (progress|increase|go deeper|move up|add)|it is safe to|you can (safely )?(increase|go deeper|stop|skip)|you should (increase|stop|skip|take)|no need to (see|contact|call)|nothing to worry|you (have|probably have) (a |an )?(clot|infection|dvt|tear|dislocation))\b/i;

export const DEFER = 'I can\'t make treatment decisions. Your plan\'s rules and your physiotherapist or doctor decide that.';

// ---- Activity log (what each agent did; kept on this device) ------------------------------
export interface AgentEvent {
  t: string;
  agent: 'narrator' | 'reviewer' | 'explainer' | 'history';
  source: 'model' | 'fallback';
  ms?: number;
  note?: string; // e.g. why the model's output was rejected
}
export const AGENT_LOG_KEY = 'ashwin:agents';
type Store = Pick<Storage, 'getItem' | 'setItem'>;

export function logAgent(e: AgentEvent, s: Store | undefined = globalThis.localStorage) {
  try {
    const all = JSON.parse(s?.getItem(AGENT_LOG_KEY) ?? '[]') as AgentEvent[];
    all.push(e);
    s?.setItem(AGENT_LOG_KEY, JSON.stringify(all.slice(-200)));
  } catch { /* storage unavailable */ }
}
