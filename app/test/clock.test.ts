import { describe, expect, it } from 'vitest';
import { SIM_MAX, SIM_MIN, loadSim, randomSimStart, setSim, simDayKey, simNow } from '../src/core/clock';

const mem = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }; };

describe('simulated clock (1–25 Nov 2026)', () => {
  it('random starts always fall within 1–25 Nov, in the daytime', () => {
    let seed = 1;
    const rng = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 500; i++) {
      const d = new Date(randomSimStart(rng));
      expect(d.getTime()).toBeGreaterThanOrEqual(SIM_MIN.getTime());
      expect(d.getTime()).toBeLessThanOrEqual(SIM_MAX.getTime());
      expect(d.getHours()).toBeGreaterThanOrEqual(8);
      expect(d.getHours()).toBeLessThan(20);
    }
  });
  it('runs forward in real time from the chosen moment and is kept on the device', () => {
    const s = mem();
    setSim(new Date(2026, 10, 15, 10, 30).getTime(), s, 1_000_000);
    expect(simNow(s, 1_000_000 + 90_000).getMinutes()).toBe(31); // 90 s later
    expect(loadSim(s).start).toBe(new Date(2026, 10, 15, 10, 30).getTime());
    expect(simDayKey(simNow(s, 1_000_000))).toBe('2026-11-15');
  });
  it('clamps choices outside the range', () => {
    const s = mem();
    setSim(new Date(2026, 11, 3).getTime(), s, 0);
    expect(simNow(s, 0).getTime()).toBe(SIM_MAX.getTime());
    setSim(new Date(2026, 9, 20).getTime(), s, 0);
    expect(simNow(s, 0).getTime()).toBe(SIM_MIN.getTime());
  });
});
