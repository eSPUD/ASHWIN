// History assistant agent: answers the patient's questions about their own saved sessions in a
// chat. Two steps, at most two lookups: (1) the model picks read-only lookups from a fixed menu,
// (2) it answers using only their results. Every number must come from the results; questions
// asking what to do next get the data plus a referral to the plan and the care team. Without a
// local model, keyword routing and plain templates give the same lookups in standard wording.
import { EXERCISES, ExerciseId } from '../exercises';
import { OllamaOptions } from '../narrator';
import { DECISION_RE, DEFER, FORBIDDEN_RE, askJson, logAgent, numbersIn, ungrounded } from './llm';
import { EXERCISE_IDS, TOOL_DOCS, TOOL_NAMES, ToolCall, ToolContext, runTool } from './tools';

export interface ChatTurn { role: 'user' | 'assistant'; text: string }
export interface HistoryAnswer {
  text: string; calls: ToolCall[]; source: 'model' | 'fallback'; note?: string; deferred: boolean; ms?: number;
  /** The looked-up data in standard wording, shown under a model answer so the patient can check it. */
  data?: string;
}

export const PLAN_SCHEMA = {
  type: 'object',
  properties: {
    calls: {
      type: 'array', maxItems: 2,
      items: {
        type: 'object',
        properties: {
          tool: { type: 'string', enum: TOOL_NAMES },
          day: { type: 'string' },
          exercise: { type: 'string', enum: EXERCISE_IDS },
          last_n_days: { type: 'integer' },
        },
        required: ['tool'],
      },
    },
  },
  required: ['calls'],
} as const;
export const ANSWER_SCHEMA = { type: 'object', properties: { answer: { type: 'string' } }, required: ['answer'] } as const;

const addDays = (day: string, n: number) => { const d = new Date(`${day}T12:00:00`); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };

export function buildPlanPrompt(question: string, ctx: ToolContext, history: ChatTurn[]): string {
  return [
    'You help a patient look up their own home-exercise history. Choose at most 2 lookups that answer the question.',
    `Today is ${ctx.today}. "Yesterday" is ${addDays(ctx.today, -1)}. Days with data: ${runToolDays(ctx)}.`,
    'LOOKUPS:',
    ...TOOL_NAMES.map((t) => `- ${t}: ${TOOL_DOCS[t]}`),
    `Exercise ids: ${EXERCISE_IDS.map((e) => `${e} (${EXERCISES[e].label})`).join(', ')}.`,
    'EXAMPLES: "How did my squats go this week?" -> exercise_trend(exercise=squat, last_n_days=7). "Summarise yesterday" -> day_summary(day=yesterday\'s date). "Has my pain changed?" -> pain_history(last_n_days=7). "What are my limits?" -> my_plan. "What did I answer today?" -> questionnaire(day=today).',
    history.length ? `Earlier in this chat: ${history.slice(-4).map((h) => `${h.role}: ${h.text}`).join(' | ')}` : '',
    `QUESTION: ${question}`,
  ].filter(Boolean).join('\n');
}
const runToolDays = (ctx: ToolContext) => (runTool(ctx, { tool: 'list_days' }) as { days: string[] }).days.slice(-14).join(', ') || 'none';

export function buildAnswerPrompt(question: string, results: unknown[], decision: boolean): string {
  return [
    'You answer a patient\'s question about their own home-exercise history, using ONLY the lookup RESULTS below.',
    'Answer in at most 4 short, friendly sentences in plain words. Use only numbers and dates that appear in RESULTS; never calculate new numbers. Be exact: attach each number to the right day and exercise as written in RESULTS. If RESULTS do not contain the answer, say you don\'t have that information.',
    'Answer only what was asked; do not add claims about anything else.',
    'Only if RESULTS contain sets_past_a_limit above 0: say so plainly, and do not describe that day as going well. Never say no sets went past a limit unless RESULTS show sets_past_a_limit of 0.',
    'Never give medical advice, never say it is safe to do something, never suggest changing exercises, doses or medication, and never diagnose.',
    decision ? 'The patient is asking what they should do: describe only what their data shows; a separate note will refer them to their physiotherapist.' : '',
    '',
    `QUESTION: ${question}`,
    `RESULTS: ${JSON.stringify(results)}`,
  ].filter(Boolean).join('\n');
}

