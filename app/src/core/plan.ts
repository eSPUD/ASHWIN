// The patient's therapy choice (My Therapy settings) → a protocol card the engine understands.
// Templates hold the clinician-authored rules; the patient only picks which therapy applies,
// the operated side and the week since surgery. Exercises, reps and sets come from the template.
// ALL THERAPY TEMPLATES ARE SYNTHETIC EXAMPLES, NOT CLINICAL ADVICE.
import { ExerciseId } from './exercises';
import { Card, Template } from './protocol';

/** One step of a dose progression: applies up to and including week `to`. */
export interface DoseStep { to: number; reps: number; sets: number; perDay: number }
export interface Dose { reps: number; sets: number; perDay: number; from: number; to: number }

// Progressive loading, as in a real home programme: more reps, then more sets, fewer but harder
// sessions per day as healing allows. SYNTHETIC schedules modelled on typical programmes.
const STANDARD: DoseStep[] = [
  { to: 2, reps: 8, sets: 2, perDay: 2 }, { to: 4, reps: 10, sets: 2, perDay: 2 }, { to: 6, reps: 10, sets: 3, perDay: 2 },
  { to: 8, reps: 12, sets: 3, perDay: 1 }, { to: 12, reps: 15, sets: 3, perDay: 1 }, { to: 52, reps: 15, sets: 4, perDay: 1 },
];
const SHOULDER: DoseStep[] = [
  { to: 2, reps: 5, sets: 2, perDay: 3 }, { to: 4, reps: 8, sets: 2, perDay: 3 }, { to: 6, reps: 10, sets: 2, perDay: 2 },
  { to: 8, reps: 10, sets: 3, perDay: 2 }, { to: 12, reps: 12, sets: 3, perDay: 1 }, { to: 52, reps: 15, sets: 3, perDay: 1 },
];
const ACL: DoseStep[] = [
  { to: 2, reps: 10, sets: 2, perDay: 3 }, { to: 4, reps: 10, sets: 3, perDay: 2 }, { to: 6, reps: 12, sets: 3, perDay: 2 },
  { to: 8, reps: 15, sets: 3, perDay: 1 }, { to: 12, reps: 15, sets: 4, perDay: 1 }, { to: 52, reps: 20, sets: 4, perDay: 1 },
];
const GENTLE: DoseStep[] = [
  { to: 2, reps: 5, sets: 2, perDay: 2 }, { to: 4, reps: 8, sets: 2, perDay: 2 }, { to: 6, reps: 10, sets: 2, perDay: 2 },
  { to: 8, reps: 10, sets: 3, perDay: 1 }, { to: 12, reps: 12, sets: 3, perDay: 1 }, { to: 52, reps: 15, sets: 3, perDay: 1 },
];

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
  /** How reps, sets and sessions per day build up week by week. */
  progression: DoseStep[];
}

export const THERAPIES: TherapyOption[] = [
  {
    id: 'tha_posterior', template: 'tha', approach: 'posterior', joint: 'hip',
    title: 'Hip replacement (posterior approach)',
    summary: 'Protects the new hip from bending past 90° and from crossing the midline during the first 6 weeks.',
    exercises: ['sit_to_stand', 'squat', 'standing_hip_abduction'], progression: STANDARD,
  },
  {
    id: 'tha_anterior', template: 'tha', approach: 'anterior', joint: 'hip',
    title: 'Hip replacement (anterior approach)',
    summary: 'Fewer bending limits; avoid turning the leg outward or stepping it far behind you early on.',
    exercises: ['sit_to_stand', 'squat', 'standing_hip_abduction'], progression: STANDARD,
  },
  {
    id: 'tka', template: 'tka', approach: 'n/a', joint: 'knee',
    title: 'Knee replacement',
    summary: 'Regain a straight knee early and build bend week by week; no deep squats in the first 6 weeks.',
    exercises: ['seated_knee_extension', 'squat'], progression: STANDARD,
  },
  {
    id: 'hfx', template: 'hfx', approach: 'posterior', joint: 'hip',
    title: 'Hip fracture surgery',
    summary: 'After a partial hip replacement for a broken hip: protect the hip, practise standing up safely and rebuild balance.',
    exercises: ['sit_to_stand', 'standing_hip_abduction'], progression: GENTLE,
  },
  {
    id: 'acl', template: 'acl', approach: 'n/a', joint: 'knee',
    title: 'ACL reconstruction',
    summary: 'Get the knee fully straight early, keep squats shallow while the graft heals, and build bend week by week.',
    exercises: ['seated_knee_extension', 'squat'], progression: ACL,
  },
  {
    id: 'rcr', template: 'rcr', approach: 'n/a', joint: 'shoulder',
    title: 'Shoulder (rotator cuff) repair',
    summary: 'Keep the arm below shoulder height while the repair heals, then build range gradually.',
    exercises: ['arm_abduction'], progression: SHOULDER,
  },
  {
    id: 'tsa', template: 'tsa', approach: 'n/a', joint: 'shoulder',
    title: 'Shoulder replacement',
    summary: 'Protect the repaired tendon: arm below shoulder height and no reaching behind your back for the first 6 weeks.',
    exercises: ['arm_abduction'], progression: SHOULDER,
  },
  {
    id: 'spine', template: 'spine', approach: 'n/a', joint: 'back', noSide: true,
    title: 'Lower back (lumbar spine) surgery',
    summary: 'No bending, lifting or twisting early on: keep your back straight and let your legs do the work.',
    exercises: ['sit_to_stand', 'squat'], progression: STANDARD,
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

/** This week's dose for a therapy. */
export function doseFor(t: TherapyOption, week: number): Dose {
  let from = 1;
  for (const st of t.progression) {
    if (week <= st.to) return { reps: st.reps, sets: st.sets, perDay: st.perDay, from, to: st.to };
    from = st.to + 1;
  }
  const last = t.progression[t.progression.length - 1];
  return { ...last, from, to: last.to };
}

/** Plain-language dose, e.g. "8 reps × 2 sets, twice a day". */
export function doseText(d: Pick<Dose, 'reps' | 'sets' | 'perDay'>): string {
  const day = d.perDay === 1 ? 'once a day' : d.perDay === 2 ? 'twice a day' : `${d.perDay} times a day`;
  return `${d.reps} reps × ${d.sets} sets, ${day}`;
}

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
    // The rep target the coach counts to follows this week's dose.
    overrides: [{ id: 'reps_10', min_reps: doseFor(t, c.week).reps }],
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
