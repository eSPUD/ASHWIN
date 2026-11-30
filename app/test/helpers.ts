import { loadLibrary } from '../eval/lib';
import { MeasureKey } from '../src/core/kinematics';
import { RepSummary, Sample, Extremes } from '../src/core/recorder';
import { computeDelta } from '../src/core/uncertainty';

export const lib = loadLibrary();
export const card = (id: string) => lib.cards.find((c) => c.card_id === id)!;
export const tpl = (id: string) => lib.templates.get(id)!;

/** A rep whose measure `k` peaks at `value` with good visibility and view (δ from seed model). */
export function rep(values: Partial<Record<MeasureKey, { max: number; min?: number; vis?: number; oop?: number; jitter?: number }>>, index = 0): RepSummary {
  const extremes: RepSummary['extremes'] = {};
  for (const [k, v] of Object.entries(values) as [MeasureKey, { max: number; min?: number; vis?: number; oop?: number; jitter?: number }][]) {
    const measure = k.split(':')[0] as never;
    const mk = (value: number): Sample => ({ value, t: 0, delta: computeDelta({ measure, value, vis: v.vis ?? 0.95, oopDeg: v.oop ?? 0, jitterSd: v.jitter ?? 0 }) });
    const mx = mk(v.max), mn = mk(v.min ?? 0);
    const e: Extremes = { max: mx, min: mn, maxUpper: mx, maxLower: mx, minUpper: mn, minLower: mn, n: 30, nHard: mx.delta.hardAbstain ? 30 : 0, hardCauses: mx.delta.hardAbstain ? { [mx.delta.hardAbstain]: 30 } : {} };
    extremes[k] = e;
  }
  return { index, tStart: 0, tEnd: 2, extremes };
}
