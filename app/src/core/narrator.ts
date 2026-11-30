// Local VLM narrator (Ollama). The VLM explains a verdict it did not make, may add visual
// flags the rules cannot express, and is validated: verdict echo must match, and every
// number it writes must exist in the evidence table — otherwise a template is used.
import { EXERCISES, ExerciseId } from './exercises';
import { MEASURES, MeasureId } from './kinematics';
import { CompiledProtocol } from './protocol';
import { Decision } from './policy';
import { Evaluation, EvidenceRow, Verdict } from './rules';

export const VISUAL_FLAGS = [
  'loss_of_balance',
  'trunk_compensation',
  'hip_hike',
  'unstable_chair',
  'obstruction',
  'person_not_fully_visible',
  'none',
] as const;
export type VisualFlag = (typeof VISUAL_FLAGS)[number];
export const VERDICTS: Verdict[] = ['unsafe', 'uncertain', 'needs_work', 'on_track'];

export interface OllamaOptions {
  baseUrl?: string;
  model: string;
  timeoutMs?: number;
  numPredict?: number;
  fetchImpl?: typeof fetch;
}

export interface ChatResult { content: string; ms: number; evalCount?: number }

/** Minimal Ollama /api/chat client: images as raw base64, JSON-schema `format`, think:false. */
export async function ollamaChat(
  o: OllamaOptions,
  prompt: string,
  images: string[],
  schema: object,
): Promise<ChatResult> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), o.timeoutMs ?? 15000);
  const t0 = performance.now();
  try {
    // No system message: gemma4 + system message + schema was observed to emit runaway whitespace.
    const res = await (o.fetchImpl ?? fetch)(`${o.baseUrl ?? 'http://localhost:11434'}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: ctrl.signal,
      body: JSON.stringify({
        model: o.model,
        messages: [{ role: 'user', content: prompt, images: images.map(stripDataUrl) }],
        format: schema,
        stream: false,
        think: false,
        keep_alive: '30m',
        options: { temperature: 0, num_predict: o.numPredict ?? 250, num_ctx: 8192 },
      }),
    });
    if (!res.ok) throw new Error(`Ollama HTTP ${res.status}: ${await res.text()}`);
    const j = await res.json();
    return { content: j.message?.content ?? '', ms: performance.now() - t0, evalCount: j.eval_count };
  } finally {
    clearTimeout(timer);
  }
}

export const stripDataUrl = (s: string) => s.replace(/^data:image\/\w+;base64,/, '');

/** List local models that report the vision capability. */
export async function listVisionModels(baseUrl = 'http://localhost:11434'): Promise<string[]> {
  const tags = await (await fetch(`${baseUrl}/api/tags`)).json();
  const names: string[] = tags.models?.map((m: { name: string }) => m.name) ?? [];
  const out: string[] = [];
  for (const name of names) {
    try {
      const show = await (await fetch(`${baseUrl}/api/show`, { method: 'POST', body: JSON.stringify({ model: name }) })).json();
      if (show.capabilities?.includes('vision')) out.push(name);
    } catch { /* ignore */ }
  }
  return out;
}

/** Load the model into memory so the first real call is warm (~2 s instead of ~13 s). */
export async function warmUp(o: OllamaOptions) {
  return ollamaChat({ ...o, numPredict: 4, timeoutMs: 60000 }, 'Reply with {"ok":true}.', [], {
    type: 'object', properties: { ok: { type: 'boolean' } }, required: ['ok'],
  });
}

/** Unload a model (keep_alive: 0) — never keep two VLMs resident on 16 GB. */
export async function unload(model: string, baseUrl = 'http://localhost:11434') {
  await fetch(`${baseUrl}/api/generate`, { method: 'POST', body: JSON.stringify({ model, keep_alive: 0 }) });
}

// ---- Narration --------------------------------------------------------------

export const NARRATION_SCHEMA = {
  type: 'object',
  properties: {
    verdict_echo: { type: 'string', enum: VERDICTS },
    feedback: { type: 'string' },
    visual_flags: { type: 'array', items: { type: 'string', enum: VISUAL_FLAGS } },
    escalate: { type: 'boolean' },
  },
  required: ['verdict_echo', 'feedback', 'visual_flags', 'escalate'],
} as const;

export interface Narration {
  feedback: string;
  visual_flags: VisualFlag[];
  escalate: boolean;
  source: 'vlm' | 'template';
  rejected_reason?: string;
  numbers_found: number[];
  latency_ms?: number;
  raw?: string;
}

const lbl = (m?: string) => (m ? MEASURES[m as MeasureId]?.label ?? m : '');
const ri = (x?: number) => (x === undefined ? undefined : Math.round(x));

/** Compact, integer-rounded evidence for the prompt (margins precomputed: never ask the VLM to subtract). */
export function evidenceForPrompt(ev: Evaluation) {
  return ev.rows.map((r) => ({
    rule: r.rule_id,
    what: r.measure ? `${lbl(r.measure)} (${r.side})` : r.type === 'count_target' ? 'repetitions' : r.text,
    status: r.status,
    ...(r.measured_deg !== undefined && { measured_deg: ri(r.measured_deg) }),
    ...(r.limit_deg !== undefined && { [r.type === 'rom_target' ? 'target_deg' : 'limit_deg']: ri(r.limit_deg) }),
    ...(r.margin_deg !== undefined && { degrees_on_safe_side: ri(r.margin_deg) }),
    ...(r.delta_deg !== undefined && { plus_minus_deg: ri(r.delta_deg) }),
    ...(r.count !== undefined && { reps_done: r.count, reps_target: r.min_reps }),
  }));
}

function phaseTone(p: CompiledProtocol) {
  const w = p.card.post_op_week;
  return w <= 2 ? 'early recovery: be gentle and reassuring' : w <= 6 ? 'protected phase: precautions matter most' : 'strengthening phase: encourage progress';
}

export function buildNarrationPrompt(p: CompiledProtocol, ev: Evaluation, d: Decision): string {
  return [
    'You are the voice of a cautious home-rehabilitation coach. The set has ALREADY been measured and judged by a deterministic rule engine; you do not judge it again.',
    'Tasks:',
    '1. verdict_echo: copy the VERDICT below exactly.',
    '2. feedback: at most 2 short sentences, second person, plain words, consistent with the verdict and the coaching instruction. Use ONLY numbers that appear in EVIDENCE; never calculate new numbers. Never say a precaution was respected unless its status is "pass". Do not give medical advice beyond the instruction.',
    '3. visual_flags: look at the images (frames from the set; one has a skeleton overlay). List a flag only if it is clearly visible; if nothing is clearly visible, return ["none"]. Do not infer flags from the text.',
    '4. escalate: true if the verdict is "unsafe" or "uncertain", or a visual flag is a safety concern.',
    '',
    `VERDICT: ${ev.overall}`,
    `COACHING INSTRUCTION (already spoken): ${d.instruction}`,
    `EXERCISE: ${EXERCISES[p.exercise].label}; post-op week ${p.card.post_op_week} (${phaseTone(p)})`,
    `EVIDENCE: ${JSON.stringify(evidenceForPrompt(ev))}`,
  ].join('\n');
}

const WORD_NUM: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};

/** Extract numbers written as digits or English words ("ninety-five"). */
export function extractNumbers(text: string): number[] {
  const out: number[] = [];
  for (const m of text.matchAll(/-?\d+(?:\.\d+)?/g)) out.push(Number(m[0]));
  // Word numbers count only when they quantify something checkable ("ninety degrees", "ten reps"),
  // so ordinary phrases like "one more set" are not treated as claims.
  const unit = String.raw`\s*(?:degrees?|°|reps?|repetitions?|weeks?)`;
  const re = new RegExp(String.raw`\b(?:(twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)(?:[-\s](one|two|three|four|five|six|seven|eight|nine))?|(zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen))(?=${unit})`, 'g');
  for (const m of text.toLowerCase().matchAll(re)) {
    if (m[1]) out.push(WORD_NUM[m[1]] + (m[2] ? WORD_NUM[m[2]] : 0));
    else if (m[3]) out.push(WORD_NUM[m[3]]);
  }
  return out;
}

export function allowedNumbers(p: CompiledProtocol, ev: Evaluation): Set<number> {
  const s = new Set<number>([p.card.post_op_week, ev.reps]);
  const addR = (x?: number) => { if (x !== undefined && Number.isFinite(x)) { s.add(Math.round(x)); s.add(Math.abs(Math.round(x))); } };
  for (const r of ev.rows) { addR(r.measured_deg); addR(r.limit_deg); addR(r.margin_deg); addR(r.delta_deg); addR(r.count); addR(r.min_reps); }
  return s;
}

/** Numbers in `text` not present in the evidence (numeric hallucinations). */
export function hallucinatedNumbers(text: string, allowed: Set<number>, tol = 0.5): number[] {
  return extractNumbers(text).filter((n) => ![...allowed].some((a) => Math.abs(a - n) <= tol));
}

export function templateFeedback(ev: Evaluation, d: Decision): string {
  const praise: Record<Verdict, string> = {
    on_track: 'Nice work, that set is on track.',
    needs_work: 'Good effort; there is something to work on next set.',
    uncertain: '',
    unsafe: '',
  };
  const progress = ev.rows.find((r: EvidenceRow) => (r.severity === 'progress' || r.severity === 'form') && r.status === 'fail');
  const extra = progress && progress.measure && progress.measured_deg !== undefined
    ? ` Your ${lbl(progress.measure)} reached ${Math.round(progress.measured_deg)} degrees; the ${progress.type === 'form_limit' ? 'limit' : 'target'} is ${Math.round(progress.limit_deg!)}.`
    : progress?.type === 'count_target' ? ` You did ${progress.count} of ${progress.min_reps} repetitions.` : '';
  return d.action === 'clear' ? `${praise[ev.overall]}${extra}`.trim() : d.instruction;
}

export function validateNarration(raw: string, p: CompiledProtocol, ev: Evaluation, d: Decision): Narration {
  const fallback = (reason: string, numbers: number[] = []): Narration => ({
    feedback: templateFeedback(ev, d), visual_flags: [], escalate: ev.overall === 'unsafe' || ev.overall === 'uncertain',
    source: 'template', rejected_reason: reason, numbers_found: numbers, raw,
  });
  let j: { verdict_echo?: string; feedback?: string; visual_flags?: string[]; escalate?: boolean };
  try { j = JSON.parse(raw); } catch { return fallback('invalid JSON'); }
  if (j.verdict_echo !== ev.overall) return fallback(`verdict echo "${j.verdict_echo}" ≠ "${ev.overall}"`);
  const fb = (j.feedback ?? '').trim();
  if (!fb) return fallback('empty feedback');
  const bad = hallucinatedNumbers(fb, allowedNumbers(p, ev));
  const nums = extractNumbers(fb);
  if (bad.length) return fallback(`numbers not in evidence: ${bad.join(', ')}`, nums);
  if ((ev.overall === 'unsafe' || ev.overall === 'uncertain') && /\b(all clear|perfect|safe to continue|you('| a)re safe)\b/i.test(fb)) {
    return fallback('clearance language under unsafe/uncertain verdict', nums);
  }
  const flags = (j.visual_flags ?? []).filter((f): f is VisualFlag => (VISUAL_FLAGS as readonly string[]).includes(f));
  const cleanFlags = flags.includes('none') && flags.length > 1 ? flags.filter((f) => f !== 'none') : flags;
  return {
    feedback: fb, visual_flags: cleanFlags.filter((f) => f !== 'none'),
    // The engine's escalation can only be strengthened by the VLM, never removed.
    escalate: !!j.escalate || ev.overall === 'unsafe' || ev.overall === 'uncertain',
    source: 'vlm', numbers_found: nums, raw,
  };
}

/** Deterministic narration used when the VLM is off, offline, or rejected. */
export function templateNarration(ev: Evaluation, d: Decision, reason?: string): Narration {
  return {
    feedback: templateFeedback(ev, d), visual_flags: [], escalate: ev.overall === 'unsafe' || ev.overall === 'uncertain',
    source: 'template', rejected_reason: reason, numbers_found: [],
  };
}

export async function narrate(
  o: OllamaOptions, p: CompiledProtocol, ev: Evaluation, d: Decision, images: string[],
): Promise<Narration> {
  try {
    const r = await ollamaChat(o, buildNarrationPrompt(p, ev, d), images, NARRATION_SCHEMA);
    return { ...validateNarration(r.content, p, ev, d), latency_ms: r.ms };
  } catch (e) {
    return templateNarration(ev, d, `VLM call failed: ${(e as Error).message}`);
  }
}

export const exerciseLabel = (id: ExerciseId) => EXERCISES[id].label;
