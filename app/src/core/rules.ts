// Deterministic rule engine + three-valued uncertainty gate. This module — never the VLM —
// owns every pass/fail decision. A precaution passes only if value+δ stays inside the limit
// for every frame of every rep; it fails only if value−δ is outside the limit somewhere.
import { MeasureKey, MEASURES, Side, key } from './kinematics';
import { ActiveRule, CompiledProtocol } from './protocol';
import { Extremes, RepSummary, Sample } from './recorder';
import { Cause, HardAbstain } from './uncertainty';

export type Status = 'pass' | 'fail' | 'uncertain' | 'ask' | 'not_measured';
export type Verdict = 'unsafe' | 'uncertain' | 'needs_work' | 'on_track';

export interface EvidenceRow {
  rule_id: string;
  type: ActiveRule['type'];
  severity: ActiveRule['severity'];
  text: string;
  measure?: string;
  side?: Side | 'both';
  limit_deg?: number;
  measured_deg?: number;
  delta_deg?: number;
  /** Distance to the limit/target on the good side (positive = OK, negative = beyond). */
  margin_deg?: number;
  status: Status;
  cause?: Cause | HardAbstain;
  worst_rep?: number;
  reps_evaluated: number;
  /** count_target only. */
  count?: number;
  min_reps?: number;
  /** hold_target only: required seconds, reps held long enough, and the median hold. */
  hold_s?: number;
  held_reps?: number;
  median_hold_s?: number;
}

export interface Evaluation {
  rows: EvidenceRow[];
  overall: Verdict;
  reps: number;
}

/** Timing slack for a hold (s): one or two video frames plus filter settling. */
export const HOLD_GRACE_S = 0.3;
/** Share of reps that must be held long enough for the hold goal to pass. */
export const HOLD_PASS_FRAC = 0.8;

/** Share of frames in a rep that may be unmeasurable before the rep cannot be cleared. */
export const MAX_HARD_FRAC = 0.1;

const r1 = (x: number) => Math.round(x * 10) / 10;

function dominantHard(e: Extremes): HardAbstain | undefined {
  let best: HardAbstain | undefined, n = 0;
  for (const [c, k] of Object.entries(e.hardCauses) as [HardAbstain, number][]) if (k > n) { n = k; best = c; }
  return best;
}

interface RepGate { status: 'pass' | 'fail' | 'uncertain'; sample: Sample; cause?: Cause | HardAbstain }

/** Gate one rep for a bound. kind 'ceiling': value ≤ L. kind 'floor': value ≥ L. */
function gateRep(e: Extremes, L: number, kind: 'ceiling' | 'floor'): RepGate {
  const lower = (s: Sample) => s.value - s.delta.delta;
  const upper = (s: Sample) => s.value + s.delta.delta;
  const hardFrac = e.n ? e.nHard / e.n : 1;
  if (kind === 'ceiling') {
    if (Number.isFinite(e.maxLower.value) && lower(e.maxLower) > L) return { status: 'fail', sample: e.max };
    if (!Number.isFinite(e.max.value) || hardFrac > MAX_HARD_FRAC) return { status: 'uncertain', sample: e.max, cause: dominantHard(e) ?? 'not_detected' };
    if (upper(e.maxUpper) <= L) return { status: 'pass', sample: e.max };
    return { status: 'uncertain', sample: e.maxUpper, cause: e.maxUpper.delta.dominant };
  }
  if (Number.isFinite(e.minUpper.value) && upper(e.minUpper) < L) return { status: 'fail', sample: e.min };
  if (!Number.isFinite(e.min.value) || hardFrac > MAX_HARD_FRAC) return { status: 'uncertain', sample: e.min, cause: dominantHard(e) ?? 'not_detected' };
  if (lower(e.minLower) >= L) return { status: 'pass', sample: e.min };
  return { status: 'uncertain', sample: e.minLower, cause: e.minLower.delta.dominant };
}

function extremesFor(rep: RepSummary, r: ActiveRule): Extremes[] {
  const m = r.measure!;
  const sides: Side[] = MEASURES[m].axial ? ['left'] : r.side === 'both' ? ['left', 'right'] : [r.side];
  return sides.map((s) => rep.extremes[key(m, s) as MeasureKey]).filter((x): x is Extremes => !!x);
}

