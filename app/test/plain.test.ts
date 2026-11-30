import { describe, expect, it } from 'vitest';
import { compile } from '../src/core/protocol';
import { evaluate } from '../src/core/rules';
import { checklist, HEADLINE, nextStepLabel, planTitle } from '../src/core/plain';
import { card, rep, tpl } from './helpers';

describe('patient-facing wording', () => {
  it('plan titles are plain language', () => {
    expect(planTitle(card('tha_posterior_wk3_right'))).toEqual({ title: 'Hip replacement · right hip · week 3', detail: 'Posterior approach' });
    expect(planTitle(card('tka_wk2_left')).title).toBe('Knee replacement · left knee · week 2');
  });
  it('checklist puts the safety result first and matches the verdict', () => {
    const p = compile(card('tka_wk2_left'), tpl('tka'), 'squat');
    const ev = evaluate(p, [rep({ 'knee_flexion:left': { max: 112 }, 'trunk_lean:left': { max: 20 } })]);
    const items = checklist(ev, p);
    expect(items[0]).toMatchObject({ mark: 'bad', text: 'Your knee bend went past your 90° limit (about 112°).' });
    expect(items.at(-1)!.text).toBe('1 of 10 repetitions.');
    expect(HEADLINE[ev.overall].tone).toBe('bad');
  });
  it('an uncertain precaution is phrased as uncertainty, never as a pass', () => {
    const p = compile(card('tha_posterior_wk3_right'), tpl('tha'), 'sit_to_stand');
    const ev = evaluate(p, [rep({ 'hip_flexion:right': { max: 86 } })]);
    expect(checklist(ev, p)[0]).toMatchObject({ mark: 'unsure' });
    expect(checklist(ev, p)[0].text).toMatch(/too close to your 90° limit/);
  });
  it('next-step button follows the agent action and set progress', () => {
    expect(nextStepLabel('flag', 1, 3, true)).toMatch(/contact your physio/);
    expect(nextStepLabel('remeasure', 1, 3, true)).toBe('Try this set again');
    expect(nextStepLabel('clear', 1, 3, true)).toBe('Start set 2 of 3');
    expect(nextStepLabel('clear', 3, 3, true)).toBe('Next exercise');
    expect(nextStepLabel('clear', 3, 3, false)).toBe('Finish for today');
  });
});
