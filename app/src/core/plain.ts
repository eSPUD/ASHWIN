// Patient-facing wording: plan titles, the after-set checklist and verdict headlines.
// Pure functions over the same evaluation the rule engine produces, so the words can never
// disagree with the verdict.
import { MeasureId } from './kinematics';
import { Card, CompiledProtocol } from './protocol';
import { Evaluation, EvidenceRow, Verdict } from './rules';
import { Action } from './policy';

const SURGERY: Record<string, string> = {
  total_hip_arthroplasty: 'Hip replacement',
  total_knee_arthroplasty: 'Knee replacement',
  rotator_cuff_repair: 'Shoulder (rotator cuff) repair',
  hip_fracture_surgery: 'Hip fracture surgery',
  acl_reconstruction: 'ACL reconstruction',
  total_shoulder_arthroplasty: 'Shoulder replacement',
  lumbar_spine_surgery: 'Lower back surgery',
};
const JOINT: Record<string, string> = {
  total_hip_arthroplasty: 'hip', total_knee_arthroplasty: 'knee', rotator_cuff_repair: 'shoulder',
  hip_fracture_surgery: 'hip', acl_reconstruction: 'knee', total_shoulder_arthroplasty: 'shoulder', lumbar_spine_surgery: 'back',
};

/** e.g. "Hip replacement · right hip · week 3" and "posterior approach". */
export function planTitle(c: Card): { title: string; detail: string } {
  const surgery = SURGERY[c.surgery] ?? c.surgery.replace(/_/g, ' ');
  const joint = JOINT[c.surgery] ?? 'side';
  return {
    title: joint === 'back' ? `${surgery} · week ${c.post_op_week}` : `${surgery} · ${c.operated_side} ${joint} · week ${c.post_op_week}`,
    detail: c.approach && c.approach !== 'n/a' ? `${c.approach[0].toUpperCase()}${c.approach.slice(1)} approach` : '',
  };
}

export const WORD: Record<MeasureId, string> = {
  knee_flexion: 'knee bend',
  hip_flexion: 'hip bend',
  hip_abduction: 'leg lift to the side',
  shoulder_abduction: 'arm raise',
  shoulder_flexion: 'arm raise',
  trunk_lean: 'body lean',
};

export type Mark = 'ok' | 'bad' | 'unsure' | 'info';
export interface CheckItem { mark: Mark; text: string; rule_id: string }

const r0 = (x?: number) => (x === undefined ? '?' : String(Math.round(x)));

function line(r: EvidenceRow, stat: 'max' | 'min' | undefined): CheckItem | null {
  const w = r.measure ? WORD[r.measure as MeasureId] ?? r.measure : '';
  const L = r0(r.limit_deg), m = r0(r.measured_deg);
  const id = r.rule_id;
  if (r.status === 'not_measured' && r.type === 'hold_target') return null;
  if (r.status === 'not_measured' && r.type !== 'count_target') return { mark: 'unsure', rule_id: id, text: `The camera couldn't measure your ${w}.` };
  switch (r.type) {
    case 'precaution_ceiling':
      return r.status === 'pass' ? { mark: 'ok', rule_id: id, text: `Your ${w} stayed within your ${L}° limit.` }
        : r.status === 'fail' ? { mark: 'bad', rule_id: id, text: `Your ${w} went past your ${L}° limit (about ${m}°).` }
        : { mark: 'unsure', rule_id: id, text: `Your ${w} was too close to your ${L}° limit for the camera to be sure.` };
    case 'precaution_floor':
      if (r.measure === 'hip_abduction') {
        return r.status === 'pass' ? { mark: 'ok', rule_id: id, text: "Your operated leg didn't cross the middle of your body." }
          : r.status === 'fail' ? { mark: 'bad', rule_id: id, text: 'Your operated leg crossed the middle of your body.' }
          : { mark: 'unsure', rule_id: id, text: "I couldn't tell whether your leg crossed the middle of your body." };
      }
      return r.status === 'pass' ? { mark: 'ok', rule_id: id, text: `Your ${w} stayed above ${L}°.` }
        : r.status === 'fail' ? { mark: 'bad', rule_id: id, text: `Your ${w} went below ${L}°.` }
        : { mark: 'unsure', rule_id: id, text: `Your ${w} was too close to ${L}° to be sure.` };
    case 'rom_target':
      if (stat === 'min') {
        return r.status === 'pass' ? { mark: 'ok', rule_id: id, text: 'You straightened your knee to your goal.' }
          : r.status === 'fail' ? { mark: 'info', rule_id: id, text: `Your knee isn't fully straight yet (about ${m}° from straight).` }
          : { mark: 'unsure', rule_id: id, text: "I couldn't tell how straight your knee got." };
      }
      return r.status === 'pass' ? { mark: 'ok', rule_id: id, text: `You reached your ${L}° ${w} goal (about ${m}°).` }
        : r.status === 'fail' ? { mark: 'info', rule_id: id, text: `Not quite at your ${L}° ${w} goal yet (about ${m}°).` }
        : { mark: 'unsure', rule_id: id, text: `You were close to your ${L}° ${w} goal; hard to tell from here.` };
    case 'form_limit':
      return r.status === 'pass' ? { mark: 'ok', rule_id: id, text: `Good posture: you kept your ${w} under ${L}°.` }
        : r.status === 'fail' ? { mark: 'info', rule_id: id, text: `You leaned more than ${L}°. Try to keep your body upright.` }
        : { mark: 'unsure', rule_id: id, text: `Your ${w} was close to the ${L}° guide.` };
    case 'count_target':
      return { mark: (r.count ?? 0) >= (r.min_reps ?? 0) ? 'ok' : 'info', rule_id: id, text: `${r.count ?? 0} of ${r.min_reps} repetitions.` };
    case 'hold_target': {
      const s = `${r.hold_s} second${r.hold_s === 1 ? '' : 's'}`;
      return r.status === 'pass' ? { mark: 'ok', rule_id: id, text: `You held the end position for ${s} (${r.held_reps} of ${r.reps_evaluated} reps).` }
        : { mark: 'info', rule_id: id, text: `Hold the end position a little longer: ${s} each rep (${r.held_reps} of ${r.reps_evaluated} reps were long enough).` };
    }
    default:
      return null; // "ask" rules become check-in questions
  }
}