/** Keyword routing for when no model is available (or the model's plan is unusable). */
/** A date mentioned in the question: YYYY-MM-DD, "today" or "yesterday". */
export function dateIn(question: string, today: string): string | undefined {
  const q = question.toLowerCase();
  return q.match(/\d{4}-\d{2}-\d{2}/)?.[0] ?? (/\byesterday\b/.test(q) ? addDays(today, -1) : /\btoday\b/.test(q) ? today : undefined);
}

export function routeByKeywords(question: string, ctx: ToolContext): ToolCall[] {
  const q = question.toLowerCase();
  const exercise = EXERCISE_IDS.find((e) => q.includes(e.replace(/_/g, ' ')) || q.includes(EXERCISES[e].label.toLowerCase().replace(/ \(.*\)$/, ''))
    || (e === 'squat' && /squat/.test(q)) || (e === 'standing_hip_abduction' && /hip abduction|leg lift|side lift/.test(q))
    || (e === 'seated_knee_extension' && /knee extension|straighten/.test(q)) || (e === 'arm_abduction' && /arm|shoulder/.test(q))
    || (e === 'sit_to_stand' && /sit.to.stand|chair|stand up/.test(q)));
  const date = dateIn(question, ctx.today);
  const days = /\bmonth\b/.test(q) ? 30 : /\bweek\b/.test(q) ? 7 : 7;
  if (/plan|precaution|limit|week am i|my exercises|dose|how many sets/.test(q)) return [{ tool: 'my_plan' }];
  if (/question|answer(ed)?|questionnaire|survey/.test(q)) return [{ tool: 'questionnaire', day: date ?? ctx.today }];
  if (/pain|hurt|sore/.test(q)) return [{ tool: 'pain_history', last_n_days: days }];
  if (exercise) return [{ tool: 'exercise_trend', exercise, last_n_days: days }];
  if (/which days|when did i|how often|how many days|sessions/.test(q)) return [{ tool: 'list_days' }];
  const last = (runTool(ctx, { tool: 'list_days' }) as { days: string[] }).days.at(-1);
  return [{ tool: 'day_summary', day: date ?? last ?? ctx.today }];
}

/** Plain-words rendering of lookup results (no model). */
export function formatResults(calls: ToolCall[], results: unknown[]): string {
  const parts = calls.map((c, i) => {
    const r = results[i] as Record<string, unknown>;
    if (!r || 'error' in r) return `I couldn't look that up${r && 'error' in r ? ` (${r.error})` : ''}.`;
    switch (c.tool) {
      case 'list_days': { const d = r.days as string[]; return d.length ? `You have saved sessions on ${d.length} day(s): ${d.join(', ')}.` : 'There are no saved sessions yet.'; }
      case 'day_summary': {
        if (!r.found) return `I have nothing saved for ${r.day}.`;
        const ex = (r.exercises as Record<string, unknown>[]).map((e) => `${e.exercise}: ${e.sets} set(s), ${e.reps} reps${e.best_deg !== undefined ? `, best ${e.best_deg}°` : e.straightest_deg !== undefined ? `, straightest ${e.straightest_deg}°` : ''}${Number(e.sets_past_a_limit) ? `, ${e.sets_past_a_limit} set(s) past a limit` : ''}`).join('; ');
        const pre = r.before_session as { outcome: string } | undefined;
        return `On ${r.day} you did ${r.sets} set(s) and ${r.reps} reps.${ex ? ` ${ex}.` : ''}${pre ? ` Before the session: ${pre.outcome}` : ''}`;
      }
      case 'exercise_trend': {
        const d = r.days as Record<string, unknown>[];
        if (!d.length) return `No ${r.exercise} sets in the last ${r.last_n_days} days.`;
        return `${r.exercise}, last ${r.last_n_days} days: ${d.map((x) => `${x.day}: ${x.sets} set(s)${x.best_deg !== undefined ? `, best ${x.best_deg}°` : x.straightest_deg !== undefined ? `, straightest ${x.straightest_deg}°` : ''}`).join('; ')}.${d.at(-1)?.target_deg !== undefined ? ` Your current target is ${d.at(-1)!.target_deg}°.` : ''}`;
      }
      case 'pain_history': {
        const d = (r.days as Record<string, unknown>[]).filter((x) => x.resting_pain_before || x.highest_pain_during || x.pain_after_sets);
        if (!d.length) return `No pain answers in the last ${r.last_n_days} days.`;
        return `Pain, last ${r.last_n_days} days: ${d.map((x) => `${x.day}: ${[x.resting_pain_before && `resting ${x.resting_pain_before}/10`, x.highest_pain_during && `highest during exercise ${x.highest_pain_during}/10`, x.pain_after_sets && `after sets: ${(x.pain_after_sets as string[]).join(', ')}`].filter(Boolean).join(', ')}`).join('; ')}.`;
      }
      case 'questionnaire': {
        const b = r.before_session as { outcome?: string } | string, a = r.after_session as { outcome?: string } | string;
        return `On ${r.day}: before the session, ${typeof b === 'string' ? b : `"${b.outcome}"`}; after, ${typeof a === 'string' ? a : `"${a.outcome}"`}.`;
      }
      case 'my_plan': return `Your plan: ${r.title}, week ${r.week}${r.phase ? ` (${r.phase})` : ''}. Exercises: ${(r.exercises as { label: string; dose: string }[]).map((e) => `${e.label} ${e.dose}`).join('; ')}.`;
    }
  });
  return parts.join(' ');
}

