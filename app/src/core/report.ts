// Session report for the care team. Every completed set is saved on the device as a compact
// record; the report summarises a day's sets: adherence, safety events, uncertain readings,
// pain check-ins, and per-exercise peak angles vs targets and limits. Pure and testable.
import { Verdict } from './rules';

export interface SetRecord {
  id: string;
  t: string;            // ISO time (simulated clock)
  day: string;          // YYYY-MM-DD (simulated)
  plan: { id: string; title: string; detail: string; surgery: string; week: number; phase?: string; mine: boolean };
  exercise: string;
  exerciseLabel: string;
  measure: string;      // plain word, e.g. "knee bend"
  stat: 'max' | 'min';  // which extreme matters (max for bending, min for straightening)
  reps: number;
  repsGoal?: number;
  setsGoal: number;
  peaks: { value: number; delta: number }[]; // per rep, on the primary measure
  target?: number;
  limit?: number;
  verdict: Verdict;
  action: string;
  instruction: string;
  flags: { text: string; status: string; measured?: number; limit?: number; severity: string }[];
  feedback?: string;
  checkins: Record<string, string>; // rule id → answer (pain: none | moderate | severe)
}

export const LOG_KEY = 'ashwin:sessions';
const MAX_RECORDS = 500;
type Store = Pick<Storage, 'getItem' | 'setItem'>;

export function loadRecords(s: Store | undefined = globalThis.localStorage): SetRecord[] {
  try { return JSON.parse(s?.getItem(LOG_KEY) ?? '[]') as SetRecord[]; } catch { return []; }
}
export function saveRecord(r: SetRecord, s: Store | undefined = globalThis.localStorage) {
  const all = loadRecords(s).filter((x) => x.id !== r.id);
  all.push(r);
  s?.setItem(LOG_KEY, JSON.stringify(all.slice(-MAX_RECORDS)));
}

/** The set's best value on the primary measure (deepest bend, or straightest for 'min'). */
export const setPeak = (r: SetRecord) => {
  const v = r.peaks.map((p) => p.value).filter(Number.isFinite);
  if (!v.length) return undefined;
  return r.stat === 'min' ? Math.min(...v) : Math.max(...v);
};

export interface ExerciseSummary {
  exercise: string; label: string; measure: string; stat: 'max' | 'min';
  sets: number; setsGoal: number; reps: number; repsGoal?: number;
  best?: number; worst?: number; target?: number; limit?: number;
  safeSets: number; unsafeSets: number; uncertainSets: number;
}

export interface Report {
  day: string; plan: SetRecord['plan'] | null; records: SetRecord[];
  setsDone: number; setsPrescribed: number; adherence: number; totalReps: number;
  unsafe: SetRecord[]; uncertain: SetRecord[]; escalations: number;
  pain: { none: number; moderate: number; severe: number; maxLevel: 'none' | 'moderate' | 'severe' | 'not asked' };
  otherAnswers: { question: string; answer: string; t: string }[];
  exercises: ExerciseSummary[];
  firstAt?: string; lastAt?: string;
}

