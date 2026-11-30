import { describe, expect, it } from 'vitest';
import { SetRecord, buildReport, loadRecords, reportText, saveRecord, setPeak } from '../src/core/report';

const rec = (o: Partial<SetRecord>): SetRecord => ({
  id: Math.random().toString(36), t: '2026-11-12T09:15:00.000Z', day: '2026-11-12',
  plan: { id: 'my_tka', title: 'Knee replacement · left knee · week 5', detail: '', surgery: 'total_knee_arthroplasty', week: 5, phase: 'Early Strengthening', mine: true },
  exercise: 'squat', exerciseLabel: 'Squat (mini squat)', measure: 'knee bend', stat: 'max', reps: 10, repsGoal: 10, setsGoal: 3,
  peaks: [{ value: 48, delta: 9 }, { value: 55, delta: 9 }], target: 51, limit: 60, verdict: 'on_track', action: 'clear', instruction: '',
  flags: [], checkins: {}, ...o,
});
const mem = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }; };

describe('session report', () => {
  const records = [
    rec({ t: '2026-11-12T09:15:00Z', checkins: { ask_pain: 'none' } }),
    rec({ t: '2026-11-12T09:20:00Z', peaks: [{ value: 66, delta: 9 }], verdict: 'unsafe', action: 'flag', checkins: { ask_pain: 'moderate' },
      flags: [{ text: 'keep your knee bend under 60 degrees', status: 'fail', measured: 66, limit: 60, severity: 'safety' }] }),
    rec({ t: '2026-11-12T09:30:00Z', exercise: 'seated_knee_extension', exerciseLabel: 'Seated knee extension', measure: 'knee bend', stat: 'min', peaks: [{ value: 6, delta: 9 }, { value: 3, delta: 9 }], target: 0, limit: undefined }),
    rec({ day: '2026-11-11', t: '2026-11-11T10:00:00Z' }), // another day: excluded
  ];
  const r = buildReport(records, '2026-11-12', 'my_tka', [
    { exercise: 'seated_knee_extension', label: 'Seated knee extension', setsGoal: 3 },
    { exercise: 'squat', label: 'Squat (mini squat)', setsGoal: 3 },
  ]);
  it('counts adherence, reps and safety events for the day', () => {
    expect(r.records).toHaveLength(3);
    expect([r.setsDone, r.setsPrescribed, r.totalReps]).toEqual([3, 6, 30]);
    expect(Math.round(r.adherence * 100)).toBe(50);
    expect(r.unsafe).toHaveLength(1);
    expect(r.escalations).toBe(1);
    expect(r.pain).toMatchObject({ none: 1, moderate: 1, severe: 0, maxLevel: 'moderate' });
  });
  it('per exercise: best peak respects bending (max) vs straightening (min)', () => {
    const sq = r.exercises.find((e) => e.exercise === 'squat')!;
    const ext = r.exercises.find((e) => e.exercise === 'seated_knee_extension')!;
    expect([sq.sets, sq.best, sq.unsafeSets]).toEqual([2, 66, 1]);
    expect(ext.best).toBe(3);
    expect(setPeak(records[2])).toBe(3);
  });
  it('plain-text summary is ready to email', () => {
    const t = reportText(r);
    expect(t).toContain('3 of 6 prescribed sets (50%)');
    expect(t).toContain('Precaution events:');
    expect(t).toContain('measured ~66°, limit 60°');
  });
  it('records are saved and updated on the device', () => {
    const s = mem();
    const a = rec({ id: 'a' });
    saveRecord(a, s); saveRecord({ ...a, checkins: { ask_pain: 'severe' } }, s);
    expect(loadRecords(s)).toHaveLength(1);
    expect(loadRecords(s)[0].checkins.ask_pain).toBe('severe');
  });
});
