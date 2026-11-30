// Phase-by-phase exercise progression for each surgery (weeks 1–12), from the project's
// "Post-Surgery Physiotherapy Exercise Progression" table. Each cell becomes:
//   mode    'active' (camera-coached) · 'passive' (with a therapist, not camera-coached) · 'avoid'
//   text    the table's instruction for that phase
//   max/min angle limits the rule engine checks (from the ranges in the table)
//   target  the angle the guide outline aims for
//   rep     rep-detection thresholds when the movement arc differs from the default
// Clinical note (from the table): timelines follow criterion-based phases; individual
// progression depends on surgical technique, tissue healing, pain, swelling and the surgeon's
// restrictions. These plans are research examples, not a substitute for the care team.
import { EXERCISES, ExerciseDef, ExerciseId } from './exercises';
import { MEASURES, MeasureId } from './kinematics';
import { Rule } from './protocol';

export const CLINICAL_NOTE =
  'Rehabilitation is governed by tissue healing timelines and objective milestone criteria rather than the calendar alone. Moving to the next phase requires meeting pain, swelling, range-of-motion and movement-control benchmarks, alongside your surgeon\'s protocol.';

/** Clinical rules for safe progression (apply to every plan). */
export const CLINICAL_RULES = [
  { title: '24-hour soreness rule', text: 'Mild muscle tiredness or a dull ache during exercise is expected; sharp joint pain is a stop sign. If pain or swelling increases and stays up 24 hours after a session, drop back to the previous week\'s volume or load.' },
  { title: 'Earn added resistance', text: 'Don\'t add ankle weights, bands or dumbbells until you can move through the full range against gravity, pain-free, with good alignment and no compensations (hip hiking, trunk leaning, knees collapsing inward or shoulder shrugging).' },
];

/** Target effort (Rate of Perceived Exertion, 0–10) by phase. */
export function rpeFor(week: number): { range: string; focus: string } {
  const i = phaseFor(week).index;
  if (i <= 1) return { range: '2–4 / 10', focus: 'Easy to moderate: clean, controlled movement with no compensation.' };
  if (i <= 3) return { range: '5–6 / 10', focus: 'Moderate: controlled muscular endurance.' };
  return { range: '6–8 / 10', focus: 'Challenging: strength and everyday capacity, with strict form.' };
}

/** Red flags requiring an immediate pause and surgeon review. */
export const RED_FLAGS = [
  { group: 'Circulation or infection', text: 'Calf pain, warmth, redness or swelling that pits when pressed; fever above 101°F (38.3°C); wound drainage or spreading redness.' },
  { group: 'Mechanical', text: 'An audible "pop" followed by sudden loss of movement or weakness (e.g. a re-tear, graft failure or hip dislocation).' },
  { group: 'Nerves', text: 'New or worsening numbness, tingling or weakness down the leg (foot drop) or arm.' },
];

/** What "done" looks like at week 12 (exit criteria). */
export const EXIT_CRITERIA: Record<string, string> = {
  tha_posterior: 'Climbing stairs without a rail, a level pelvis when standing on one leg, and pain at or below 2/10.',
  tha_anterior: 'An even stride without pinching at the front of the hip, and standing on one leg for 30 seconds or more.',
  tka: 'Active knee movement from 0° to 120° or more, swelling within 1 cm of the other knee, and stairs one foot per step.',
  hfx: 'Moving safely from a walker to a cane, or walking in the community without a limp.',
  acl: 'A quiet knee (no swelling), full straightening matching the other side, and at least 80% thigh strength symmetry before running.',
  rcr: 'Pain-free active lifting to 140° or more in the scapular plane without hitching the shoulder.',
  tsa: 'Smooth shoulder-blade rhythm, active lifting to 130°–140°, and comfortable light overhead reaching.',
  spine: 'Hip-hinging without bending the lower back, and brisk walking for 30+ minutes without leg symptoms.',
};

