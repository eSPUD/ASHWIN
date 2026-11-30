// Per-measurement uncertainty band δ and its attribution to a fixable cause.
//   δ = δ_base(measure, value) · f_vis · f_oop · f_range + k · σ_jitter
// Seeds come from the literature (see reports/…, "Pose" section); replace them with
// split-conformal quantiles fitted on REHAB24-6 (eval/calibrate output) via `withCalibration`.
import { MEASURES, MeasureId } from './kinematics';

export type Cause = 'visibility' | 'out_of_plane' | 'jitter' | 'range_end' | 'intrinsic';
export type HardAbstain = 'low_visibility' | 'out_of_plane' | 'not_detected';

export interface DeltaModel {
  /** Seed/calibrated base δ (deg) per measure; knee is range-dependent. */
  base: Record<MeasureId, number>;
  kneeDeepBase: number; // knee flexion above 100°
  /** Systematic bias to subtract from the measured value (deg), from calibration. */
  bias: Partial<Record<MeasureId, number>>;
  visGood: number; visMin: number;
  oopMaxDeg: number;
  rangeEndDeg: number; rangeEndFactor: number;
  jitterK: number;
  source: 'literature-seed' | 'calibrated';
}

export const SEED_MODEL: DeltaModel = {
  base: {
    knee_flexion: 9,
    hip_flexion: 11,
    hip_abduction: 10,
    shoulder_abduction: 12,
    shoulder_flexion: 12,
    trunk_lean: 6.5,
  },
  kneeDeepBase: 15,
  bias: {},
  visGood: 0.8,
  visMin: 0.5,
  oopMaxDeg: 30,
  rangeEndDeg: 15,
  rangeEndFactor: 1.5,
  jitterK: 2,
  source: 'literature-seed',
};

export interface DeltaInput {
  measure: MeasureId;
  value: number;
  vis: number;
  oopDeg: number;
  jitterSd: number;
}

export interface DeltaResult {
  delta: number;
  base: number;
  factors: { vis: number; oop: number; range: number; jitter: number };
  dominant: Cause;
  hardAbstain?: HardAbstain;
}

export function computeDelta(inp: DeltaInput, m: DeltaModel = SEED_MODEL): DeltaResult {
  const def = MEASURES[inp.measure];
  const base = inp.measure === 'knee_flexion' && inp.value > 100 ? m.kneeDeepBase : m.base[inp.measure];

  let hardAbstain: HardAbstain | undefined;
  if (!Number.isFinite(inp.value)) hardAbstain = 'not_detected';
  else if (inp.vis < m.visMin) hardAbstain = 'low_visibility';
  else if (Math.abs(inp.oopDeg) > m.oopMaxDeg) hardAbstain = 'out_of_plane';

  // Visibility: 1 at ≥ visGood, linearly up to 2 at visMin.
  const fVis = inp.vis >= m.visGood ? 1 : 1 + Math.min(1, (m.visGood - inp.vis) / (m.visGood - m.visMin));
  const oop = Math.min(Math.abs(inp.oopDeg), 60);
  const fOop = 1 / Math.cos((oop * Math.PI) / 180);
  const [lo, hi] = def.range;
  const nearEnd = Number.isFinite(inp.value) && (inp.value - lo < m.rangeEndDeg || hi - inp.value < m.rangeEndDeg);
  // Knee deep flexion is already covered by kneeDeepBase.
  const fRange = nearEnd && !(inp.measure === 'knee_flexion' && inp.value > 100) ? m.rangeEndFactor : 1;
  const jitter = m.jitterK * (Number.isFinite(inp.jitterSd) ? inp.jitterSd : 0);

  const delta = base * fVis * fOop * fRange + jitter;

  // Attribution: which term added the most beyond the intrinsic base error?
  const excess: Record<Exclude<Cause, 'intrinsic'>, number> = {
    visibility: base * (fVis - 1),
    out_of_plane: base * (fOop - 1),
    range_end: base * (fRange - 1),
    jitter,
  };
  let dominant: Cause = 'intrinsic';
  let best = 0.1 * base; // a cause must add at least 10% of base to be "dominant"
  for (const [c, e] of Object.entries(excess) as [Exclude<Cause, 'intrinsic'>, number][]) {
    if (e > best) { best = e; dominant = c; }
  }
  if (hardAbstain === 'low_visibility' || hardAbstain === 'not_detected') dominant = 'visibility';
  if (hardAbstain === 'out_of_plane') dominant = 'out_of_plane';

  return { delta, base, factors: { vis: fVis, oop: fOop, range: fRange, jitter }, dominant, hardAbstain };
}

/** Merge calibration output (per-measure conformal quantile + bias) into a model. */
export function withCalibration(
  cal: { base: Partial<Record<MeasureId, number>>; bias?: Partial<Record<MeasureId, number>>; kneeDeepBase?: number },
  m: DeltaModel = SEED_MODEL,
): DeltaModel {
  return {
    ...m,
    base: { ...m.base, ...cal.base },
    bias: { ...m.bias, ...(cal.bias ?? {}) },
    kneeDeepBase: cal.kneeDeepBase ?? m.kneeDeepBase,
    source: 'calibrated',
  };
}
