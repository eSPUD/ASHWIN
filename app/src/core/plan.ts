// The patient's therapy choice (My Therapy settings) → a protocol card the engine understands.
// Templates hold the clinician-authored rules; the patient only picks which therapy applies,
// the operated side and the week since surgery. Exercises, reps and sets come from the template.
// ALL THERAPY TEMPLATES ARE SYNTHETIC EXAMPLES, NOT CLINICAL ADVICE.
import { ExerciseId } from './exercises';
import { Card, Template } from './protocol';

export interface TherapyOption {
  id: string;
  template: 'tha' | 'tka' | 'rcr';
  approach: string;
  title: string;
  summary: string;
  joint: 'hip' | 'knee' | 'shoulder';
  exercises: ExerciseId[];
  setsPerExercise: number;
}

export const THERAPIES: TherapyOption[] = [
  {
    id: 'tha_posterior', template: 'tha', approach: 'posterior', joint: 'hip',
    title: 'Hip replacement (posterior approach)',
    summary: 'Protects the new hip from bending past 90° and from crossing the midline during the first 6 weeks.',
    exercises: ['sit_to_stand', 'squat', 'standing_hip_abduction'], setsPerExercise: 3,
  },
  {
    id: 'tha_anterior', template: 'tha', approach: 'anterior', joint: 'hip',
    title: 'Hip replacement (anterior approach)',
    summary: 'Fewer bending limits; avoid turning the leg outward or stepping it far behind you early on.',
    exercises: ['sit_to_stand', 'squat', 'standing_hip_abduction'], setsPerExercise: 3,
  },
  {
    id: 'tka', template: 'tka', approach: 'n/a', joint: 'knee',
    title: 'Knee replacement',
    summary: 'Regain a straight knee early and build bend week by week; no deep squats in the first 6 weeks.',
    exercises: ['seated_knee_extension', 'squat'], setsPerExercise: 3,
  },
  {
    id: 'rcr', template: 'rcr', approach: 'n/a', joint: 'shoulder',
    title: 'Shoulder (rotator cuff) repair',
    summary: 'Keep the arm below shoulder height while the repair heals, then build range gradually.',
    exercises: ['arm_abduction'], setsPerExercise: 3,
  },
];

export interface PlanChoice {
  therapy: string;
  side: 'left' | 'right';
  week: number;
}

export const DEFAULT_PLAN: PlanChoice = { therapy: 'tha_posterior', side: 'right', week: 3 };
export const PLAN_KEY = 'ashwin:plan';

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
    exercises: t.exercises,
    overrides: [],
    extra_rules: [],
  };
}

export function loadPlan(storage: Pick<Storage, 'getItem'> | undefined = globalThis.localStorage): PlanChoice | null {
  try {
    const raw = storage?.getItem(PLAN_KEY);
    if (!raw) return null;
    const p = JSON.parse(raw) as PlanChoice;
    if (!THERAPIES.some((t) => t.id === p.therapy) || !['left', 'right'].includes(p.side) || !(p.week >= 0 && p.week <= 52)) return null;
    return p;
  } catch { return null; }
}
