// Read-only lookups over the patient's own saved data (sets and questionnaires on this device).
// The history assistant chooses which to call; the progress reviewer reads weekFacts. They are
// deterministic, so every fact an agent sees is computed by code, never by a model.
import { EXERCISES, ExerciseId } from '../exercises';
import { QResponse, QUESTIONS, answerText } from '../questionnaire';
import { SetRecord, heldCount, setPeak } from '../report';

export interface PlanInfo { title: string; week: number; phase?: string; exercises: { label: string; dose: string; hold?: number }[]; precautions: string[] }
export interface ToolContext {
  records: SetRecord[];
  responses: QResponse[];
  today: string; // YYYY-MM-DD (simulated clock)
  plan?: () => PlanInfo | null;
}

export const EXERCISE_IDS = Object.keys(EXERCISES) as ExerciseId[];
export const TOOL_NAMES = ['list_days', 'day_summary', 'exercise_trend', 'pain_history', 'questionnaire', 'my_plan'] as const;
export type ToolName = (typeof TOOL_NAMES)[number];
export interface ToolCall { tool: ToolName; day?: string; exercise?: ExerciseId; last_n_days?: number }

/** Tool descriptions given to the history assistant. */
export const TOOL_DOCS: Record<ToolName, string> = {
  list_days: 'Days that have saved sessions or questionnaires. No arguments.',
  day_summary: 'Everything for one day: sets, reps, best angles, safety events, pain, questionnaire outcomes. Argument: day (YYYY-MM-DD).',
  exercise_trend: 'Day-by-day results for one exercise over the last N days. Arguments: exercise, last_n_days.',
  pain_history: 'Resting pain before sessions, highest pain after sessions, and per-set pain answers over the last N days. Argument: last_n_days.',
  questionnaire: 'The before- and after-session questionnaire answers and outcomes for one day. Argument: day.',
  my_plan: 'The current plan: surgery, week, phase, exercises with sets, reps and holds, and this week\'s precautions. No arguments.',
};

