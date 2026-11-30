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

import { THERAPIES } from '../src/core/plan';
import { planTitle } from '../src/core/plain';

describe('eight surgeries', () => {
  it('offers 8 therapies, each compiling for every prescribed exercise with a plain title', () => {
    expect(THERAPIES).toHaveLength(8);
    for (const t of THERAPIES) {
      const card = cardFromPlan({ therapy: t.id, side: 'right', week: 1 }, lib.templates);
      expect(planTitle(card).title).not.toMatch(/_/);
      for (const e of t.exercises) expect(() => compile(card, lib.templates.get(t.template)!, e)).not.toThrow();
    }
  });
  it('spine surgery: the squat guide keeps the back upright (trunk cap) and shallow', () => {
    const card = cardFromPlan({ therapy: 'spine', side: 'right', week: 2 }, lib.templates);
    const tg = targetAngles(compile(card, lib.templates.get('spine')!, 'squat'));
    expect(tg.find((x) => x.measure === 'trunk_lean')).toMatchObject({ cap: true, value: 24 }); // 30 − 6.5
    expect(tg.find((x) => x.measure === 'knee_flexion')!.value).toBe(61); // 70 − 9
    expect(planTitle(card).title).toBe('Lower back surgery · week 2');
  });
  it('ACL: squat limit loosens from 60° to 90° after week 4', () => {
    const k = (week: number) => targetAngles(compile(cardFromPlan({ therapy: 'acl', side: 'left', week }, lib.templates), lib.templates.get('acl')!, 'squat'))
      .find((x) => x.measure === 'knee_flexion')!.value;
    expect(k(2)).toBe(51);
    expect(k(6)).toBe(81);
  });
  it('no trunk cap is shown when no trunk precaution applies', () => {
    const card = cardFromPlan({ therapy: 'tka', side: 'left', week: 2 }, lib.templates);
    expect(targetAngles(compile(card, lib.templates.get('tka')!, 'squat')).some((x) => x.measure === 'trunk_lean')).toBe(false);
  });
});
