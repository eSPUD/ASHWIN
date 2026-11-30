import { describe, expect, it } from 'vitest';
import { SetRecord } from '../src/core/report';
import { QResponse, PRE, preOutcome } from '../src/core/questionnaire';
import { ToolContext, daySummary, exerciseTrend, weekFacts } from '../src/core/agents/tools';
import { askHistory, routeByKeywords, validateAnswer } from '../src/core/agents/history';
import { reviewWeek, validateReview } from '../src/core/agents/reviewer';
import { STATIC_EXPLAIN, explainQuestion, validateExplanation } from '../src/core/agents/explainer';
import { DEFER, ungrounded } from '../src/core/agents/llm';
import { AGENTS } from '../src/core/agents/registry';

const rec = (day: string, peak: number, o: Partial<SetRecord> = {}): SetRecord => ({
  id: day + peak, t: `${day}T09:00:00Z`, day, plan: { id: 'my_tka', title: 'Knee replacement · left knee · week 5', detail: '', surgery: 'tka', week: 5, mine: true },
  exercise: 'squat', exerciseLabel: 'Squat (mini squat)', measure: 'knee bend', stat: 'max', reps: 10, repsGoal: 10, setsGoal: 3,
  peaks: [{ value: peak - 4, delta: 9 }, { value: peak, delta: 9 }], target: 55, limit: 60, verdict: 'on_track', action: 'clear', instruction: '',
  flags: [], checkins: {}, holdGoal: 1, holds: [1.2, 0.4], ...o,
});
const pre = (day: string, pain: string): QResponse => {
  const answers = { pre_redflags: ['A'], pre_pain: [pain], pre_24h: ['A'], pre_ready: ['A'] };
  return { id: day, part: 'pre', t: `${day}T08:55:00Z`, day, plan: { id: 'my_tka', title: 'Knee replacement' }, answers, outcome: preOutcome(answers) };
};
const ctx: ToolContext = {
  records: [rec('2026-11-10', 42), rec('2026-11-11', 48), rec('2026-11-12', 66, { verdict: 'unsafe', flags: [{ text: 'keep your knee bend under 60 degrees', status: 'fail', measured: 66, limit: 60, severity: 'safety' }] })],
  responses: [pre('2026-11-10', 'A'), pre('2026-11-12', 'B')],
  today: '2026-11-12',
};
/** Fake Ollama: returns the queued JSON replies in order. */
const fakeOllama = (...replies: object[]) => {
  const q = [...replies];
  return { model: 'fake', fetchImpl: (async () => new Response(JSON.stringify({ message: { content: JSON.stringify(q.shift()) } }))) as typeof fetch };
};

describe('agent registry', () => {
  it('exactly one component decides; every model-driven agent only advises', () => {
    expect(AGENTS.filter((a) => a.authority === 'decides').map((a) => a.kind)).toEqual(['deterministic']);
    expect(AGENTS.filter((a) => a.kind.startsWith('local')).every((a) => a.authority === 'advises')).toBe(true);
    expect(AGENTS.filter((a) => a.kind === 'local vision-language model').map((a) => a.id)).toEqual(['narrator']); // the only agent given images
  });
});

describe('read-only lookups', () => {
  it('summarise a day and a trend from saved sets', () => {
    const d = daySummary(ctx, '2026-11-12');
    expect(d).toMatchObject({ found: true, sets: 1, reps: 10, before_session: { resting_pain_out_of_10: '3–4' } });
    expect(exerciseTrend(ctx, 'squat', 7).days.map((x) => (x as { best_deg?: number }).best_deg)).toEqual([42, 48, 66]);
  });
  it('weekly facts list safety events from the measurements', () => {
    const f = weekFacts(ctx);
    expect([f.days_with_sessions, f.sets, f.safety_events.length]).toEqual([3, 3, 1]);
    expect(f.exercises[0]).toMatchObject({ first_set_peak_deg: 42, last_set_peak_deg: 66, reps_held_long_enough: 3, reps_timed: 6 });
  });
});

