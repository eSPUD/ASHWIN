import { describe, expect, it } from 'vitest';
import { SetRecorder, median } from '../src/core/recorder';
import { EXERCISES } from '../src/core/exercises';
import { compile } from '../src/core/protocol';
import { evaluate } from '../src/core/rules';
import { FrameMeasures } from '../src/core/kinematics';
import { card, tpl } from './helpers';

/** Feed a squat rep (knee & hip angle curve peaking at `peak`) through the recorder; optional spike frames. */
function runRep(peak: number, spikes: number[] = [], spikeSize = 30) {
  const rec = new SetRecorder({ exercise: EXERCISES.squat, primarySide: 'left', externalSegmentation: true });
  const N = 60;
  for (let i = 0; i < N; i++) {
    const a = peak * Math.sin((Math.PI * i) / (N - 1)) + (spikes.includes(i) ? spikeSize : 0);
    const m: FrameMeasures = { 'knee_flexion:left': { value: a, vis: 0.95 }, 'hip_flexion:left': { value: a * 0.9, vis: 0.95 }, 'trunk_lean:left': { value: 15, vis: 0.95 } };
    if (i === 0) rec.beginRep(0);
    rec.push({ t: i / 30, measures: m, yawDeg: 90 });
  }
  return rec.endRep(N / 30);
}
const verdict = (rep: ReturnType<typeof runRep>) => evaluate(compile({ ...card('tka_wk2_left'), overrides: [{ id: 'reps_10', min_reps: 1 }] }, tpl('tka'), 'squat'), [rep]).overall;

describe('spike-proof rep peaks (5-frame running median)', () => {
  it('median ignores one wild value', () => {
    expect(median([10, 90, 20, 30, 25])).toBe(25);
  });
  it('a one- or two-frame glitch no longer turns a safe rep into "too deep"', () => {
    // A 60° squat is safe under the 90° week-2 knee limit; a 30° spike near the bottom used to cross it.
    expect(verdict(runRep(60))).toBe('on_track');
    expect(verdict(runRep(60, [30]))).toBe('on_track');
    expect(verdict(runRep(60, [30, 31]))).toBe('on_track');
    expect(runRep(60, [30]).extremes['knee_flexion:left']!.max.value).toBeLessThan(62);
  });
  it('a genuinely deep rep is still caught', () => {
    expect(verdict(runRep(112))).toBe('unsafe');
  });
});