export interface PhaseDose { sets: number; reps: number; note?: string; /** Seconds to hold the end position (overrides the exercise default). */ hold?: number }
/** Master Exercise Dosage, by phase (weeks 1–2, 3–4, 5–6, 7–8, 9–12). */
export const DOSAGE: Record<ExerciseId, PhaseDose[]> = {
  sit_to_stand: [{ sets: 2, reps: 6 }, { sets: 3, reps: 10 }, { sets: 3, reps: 10 }, { sets: 3, reps: 12 }, { sets: 4, reps: 15, note: 'or weighted, 8–10 reps' }],
  squat: [{ sets: 2, reps: 8, note: 'mini-arc' }, { sets: 2, reps: 10, note: 'mini-arc' }, { sets: 3, reps: 10 }, { sets: 3, reps: 12 }, { sets: 3, reps: 15, note: 'or goblet load, 8–12 reps' }],
  standing_hip_abduction: [{ sets: 2, reps: 10, hold: 2 }, { sets: 2, reps: 10, hold: 2 }, { sets: 3, reps: 12 }, { sets: 3, reps: 15 }, { sets: 3, reps: 20, note: 'with band or cuff' }],
  seated_knee_extension: [{ sets: 3, reps: 10, hold: 2 }, { sets: 3, reps: 15, hold: 2 }, { sets: 3, reps: 10, note: '3 s lowering' }, { sets: 3, reps: 12, note: '3 s lowering' }, { sets: 3, reps: 12, note: '3 s lowering' }],
  arm_abduction: [{ sets: 2, reps: 10, note: 'passive / assisted' }, { sets: 3, reps: 10, note: 'passive / assisted' }, { sets: 3, reps: 10 }, { sets: 3, reps: 12 }, { sets: 3, reps: 15 }],
};
/** Surgery-specific doses from the detailed protocols. */
const DOSE_OVERRIDES: Record<string, Partial<Record<ExerciseId, (PhaseDose | undefined)[]>>> = {
  hfx: { sit_to_stand: [undefined, undefined, undefined, undefined, { sets: 3, reps: 15, note: '3 s up, 3 s down' }] },
  spine: { sit_to_stand: [undefined, undefined, undefined, undefined, { sets: 3, reps: 20, note: 'endurance' }] },
};

/** This week's sets × reps for an exercise in a therapy. */
export function doseFor(therapy: string, ex: ExerciseId, week: number): PhaseDose {
  const i = phaseFor(week).index;
  return DOSE_OVERRIDES[therapy]?.[ex]?.[i] ?? DOSAGE[ex][i];
}
export const doseLabel = (d: PhaseDose) => `${d.sets} × ${d.reps}${d.note ? ` (${d.note})` : ''}`;

/**
 * Seconds to hold the end position of each rep this week ("time at position"): this week's
 * instruction when it names a hold, else the dose table, else the exercise default (1 s, a design
 * choice). Hold times are shown once, from here, so the screen never shows two different values.
 */
export function holdFor(therapy: string, ex: ExerciseId, week: number): number {
  return entryFor(therapy, ex, week)?.hold ?? doseFor(therapy, ex, week).hold ?? EXERCISES[ex].holdS;
}

export interface Phase { index: number; from: number; to: number; name: string; description: string }

export const PHASES: Phase[] = [
  { index: 0, from: 1, to: 2, name: 'Protection & Early Mobility', description: 'Protect the operated area, control pain and swelling, and get moving gently and often. Safe transfers and supported, small movements come first.' },
  { index: 1, from: 3, to: 4, name: 'Controlled ROM & Activation', description: 'Regain range of motion within your limits and wake the muscles up, usually with support from a counter, chair or walker.' },
  { index: 2, from: 5, to: 6, name: 'Early Strengthening', description: 'Start strengthening: less hand support, slower lowering, and slightly more range as healing allows.' },
  { index: 3, from: 7, to: 8, name: 'Progressive Loading', description: 'Add load step by step (lower seats, slow tempo, light weights or bands) while keeping any remaining precautions.' },
  { index: 4, from: 9, to: 12, name: 'Functional Strength & Endurance', description: 'Build strength and endurance for everyday life: more repetitions, light resistance and harder variations once your team clears them.' },
];

/** Phase for a week; weeks past 12 stay in the last phase. */
export const phaseFor = (week: number): Phase => PHASES.find((p) => week <= p.to) ?? PHASES[PHASES.length - 1];
export const phaseLabel = (p: Phase) => (p.index === PHASES.length - 1 ? `weeks ${p.from}–${p.to}+` : `weeks ${p.from}–${p.to}`);