export function validateAnswer(text: string, question: string, results: unknown[]): string | null {
  const t = text.trim();
  if (!t) return 'empty answer';
  if (FORBIDDEN_RE.test(t)) return 'clinical decision language';
  const allowed = numbersIn(results);
  for (const n of numbersIn(question)) allowed.add(n);
  const bad = ungrounded(t, allowed);
  if (bad.length) return `numbers not in the lookups: ${bad.join(', ')}`;
  // Claim check: anything said about limits must be backed by limit results in the lookups.
  if (/\b(past|over|beyond|exceed\w*|crossed?)\b[^.]{0,20}\blimits?\b/i.test(t) && !JSON.stringify(results).includes('sets_past_a_limit')) return 'claim about limits without limit data';
  return null;
}

const sanitize = (calls: ToolCall[]): ToolCall[] => calls
  .filter((c) => (TOOL_NAMES as readonly string[]).includes(c.tool))
  .map((c) => ({ tool: c.tool, ...(c.day && { day: c.day }), ...(c.exercise && EXERCISE_IDS.includes(c.exercise as ExerciseId) && { exercise: c.exercise }), ...(c.last_n_days && { last_n_days: Math.max(1, Math.min(60, Math.round(c.last_n_days))) }) }))
  .slice(0, 2);

export async function askHistory(o: OllamaOptions | null, question: string, ctx: ToolContext, history: ChatTurn[] = []): Promise<HistoryAnswer> {
  const decision = DECISION_RE.test(question);
  const withDefer = (t: string) => (decision ? `${t} ${DEFER}` : t);
  const fallback = (note?: string, calls = routeByKeywords(question, ctx)): HistoryAnswer => {
    const results = calls.map((c) => runTool(ctx, c));
    return { text: withDefer(formatResults(calls, results)), calls, source: 'fallback', note, deferred: decision };
  };
  if (!o) { logAgent({ t: new Date().toISOString(), agent: 'history', source: 'fallback', note: 'no local model' }); return fallback('no local model'); }
  const t0 = performance.now();
  try {
    const plan = await askJson<{ calls: ToolCall[] }>({ ...o, numPredict: 150 }, buildPlanPrompt(question, ctx, history), PLAN_SCHEMA);
    let calls = sanitize(plan.value.calls ?? []);
    if (!calls.length) calls = routeByKeywords(question, ctx);
    // Day lookups use the day the patient named ("today", "yesterday", a date), whatever the
    // model chose; with no day named and none chosen, the latest day with data.
    const named = dateIn(question, ctx.today);
    const latest = (runTool(ctx, { tool: 'list_days' }) as { days: string[] }).days.at(-1);
    calls = calls.map((c) => ((c.tool === 'day_summary' || c.tool === 'questionnaire') && (named || !c.day) ? { ...c, day: named ?? latest ?? ctx.today } : c));
    const results = calls.map((c) => runTool(ctx, c));
    const ans = await askJson<{ answer: string }>({ ...o, numPredict: 260 }, buildAnswerPrompt(question, results, decision), ANSWER_SCHEMA);
    const why = validateAnswer(ans.value.answer ?? '', question, results);
    const ms = performance.now() - t0;
    logAgent({ t: new Date().toISOString(), agent: 'history', source: why ? 'fallback' : 'model', ms, note: why ?? undefined });
    if (why) return { ...fallback(`answer rejected: ${why}`), ms }; // standard wording over keyword-chosen lookups
    return { text: withDefer(ans.value.answer.trim()), calls, source: 'model', deferred: decision, ms, data: formatResults(calls, results) };
  } catch (e) {
    logAgent({ t: new Date().toISOString(), agent: 'history', source: 'fallback', note: (e as Error).message });
    return fallback(`model call failed: ${(e as Error).message}`);
  }
}
