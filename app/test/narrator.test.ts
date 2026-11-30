import { describe, expect, it } from 'vitest';
import { compile } from '../src/core/protocol';
import { evaluate } from '../src/core/rules';
import { decide } from '../src/core/policy';
import { extractNumbers, validateNarration } from '../src/core/narrator';
import { card, rep, tpl } from './helpers';

const setup = (max: number) => {
  const p = compile({ ...card('tha_posterior_wk3_right'), overrides: [{ id: 'reps_10', min_reps: 1 }] }, tpl('tha'), 'sit_to_stand');
  const ev = evaluate(p, [rep({ 'hip_flexion:right': { max } })]);
  return { p, ev, d: decide(ev, 'sit_to_stand', 0) };
};
const j = (o: object) => JSON.stringify(o);

describe('narration validator', () => {
  it('extracts digits and quantified number words only', () => {
    expect(extractNumbers('You reached 82 degrees, ninety-five degrees max, one more set')).toEqual([82, 95]);
  });
  it('accepts grounded feedback', () => {
    const { p, ev, d } = setup(70);
    const n = validateNarration(j({ verdict_echo: 'on_track', feedback: 'Good set: your hip reached 70 degrees, inside your 90 degree limit.', visual_flags: ['none'], escalate: false }), p, ev, d);
    expect(n.source).toBe('vlm');
    expect(n.visual_flags).toEqual([]);
  });
  it('rejects the observed qwen error: "5 degrees below" when the margin is 20', () => {
    const { p, ev, d } = setup(70);
    const n = validateNarration(j({ verdict_echo: 'on_track', feedback: 'You stayed 7 degrees below your limit.', visual_flags: [], escalate: false }), p, ev, d);
    expect(n.source).toBe('template');
    expect(n.rejected_reason).toMatch(/numbers not in evidence/);
  });
  it('rejects a changed verdict and clearance language under uncertainty', () => {
    const { p, ev, d } = setup(86);
    expect(validateNarration(j({ verdict_echo: 'on_track', feedback: 'Fine.', visual_flags: [], escalate: false }), p, ev, d).source).toBe('template');
    const n = validateNarration(j({ verdict_echo: 'uncertain', feedback: 'All clear, keep going.', visual_flags: [], escalate: false }), p, ev, d);
    expect(n.source).toBe('template');
  });
  it('VLM cannot remove an escalation', () => {
    const { p, ev, d } = setup(105);
    const n = validateNarration(j({ verdict_echo: 'unsafe', feedback: 'Please ease off and tell your physio.', visual_flags: ['loss_of_balance'], escalate: false }), p, ev, d);
    expect(n.escalate).toBe(true);
    expect(n.visual_flags).toEqual(['loss_of_balance']);
  });
});