export type Mode = 'active' | 'passive' | 'avoid';
export interface PhaseEntry {
  mode: Mode;
  text: string;
  max?: Partial<Record<MeasureId, number>>;
  min?: Partial<Record<MeasureId, number>>;
  target?: { measure: MeasureId; value: number; stat?: 'max' | 'min' };
  rep?: { enter: number; exit: number };
  /** Seconds to hold the end position, when this week's instruction names one (wins over the dose table). */
  hold?: number;
}

/** Key precautions per surgery (the table's second column). */
export const KEY_PRECAUTIONS: Record<string, string> = {
  tha_posterior: 'No hip flexion >90°, no adduction across the midline, no internal rotation (weeks 1–6, sometimes up to 12).',
  tha_anterior: 'Avoid combined hip over-extension and external rotation (weeks 1–6); avoid aggressive straight-leg raises that irritate the front of the hip.',
  tka: 'Milestones: 0° extension and ≥90° flexion by week 2; 105°–115° by week 6; ≥120° by week 12. Full straightening early prevents a bent-knee limp.',
  hfx: 'Your weight-bearing status (as tolerated vs partial) sets the pace; follow your surgeon\'s approach precautions. High risk of deconditioning, so keep moving.',
  acl: 'Keep loaded open-chain knee extension to the 90°–45° arc until week 8 (the graft is weakest around weeks 6–10). With a meniscus repair, squats stay ≤90° and weight-bearing limits apply for 4–6 weeks.',
  rcr: 'Sling for 4–6 weeks and zero active lifting for the first 6 weeks: tendon-to-bone healing takes 8–12 weeks.',
  tsa: 'Protect the subscapularis repair: limit outward rotation to 20°–30°, no reaching behind your back for 6 weeks, and don\'t push up from chairs with the operated arm.',
  spine: 'Strict "BLT" rules for 6–12 weeks: no Bending (lower-back flexion), no Lifting over 10–15 lb, no Twisting.',
};

type Table = Record<string, Partial<Record<ExerciseId, PhaseEntry[]>>>;

