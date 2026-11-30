// Questionnaire assistant agent: explains a question and its options in plain words when the
// patient asks. It sees only the question, never suggests an answer, and cannot affect triage
// (the rules read only the option the patient picks). Hand-written explanations are the fallback.
import { OllamaOptions } from '../narrator';
import { Question } from '../questionnaire';
import { FORBIDDEN_RE, askJson, logAgent, numbersIn, ungrounded } from './llm';

/** Plain-words explanations written by hand (used when the model is off or its text is rejected). */
export const STATIC_EXPLAIN: Record<string, string> = {
  pre_redflags: 'This checks for warning signs that need a doctor rather than exercise: a possible blood clot in the leg, an infection in the wound, or a problem with the nerves. Tick every option that is true for you since your last session.',
  pre_pain: 'This asks how much the operated area hurts right now, while you are resting, on a scale from 0 (no pain) to 10 (the worst pain you can imagine). Pick the range your pain falls in.',
  pre_24h: 'This asks how the joint felt during the day after your last exercise session: better, a little tired, more swollen or sore for more than a day, or a sudden pop or giving way.',
  pre_ready: 'This checks two things before you start: that you know your current movement limits, and whether you took pain medicine recently, because it can hide pain that would warn you to stop.',
  post_pain: 'This asks for the worst pain you felt while doing today\'s exercises, from 0 (none) to 10 (worst imaginable). A stretch feeling is fine; sharp or catching pain is important to report.',
  post_rpe: 'This asks how hard the exercises felt overall, from very light to as hard as you could go. There is no right answer: pick what matches how it felt.',
  post_quality: 'This asks how well you could control the movements: smoothly, needing support, noticing yourself leaning or twisting as you tired, or feeling stiff. Tick everything that applies.',
  post_status: 'This asks how the operated area feels now compared with before the session: looser, about the same, more swollen or throbbing, or whether you feel worried about an exercise.',
};

export const EXPLAIN_SCHEMA = { type: 'object', properties: { explanation: { type: 'string' } }, required: ['explanation'] } as const;

/** Suggesting or steering an answer is not allowed. */
const STEERING_RE = /\b((you should|i would|i'd|best to|better to|make sure to) (choose|pick|select|tick|answer)|the (right|correct|best) (answer|option)|most people (choose|pick))/i;
/** "Choose A", "option B" (case-sensitive letters, so "pick a range" is fine). */
const LETTER_RE = /\b([Cc]hoose|[Pp]ick|[Ss]elect|[Tt]ick|[Aa]nswer)\s+(option\s+)?[A-E]\b/;

export function buildExplainPrompt(q: Question): string {
  return [
    'A patient recovering from surgery is filling in a short questionnaire before or after their home exercises, and asked what this question means.',
    'Explain the question and what its options mean in plain, friendly words: at most 3 short sentences, no medical jargon.',
    'Rules: do NOT suggest which option to choose; do NOT diagnose or say what an answer means for them; do NOT add numbers that are not in the question.',
    '',
    `QUESTION: ${q.text}`,
    `OPTIONS: ${q.options.map((o) => `${o.id}) ${o.label}${o.detail ? ` (${o.detail})` : ''}`).join(' | ')}`,
    q.multi ? 'The patient may choose more than one option.' : 'The patient chooses one option.',
  ].join('\n');
}

export function validateExplanation(text: string, q: Question): string | null {
  const t = text.trim();
  if (!t) return 'empty';
  if (t.length > 600) return 'too long';
  if (STEERING_RE.test(t) || LETTER_RE.test(t)) return 'suggests an answer';
  if (FORBIDDEN_RE.test(t)) return 'clinical decision language';
  const bad = ungrounded(t, numbersIn(q));
  if (bad.length) return `numbers not in the question: ${bad.join(', ')}`;
  return null;
}

export interface Explanation { text: string; source: 'model' | 'fallback'; note?: string }

export async function explainQuestion(o: OllamaOptions | null, q: Question): Promise<Explanation> {
  const fallback = (note?: string): Explanation => ({ text: STATIC_EXPLAIN[q.id] ?? q.text, source: 'fallback', note });
  if (!o) return fallback('no local model');
  try {
    const { value, ms } = await askJson<{ explanation: string }>({ ...o, numPredict: 200, timeoutMs: 20000 }, buildExplainPrompt(q), EXPLAIN_SCHEMA);
    const why = validateExplanation(value.explanation ?? '', q);
    logAgent({ t: new Date().toISOString(), agent: 'explainer', source: why ? 'fallback' : 'model', ms, note: why ?? undefined });
    return why ? fallback(`rejected: ${why}`) : { text: value.explanation.trim(), source: 'model' };
  } catch (e) {
    logAgent({ t: new Date().toISOString(), agent: 'explainer', source: 'fallback', note: (e as Error).message });
    return fallback((e as Error).message);
  }
}
