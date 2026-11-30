import { describe, expect, it } from 'vitest';
import { CueEngine, GLOBAL_GAP_S } from '../src/core/cues';
import { EXERCISES } from '../src/core/exercises';
import { compile } from '../src/core/protocol';
import { targetAngles } from '../src/core/target';
import { computeDelta } from '../src/core/uncertainty';
import { FrameState } from '../src/core/recorder';
import { card, tpl } from './helpers';

const p = compile(card('tha_posterior_wk3_right'), tpl('tha'), 'squat');
const engine = () => new CueEngine({ exercise: EXERCISES.squat, rules: p.rules, targets: targetAngles(p), side: 'right', minReps: 10 });
const frame = (t: number, hip: number, knee = 60, opts: { oop?: number; vis?: number; active?: boolean } = {}): FrameState => {
  const f = (measure: 'hip_flexion' | 'knee_flexion' | 'trunk_lean', value: number) => ({
    value, vis: opts.vis ?? 0.95, oop: opts.oop ?? 0,
    delta: computeDelta({ measure, value, vis: opts.vis ?? 0.95, oopDeg: opts.oop ?? 0, jitterSd: 0 }),
  });
  return { t, repActive: opts.active ?? true, primaryValue: knee, holdS: 0, filtered: { 'hip_flexion:right': f('hip_flexion', hip), 'knee_flexion:right': f('knee_flexion', knee), 'trunk_lean:left': f('trunk_lean', 20) } };
};

describe('live verbal cues', () => {
  it('a clear precaution violation interrupts immediately', () => {
    const e = engine();
    const c = e.frame(frame(0, 110));
    expect(c).toMatchObject({ id: 'safety_over', interrupt: true });
    expect(c!.text).toMatch(/Too deep/);
  });
  it('approaching the limit warns once per rep', () => {
    const e = engine();
    expect(e.frame(frame(0, 85))?.id).toBe('safety_near'); // 85 + 11 > 90 but 85 − 11 < 90
    expect(e.frame(frame(5, 86))).toBeNull();
  });
  it('praises reaching the protocol target (79° hip in week 3)', () => {
    const e = engine();
    expect(e.frame(frame(0, 70, 85))?.id).toBe('target_hit'); // knee target 90 − 5
  });
  it('respects the global gap between non-urgent cues', () => {
    const e = engine();
    expect(e.frame(frame(0, 70, 88))?.id).toBe('target_hit');
    expect(e.frame(frame(GLOBAL_GAP_S / 2, 85))).toBeNull(); // too soon after the last cue
    expect(e.frame(frame(GLOBAL_GAP_S + 0.1, 85))?.id).toBe('safety_near');
  });
  it('asks to turn side-on only after the bad view persists', () => {
    const e = engine();
    expect(e.frame(frame(0, 40, 40, { oop: 40, active: false }))).toBeNull();
    expect(e.frame(frame(1.2, 40, 40, { oop: 40, active: false }))?.text).toMatch(/side-on/);
  });
  it('counts reps, adds a nudge when short, and announces the last one', () => {
    const e = engine();
    e.frame(frame(0, 30, 40)); // shallow rep: peak knee 40 vs target 90
    const c = e.rep(3, { index: 2, tStart: 0, tEnd: 1, extremes: {} }, 2);
    expect(c!.text).toBe('Three reps done. A bit deeper next time.');
    expect(e.rep(9, { index: 8, tStart: 0, tEnd: 1, extremes: {} }, 30)!.text).toBe('Nine reps done. One more to go.');
  });
});

describe('wrong-way detection', () => {
  it('operated leg hidden but other leg visible in side view → "turn around"', () => {
    const e = engine();
    const mk = (t: number): FrameState => {
      const fs = frame(t, 40, 40, { vis: 0.3, active: false });
      const v = { value: 40, vis: 0.95, oop: 0, delta: computeDelta({ measure: 'knee_flexion', value: 40, vis: 0.95, oopDeg: 0, jitterSd: 0 }) };
      return { ...fs, filtered: { ...fs.filtered, 'knee_flexion:left': v } };
    };
    expect(e.frame(mk(0))).toBeNull();
    expect(e.frame(mk(1.2))?.text).toBe('Turn around so your right leg is nearest the camera.');
  });
});

import { limitState } from '../src/core/cues';

describe('glow feedback', () => {
  it('red when a precaution is clearly crossed, green inside the limits, none without a person', () => {
    expect(limitState(frame(0, 110), p.rules, 'right')).toBe('bad'); // hip 110 − 11 > 90
    expect(limitState(frame(0, 60), p.rules, 'right')).toBe('good');
    expect(limitState(frame(0, 85), p.rules, 'right')).toBe('good'); // close but not clearly past: no red
    expect(limitState({ t: 0, repActive: false, primaryValue: NaN, holdS: 0, filtered: {} }, p.rules, 'right')).toBe('none');
  });
});