export const PROGRESSION: Table = {
  tha_posterior: {
    sit_to_stand: [
      { mode: 'active', text: 'From an elevated chair (20–22 in) with armrests; push through your hands; keep hip flexion under 90°.', max: { hip_flexion: 90 } },
      { mode: 'active', text: 'Standard chair height with light hand support; focus on symmetrical weight-bearing.', max: { hip_flexion: 90 } },
      { mode: 'active', text: 'Unassisted with arms crossed over your chest; controlled lowering.', max: { hip_flexion: 90 } },
      { mode: 'active', text: 'From a slightly lower seat (staying under 90° at the hip) with 3-second lowering.', max: { hip_flexion: 90 } },
      { mode: 'active', text: 'Holding a 5–10 lb dumbbell or with a staggered stance, if your precautions are lifted.' },
    ],
    squat: [
      { mode: 'avoid', text: 'Not yet indicated: focus on safe transfers and weight shifts.' },
      { mode: 'active', text: 'Mini-squats at the kitchen counter (30°–45° flexion); keep knees aligned.', max: { knee_flexion: 45, hip_flexion: 45 } },
      { mode: 'active', text: 'Unassisted mini-squats up to 45°–60° flexion; maintain upright torso.', max: { knee_flexion: 60, hip_flexion: 60 } },
      { mode: 'active', text: 'Squat to 60°–75° (wall sit or free), never exceeding 90° hip flexion.', max: { knee_flexion: 75, hip_flexion: 90 } },
      { mode: 'active', text: 'Squat to 80°–90° (deeper only once your surgeon lifts the 90° rule).', max: { knee_flexion: 90 } },
    ],
    standing_hip_abduction: [
      { mode: 'avoid', text: 'Lying down only: heel slides and abduction on the bed.' },
      { mode: 'active', text: 'Holding the counter, 20°–30° with a strictly upright torso.', max: { hip_abduction: 30 }, target: { measure: 'hip_abduction', value: 20 } },
      { mode: 'active', text: 'Fingertip balance with a 2-second hold at the end of the range.', target: { measure: 'hip_abduction', value: 25 }, hold: 2 },
      { mode: 'active', text: 'With a 2–3 lb ankle cuff or a light loop band above the knees.', target: { measure: 'hip_abduction', value: 25 } },
      { mode: 'active', text: 'Lateral band walks and single-leg stance holds (20–30 seconds).', target: { measure: 'hip_abduction', value: 25 } },
    ],
  },
  tha_anterior: {
    sit_to_stand: [
      { mode: 'active', text: 'Standard chair height using armrests/walker as needed for balance; no 90° flexion limit.' },
      { mode: 'active', text: 'Standard chair with minimal hand support; emphasise gluteal activation.' },
      { mode: 'active', text: 'Unassisted from standard chair; slow 3-second descent.' },
      { mode: 'active', text: 'Low chair sit-to-stand or staggered-stance sit-to-stand.' },
      { mode: 'active', text: 'Weighted goblet sit-to-stand, or single-leg sit-to-stand to a high box.' },
    ],
    squat: [
      { mode: 'active', text: 'Supported weight shifts and shallow mini-squats (20°–30°) at a counter as tolerated.', max: { knee_flexion: 30 } },
      { mode: 'active', text: 'Counter-supported mini-squats to 45°–60° flexion; watch for pinching at the front of the hip.', max: { knee_flexion: 60 } },
      { mode: 'active', text: 'Unassisted bodyweight squats to 60°–75°; focus on hip hinge and glute drive.', max: { knee_flexion: 75 } },
      { mode: 'active', text: 'Full-depth bodyweight squats (to 90° knee flexion) or wall sits.', max: { knee_flexion: 90 } },
      { mode: 'active', text: 'Goblet squat (10–20 lb) and shallow split squats (keep the rear hip near neutral).' },
    ],
    standing_hip_abduction: [
      { mode: 'avoid', text: 'Caution with active abduction: use gentle supine abduction.' },
      { mode: 'active', text: 'Standing at the counter to 25°–30°, toes strictly forward.', max: { hip_abduction: 30 }, target: { measure: 'hip_abduction', value: 25 } },
      { mode: 'active', text: 'Supported or freestanding; full pain-free range with a slow return.', target: { measure: 'hip_abduction', value: 25 } },
      { mode: 'active', text: 'Light resistance band around the ankles; keep the leg slightly forward of the midline to avoid over-extending the hip.', target: { measure: 'hip_abduction', value: 25 } },
      { mode: 'active', text: 'Moderate resistance band abduction, lateral band walks, and single-leg stance stability.', target: { measure: 'hip_abduction', value: 25 } },
    ],
  },
  tka: {
    seated_knee_extension: [
      { mode: 'active', text: 'Active-assisted or short-arc quad (30° to 0°) over a bolster, holding 5 seconds at full straightening.', target: { measure: 'knee_flexion', value: 0, stat: 'min' }, rep: { enter: 12, exit: 22 }, hold: 5 },
      { mode: 'active', text: 'Unweighted full-arc seated knee extension (90° to 0°); pause 2 seconds at full straightening.', target: { measure: 'knee_flexion', value: 0, stat: 'min' }, hold: 2 },
      { mode: 'active', text: 'With a 1–2 lb ankle cuff (stop if warmth or swelling spikes).', target: { measure: 'knee_flexion', value: 0, stat: 'min' } },
      { mode: 'active', text: 'With a 3–5 lb ankle cuff or a light leg-extension machine, 3-second lowering.', target: { measure: 'knee_flexion', value: 0, stat: 'min' } },
      { mode: 'active', text: 'With 5–10 lb to build the thigh muscle, slow 3-second lowering.', target: { measure: 'knee_flexion', value: 0, stat: 'min' } },
    ],
    squat: [
      { mode: 'avoid', text: 'Not yet indicated: focus on sit-to-stand transfers and weight shifts.' },
      { mode: 'active', text: 'Counter mini-squats (30°–45°) with weight equal on both legs (it is natural to favour the other leg).', max: { knee_flexion: 45 } },
      { mode: 'active', text: 'Unassisted mini-squats to 45°–60° flexion; watch for next-day joint swelling.', max: { knee_flexion: 60 } },
      { mode: 'active', text: 'Bodyweight squats to 60°–75° plus 30-second wall sits.', max: { knee_flexion: 75 } },
      { mode: 'active', text: 'Squats to 75°–90° (avoid deep kneeling and pivoting) with light dumbbells, plus step-ups and step-downs.', max: { knee_flexion: 90 } },
    ],
  },
  hfx: {
    sit_to_stand: [
      { mode: 'active', text: 'High seat with armrests and walker; use your arms to offload the operated leg per weight-bearing orders.', max: { hip_flexion: 90 } },
      { mode: 'active', text: 'Elevated or standard firm chair with walker/armrests; gradually increase loading of the operated leg.', max: { hip_flexion: 90 } },
      { mode: 'active', text: 'Standard chair with light hand support on armrests or thighs.', max: { hip_flexion: 90 } },
      { mode: 'active', text: 'Unassisted sit-to-stand from standard chair height (once full weight-bearing is cleared).', max: { hip_flexion: 90 } },
      { mode: 'active', text: 'Slow tempo (3 seconds up, 3 seconds down) for endurance.' },
    ],
    standing_hip_abduction: [
      { mode: 'avoid', text: 'Avoid standing abduction: do supine glute sets and assisted abduction instead.' },
      { mode: 'active', text: 'Supported at the walker to 15°–20° (skip this if your greater trochanter was repaired).', max: { hip_abduction: 20 }, target: { measure: 'hip_abduction', value: 15 } },
      { mode: 'active', text: 'Supported at walker/counter; pain-free range to 25°–30° without hip hiking.', max: { hip_abduction: 30 }, target: { measure: 'hip_abduction', value: 25 } },
      { mode: 'active', text: 'Supported standing abduction with a 1–2 lb ankle weight or light resistance band.', target: { measure: 'hip_abduction', value: 25 } },
      { mode: 'active', text: 'Moderate band resistance plus side-stepping along the counter.', target: { measure: 'hip_abduction', value: 25 } },
    ],
  },
  acl: {
    seated_knee_extension: [
      { mode: 'avoid', text: 'Avoid open-chain extension: do quad sets and heel props for full 0° extension instead.' },
      { mode: 'active', text: 'Unweighted seated knee extension restricted to the 90°–45° arc only.', min: { knee_flexion: 45 }, target: { measure: 'knee_flexion', value: 45, stat: 'min' }, rep: { enter: 62, exit: 75 } },
      { mode: 'active', text: 'Light resistance (2–5 lb) restricted to the 90°–45° arc.', min: { knee_flexion: 45 }, target: { measure: 'knee_flexion', value: 45, stat: 'min' }, rep: { enter: 62, exit: 75 } },
      { mode: 'active', text: 'Progress resistance in the 90°–45° arc; unweighted full 90°–0° arc starts at week 8.', min: { knee_flexion: 45 }, target: { measure: 'knee_flexion', value: 45, stat: 'min' }, rep: { enter: 62, exit: 75 } },
      { mode: 'active', text: 'Progressive machine or ankle-weight loading through 90°–0° (cap resistance per graft protocol).', target: { measure: 'knee_flexion', value: 0, stat: 'min' } },
    ],
    squat: [
      { mode: 'active', text: 'Weight shifts and double-leg mini-squats (0°–30° flexion), in your brace as tolerated.', max: { knee_flexion: 30 } },
      { mode: 'active', text: 'Double-leg mini-squats to 45°–60° flexion; don\'t let the knee collapse inward.', max: { knee_flexion: 60 } },
      { mode: 'active', text: 'Bodyweight squats to 60°–75° plus wall sits (3 × 45 s); ≤90° if the meniscus was repaired.', max: { knee_flexion: 75 } },
      { mode: 'active', text: 'Squats to 75°–90° plus split squats and slow 4-inch step-downs.', max: { knee_flexion: 90 } },
      { mode: 'active', text: 'Goblet squats (moderate load) to 90° plus single-leg mini-squats (45°–60°).', max: { knee_flexion: 90 } },
    ],
  },
  rcr: {
    arm_abduction: [
      { mode: 'avoid', text: 'No active or assisted abduction: pendulum swings and passive movement by your therapist only.' },
      { mode: 'passive', text: 'Passive abduction in the scapular plane up to 90° by your therapist or a pulley; the arm stays relaxed.' },
      { mode: 'active', text: 'Active-assisted abduction (cane/stick or wall slides in the scapular plane) up to 90°–120°.', max: { shoulder_abduction: 120 }, target: { measure: 'shoulder_abduction', value: 90 } },
      { mode: 'active', text: 'Active abduction against gravity in the scapular plane up to 90°–110°; go back to assisted if you start shrugging.', max: { shoulder_abduction: 110 }, target: { measure: 'shoulder_abduction', value: 90 } },
      { mode: 'active', text: 'Full pain-free active abduction (120°–150°) plus gentle wall isometrics (5-second holds); weights usually wait until week 12+.', target: { measure: 'shoulder_abduction', value: 130 } },
    ],
  },
  tsa: {
    arm_abduction: [
      { mode: 'passive', text: 'Passive lying-down abduction in the scapular plane up to 90°, with a folded towel under the elbow so the arm never drops behind you.' },
      { mode: 'active', text: 'Passive to active-assisted abduction (cane/pulley in the scapular plane) progressing to 110°–120°.', max: { shoulder_abduction: 120 }, target: { measure: 'shoulder_abduction', value: 110 } },
      { mode: 'active', text: 'Lying-down active abduction progressing to upright active-assisted/active abduction, up to 110°–120°.', max: { shoulder_abduction: 120 }, target: { measure: 'shoulder_abduction', value: 110 } },
      { mode: 'active', text: 'Upright active abduction up to 120°–140° with controlled 3-second lowering.', max: { shoulder_abduction: 140 }, target: { measure: 'shoulder_abduction', value: 120 } },
      { mode: 'active', text: 'Scapular-plane abduction with a 1–2 lb dumbbell, then light resistance bands in weeks 10–12.', target: { measure: 'shoulder_abduction', value: 130 } },
    ],
  },
  spine: {
    sit_to_stand: [
      { mode: 'active', text: 'High chair with armrests; hinge at the hips keeping the lower back rigid and neutral.', max: { trunk_lean: 30 } },
      { mode: 'active', text: 'Standard height with light hand support; breathe out and gently draw your navel in before standing.', max: { trunk_lean: 30 } },
      { mode: 'active', text: 'Unassisted from standard height; hip-hinge mechanics with zero lower-back rounding.', max: { trunk_lean: 35 } },
      { mode: 'active', text: 'Lower seat height or slow 3-second lowering while keeping the spine braced and neutral.', max: { trunk_lean: 40 } },
      { mode: 'active', text: 'For endurance (3 × 15–20) with a strictly neutral spine; stay within your lifting limits.', max: { trunk_lean: 45 } },
    ],
    squat: [
      { mode: 'avoid', text: 'Avoid squatting: focus on walking and neutral-spine sit-to-stand transfers.' },
      { mode: 'avoid', text: 'Avoid squatting: continue core bracing and hip-hinge awareness.' },
      { mode: 'active', text: 'Supported counter mini-squats (30°–45° knee flexion) with an upright torso and braced core.', max: { knee_flexion: 45, trunk_lean: 30 } },
      { mode: 'active', text: 'Unassisted bodyweight squats to 45°–60° flexion or supported wall sits (neutral spine against the wall).', max: { knee_flexion: 60, trunk_lean: 35 } },
      { mode: 'active', text: 'Bodyweight squats to 60°–75° flexion or split squats (avoid heavy loading through the spine).', max: { knee_flexion: 75, trunk_lean: 40 } },
    ],
  },
};