/** Checklist in priority order: safety first, then goals, posture, reps. */
export function checklist(ev: Evaluation, p: CompiledProtocol): CheckItem[] {
  const order = { safety: 0, progress: 1, form: 2, ask: 3 } as const;
  return [...ev.rows]
    .sort((a, b) => (a.type === 'count_target' ? 9 : order[a.severity]) - (b.type === 'count_target' ? 9 : order[b.severity]))
    .map((r) => line(r, p.rules.find((x) => x.id === r.rule_id)?.stat))
    .filter((x): x is CheckItem => !!x);
}

export const HEADLINE: Record<Verdict, { title: string; tone: 'good' | 'info' | 'warn' | 'bad' }> = {
  on_track: { title: 'Well done. That set was on track.', tone: 'good' },
  needs_work: { title: 'Good effort. One thing to work on.', tone: 'info' },
  uncertain: { title: "I couldn't be sure about that set.", tone: 'warn' },
  unsafe: { title: 'Please stop. A precaution was crossed.', tone: 'bad' },
};

/** Label for the main button after a set. */
export function nextStepLabel(action: Action, setsDone: number, setsGoal: number, hasNextExercise: boolean): string {
  if (action === 'flag') return 'Rest, then contact your physio';
  if (action === 'remeasure') return 'Try this set again';
  if (setsDone >= setsGoal) return hasNextExercise ? 'Next exercise' : 'Finish for today';
  return `Start set ${setsDone + 1} of ${setsGoal}`;
}

/**
 * Yes/no check-ins: for "Did you avoid …?" questions "yes" is the good answer; for symptom
 * questions (new numbness or weakness, dizziness) "yes" is a warning sign.
 */
export const SYMPTOM_QUESTIONS = new Set(['ask_nerve', 'ask_balance']);
export function checkinConcern(ruleId: string, answer: string): 'none' | 'caution' | 'stop' {
  if (SYMPTOM_QUESTIONS.has(ruleId)) return answer === 'yes' ? 'stop' : answer === 'no' ? 'none' : 'caution';
  return answer === 'yes' ? 'none' : 'caution';
}
export const CHECKIN_ADVICE = {
  none: 'Thank you.',
  caution: 'Please take extra care with that, and mention it to your physiotherapist.',
  stop: 'Please stop exercising for today and contact your care team. If it came on suddenly or is severe, call your emergency number.',
} as const;

export type PainLevel = 'none' | 'moderate' | 'severe';
export const PAIN_ADVICE: Record<PainLevel, string> = {
  none: 'Good. Carry on when you are ready.',
  moderate: "Take a longer rest before the next set and don't push into more pain. If pain or swelling is still up 24 hours later, drop back to last week's amount.",
  severe: "Please stop exercising for today. If the pain doesn't settle with rest, contact your care team.",
};

/** Exercise camera setup, adjusted when no side was operated on (e.g. spine surgery). */
export function setupText(setup: string, surgery: string): string {
  return surgery === 'lumbar_spine_surgery'
    ? setup.replace(/,? ?operated leg (slightly in front|nearest the lens)/g, (_m, w) => (w === 'nearest the lens' ? ', either side towards the camera' : ''))
    : setup;
}
