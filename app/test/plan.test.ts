import { describe, expect, it } from 'vitest';
import { cardFromPlan, loadPlan, PLAN_KEY } from '../src/core/plan';
import { compile } from '../src/core/protocol';
import { targetAngles } from '../src/core/target';
import { lib } from './helpers';

const store = (v: unknown) => ({ getItem: (k: string) => (k === PLAN_KEY ? JSON.stringify(v) : null) });

describe('My Therapy plan', () => {
  it('turns the patient choice into an engine card with the phase table limits', () => {
    const c3 = cardFromPlan({ therapy: 'tha_posterior', side: 'left', week: 3 }, lib.templates);
    expect(c3).toMatchObject({ template: 'tha', approach: 'posterior', operated_side: 'left', post_op_week: 3 });
    const lim = (c: typeof c3, m: string) => compile(c, lib.templates.get('tha')!, 'squat').rules.find((r) => r.measure === m && r.type === 'precaution_ceiling')?.limit_deg;
    expect(lim(c3, 'hip_flexion')).toBe(45); // weeks 3–4: supported mini-squats 30°–45°
    expect(lim(cardFromPlan({ therapy: 'tha_posterior', side: 'left', week: 8 }, lib.templates), 'hip_flexion')).toBe(90); // never exceeding 90°
    expect(lim(cardFromPlan({ therapy: 'tha_posterior', side: 'left', week: 10 }, lib.templates), 'hip_flexion')).toBeUndefined(); // cleared
    expect(lim(cardFromPlan({ therapy: 'tha_anterior', side: 'left', week: 3 }, lib.templates), 'hip_flexion')).toBeUndefined();
  });
  it('the illustrated target follows the week', () => {
    const t = (week: number) => targetAngles(compile(cardFromPlan({ therapy: 'tka', side: 'right', week }, lib.templates), lib.templates.get('tka')!, 'squat'))[0].value;
    expect(t(3)).toBe(36); // mini-squat to 45° minus the ±9° band
    expect(t(10)).toBe(81); // up to 90°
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
  it('spine surgery: no squats until week 5, then shallow with an upright back', () => {
    expect(cardFromPlan({ therapy: 'spine', side: 'right', week: 2 }, lib.templates).exercises).toEqual(['sit_to_stand']);
    const card = cardFromPlan({ therapy: 'spine', side: 'right', week: 5 }, lib.templates);
    expect(card.exercises).toEqual(['sit_to_stand', 'squat']);
    const tg = targetAngles(compile(card, lib.templates.get('spine')!, 'squat'));
    expect(tg.find((x) => x.measure === 'trunk_lean')).toMatchObject({ cap: true, value: 24 }); // 30 − 6.5
    expect(tg.find((x) => x.measure === 'knee_flexion')!.value).toBe(36); // 45 − 9
    expect(planTitle(card).title).toBe('Lower back surgery · week 5');
  });
  it('ACL: squat depth grows with the phases (30° → 60° → 75° → 90°)', () => {
    const k = (week: number) => targetAngles(compile(cardFromPlan({ therapy: 'acl', side: 'left', week }, lib.templates), lib.templates.get('acl')!, 'squat'))
      .find((x) => x.measure === 'knee_flexion')!.value;
    expect([k(1), k(3), k(5), k(7)]).toEqual([21, 51, 66, 81]);
  });
  it('ACL knee extension: 90°–45° arc only, so the guide stops inside the 45° floor', () => {
    const card = cardFromPlan({ therapy: 'acl', side: 'left', week: 3 }, lib.templates);
    const p = compile(card, lib.templates.get('acl')!, 'seated_knee_extension');
    expect(p.rules.find((r) => r.type === 'precaution_floor')?.limit_deg).toBe(45);
    expect(targetAngles(p)[0]).toMatchObject({ stat: 'min', value: 54 });
    expect(cardFromPlan({ therapy: 'acl', side: 'left', week: 1 }, lib.templates).exercises).toEqual(['squat']); // no open-chain extension yet
  });
  it('shoulder repair: nothing camera-coached until active-assisted work in weeks 5–6', () => {
    for (const w of [1, 2, 3, 4]) expect(cardFromPlan({ therapy: 'rcr', side: 'right', week: w }, lib.templates).exercises).toEqual([]);
    expect(cardFromPlan({ therapy: 'rcr', side: 'right', week: 5 }, lib.templates).exercises).toEqual(['arm_abduction']);
  });
  it('no trunk cap is shown when no trunk precaution applies', () => {
    const card = cardFromPlan({ therapy: 'tka', side: 'left', week: 2 }, lib.templates);
    expect(targetAngles(compile(card, lib.templates.get('tka')!, 'squat')).some((x) => x.measure === 'trunk_lean')).toBe(false);
  });
});

import { doseFor, rpeFor, RED_FLAGS, EXIT_CRITERIA } from '../src/core/progression';

describe('master exercise dosage (per exercise, by phase)', () => {
  it('sit to stand: 2×6 → 3×10 → 3×10 → 3×12 → 4×15 (sets and reps rise over the weeks)', () => {
    const d = (w: number) => doseFor('tha_posterior', 'sit_to_stand', w);
    expect([1, 3, 5, 7, 10].map((w) => `${d(w).sets}x${d(w).reps}`)).toEqual(['2x6', '3x10', '3x10', '3x12', '4x15']);
    for (let w = 2; w <= 20; w++) expect(d(w).sets * d(w).reps).toBeGreaterThanOrEqual(d(w - 1).sets * d(w - 1).reps);
  });
  it('tempo notes come with the dose (hold times are shown once, separately); surgery-specific doses override', () => {
    expect(doseFor('tka', 'seated_knee_extension', 1)).toMatchObject({ sets: 3, reps: 10, hold: 2 });
    expect(doseFor('tka', 'seated_knee_extension', 1).note).toBeUndefined();
    expect(doseFor('tka', 'seated_knee_extension', 6)).toMatchObject({ note: '3 s lowering' });
    expect(doseFor('hfx', 'sit_to_stand', 10)).toMatchObject({ sets: 3, reps: 15, note: '3 s up, 3 s down' });
    expect(doseFor('spine', 'sit_to_stand', 10)).toMatchObject({ sets: 3, reps: 20 });
  });
  it('the rep target the coach counts to is per exercise and follows the week', () => {
    const reps = (week: number, ex: 'squat' | 'seated_knee_extension') => compile(cardFromPlan({ therapy: 'tka', side: 'left', week }, lib.templates), lib.templates.get('tka')!, ex)
      .rules.filter((r) => r.type === 'count_target').map((r) => r.min_reps);
    expect(reps(1, 'seated_knee_extension')).toEqual([10]); // generic 10-rep rule switched off; one per-exercise target
    expect(reps(3, 'squat')).toEqual([10]);
    expect(reps(10, 'squat')).toEqual([15]);
  });
  it('RPE targets, exit criteria and red flags come from the plan', () => {
    expect([1, 5, 10].map((w) => rpeFor(w).range)).toEqual(['2–4 / 10', '5–6 / 10', '6–8 / 10']);
    expect(Object.keys(EXIT_CRITERIA)).toHaveLength(8);
    expect(RED_FLAGS.map((f) => f.group)).toEqual(['Circulation or infection', 'Mechanical', 'Nerves']);
  });
});

import { currentPlan, rememberForSession, SESSION_PLAN_KEY } from '../src/core/plan';

describe('plan kept in session memory', () => {
  const mem = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }; };
  it('the plan chosen this session wins over the saved plan, which is the fallback', () => {
    const session = mem(), saved = mem();
    saved.setItem(PLAN_KEY, JSON.stringify({ therapy: 'tka', side: 'left', week: 2 }));
    expect(currentPlan(session, saved)).toEqual({ therapy: 'tka', side: 'left', week: 2 });
    rememberForSession({ therapy: 'acl', side: 'right', week: 5 }, session);
    expect(session.getItem(SESSION_PLAN_KEY)).toContain('acl');
    expect(currentPlan(session, saved)).toEqual({ therapy: 'acl', side: 'right', week: 5 });
  });
  it('no plan anywhere → null (the session page falls back to example plans)', () => {
    expect(currentPlan(mem(), mem())).toBeNull();
  });
});