/** Template rules a progression-driven plan replaces (so limits are not double-counted). */
export const REPLACED_RULES: Record<string, string[]> = {
  tha_posterior: ['prec_hip_flex_90', 'rom_abd_early', 'rom_abd_late', 'reps_10'],
  tha_anterior: ['rom_abd_early', 'rom_abd_late', 'reps_10'],
  tka: ['prec_knee_flex_deep', 'rom_flex_wk2', 'rom_flex_wk6', 'rom_ext', 'reps_10'],
  hfx: ['prec_hip_flex_90', 'rom_abd', 'reps_10'],
  acl: ['prec_squat_60', 'prec_squat_90', 'rom_ext', 'rom_flex_early', 'rom_flex_late', 'reps_10'],
  rcr: ['prec_sh_abd_90', 'rom_sh_abd_late', 'reps_10'],
  tsa: ['prec_sh_abd_90', 'rom_sh_abd_mid', 'rom_sh_abd_late', 'reps_10'],
  spine: ['prec_trunk_bend', 'form_trunk_late', 'prec_squat_depth', 'reps_10'],
};

/** Knee flexion milestones for knee replacement by phase (≥90° by wk 2, 105°–115° by wk 6, ≥120° by wk 12). */
const TKA_FLEX_GOAL = [90, 100, 105, 115, 120];

