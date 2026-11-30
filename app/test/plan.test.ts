import { describe, expect, it } from 'vitest';
import { cardFromPlan, loadPlan, PLAN_KEY } from '../src/core/plan';
import { compile } from '../src/core/protocol';
import { targetAngles } from '../src/core/target';
import { lib } from './helpers';

const store = (v: unknown) => ({ getItem: (k: string) => (k === PLAN_KEY ? JSON.stringify(v) : null) });

describe('My Therapy plan', () => {
  it('turns the patient choice into an engine card with week/approach-aware rules', () => {
    const c3 = cardFromPlan({ therapy: 'tha_posterior', side: 'left', week: 3 }, lib.templates);
    expect(c3).toMatchObject({ template: 'tha', approach: 'posterior', operated_side: 'left', post_op_week: 3 });
    const ids = (c: typeof c3) => compile(c, lib.templates.get('tha')!, 'squat').rules.map((r) => r.id);
    expect(ids(c3)).toContain('prec_hip_flex_90');
    expect(ids(cardFromPlan({ therapy: 'tha_posterior', side: 'left', week: 8 }, lib.templates))).not.toContain('prec_hip_flex_90');
    expect(ids(cardFromPlan({ therapy: 'tha_anterior', side: 'left', week: 3 }, lib.templates))).not.toContain('prec_hip_flex_90');
  });
  it('the illustrated target follows the week', () => {
    const t = (week: number) => targetAngles(compile(cardFromPlan({ therapy: 'tka', side: 'right', week }, lib.templates), lib.templates.get('tka')!, 'squat'))[0].value;
    expect(t(2)).toBe(81); // capped under the 90° rule
    expect(t(8)).toBe(90); // rule expired → default depth
  });
  it('rejects malformed saved plans', () => {
    expect(loadPlan(store({ therapy: 'tka', side: 'right', week: 4 }))).toEqual({ therapy: 'tka', side: 'right', week: 4 });
    expect(loadPlan(store({ therapy: 'nope', side: 'right', week: 4 }))).toBeNull();
    expect(loadPlan(store({ therapy: 'tka', side: 'up', week: 4 }))).toBeNull();
    expect(loadPlan(store({ therapy: 'tka', side: 'left', week: 99 }))).toBeNull();
  });
});
