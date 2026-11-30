import { describe, expect, it } from 'vitest';
import { POST, PRE, findResponse, loadResponses, postOutcome, preHistory, preOutcome, saveResponse, QResponse } from '../src/core/questionnaire';
import { buildReport, reportText } from '../src/core/report';

const all = (id: string) => Object.fromEntries(PRE.map((q) => [q.id, [id]]));
const mem = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }; };

describe('pre-session questionnaire', () => {
  it('has the four screening questions; only red-flag symptoms are marked stop', () => {
    expect(PRE.map((q) => q.id)).toEqual(['pre_redflags', 'pre_pain', 'pre_24h', 'pre_ready']);
    expect(PRE[0].options.filter((o) => o.stop).map((o) => o.id)).toEqual(['C', 'D', 'E']);
    expect(POST).toHaveLength(4);
  });
  it('all clear: proceed', () => expect(preOutcome(all('A')).action).toBe('proceed'));
  it('any red flag halts the session, even alongside "feeling well"', () => {
    expect(preOutcome({ ...all('A'), pre_redflags: ['A', 'D'] }).action).toBe('halt');
  });
  it('a "pop" or giving way is urgent: surgical team today', () => {
    const o = preOutcome({ ...all('A'), pre_24h: ['D'] });
    expect([o.action, o.urgency]).toEqual(['halt', 'today']);
    expect(o.steps?.join(' ')).toMatch(/surgical team today/);
  });
  it('severe pain at rest refers to a doctor before continuing physiotherapy', () => {
    const o = preOutcome({ ...all('A'), pre_pain: ['D'] });
    expect([o.action, o.urgency]).toEqual(['refer', 'soon']);
    expect(o.steps?.[0]).toMatch(/Pause your exercise programme/);
  });
  it('worsening trend: resting pain rising over 3 sessions refers to a doctor', () => {
    const p = (x: string) => ({ ...all('A'), pre_pain: [x] });
    expect(preOutcome(p('C'), [p('B'), p('A')]).action).toBe('refer');
    expect(preOutcome(p('C'), [p('B'), p('A')]).messages[0]).toMatch(/0–2 → 3–4 → 5–6/);
    expect(preOutcome(p('C'), [p('C'), p('C')]).action).toBe('refer'); // moderate pain that isn't settling
    expect(preOutcome(p('C'), [p('C'), p('B')]).action).toBe('caution'); // not a trend yet
    expect(preOutcome(p('C'), []).action).toBe('caution'); // first session: no history
  });
  it('worsening trend: repeated 24-hour flares refer to a doctor; a single flare only regresses', () => {
    const f = { ...all('A'), pre_24h: ['C'] };
    expect(preOutcome(f, [all('A'), all('A')]).action).toBe('regress');
    expect(preOutcome(f, [all('A'), f]).action).toBe('refer');
  });
  it('a flare lasting over 24 hours regresses today\'s dose', () => {
    expect(preOutcome({ ...all('A'), pre_24h: ['C'] }).action).toBe('regress');
  });
  it('recent pain medication or unclear precautions: go ahead with caution', () => {
    expect(preOutcome({ ...all('A'), pre_ready: ['B'] }).action).toBe('caution');
    expect(preOutcome({ ...all('A'), pre_ready: ['C'] }).messages.join(' ')).toMatch(/precautions/);
  });
});

describe('post-session questionnaire', () => {
  const a = { post_pain: ['A'], post_rpe: ['B'], post_quality: ['A'], post_status: ['A'] };
  it('low pain, smooth control and effort below target: eligible to progress', () => {
    expect(postOutcome(a, '5–6 / 10').action).toBe('progress');
  });
  it('effort at target: keep the same plan', () => expect(postOutcome(a, '2–4 / 10').action).toBe('maintain'));
  it('compensations: hold the load', () => expect(postOutcome({ ...a, post_quality: ['A', 'C'] }, '5–6 / 10').action).toBe('hold_load'));
  it('a precaution crossed today blocks progression until the physio reviews it', () => {
    expect(postOutcome(a, '5–6 / 10', 1).action).toBe('hold_load');
  });
  it('maximal effort: reduce next time', () => expect(postOutcome({ ...a, post_rpe: ['E'] }, '5–6 / 10').action).toBe('reduce'));
  it('sharp pain is flagged for the physiotherapist', () => {
    expect(postOutcome({ ...a, post_pain: ['D'] }, '5–6 / 10').messages.join(' ')).toMatch(/physiotherapist/);
  });
});

describe('questionnaire log and report', () => {
  const resp = (part: 'pre' | 'post', answers: Record<string, string[]>): QResponse => ({
    id: part, part, t: '2026-11-12T09:00:00Z', day: '2026-11-12', plan: { id: 'my_tka', title: 'Knee replacement' }, answers,
    outcome: part === 'pre' ? preOutcome(answers) : postOutcome(answers, '5–6 / 10'),
  });
  it('one response per part, day and plan; answering again replaces it', () => {
    const s = mem();
    saveResponse(resp('pre', all('A')), s);
    saveResponse(resp('pre', { ...all('A'), pre_24h: ['C'] }), s);
    expect(loadResponses(s)).toHaveLength(1);
    expect(findResponse('pre', '2026-11-12', 'my_tka', s)?.outcome.action).toBe('regress');
  });
  it('history covers the patient\'s own plans across weeks, most recent first, excluding today', () => {
    const r = (day: string, plan: string, pain: string): QResponse => ({ ...resp('pre', { ...all('A'), pre_pain: [pain] }), id: day + plan, day, plan: { id: plan, title: '' } });
    const all3 = [r('2026-11-10', 'my_tka_left_wk5', 'A'), r('2026-11-11', 'my_tka_left_wk6', 'B'), r('2026-11-11', 'tka_wk2_left', 'D'), r('2026-11-12', 'my_tka_left_wk6', 'C')];
    expect(preHistory(all3, 'my_tka_left_wk6', '2026-11-12').map((a) => a.pre_pain[0])).toEqual(['B', 'A']);
  });
  it('a triaged day is flagged at the top of the emailed summary', () => {
    const t = reportText(buildReport([], '2026-11-12', 'my_tka', undefined, [resp('pre', { ...all('A'), pre_pain: ['D'] })]));
    expect(t).toMatch(/TRIAGE \(pre-session check\): Please see your doctor/);
  });
  it('a halted day still produces a report with the answers', () => {
    const pre = resp('pre', { ...all('A'), pre_redflags: ['C'] });
    const r = buildReport([], '2026-11-12', 'my_tka', undefined, [pre]);
    expect(r.pre?.outcome.action).toBe('halt');
    expect(r.plan?.title).toBe('Knee replacement');
    const t = reportText(r);
    expect(t).toContain('Pre-session questionnaire');
    expect(t).toContain('New calf pain');
  });
});
