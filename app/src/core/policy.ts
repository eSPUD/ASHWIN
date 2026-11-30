// Agent policy: map the gated evidence to one auditable action.
//   clear     — every safety rule passed with its error band inside the limit
//   flag      — a precaution was confidently exceeded: tell the patient to ease off
//   remeasure — too close to call, and the dominant δ term is fixable by the patient
//   escalate  — too close to call even under good conditions, or re-measures exhausted
import { EXERCISES, ExerciseId } from './exercises';
import { MEASURES, MeasureId } from './kinematics';
import { Evaluation, EvidenceRow } from './rules';

export type Action = 'clear' | 'flag' | 'remeasure' | 'escalate';

export interface Decision {
  action: Action;
  /** Deterministic, patient-facing instruction (spoken immediately, before any VLM). */
  instruction: string;
  rule_id?: string;
  cause?: string;
  questions: string[];
}

export const MAX_REMEASURES = 2;

const label = (m?: string) => (m ? MEASURES[m as MeasureId]?.label ?? m : 'movement');

export function decide(ev: Evaluation, exercise: ExerciseId, remeasuresSoFar: number): Decision {
  const questions = ev.rows.filter((r) => r.status === 'ask').map((r) => r.text);
  const safety = ev.rows.filter((r) => r.severity === 'safety');
  const failed = safety.find((r) => r.status === 'fail');
  if (failed) {
    return {
      action: 'flag', rule_id: failed.rule_id, questions,
      instruction: `Please ease off: your ${label(failed.measure)} reached about ${fmt(failed.measured_deg)} degrees, past your ${fmt(failed.limit_deg)} degree limit. Stop this exercise and let your physiotherapist know.`,
    };
  }
  if (ev.reps === 0 && remeasuresSoFar < MAX_REMEASURES) {
    return { action: 'remeasure', questions, instruction: `I didn't see any complete repetitions. ${EXERCISES[exercise].setup} Then start the set again.` };
  }
  const unsure = safety.find((r) => r.status === 'uncertain' || r.status === 'not_measured');
  if (unsure) {
    const fix = fixFor(unsure, exercise);
    if (fix && remeasuresSoFar < MAX_REMEASURES) {
      return { action: 'remeasure', rule_id: unsure.rule_id, cause: unsure.cause, questions, instruction: `I can't measure your ${label(unsure.measure)} reliably yet. ${fix} Then do the set again.` };
    }
    return {
      action: 'escalate', rule_id: unsure.rule_id, cause: unsure.cause, questions,
      instruction:
        unsure.measured_deg !== undefined
          ? `Your ${label(unsure.measure)} was about ${fmt(unsure.measured_deg)} degrees, too close to your ${fmt(unsure.limit_deg)} degree limit for a webcam to call. Please keep well inside the limit and check this movement with your physiotherapist.`
          : `I couldn't measure your ${label(unsure.measure)} on camera. Please check this exercise with your physiotherapist.`,
    };
  }
  const unmeasured = ev.rows.find((r) => (r.severity === 'form' || r.severity === 'progress') && (r.status === 'uncertain' || r.status === 'not_measured'));
  if (unmeasured) {
    const fix = fixFor(unmeasured, exercise);
    if (fix && remeasuresSoFar < MAX_REMEASURES) {
      return { action: 'remeasure', rule_id: unmeasured.rule_id, cause: unmeasured.cause, questions, instruction: `Your precautions look fine, but I couldn't measure your ${label(unmeasured.measure)} well enough to check your target. ${fix} Then do the set again.` };
    }
    return { action: 'clear', rule_id: unmeasured.rule_id, cause: unmeasured.cause, questions, instruction: `All precautions were respected within measurement error, but I couldn't check your ${label(unmeasured.measure)} target on camera.` };
  }
  return { action: 'clear', questions, instruction: 'All precautions were respected within measurement error.' };
}

function fixFor(r: EvidenceRow, exercise: ExerciseId): string | null {
  const view = EXERCISES[exercise].view;
  switch (r.cause) {
    case 'out_of_plane':
      return view === 'side' ? 'Turn so your side faces the camera, with the operated leg nearest the lens.' : 'Turn to face the camera directly.';
    case 'visibility':
    case 'low_visibility':
    case 'not_detected':
      return view === 'side'
        ? 'Make sure your operated leg is the one nearest the camera, and step back so your whole body, including your feet, is in the frame.'
        : 'Step back so your whole body, including your feet, is in the frame, and make sure the room is well lit.';
    case 'jitter':
      return 'Move a little more slowly and pause for a moment at the top of each repetition.';
    default:
      return null; // intrinsic error or range end: re-measuring will not help
  }
}

const fmt = (x?: number) => (x === undefined ? '?' : String(Math.round(x)));
