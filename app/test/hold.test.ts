import { describe, expect, it } from 'vitest';
import { HoldTimer, SetRecorder } from '../src/core/recorder';
import { EXERCISES } from '../src/core/exercises';
import { evaluate } from '../src/core/rules';
import { CompiledProtocol } from '../src/core/protocol';
import { CueEngine } from '../src/core/cues';
import { FrameMeasures } from '../src/core/kinematics';
import { phaseRules, holdFor } from '../src/core/progression';
import { checklist } from '../src/core/plain';
import { card, rep } from './helpers';
import { computeDelta } from '../src/core/uncertainty';
import { checkinConcern } from '../src/core/plain';
import { postOutcome, reducesRange } from '../src/core/questionnaire';

/** Squat knee angle: 1 s down to `peak`, `holdS` seconds at the bottom, 1 s back up (30 fps). */
function squat(peak: number, holdS: number, pauseMid = 0): number[] {
  const down = Array.from({ length: 30 }, (_, i) => 10 + (peak - 10) * (i / 29));
  const mid = pauseMid ? Array.from({ length: Math.round(pauseMid * 30) }, () => 10 + (peak - 10) / 2) : [];
  const half = down.slice(0, 15), rest = down.slice(15);
  const bottom = Array.from({ length: Math.round(holdS * 30) }, (_, i) => peak + Math.sin(i) * 1.5); // a little sway
  return [...half, ...mid, ...rest, ...bottom, ...[...down].reverse(), 10, 10, 10];
}
function holdOf(angles: number[]): number {
  const t = new HoldTimer('up', 15);
  angles.forEach((a, i) => t.push(a, i / 30));
  return t.best;
}

describe('time at position (hold at the end of the range)', () => {
  it('measures a pause at the bottom of the squat', () => {
    expect(holdOf(squat(60, 2))).toBeGreaterThan(1.9);
    expect(holdOf(squat(60, 2))).toBeLessThan(2.4);
  });
  it('a rep with no pause holds well under a second', () => {
    expect(holdOf(squat(60, 0))).toBeLessThan(0.4);
  });
  it('a pause halfway down does not count as holding the end position', () => {
    expect(holdOf(squat(60, 0, 2))).toBeLessThan(0.4);
  });
  it('the recorder reports each rep\'s hold', () => {
    const rec = new SetRecorder({ exercise: EXERCISES.squat, primarySide: 'left' });
    const angles = [...squat(60, 1.5), ...squat(60, 0.2)];
    angles.forEach((a, i) => {
      const m: FrameMeasures = { 'knee_flexion:left': { value: a, vis: 0.95 }, 'hip_flexion:left': { value: a * 0.9, vis: 0.95 }, 'trunk_lean:left': { value: 15, vis: 0.95 } };
      rec.push({ t: i / 30, measures: m, yawDeg: 90 });
    });
    expect(rec.reps).toHaveLength(2);
    expect(rec.reps[0].holdS).toBeGreaterThan(1.3);
    expect(rec.reps[1].holdS).toBeLessThan(0.6);
  });
});

