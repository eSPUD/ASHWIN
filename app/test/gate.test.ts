import { describe, expect, it } from 'vitest';
import { compile } from '../src/core/protocol';
import { evaluate } from '../src/core/rules';
import { decide } from '../src/core/policy';
import { computeDelta } from '../src/core/uncertainty';
import { card, rep, tpl } from './helpers';

const stsCard = () => compile(card('tha_posterior_wk3_right'), tpl('tha'), 'sit_to_stand');
const row = (ev: ReturnType<typeof evaluate>, id: string) => ev.rows.find((r) => r.rule_id === id)!;

describe('uncertainty model', () => {
  it('seed δ for hip flexion in a clean side view is ~11°', () => {
    expect(computeDelta({ measure: 'hip_flexion', value: 80, vis: 0.95, oopDeg: 0, jitterSd: 0 }).delta).toBeCloseTo(11, 5);
  });
  it('attributes inflation to the dominant cause and hard-abstains', () => {
    expect(computeDelta({ measure: 'hip_flexion', value: 80, vis: 0.95, oopDeg: 25, jitterSd: 0 }).dominant).toBe('out_of_plane');
    expect(computeDelta({ measure: 'hip_flexion', value: 80, vis: 0.6, oopDeg: 0, jitterSd: 0 }).dominant).toBe('visibility');
    expect(computeDelta({ measure: 'hip_flexion', value: 80, vis: 0.95, oopDeg: 0, jitterSd: 4 }).dominant).toBe('jitter');
    expect(computeDelta({ measure: 'hip_flexion', value: 80, vis: 0.95, oopDeg: 0, jitterSd: 0 }).dominant).toBe('intrinsic');
    expect(computeDelta({ measure: 'hip_flexion', value: 80, vis: 0.4, oopDeg: 0, jitterSd: 0 }).hardAbstain).toBe('low_visibility');
    expect(computeDelta({ measure: 'hip_flexion', value: 80, vis: 0.9, oopDeg: 40, jitterSd: 0 }).hardAbstain).toBe('out_of_plane');
  });
});

describe('three-valued gate on posterior THA week 3', () => {
  it('clears 70° hip flexion (70 + 11 ≤ 90)', () => {
    const ev = evaluate(stsCard(), [rep({ 'hip_flexion:right': { max: 70 } })]);
    expect(row(ev, 'prec_hip_flex_90').status).toBe('pass');
  });
  it('fails 105° (105 − 11 > 90) and flags', () => {
    const ev = evaluate(stsCard(), [rep({ 'hip_flexion:right': { max: 105 } })]);
    expect(row(ev, 'prec_hip_flex_90').status).toBe('fail');
    expect(ev.overall).toBe('unsafe');
    expect(decide(ev, 'sit_to_stand', 0).action).toBe('flag');
  });
  it('abstains at 86° (band straddles 90) and escalates when the error is intrinsic', () => {
    const ev = evaluate(stsCard(), [rep({ 'hip_flexion:right': { max: 86 } })]);
    expect(row(ev, 'prec_hip_flex_90').status).toBe('uncertain');
    expect(ev.overall).toBe('uncertain');
    expect(decide(ev, 'sit_to_stand', 0).action).toBe('escalate');
  });
  it('a bad view turns a clear 78° into "re-measure: turn side-on", then escalates after 2 tries', () => {
    expect(row(evaluate(stsCard(), [rep({ 'hip_flexion:right': { max: 78 } })]), 'prec_hip_flex_90').status).toBe('pass');
    const ev = evaluate(stsCard(), [rep({ 'hip_flexion:right': { max: 78, oop: 25 } })]);
    expect(row(ev, 'prec_hip_flex_90').cause).toBe('out_of_plane');
    const d = decide(ev, 'sit_to_stand', 0);
    expect(d.action).toBe('remeasure');
    expect(d.instruction).toMatch(/side faces the camera/);
    expect(decide(ev, 'sit_to_stand', 2).action).toBe('escalate');
  });
  it('never clears a rep that is mostly unmeasurable', () => {
    const ev = evaluate(stsCard(), [rep({ 'hip_flexion:right': { max: 40, vis: 0.3 } })]);
    expect(row(ev, 'prec_hip_flex_90').status).toBe('uncertain');
  });
  it('checks the operated side only', () => {
    const ev = evaluate(stsCard(), [rep({ 'hip_flexion:right': { max: 60 }, 'hip_flexion:left': { max: 120 } })]);
    expect(row(ev, 'prec_hip_flex_90').status).toBe('pass');
  });
});

describe('protocol compiler (time-varying cards)', () => {
  it('posterior week 3 has the 90° ceiling; week 8 and anterior do not', () => {
    const ids = (c: string) => compile(card(c), tpl('tha'), 'sit_to_stand').rules.map((r) => r.id);
    expect(ids('tha_posterior_wk3_right')).toContain('prec_hip_flex_90');
    expect(ids('tha_posterior_wk8_right')).not.toContain('prec_hip_flex_90');
    expect(ids('tha_anterior_wk3_right')).not.toContain('prec_hip_flex_90');
    expect(ids('tha_anterior_wk3_right')).toContain('ask_anterior_er');
  });
  it('the same 105° rep is unsafe at week 3 and on track at week 8 (the demo flip)', () => {
    const r = rep({ 'hip_flexion:right': { max: 105 } });
    const one = (c: string) => evaluate(compile({ ...card(c), overrides: [{ id: 'reps_10', min_reps: 1 }] }, tpl('tha'), 'sit_to_stand'), [r]).overall;
    expect(one('tha_posterior_wk3_right')).toBe('unsafe');
    expect(one('tha_posterior_wk8_right')).toBe('on_track');
  });
  it('TKA: week-dependent flexion target', () => {
    const r = rep({ 'knee_flexion:left': { max: 100, min: 2 } });
    const ev2 = evaluate(compile(card('tka_wk2_left'), tpl('tka'), 'seated_knee_extension'), [r]);
    const ev6 = evaluate(compile(card('tka_wk6_left'), tpl('tka'), 'seated_knee_extension'), [r]);
    expect(row(ev2, 'rom_flex_wk2').status).toBe('pass'); // 100 − 9 ≥ 90
    expect(row(ev6, 'rom_flex_wk6').status).toBe('fail'); // 100 + 9 < 110
  });
});

describe('policy edge cases', () => {
  it('zero detected reps asks for a re-take with setup instructions, not an escalation', () => {
    const ev = evaluate(stsCard(), []);
    const d = decide(ev, 'sit_to_stand', 0);
    expect(d.action).toBe('remeasure');
    expect(d.instruction).toMatch(/side-on/);
  });
});

describe('verdict ladder', () => {
  it('an unmeasurable progress target yields "uncertain", never "on_track"', () => {
    const p = compile({ ...card('tha_posterior_wk8_right'), overrides: [{ id: 'reps_10', min_reps: 1 }] }, tpl('tha'), 'standing_hip_abduction');
    const ev = evaluate(p, [rep({ 'hip_abduction:right': { max: 22, oop: 40 }, 'trunk_lean:left': { max: 3 } })]);
    expect(ev.overall).toBe('uncertain');
    expect(decide(ev, 'standing_hip_abduction', 0).action).toBe('remeasure');
  });
});