describe('history assistant', () => {
  it('routes questions to lookups without a model', () => {
    expect(routeByKeywords('How did my squats go this week?', ctx)[0]).toMatchObject({ tool: 'exercise_trend', exercise: 'squat' });
    expect(routeByKeywords('Has my pain changed?', ctx)[0].tool).toBe('pain_history');
    expect(routeByKeywords('what are my precautions', ctx)[0].tool).toBe('my_plan');
  });
  it('answers from lookups with no model (standard wording)', async () => {
    const a = await askHistory(null, 'How did my squats go this week?', ctx);
    expect(a.source).toBe('fallback');
    expect(a.text).toContain('2026-11-12: 1 set(s), best 66°');
  });
  it('uses the model\'s plan and answer when grounded', async () => {
    const o = fakeOllama({ calls: [{ tool: 'exercise_trend', exercise: 'squat', last_n_days: 7 }] }, { answer: 'Your best squat bend went from 42° to 66° this week.' });
    const a = await askHistory(o, 'How are my squats?', ctx);
    expect([a.source, a.calls[0].tool]).toEqual(['model', 'exercise_trend']);
  });
  it('rejects an answer with numbers that are not in the lookups', async () => {
    const o = fakeOllama({ calls: [{ tool: 'exercise_trend', exercise: 'squat' }] }, { answer: 'You reached 75° on Monday.' });
    const a = await askHistory(o, 'How are my squats?', ctx);
    expect(a.source).toBe('fallback');
    expect(a.note).toMatch(/75/);
  });
  it('rejects claims about limits when the lookups contain no limit data', () => {
    expect(validateAnswer('Your precaution is 90 degrees. No sets went past a limit this week.', 'precautions?', [{ title: 'x', precautions: ['90 degrees'] }])).toMatch(/limits/);
    expect(validateAnswer('One set went past a limit.', 'q', [{ sets_past_a_limit: 1 }])).toBeNull();
  });
  it('never makes treatment decisions: rejects clearance wording and refers the patient', async () => {
    expect(validateAnswer('You are safe to go deeper now.', 'q', [])).toMatch(/clinical/);
    const a = await askHistory(null, 'Can I squat deeper now?', ctx);
    expect(a.deferred).toBe(true);
    expect(a.text.endsWith(DEFER)).toBe(true);
  });
});

describe('progress reviewer', () => {
  it('rejects drafts with invented numbers; safety events always come from the facts', async () => {
    const f = weekFacts(ctx);
    expect(validateReview({ summary: 'Three days of squats; best bend rose to 80°.', observations: [], discuss_with_patient: [] }, f)).toMatch(/80/);
    const d = await reviewWeek(fakeOllama({ summary: 'Squats on 3 days; peak bend rose from 42° to 66°.', observations: ['Holds met in 3 of 6 reps.'], discuss_with_patient: ['How did the knee feel after the 66° set?'] }), f);
    expect(d.source).toBe('model');
    expect(d.safetyEvents[0]).toMatch(/2026-11-12 · Squat \(mini squat\): keep your knee bend under 60 degrees/);
  });
  it('falls back to a standard summary without a model', async () => {
    const d = await reviewWeek(null, weekFacts(ctx));
    expect(d.source).toBe('fallback');
    expect(d.summary).toMatch(/3 day\(s\) with sessions/);
  });
});

describe('questionnaire assistant', () => {
  it('has a hand-written explanation for every question', () => {
    expect(PRE.every((q) => STATIC_EXPLAIN[q.id])).toBe(true);
  });
  it('never steers the answer or adds numbers', () => {
    expect(validateExplanation('This is about warning signs. You should choose A if you feel fine.', PRE[0])).toMatch(/suggests/);
    expect(validateExplanation('Pick the range your resting pain is in, from 0 to 10.', PRE[1])).toBeNull();
    expect(validateExplanation('Pain above 8 is a concern.', PRE[1])).toMatch(/numbers/);
  });
  it('uses the model\'s explanation when it passes, else the hand-written one', async () => {
    expect((await explainQuestion(fakeOllama({ explanation: 'It asks how much the operated area hurts right now, while resting.' }), PRE[1])).source).toBe('model');
    expect((await explainQuestion(fakeOllama({ explanation: 'The best answer is A.' }), PRE[1])).text).toBe(STATIC_EXPLAIN.pre_pain);
  });
  it('dates and times are not treated as invented numbers', () => {
    expect(ungrounded('On 2026-11-12 at 09:15 you did 10 reps.', new Set([10]))).toEqual([]);
  });
});