export function entryFor(therapy: string, ex: ExerciseId, week: number): PhaseEntry | undefined {
  return PROGRESSION[therapy]?.[ex]?.[phaseFor(week).index];
}

const plainWord: Record<MeasureId, string> = {
  knee_flexion: 'knee bend', hip_flexion: 'hip bend', hip_abduction: 'leg lift to the side',
  shoulder_abduction: 'arm raise', shoulder_flexion: 'arm raise', trunk_lean: 'forward lean',
};

/** Rules for this phase, scoped to the exercise, that the engine checks during a set. */
export function phaseRules(therapy: string, ex: ExerciseId, week: number): Rule[] {
  const e = entryFor(therapy, ex, week);
  if (!e || e.mode !== 'active') return [];
  const ph = phaseFor(week);
  const out: Rule[] = [];
  for (const [m, v] of Object.entries(e.max ?? {}) as [MeasureId, number][]) {
    out.push({
      id: `ph_${ex}_${m}_max`, type: 'precaution_ceiling', measure: m, side: MEASURES[m].axial ? 'both' : 'operated', stat: 'max',
      limit_deg: v, exercises: [ex], text: `This phase (${phaseLabel(ph)}): keep your ${plainWord[m]} under ${v} degrees.`,
    });
  }
  for (const [m, v] of Object.entries(e.min ?? {}) as [MeasureId, number][]) {
    out.push({
      id: `ph_${ex}_${m}_min`, type: 'precaution_floor', measure: m, side: 'operated', stat: 'max',
      limit_deg: v, exercises: [ex], text: `This phase (${phaseLabel(ph)}): don't straighten past ${v} degrees of ${plainWord[m]}.`,
    });
  }
  if (e.target) {
    const stat = e.target.stat ?? 'max';
    out.push({
      id: `ph_${ex}_${e.target.measure}_goal`, type: 'rom_target', measure: e.target.measure, side: 'operated', stat,
      target_deg: e.target.value, exercises: [ex],
      text: stat === 'min'
        ? (e.target.value === 0 ? 'Straighten the operated knee fully.' : `Straighten the knee to about ${e.target.value} degrees (not further).`)
        : `Aim for about ${e.target.value} degrees of ${plainWord[e.target.measure]}.`,
    });
  }
  const dose = doseFor(therapy, ex, week);
  out.push({ id: `ph_${ex}_reps`, type: 'count_target', side: 'operated', stat: 'max', min_reps: dose.reps, exercises: [ex], text: `${dose.reps} repetitions per set.` });
  const hold = holdFor(therapy, ex, week);
  out.push({ id: `ph_${ex}_hold`, type: 'hold_target', side: 'operated', stat: 'max', hold_s: hold, exercises: [ex], text: `Hold the end position for ${hold} second${hold === 1 ? '' : 's'} each repetition.` });
  // The bend goal only applies when the exercise moves through that range (not the short-arc phase).
  if (therapy === 'tka' && ex === 'seated_knee_extension' && !e.rep) {
    const g = TKA_FLEX_GOAL[ph.index];
    out.push({ id: 'ph_tka_flex_goal', type: 'rom_target', measure: 'knee_flexion', side: 'operated', stat: 'max', target_deg: g, exercises: [ex], text: `Bend the operated knee to at least ${g} degrees at the start of each rep${g > 90 ? ' (slide the foot back under the chair)' : ''}.` });
  }
  return out;
}

/** The exercise definition for this phase (e.g. short-arc or 90°–45° arc rep detection). */
export function exerciseForPhase(def: ExerciseDef, e?: PhaseEntry): ExerciseDef {
  return e?.rep ? { ...def, enter: e.rep.enter, exit: e.rep.exit } : def;
}
