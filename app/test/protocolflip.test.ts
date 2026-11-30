import { describe, expect, it } from 'vitest';
import { generateItems, repFromSeries, computeMetrics, RepRecord } from '../src/core/protocolflip';
import { Verdict } from '../src/core/rules';
import { lib } from './helpers';

const series = (peak: number) => Array.from({ length: 60 }, (_, i) => peak * Math.sin((Math.PI * i) / 59));
const reps: RepRecord[] = [80, 97].map((pk, i) => ({
  clip_id: `c${i}`, rep_id: '1', subject: 's1', exercise: 'squat', side: 'right',
  gt: repFromSeries(0, { 'hip_flexion:right': series(pk), 'hip_flexion:left': series(pk), 'knee_flexion:right': series(70), 'knee_flexion:left': series(70), 'trunk_lean:left': series(20) }),
}));

describe('ProtocolFlip', () => {
  const items = generateItems(reps, lib.cards, lib.templates);
  it('every flip pair flips and every invariance pair is invariant under gold', () => {
    const pairs = new Map<string, typeof items>();
    items.forEach((i) => pairs.set(i.pair_id, [...(pairs.get(i.pair_id) ?? []), i]));
    expect(pairs.size).toBeGreaterThan(10);
    for (const [, [a, b]] of pairs) {
      if (a.kind === 'flip') expect(a.gold).not.toBe(b.gold);
      else expect(a.gold).toBe(b.gold);
    }
    expect(items.some((i) => i.variant === 'week')).toBe(true);
    expect(items.some((i) => i.variant === 'approach')).toBe(true);
  });
  it('oracle scores PS = PI = 1; a protocol-blind "always on_track" scores PS = 0', () => {
    const oracle = new Map(items.map((i) => [i.item_id, i.gold]));
    const m = computeMetrics(items, oracle);
    expect(m.protocol_sensitivity).toBe(1);
    expect(m.protocol_invariance).toBe(1);
    const blind = new Map<string, Verdict>(items.map((i) => [i.item_id, 'on_track']));
    const b = computeMetrics(items, blind);
    expect(b.protocol_sensitivity).toBe(0);
    expect(b.protocol_invariance).toBe(1);
    expect(b.unsafe_clearance_rate).toBe(1);
  });
});