/** Summarise one day's sets for one plan. `prescribed` = exercises in the plan and their set goal. */
export function buildReport(records: SetRecord[], day: string, planId?: string, prescribed?: { exercise: string; label: string; setsGoal: number }[]): Report {
  const recs = records.filter((r) => r.day === day && (!planId || r.plan.id === planId)).sort((a, b) => a.t.localeCompare(b.t));
  const byEx = new Map<string, SetRecord[]>();
  for (const r of recs) byEx.set(r.exercise, [...(byEx.get(r.exercise) ?? []), r]);
  const exIds = [...new Set([...(prescribed ?? []).map((p) => p.exercise), ...byEx.keys()])];
  const exercises: ExerciseSummary[] = exIds.map((id) => {
    const rs = byEx.get(id) ?? [];
    const pres = prescribed?.find((p) => p.exercise === id);
    const peaks = rs.map(setPeak).filter((x): x is number => x !== undefined);
    const stat = rs[0]?.stat ?? 'max';
    const best = peaks.length ? (stat === 'min' ? Math.min(...peaks) : Math.max(...peaks)) : undefined;
    const worst = peaks.length ? (stat === 'min' ? Math.max(...peaks) : Math.min(...peaks)) : undefined;
    return {
      exercise: id, label: rs[0]?.exerciseLabel ?? pres?.label ?? id, measure: rs[0]?.measure ?? '', stat,
      sets: rs.length, setsGoal: pres?.setsGoal ?? rs[0]?.setsGoal ?? 0, reps: rs.reduce((a, r) => a + r.reps, 0), repsGoal: rs[0]?.repsGoal,
      best, worst, target: rs.at(-1)?.target, limit: rs.at(-1)?.limit,
      safeSets: rs.filter((r) => r.verdict === 'on_track' || r.verdict === 'needs_work').length,
      unsafeSets: rs.filter((r) => r.verdict === 'unsafe').length,
      uncertainSets: rs.filter((r) => r.verdict === 'uncertain').length,
    };
  });
  const setsPrescribed = exercises.reduce((a, e) => a + e.setsGoal, 0);
  const setsDone = exercises.reduce((a, e) => a + Math.min(e.sets, e.setsGoal || e.sets), 0);
  const painAnswers = recs.flatMap((r) => Object.entries(r.checkins).filter(([k]) => /pain/.test(k)).map(([, v]) => v));
  const pain = {
    none: painAnswers.filter((v) => v === 'none').length,
    moderate: painAnswers.filter((v) => v === 'moderate').length,
    severe: painAnswers.filter((v) => v === 'severe').length,
    maxLevel: (painAnswers.includes('severe') ? 'severe' : painAnswers.includes('moderate') ? 'moderate' : painAnswers.length ? 'none' : 'not asked') as Report['pain']['maxLevel'],
  };
  const otherAnswers = recs.flatMap((r) => Object.entries(r.checkins).filter(([k]) => !/pain/.test(k)).map(([k, v]) => ({ question: k, answer: v, t: r.t })));
  return {
    day, plan: recs.at(-1)?.plan ?? null, records: recs,
    setsDone, setsPrescribed, adherence: setsPrescribed ? setsDone / setsPrescribed : 0,
    totalReps: recs.reduce((a, r) => a + r.reps, 0),
    unsafe: recs.filter((r) => r.verdict === 'unsafe'), uncertain: recs.filter((r) => r.verdict === 'uncertain'),
    escalations: recs.filter((r) => r.action === 'escalate' || r.action === 'flag').length,
    pain, otherAnswers, exercises, firstAt: recs[0]?.t, lastAt: recs.at(-1)?.t,
  };
}

const r0 = (x?: number) => (x === undefined ? '—' : `${Math.round(x)}°`);
const time = (iso: string) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

/** Plain-text summary for email or clipboard. */
export function reportText(r: Report): string {
  const lines = [
    `ASHWIN session report: ${r.day}${r.firstAt ? ` (${time(r.firstAt)}–${time(r.lastAt!)})` : ''}`,
    r.plan ? `Plan: ${r.plan.title}${r.plan.detail ? ` (${r.plan.detail})` : ''}${r.plan.phase ? ` · ${r.plan.phase}` : ''}` : 'Plan: —',
    '',
    `Adherence: ${r.setsDone} of ${r.setsPrescribed} prescribed sets (${Math.round(r.adherence * 100)}%), ${r.totalReps} reps in total.`,
    `Safety: ${r.unsafe.length} set(s) crossed a precaution; ${r.uncertain.length} set(s) too close to call; ${r.escalations} escalation(s).`,
    `Pain check-ins: none/mild ${r.pain.none}, moderate ${r.pain.moderate}, severe ${r.pain.severe}.`,
    '',
    'By exercise:',
    ...r.exercises.map((e) => `- ${e.label}: ${e.sets}/${e.setsGoal} sets, ${e.reps} reps; ${e.stat === 'min' ? 'straightest' : 'best'} ${e.measure} ${r0(e.best)}${e.target !== undefined ? ` (target ${r0(e.target)})` : ''}${e.limit !== undefined ? `, limit ${r0(e.limit)}` : ''}.`),
  ];
  if (r.unsafe.length) {
    lines.push('', 'Precaution events:');
    for (const s of r.unsafe) for (const f of s.flags.filter((x) => x.severity === 'safety' && x.status === 'fail')) lines.push(`- ${time(s.t)} ${s.exerciseLabel}: ${f.text} (measured ~${r0(f.measured)}, limit ${r0(f.limit)})`);
  }
  lines.push('', 'Angles are measured by a webcam on the patient\'s own computer (± about 6–15°, shown per set). Plans are research examples, not medical advice.');
  return lines.join('\n');
}