describe('hold rule', () => {
  const p = (hold: number): CompiledProtocol => ({ card: card('tka_wk2_left'), exercise: 'squat', inactive: [],
    rules: [{ id: 'ph_squat_hold', type: 'hold_target', side: 'left', stat: 'max', hold_s: hold, text: 'Hold', severity: 'progress' }] });
  const reps = (holds: number[]) => holds.map((h, i) => ({ ...rep({ 'knee_flexion:left': { max: 50 } }, i), holdS: h }));
  it('passes when at least 80% of reps are held long enough (with timing slack)', () => {
    const ev = evaluate(p(2), reps([2.1, 1.8, 2.5, 2.0, 1.0]));
    expect(ev.rows[0]).toMatchObject({ status: 'pass', held_reps: 4, hold_s: 2 });
    expect(ev.overall).toBe('on_track');
  });
  it('rushed reps make the set "needs work", never unsafe', () => {
    const ev = evaluate(p(2), reps([0.5, 0.4, 2.2, 0.3]));
    expect(ev.rows[0].status).toBe('fail');
    expect(ev.overall).toBe('needs_work');
    expect(checklist(ev, p(2))[0].text).toMatch(/1 of 4 reps/);
  });
  it('hold times: this week\'s instruction wins, then the dose table, then the 1 s default', () => {
    expect(holdFor('tka', 'seated_knee_extension', 1)).toBe(5); // "holding 5 seconds at full straightening"
    expect(holdFor('tka', 'seated_knee_extension', 3)).toBe(2); // "pause 2 seconds at full straightening"
    expect(holdFor('tha_posterior', 'standing_hip_abduction', 3)).toBe(2); // dose table, weeks 1-4
    expect(holdFor('tha_posterior', 'standing_hip_abduction', 5)).toBe(2); // "2-second hold at the end of the range"
    expect(holdFor('acl', 'seated_knee_extension', 1)).toBe(2); // dose table
    expect(holdFor('tka', 'squat', 6)).toBe(1); // default pause
    expect(phaseRules('tka', 'squat', 6).find((r) => r.type === 'hold_target')).toMatchObject({ hold_s: 1 });
  });
  it('the coach says "hold it" once the patient pauses at the end, and nudges rushed reps', () => {
    const e = new CueEngine({ exercise: EXERCISES.squat, rules: [], targets: [], side: 'left', minReps: 10, holdS: 2 });
    const knee = { value: 60, vis: 0.95, oop: 0, delta: computeDelta({ measure: 'knee_flexion', value: 60, vis: 0.95, oopDeg: 0, jitterSd: 0 }) };
    const fs = (t: number, holdS: number) => ({ t, repActive: true, primaryValue: 60, holdS, filtered: { 'knee_flexion:left': knee } });
    expect(e.frame(fs(0, 0.1))).toBeNull();
    expect(e.frame(fs(0.5, 0.5))?.text).toBe('Hold it there.');
    expect(e.frame(fs(3, 2.1))).toMatchObject({ text: 'Good. Now relax back to the start.', interrupt: true });
    expect(e.rep(1, { ...rep({}), holdS: 0.4 }, 10)?.text).toMatch(/Hold 2 seconds at the end/);
  });
  it('after each rep the coach says how many are done and starts a 10-second break', () => {
    const e = new CueEngine({ exercise: EXERCISES.squat, rules: [], targets: [], side: 'left', minReps: 10, holdS: 1 });
    expect(e.rep(3, { ...rep({}), holdS: 1.2 }, 10, 10)?.text).toBe('Three reps done. Rest for ten seconds.');
    expect(e.rep(9, { ...rep({}), holdS: 1.2 }, 30, 10)?.text).toBe('Nine reps done. One more to go. Rest for ten seconds.');
    expect(e.rep(10, { ...rep({}), holdS: 1.2 }, 50, 10)?.text).toBe('Ten. All done.'); // no break after the last rep
  });
});

describe('review fixes', () => {
  it('the knee-replacement bend goal is not applied in the short-arc phase (weeks 1-2)', () => {
    expect(phaseRules('tka', 'seated_knee_extension', 1).some((r) => r.id === 'ph_tka_flex_goal')).toBe(false);
    expect(phaseRules('tka', 'seated_knee_extension', 3).some((r) => r.id === 'ph_tka_flex_goal')).toBe(true);
  });
  it('symptom check-ins: "yes" to new numbness or dizziness means stop; "yes" to "did you avoid" is fine', () => {
    expect(checkinConcern('ask_nerve', 'yes')).toBe('stop');
    expect(checkinConcern('ask_balance', 'unsure')).toBe('caution');
    expect(checkinConcern('ask_balance', 'no')).toBe('none');
    expect(checkinConcern('ask_twist', 'yes')).toBe('none');
    expect(checkinConcern('ask_twist', 'no')).toBe('caution');
  });
  it('moderate pain or recent pain medication lowers today\'s targets; the coach stops asking for more depth', () => {
    const a = { pre_redflags: ['A'], pre_pain: ['A'], pre_24h: ['A'], pre_ready: ['A'] };
    expect(reducesRange(a)).toBe(false);
    expect(reducesRange({ ...a, pre_pain: ['C'] })).toBe(true);
    expect(reducesRange({ ...a, pre_ready: ['B'] })).toBe(true);
    const e = new CueEngine({ exercise: EXERCISES.squat, rules: [], targets: [{ measure: 'knee_flexion', stat: 'max', value: 60, reason: '' }], side: 'left', minReps: 10, noDeeper: true });
    expect(e.rep(1, rep({}), 10)?.text).not.toMatch(/deeper/);
  });
  it('the post-session result never reads as clearance to progress', () => {
    const o = postOutcome({ post_pain: ['A'], post_rpe: ['A'], post_quality: ['A'], post_status: ['A'] }, '5–6 / 10');
    expect(o.title).toMatch(/Ask your physiotherapist/);
  });
});