function evalBoundRule(r: ActiveRule, reps: RepSummary[], kind: 'ceiling' | 'floor'): EvidenceRow {
  const L = r.limit_deg!;
  const base = baseRow(r, reps.length);
  const gates: (RepGate & { rep: number })[] = [];
  reps.forEach((rep) => extremesFor(rep, r).forEach((e) => gates.push({ ...gateRep(e, L, kind), rep: rep.index })));
  if (!gates.length) return { ...base, status: 'not_measured' };
  const pick = (st: RepGate['status']) => gates.filter((g) => g.status === st);
  const worstBy = (gs: typeof gates) =>
    gs.reduce((a, b) => (kind === 'ceiling' ? (b.sample.value > a.sample.value ? b : a) : b.sample.value < a.sample.value ? b : a));
  const fails = pick('fail'), unc = pick('uncertain');
  const g = fails.length ? worstBy(fails) : unc.length ? unc[0] : worstBy(gates);
  const status = fails.length ? 'fail' : unc.length ? 'uncertain' : 'pass';
  const measured = g.sample.value;
  return {
    ...base,
    limit_deg: L,
    measured_deg: Number.isFinite(measured) ? r1(measured) : undefined,
    delta_deg: r1(g.sample.delta.delta),
    margin_deg: Number.isFinite(measured) ? r1(kind === 'ceiling' ? L - measured : measured - L) : undefined,
    status,
    cause: status === 'uncertain' ? g.cause : undefined,
    worst_rep: g.rep,
  };
}

function evalTarget(r: ActiveRule, reps: RepSummary[]): EvidenceRow {
  const T = r.target_deg!;
  const base = baseRow(r, reps.length);
  const all = reps.flatMap((rep) => extremesFor(rep, r).map((e) => ({ e, rep: rep.index })));
  const usable = all.filter(({ e }) => Number.isFinite(e.max.value));
  if (!usable.length) return { ...base, status: 'not_measured', limit_deg: T };
  const isMax = r.stat === 'max';
  const best = usable.reduce((a, b) => (isMax ? (b.e.max.value > a.e.max.value ? b : a) : b.e.min.value < a.e.min.value ? b : a));
  const s = isMax ? best.e.max : best.e.min;
  const met = usable.some(({ e }) => (isMax ? e.maxLower.value - e.maxLower.delta.delta >= T : e.minUpper.value + e.minUpper.delta.delta <= T));
  const missed = usable.every(({ e }) => (isMax ? e.maxUpper.value + e.maxUpper.delta.delta < T : e.minLower.value - e.minLower.delta.delta > T));
  const status: Status = met ? 'pass' : missed ? 'fail' : 'uncertain';
  return {
    ...base,
    limit_deg: T,
    measured_deg: r1(s.value),
    delta_deg: r1(s.delta.delta),
    margin_deg: r1(isMax ? s.value - T : T - s.value),
    status,
    cause: status === 'uncertain' ? s.delta.dominant : undefined,
    worst_rep: best.rep,
  };
}

function evalHold(r: ActiveRule, reps: RepSummary[]): EvidenceRow {
  const base = { ...baseRow(r, reps.length), hold_s: r.hold_s };
  const holds = reps.map((x) => x.holdS).filter((x): x is number => x !== undefined && Number.isFinite(x));
  if (!holds.length) return { ...base, status: 'not_measured' };
  const need = (r.hold_s ?? 0) - HOLD_GRACE_S;
  const held = holds.filter((h) => h >= need).length;
  const sorted = [...holds].sort((a, b) => a - b);
  return { ...base, held_reps: held, median_hold_s: r1(sorted[Math.floor(sorted.length / 2)]), status: held >= Math.ceil(HOLD_PASS_FRAC * holds.length) ? 'pass' : 'fail' };
}

function baseRow(r: ActiveRule, n: number): EvidenceRow {
  return { rule_id: r.id, type: r.type, severity: r.severity, text: r.text, measure: r.measure, side: r.side, status: 'not_measured', reps_evaluated: n };
}

export function evaluate(p: CompiledProtocol, reps: RepSummary[]): Evaluation {
  const rows: EvidenceRow[] = p.rules.map((r) => {
    switch (r.type) {
      case 'precaution_ceiling': return evalBoundRule(r, reps, 'ceiling');
      case 'form_limit': return evalBoundRule(r, reps, 'ceiling');
      case 'precaution_floor': return evalBoundRule(r, reps, 'floor');
      case 'rom_target': return evalTarget(r, reps);
      case 'count_target': {
        const row = baseRow(r, reps.length);
        return { ...row, count: reps.length, min_reps: r.min_reps, status: reps.length >= (r.min_reps ?? 0) ? 'pass' : 'fail' };
      }
      case 'hold_target': return evalHold(r, reps);
      case 'not_visually_assessable': return { ...baseRow(r, reps.length), status: 'ask' };
    }
  });
  return { rows, overall: overallVerdict(rows), reps: reps.length };
}

export function overallVerdict(rows: EvidenceRow[]): Verdict {
  const safety = rows.filter((r) => r.severity === 'safety');
  if (safety.some((r) => r.status === 'fail')) return 'unsafe';
  if (safety.some((r) => r.status === 'uncertain' || r.status === 'not_measured')) return 'uncertain';
  const other = rows.filter((r) => r.severity === 'form' || r.severity === 'progress');
  if (other.some((r) => r.status === 'fail')) return 'needs_work';
  // A target or form rule we could not measure must not be reported as "on track".
  if (other.some((r) => r.status === 'uncertain' || r.status === 'not_measured')) return 'uncertain';
  return 'on_track';
}
