import { describe, expect, it } from 'vitest';
import { POST, PRE, findResponse, loadResponses, postOutcome, preOutcome, saveResponse, QResponse } from '../src/core/questionnaire';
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
  it('severe pain or a "pop" holds the session', () => {
    expect(preOutcome({ ...all('A'), pre_pain: ['D'] }).action).toBe('hold');
    expect(preOutcome({ ...all('A'), pre_24h: ['D'] }).action).toBe('hold');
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