const addDays = (day: string, n: number) => { const d = new Date(`${day}T12:00:00`); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
const r0 = (x?: number) => (x === undefined || !Number.isFinite(x) ? undefined : Math.round(x));
const inRange = (day: string, today: string, n: number) => day <= today && day > addDays(today, -Math.max(1, Math.min(60, n)));
const PAIN_PRE: Record<string, string> = { A: '0–2', B: '3–4', C: '5–6', D: '7–10' };

export function listDays(ctx: ToolContext) {
  const days = [...new Set([...ctx.records.map((r) => r.day), ...ctx.responses.map((q) => q.day)])].filter((d) => d <= ctx.today).sort();
  return { days, count: days.length };
}

function exerciseRows(recs: SetRecord[]) {
  const ids = [...new Set(recs.map((r) => r.exercise))];
  return ids.map((id) => {
    const rs = recs.filter((r) => r.exercise === id);
    const peaks = rs.map(setPeak).filter((x): x is number => x !== undefined);
    const stat = rs[0].stat;
    const timed = rs.reduce((a, r) => a + (r.holdGoal ? (r.holds ?? []).length : 0), 0);
    const best = peaks.length ? (stat === 'min' ? Math.min(...peaks) : Math.max(...peaks)) : undefined;
    const target = rs.at(-1)?.target;
    return {
      exercise: rs[0].exerciseLabel, sets: rs.length, reps: rs.reduce((a, r) => a + r.reps, 0),
      [stat === 'min' ? 'straightest_deg' : 'best_deg']: r0(best),
      target_deg: r0(target), limit_deg: r0(rs.at(-1)?.limit),
      // Comparisons are done here, so the model never has to work them out.
      ...(best !== undefined && target !== undefined && { reached_target: stat === 'min' ? best <= target + 5 : best >= target - 5 }),
      sets_past_a_limit: rs.filter((r) => r.verdict === 'unsafe').length,
      sets_too_close_to_call: rs.filter((r) => r.verdict === 'uncertain').length,
      ...(timed ? { reps_held_long_enough: rs.reduce((a, r) => a + heldCount(r), 0), reps_timed: timed, hold_goal_s: rs.at(-1)?.holdGoal } : {}),
    };
  });
}

export function daySummary(ctx: ToolContext, day: string) {
  const recs = ctx.records.filter((r) => r.day === day);
  const pre = ctx.responses.find((q) => q.part === 'pre' && q.day === day);
  const post = ctx.responses.find((q) => q.part === 'post' && q.day === day);
  if (!recs.length && !pre && !post) return { day, found: false };
  const pain = recs.flatMap((r) => Object.entries(r.checkins).filter(([k]) => /pain/.test(k)).map(([, v]) => v));
  return {
    day, found: true, plan: recs.at(-1)?.plan.title ?? pre?.plan.title,
    sets: recs.length, reps: recs.reduce((a, r) => a + r.reps, 0),
    exercises: exerciseRows(recs),
    pain_after_sets: pain.length ? pain : undefined,
    before_session: pre ? { outcome: pre.outcome.title, resting_pain_out_of_10: PAIN_PRE[(pre.answers.pre_pain ?? [])[0]] } : undefined,
    after_session: post ? { outcome: post.outcome.title } : undefined,
  };
}

export function exerciseTrend(ctx: ToolContext, exercise: ExerciseId, lastNDays = 7) {
  const recs = ctx.records.filter((r) => r.exercise === exercise && inRange(r.day, ctx.today, lastNDays));
  const days = [...new Set(recs.map((r) => r.day))].sort();
  return {
    exercise: EXERCISES[exercise]?.label ?? exercise, last_n_days: lastNDays,
    days: days.map((d) => ({ day: d, ...exerciseRows(recs.filter((r) => r.day === d))[0], exercise: undefined })),
  };
}

export function painHistory(ctx: ToolContext, lastNDays = 7) {
  const days = listDays(ctx).days.filter((d) => inRange(d, ctx.today, lastNDays));
  return {
    last_n_days: lastNDays,
    days: days.map((d) => {
      const pre = ctx.responses.find((q) => q.part === 'pre' && q.day === d);
      const post = ctx.responses.find((q) => q.part === 'post' && q.day === d);
      const sets = ctx.records.filter((r) => r.day === d).flatMap((r) => Object.entries(r.checkins).filter(([k]) => /pain/.test(k)).map(([, v]) => v));
      return {
        day: d,
        resting_pain_before: pre ? PAIN_PRE[(pre.answers.pre_pain ?? [])[0]] : undefined,
        highest_pain_during: post ? answerText(QUESTIONS.post[0], post.answers.post_pain).split(' ')[0] : undefined,
        pain_after_sets: sets.length ? sets : undefined,
      };
    }),
  };
}

export function questionnaire(ctx: ToolContext, day: string) {
  const out = (q?: QResponse) => q && {
    outcome: q.outcome.title,
    answers: Object.fromEntries(QUESTIONS[q.part].map((qq) => [qq.title, answerText(qq, q.answers[qq.id])])),
  };
  const pre = ctx.responses.find((q) => q.part === 'pre' && q.day === day);
  const post = ctx.responses.find((q) => q.part === 'post' && q.day === day);
  return { day, before_session: out(pre) ?? 'not answered', after_session: out(post) ?? 'not answered' };
}

export function runTool(ctx: ToolContext, c: ToolCall): unknown {
  const day = c.day && /^\d{4}-\d{2}-\d{2}$/.test(c.day) ? c.day : ctx.today;
  switch (c.tool) {
    case 'list_days': return listDays(ctx);
    case 'day_summary': return daySummary(ctx, day);
    case 'exercise_trend': return c.exercise && EXERCISES[c.exercise] ? exerciseTrend(ctx, c.exercise, c.last_n_days ?? 7) : { error: 'unknown exercise' };
    case 'pain_history': return painHistory(ctx, c.last_n_days ?? 7);
    case 'questionnaire': return questionnaire(ctx, day);
    case 'my_plan': return ctx.plan?.() ?? { error: 'no plan set in My Therapy' };
  }
}

/** Facts for the progress reviewer: the 7 days ending on `endDay`. */
export function weekFacts(ctx: ToolContext, endDay = ctx.today) {
  const c = { ...ctx, today: endDay };
  const days = listDays(c).days.filter((d) => inRange(d, endDay, 7));
  const recs = ctx.records.filter((r) => days.includes(r.day));
  const pres = ctx.responses.filter((q) => q.part === 'pre' && days.includes(q.day)).sort((a, b) => a.day.localeCompare(b.day));
  const posts = ctx.responses.filter((q) => q.part === 'post' && days.includes(q.day)).sort((a, b) => a.day.localeCompare(b.day));
  const byEx = [...new Set(recs.map((r) => r.exercise))].map((id) => {
    const rs = recs.filter((r) => r.exercise === id).sort((a, b) => a.t.localeCompare(b.t));
    const peaks = rs.map(setPeak).filter((x): x is number => x !== undefined);
    return { ...exerciseRows(rs)[0], first_set_peak_deg: r0(peaks[0]), last_set_peak_deg: r0(peaks.at(-1)), days_done: new Set(rs.map((r) => r.day)).size };
  });
  return {
    week: { from: addDays(endDay, -6), to: endDay }, days_with_sessions: days.length,
    sets: recs.length, reps: recs.reduce((a, r) => a + r.reps, 0),
    exercises: byEx,
    safety_events: recs.filter((r) => r.verdict === 'unsafe').map((r) => ({ day: r.day, exercise: r.exerciseLabel, flags: r.flags.filter((f) => f.severity === 'safety' && f.status === 'fail').map((f) => `${f.text} (measured about ${r0(f.measured)}°, limit ${r0(f.limit)}°)`) })),
    resting_pain_by_day: pres.map((q) => ({ day: q.day, pain_out_of_10: PAIN_PRE[(q.answers.pre_pain ?? [])[0]] })),
    pre_session_outcomes: pres.map((q) => ({ day: q.day, outcome: q.outcome.title })),
    post_session_outcomes: posts.map((q) => ({ day: q.day, outcome: q.outcome.title })),
  };
}
export type WeekFacts = ReturnType<typeof weekFacts>;
