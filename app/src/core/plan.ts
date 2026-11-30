// The patient's therapy choice (My Therapy settings) → a protocol card the engine understands.
// Templates hold the clinician-authored rules; the patient only picks which therapy applies,
// the operated side and the week since surgery. Exercises, reps and sets come from the template.
// ALL THERAPY TEMPLATES ARE SYNTHETIC EXAMPLES, NOT CLINICAL ADVICE.
import { ExerciseId } from './exercises';
import { PHASES, REPLACED_RULES, doseFor, entryFor, phaseFor, phaseLabel, phaseRules } from './progression';
export { doseFor };
import { Card, Template } from './protocol';

export interface TherapyOption {
  id: string;
  template: 'tha' | 'tka' | 'rcr' | 'hfx' | 'acl' | 'tsa' | 'spine';
  approach: string;
  title: string;
  summary: string;
  joint: 'hip' | 'knee' | 'shoulder' | 'back';
  /** True when the operated side does not apply (e.g. spine surgery). */
  noSide?: boolean;
  exercises: ExerciseId[];

}

export const THERAPIES: TherapyOption[] = [
  {
    id: 'tha_posterior', template: 'tha', approach: 'posterior', joint: 'hip',
    title: 'Hip replacement (posterior approach)',
    summary: 'Protects the new hip from bending past 90° and from crossing the midline during the first 6 weeks.',
    exercises: ['sit_to_stand', 'squat', 'standing_hip_abduction'],
  },
  {
    id: 'tha_anterior', template: 'tha', approach: 'anterior', joint: 'hip',
    title: 'Hip replacement (anterior approach)',
    summary: 'Fewer bending limits; avoid turning the leg outward or stepping it far behind you early on.',
    exercises: ['sit_to_stand', 'squat', 'standing_hip_abduction'],
  },
  {
    id: 'tka', template: 'tka', approach: 'n/a', joint: 'knee',
    title: 'Knee replacement',
    summary: 'Regain a straight knee early and build bend week by week; no deep squats in the first 6 weeks.',
    exercises: ['seated_knee_extension', 'squat'],
  },
  {
    id: 'hfx', template: 'hfx', approach: 'posterior', joint: 'hip',
    title: 'Hip fracture surgery',
    summary: 'After a partial hip replacement for a broken hip: protect the hip, practise standing up safely and rebuild balance.',
    exercises: ['sit_to_stand', 'standing_hip_abduction'],
  },
  {
    id: 'acl', template: 'acl', approach: 'n/a', joint: 'knee',
    title: 'ACL reconstruction',
    summary: 'Get the knee fully straight early, keep squats shallow while the graft heals, and build bend week by week.',
    exercises: ['seated_knee_extension', 'squat'],
  },
  {
    id: 'rcr', template: 'rcr', approach: 'n/a', joint: 'shoulder',
    title: 'Shoulder (rotator cuff) repair',
    summary: 'Keep the arm below shoulder height while the repair heals, then build range gradually.',
    exercises: ['arm_abduction'],
  },
  {
    id: 'tsa', template: 'tsa', approach: 'n/a', joint: 'shoulder',
    title: 'Shoulder replacement',
    summary: 'Protect the repaired tendon: arm below shoulder height and no reaching behind your back for the first 6 weeks.',
    exercises: ['arm_abduction'],
  },
  {
    id: 'spine', template: 'spine', approach: 'n/a', joint: 'back', noSide: true,
    title: 'Lower back (lumbar spine) surgery',
    summary: 'No bending, lifting or twisting early on: keep your back straight and let your legs do the work.',
    exercises: ['sit_to_stand', 'squat'],
  },
];

export interface PlanChoice {
  therapy: string;
  side: 'left' | 'right';
  week: number;
}

/** New plans start in week 1 after surgery. */
export const DEFAULT_PLAN: PlanChoice = { therapy: 'tha_posterior', side: 'right', week: 1 };
export const MIN_WEEK = 1;
export const MAX_WEEK = 52;

/** Recovery phase for a week (from the progression table's phases). */
export function phaseOf(week: number): { name: string; weeks: string; description: string } {
  const p = phaseFor(week);
  return { name: p.name, weeks: phaseLabel(p), description: p.description };
}
export { PHASES };

/** Exercises the camera coaches this week (excludes "avoid" and therapist-only phases). */
export function activeExercises(t: TherapyOption, week: number): ExerciseId[] {
  return t.exercises.filter((e) => entryFor(t.id, e, week)?.mode === 'active');
}

export const PLAN_KEY = 'ashwin:plan';
/** The plan being used in this browser session (set as soon as it is chosen in My Therapy). */
export const SESSION_PLAN_KEY = 'ashwin:plan:session';

export const therapyOf = (c: PlanChoice) => THERAPIES.find((t) => t.id === c.therapy) ?? THERAPIES[0];

/** Build the protocol card the rule engine uses from the patient's choice. */
export function cardFromPlan(c: PlanChoice, templates: Map<string, Template>): Card {
  const t = therapyOf(c);
  const tpl = templates.get(t.template)!;
  return {
    card_id: `my_${t.id}_${c.side}_wk${c.week}`,
    synthetic: true,
    patient_id: 'me',
    template: t.template,
    surgery: tpl.surgery,
    approach: t.approach,
    operated_side: c.side,
    post_op_week: c.week,
    // Only exercises the progression table allows (and that are camera-coached) this week.
    exercises: activeExercises(t, c.week),
    // Template rules the phase plan replaces are switched off (incl. the generic 10-rep target).
    overrides: (REPLACED_RULES[t.id] ?? []).map((id) => ({ id, enabled: false })),
    // This phase's angle limits, targets and per-exercise rep target.
    extra_rules: t.exercises.flatMap((e) => phaseRules(t.id, e, c.week)),
  };
}

export function loadPlan(storage: Pick<Storage, 'getItem'> | undefined = globalThis.localStorage, key = PLAN_KEY): PlanChoice | null {
  try {
    const raw = storage?.getItem(key);
    if (!raw) return null;
    const p = JSON.parse(raw) as PlanChoice;
    if (!THERAPIES.some((t) => t.id === p.therapy) || !['left', 'right'].includes(p.side) || !(p.week >= MIN_WEEK && p.week <= MAX_WEEK)) return null;
    return p;
  } catch { return null; }
}

/** The plan for this session: the one chosen this session if any, otherwise the saved plan. */
export function currentPlan(
  session: Pick<Storage, 'getItem'> | undefined = globalThis.sessionStorage,
  saved: Pick<Storage, 'getItem'> | undefined = globalThis.localStorage,
): PlanChoice | null {
  return loadPlan(session, SESSION_PLAN_KEY) ?? loadPlan(saved, PLAN_KEY);
}

export function rememberForSession(p: PlanChoice, session: Pick<Storage, 'setItem'> | undefined = globalThis.sessionStorage) {
  try { session?.setItem(SESSION_PLAN_KEY, JSON.stringify(p)); } catch { /* storage unavailable */ }
}
