// The patient's therapy choice (My Therapy settings) → a protocol card the engine understands.
// Templates hold the clinician-authored rules; the patient only picks which therapy applies,
// the operated side and the week since surgery. Exercises, reps and sets come from the template.
// ALL THERAPY TEMPLATES ARE SYNTHETIC EXAMPLES, NOT CLINICAL ADVICE.
import { ExerciseId } from './exercises';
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
    id: 'hfx', template: 'hfx', approach: 'posterior', joint: 'hip',
    title: 'Hip fracture surgery',
    summary: 'After a partial hip replacement for a broken hip: protect the hip, practise standing up safely and rebuild balance.',
    exercises: ['sit_to_stand', 'standing_hip_abduction'], setsPerExercise: 3,
  },
  {
    id: 'acl', template: 'acl', approach: 'n/a', joint: 'knee',
    title: 'ACL reconstruction',
    summary: 'Get the knee fully straight early, keep squats shallow while the graft heals, and build bend week by week.',
    exercises: ['seated_knee_extension', 'squat'], setsPerExercise: 3,
  },
  {
    id: 'rcr', template: 'rcr', approach: 'n/a', joint: 'shoulder',
    title: 'Shoulder (rotator cuff) repair',
    summary: 'Keep the arm below shoulder height while the repair heals, then build range gradually.',
    exercises: ['arm_abduction'], setsPerExercise: 3,
  },
  {
    id: 'tsa', template: 'tsa', approach: 'n/a', joint: 'shoulder',
    title: 'Shoulder replacement',
    summary: 'Protect the repaired tendon: arm below shoulder height and no reaching behind your back for the first 6 weeks.',
    exercises: ['arm_abduction'], setsPerExercise: 3,
  },
  {
    id: 'spine', template: 'spine', approach: 'n/a', joint: 'back', noSide: true,
    title: 'Lower back (lumbar spine) surgery',
    summary: 'No bending, lifting or twisting early on: keep your back straight and let your legs do the work.',
    exercises: ['sit_to_stand', 'squat'], setsPerExercise: 3,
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

/** Recovery phase for a week, with a plain-language description of what that week is about. */
export function phaseOf(week: number): { name: string; weeks: string; description: string } {
  if (week <= 2) return { name: 'Early recovery', weeks: 'weeks 1–2', description: 'The first weeks are about protecting the operated area, controlling swelling and pain, and getting moving gently and often. Short, frequent sessions are better than long ones. Follow every precaution closely.' };
  if (week <= 6) return { name: 'Protected phase', weeks: 'weeks 3–6', description: 'Tissues are still healing, so movement precautions matter most now. Build up repetitions and range steadily, stay inside your limits, and stop if pain rises.' };
  if (week <= 12) return { name: 'Strengthening', weeks: 'weeks 7–12', description: 'Most early precautions have usually been lifted. The focus moves to strength, balance and moving with confidence in everyday tasks.' };
  return { name: 'Return to activity', weeks: 'week 13 onwards', description: 'Keep building strength and endurance and return to the activities you enjoy, as agreed with your physiotherapist.' };
}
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
    if (!THERAPIES.some((t) => t.id === p.therapy) || !['left', 'right'].includes(p.side) || !(p.week >= MIN_WEEK && p.week <= MAX_WEEK)) return null;
    return p;
  } catch { return null; }
}
