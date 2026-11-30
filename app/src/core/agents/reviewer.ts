// Progress reviewer agent: reads a week of the patient's saved sessions and drafts notes for
// the physiotherapist. Soft judgement only (what to highlight, what to ask about). Safety events
// are listed by code from the facts, never left to the model; the draft is clearly labelled.
import { OllamaOptions } from '../narrator';
import { FORBIDDEN_RE, askJson, logAgent, numbersIn, ungrounded } from './llm';
import { WeekFacts } from './tools';

export interface ReviewDraft {
  summary: string;
  observations: string[];
  discuss: string[];
  safetyEvents: string[]; // deterministic, from the facts
  source: 'model' | 'fallback';
  note?: string;
  ms?: number;
}

export const REVIEW_SCHEMA = {
  type: 'object',
  properties: {
    summary: { type: 'string' },
    observations: { type: 'array', items: { type: 'string' }, maxItems: 5 },
    discuss_with_patient: { type: 'array', items: { type: 'string' }, maxItems: 3 },
  },
  required: ['summary', 'observations', 'discuss_with_patient'],
} as const;

export function buildReviewPrompt(f: WeekFacts): string {
  return [
    'You draft weekly notes for a physiotherapist about a patient doing home exercises after surgery. The physiotherapist decides everything; you only summarise.',
    'Write for a clinician: concise, factual, neutral.',
    '- summary: one or two sentences on adherence and overall progress.',
    '- observations: up to 5 short bullet points (trends in angles, holds, pain, questionnaire outcomes).',
    '- discuss_with_patient: up to 3 short questions the physiotherapist might ask the patient.',
    'Rules: use ONLY facts and numbers from FACTS; never calculate new numbers; do not recommend a dose, a progression or a diagnosis; do not restate the safety events (they are listed separately); if data is sparse, say so.',
    '',
    `FACTS: ${JSON.stringify(f)}`,
  ].join('\n');
}

export function safetyLines(f: WeekFacts): string[] {
  return f.safety_events.flatMap((e) => (e.flags.length ? e.flags : ['a precaution was crossed']).map((x) => `${e.day} · ${e.exercise}: ${x}`));
}

/** Deterministic notes used when the model is unavailable or its draft is rejected. */
export function templateReview(f: WeekFacts, note?: string): ReviewDraft {
  const obs = f.exercises.map((e) => {
    const best = (e as { best_deg?: number; straightest_deg?: number }).best_deg ?? (e as { straightest_deg?: number }).straightest_deg;
    const trend = e.first_set_peak_deg !== undefined && e.last_set_peak_deg !== undefined ? `; first set ${e.first_set_peak_deg}°, latest ${e.last_set_peak_deg}°` : '';
    const hold = 'reps_timed' in e && e.reps_timed ? `; held ${e.hold_goal_s} s in ${e.reps_held_long_enough} of ${e.reps_timed} reps` : '';
    return `${e.exercise}: ${e.sets} sets on ${e.days_done} day(s), ${e.reps} reps${best !== undefined ? `, best ${best}°` : ''}${trend}${hold}.`;
  });
  const pain = f.resting_pain_by_day.filter((p) => p.pain_out_of_10).map((p) => `${p.day.slice(5)}: ${p.pain_out_of_10}`).join(', ');
  if (pain) obs.push(`Resting pain before sessions (out of 10): ${pain}.`);
  return {
    summary: f.days_with_sessions ? `${f.days_with_sessions} day(s) with sessions this week: ${f.sets} sets and ${f.reps} reps in total.` : 'No sessions were recorded this week.',
    observations: obs, discuss: [], safetyEvents: safetyLines(f), source: 'fallback', note,
  };
}

export function validateReview(v: { summary?: string; observations?: string[]; discuss_with_patient?: string[] }, f: WeekFacts): string | null {
  const text = [v.summary ?? '', ...(v.observations ?? []), ...(v.discuss_with_patient ?? [])].join(' ');
  if (!v.summary?.trim()) return 'empty summary';
  const bad = ungrounded(text, numbersIn(f));
  if (bad.length) return `numbers not in the facts: ${bad.join(', ')}`;
  if (FORBIDDEN_RE.test(text)) return 'clinical decision language';
  return null;
}

export async function reviewWeek(o: OllamaOptions | null, f: WeekFacts): Promise<ReviewDraft> {
  if (!f.days_with_sessions) return templateReview(f);
  if (!o) { logAgent({ t: new Date().toISOString(), agent: 'reviewer', source: 'fallback', note: 'no local model' }); return templateReview(f, 'no local model'); }
  try {
    const { value: v, ms } = await askJson<{ summary: string; observations: string[]; discuss_with_patient: string[] }>(o, buildReviewPrompt(f), REVIEW_SCHEMA);
    const why = validateReview(v, f);
    logAgent({ t: new Date().toISOString(), agent: 'reviewer', source: why ? 'fallback' : 'model', ms, note: why ?? undefined });
    if (why) return { ...templateReview(f, `draft rejected: ${why}`), ms };
    return { summary: v.summary.trim(), observations: v.observations.slice(0, 5), discuss: v.discuss_with_patient.slice(0, 3), safetyEvents: safetyLines(f), source: 'model', ms };
  } catch (e) {
    logAgent({ t: new Date().toISOString(), agent: 'reviewer', source: 'fallback', note: (e as Error).message });
    return templateReview(f, `model call failed: ${(e as Error).message}`);
  }
}
