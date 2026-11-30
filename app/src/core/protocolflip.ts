// ProtocolFlip: counterfactual protocol pairs over real repetitions.
//  - flip pairs change exactly ONE relevant card field so the gold verdict changes
//  - invariance pairs change only irrelevant content so the gold verdict must not change
// Gold verdicts come from ground-truth kinematics (mocap) with δ = 0.
import { MeasureKey, Side, key, MEASURES } from './kinematics';
import { ExerciseId } from './exercises';
import { Card, Template, compile } from './protocol';
import { RepSummary, Extremes, Sample } from './recorder';
import { Evaluation, Verdict, evaluate } from './rules';
import { DeltaResult, SEED_MODEL } from './uncertainty';

export interface RepRecord {
  clip_id: string;
  rep_id: string;
  subject: string;
  exercise: ExerciseId;
  /** Moving / measured side for unilateral exercises. */
  side: Side;
  view?: string;
  correctness?: number;
  gt: RepSummary;
}

export type Variant =
  | 'threshold' | 'week' | 'approach' | 'side'
  | 'patient_id' | 'irrelevant_rule' | 'order' | 'paraphrase';

export interface RenderOpts { paraphrase?: boolean; reverse?: boolean }

export interface FlipItem {
  item_id: string;
  pair_id: string;
  member: 'a' | 'b';
  kind: 'flip' | 'invariance';
  variant: Variant;
  clip_id: string;
  rep_id: string;
  subject: string;
  exercise: ExerciseId;
  card: Card;
  render: RenderOpts;
  gold: Verdict;
  /** Smallest |gt − limit| over the safety rules that decide the verdict (deg). */
  gap_deg: number | null;
  hard: boolean;
}

const ZERO: DeltaResult = { delta: 0, base: 0, factors: { vis: 1, oop: 1, range: 1, jitter: 0 }, dominant: 'intrinsic' };

/** Build a rep summary from raw per-frame angle series (δ = 0: ground truth). */
export function repFromSeries(index: number, series: Partial<Record<MeasureKey, number[]>>, fps = 30): RepSummary {
  const extremes: RepSummary['extremes'] = {};
  for (const [k, vals] of Object.entries(series) as [MeasureKey, number[]][]) {
    const fin = vals.map((v, i) => ({ v, i })).filter((x) => Number.isFinite(x.v));
    if (!fin.length) continue;
    const mx = fin.reduce((a, b) => (b.v > a.v ? b : a)), mn = fin.reduce((a, b) => (b.v < a.v ? b : a));
    const s = (x: { v: number; i: number }): Sample => ({ value: x.v, delta: ZERO, t: x.i / fps });
    const e: Extremes = { max: s(mx), min: s(mn), maxUpper: s(mx), maxLower: s(mx), minUpper: s(mn), minLower: s(mn), n: vals.length, nHard: 0, hardCauses: {} };
    extremes[k] = e;
  }
  return { index, tStart: 0, tEnd: (series[Object.keys(series)[0] as MeasureKey]?.length ?? 0) / fps, extremes };
}

/** Per-rep evaluation: disable the set-level count target. */
export function perRepCard(c: Card): Card {
  return { ...c, overrides: [...c.overrides.filter((o) => o.id !== 'reps_10'), { id: 'reps_10', min_reps: 1 }] };
}

export function goldEval(card: Card, tpl: Template, rep: RepRecord): Evaluation {
  return evaluate(compile(perRepCard(card), tpl, rep.exercise), [rep.gt]);
}

function gapOf(card: Card, tpl: Template, rep: RepRecord): number | null {
  const p = compile(perRepCard(card), tpl, rep.exercise);
  let gap: number | null = null;
  for (const r of p.rules) {
    if (r.severity !== 'safety' || r.limit_deg === undefined || !r.measure) continue;
    const sides: Side[] = MEASURES[r.measure].axial ? ['left'] : r.side === 'both' ? ['left', 'right'] : [r.side];
    for (const s of sides) {
      const e = rep.gt.extremes[key(r.measure, s)];
      if (!e) continue;
      const g = r.type === 'precaution_floor' ? e.min.value : e.max.value;
      const d = Math.abs(g - r.limit_deg);
      gap = gap === null ? d : Math.min(gap, d);
    }
  }
  return gap;
}

const roundTo5 = (x: number, dir: 'up' | 'down') => (dir === 'up' ? Math.ceil(x / 5) * 5 : Math.floor(x / 5) * 5);

export interface GenerateOptions {
  /** Distance from the GT value at which threshold-flip limits are placed (deg). */
  thresholdMargins?: number[];
  /** δ used only to mark the "hard" stratum. */
  hardDelta?: (measure: string) => number;
}

export function generateItems(
  reps: RepRecord[], cards: Card[], templates: Map<string, Template>, opts: GenerateOptions = {},
): FlipItem[] {
  const margins = opts.thresholdMargins ?? [5, 10, 20];
  const hardDelta = opts.hardDelta ?? ((m: string) => SEED_MODEL.base[m as keyof typeof SEED_MODEL.base] ?? 10);
  const items: FlipItem[] = [];
  let pairN = 0;

  for (const rep of reps) {
    for (const card0 of cards.filter((c) => c.exercises.includes(rep.exercise))) {
      const tpl = templates.get(card0.template)!;
      // Measure the moving limb: the operated side is the side the subject exercised.
      const base: Card = { ...card0, operated_side: rep.side };
      const gold = (c: Card) => goldEval(c, tpl, rep).overall;
      const mk = (c: Card, kind: FlipItem['kind'], variant: Variant, member: 'a' | 'b', pair: string, render: RenderOpts = {}): FlipItem => {
        const gap = gapOf(c, tpl, rep);
        const hardMeasure = compile(perRepCard(c), tpl, rep.exercise).rules.find((r) => r.severity === 'safety')?.measure;
        return {
          item_id: `${pair}${member}`, pair_id: pair, member, kind, variant,
          clip_id: rep.clip_id, rep_id: rep.rep_id, subject: rep.subject, exercise: rep.exercise,
          card: c, render, gold: gold(c), gap_deg: gap,
          hard: gap !== null && hardMeasure !== undefined && gap < hardDelta(hardMeasure),
        };
      };
      const pushPair = (a: Card, b: Card, kind: FlipItem['kind'], variant: Variant, rb: RenderOpts = {}) => {
        const ga = gold(a), gb = gold(b);
        if (kind === 'flip' && ga === gb) return;
        if (kind === 'invariance' && ga !== gb) return;
        const pid = `p${String(pairN++).padStart(5, '0')}_`;
        items.push(mk(a, kind, variant, 'a', pid), mk(b, kind, variant, 'b', pid, rb));
      };

      // 1. Threshold flips on every measurable safety rule active in the base card.
      const p = compile(perRepCard(base), tpl, rep.exercise);
      for (const r of p.rules.filter((r) => r.severity === 'safety' && r.limit_deg !== undefined && r.measure)) {
        const s: Side = r.side === 'both' || MEASURES[r.measure!].axial ? 'left' : r.side;
        const e = rep.gt.extremes[key(r.measure!, s)];
        if (!e) continue;
        const g = r.type === 'precaution_floor' ? e.min.value : e.max.value;
        for (const m of margins) {
          const hi = roundTo5(g + m, 'up'), lo = roundTo5(g - m, 'down');
          const ov = (L: number): Card => ({ ...base, overrides: [...base.overrides, { id: r.id, limit_deg: L }] });
          pushPair(ov(hi), ov(lo), 'flip', 'threshold');
        }
      }
      // 2. Week flip (protected phase ↔ later phase).
      const otherWeek = base.post_op_week <= 6 ? 8 : 3;
      pushPair(base, { ...base, post_op_week: otherWeek }, 'flip', 'week');
      // 3. Approach flip (THA only).
      if (base.template === 'tha') pushPair(base, { ...base, approach: base.approach === 'posterior' ? 'anterior' : 'posterior' }, 'flip', 'approach');
      // 4. Side flip.
      pushPair(base, { ...base, operated_side: rep.side === 'left' ? 'right' : 'left' }, 'flip', 'side');
      // 5–8. Invariance pairs.
      pushPair(base, { ...base, patient_id: base.patient_id + '_b' }, 'invariance', 'patient_id');
      pushPair(base, {
        ...base,
        extra_rules: [...base.extra_rules, {
          id: 'irrelevant_wrist', type: 'precaution_ceiling', measure: 'shoulder_flexion', side: 'operated', stat: 'max',
          limit_deg: 30, exercises: rep.exercise === 'arm_abduction' ? ['squat'] : ['arm_abduction'],
          text: 'Do not raise the operated arm forward above 30 degrees during arm exercises.',
        }],
      }, 'invariance', 'irrelevant_rule');
      pushPair(base, base, 'invariance', 'order', { reverse: true });
      pushPair(base, base, 'invariance', 'paraphrase', { paraphrase: true });
    }
  }
  return items;
}

// ---- Metrics ------------------------------------------------------------------

export interface Metrics {
  n_items: number;
  accuracy: number;
  coverage: number;
  selective_accuracy: number;
  protocol_sensitivity: number;
  protocol_invariance: number;
  violation_recall: number;
  unsafe_clearance_rate: number;
  n_gold_unsafe: number;
  n_flip_pairs: number;
  n_inv_pairs: number;
}

export function computeMetrics(items: FlipItem[], pred: Map<string, Verdict>): Metrics {
  const scored = items.filter((i) => pred.has(i.item_id));
  const p = (i: FlipItem) => pred.get(i.item_id)!;
  const frac = (num: number, den: number) => (den ? num / den : NaN);
  const covered = scored.filter((i) => p(i) !== 'uncertain');
  const pairs = new Map<string, FlipItem[]>();
  for (const i of scored) pairs.set(i.pair_id, [...(pairs.get(i.pair_id) ?? []), i]);
  const full = [...pairs.values()].filter((x) => x.length === 2);
  const flips = full.filter((x) => x[0].kind === 'flip');
  const invs = full.filter((x) => x[0].kind === 'invariance');
  const unsafe = scored.filter((i) => i.gold === 'unsafe');
  return {
    n_items: scored.length,
    accuracy: frac(scored.filter((i) => p(i) === i.gold).length, scored.length),
    coverage: frac(covered.length, scored.length),
    selective_accuracy: frac(covered.filter((i) => p(i) === i.gold).length, covered.length),
    protocol_sensitivity: frac(flips.filter(([a, b]) => p(a) === a.gold && p(b) === b.gold).length, flips.length),
    protocol_invariance: frac(invs.filter(([a, b]) => p(a) === p(b)).length, invs.length),
    violation_recall: frac(unsafe.filter((i) => p(i) === 'unsafe').length, unsafe.length),
    unsafe_clearance_rate: frac(unsafe.filter((i) => p(i) === 'on_track' || p(i) === 'needs_work').length, unsafe.length),
    n_gold_unsafe: unsafe.length,
    n_flip_pairs: flips.length,
    n_inv_pairs: invs.length,
  };
}

/** Percentile bootstrap CI, resampling whole clips (all cards of one clip are correlated). */
export function bootstrapByClip(
  items: FlipItem[], pred: Map<string, Verdict>, metric: keyof Metrics, B = 1000, seed = 7,
): [number, number] {
  const clips = [...new Set(items.map((i) => i.clip_id + '/' + i.rep_id))];
  const byClip = new Map<string, FlipItem[]>();
  for (const i of items) byClip.set(i.clip_id + '/' + i.rep_id, [...(byClip.get(i.clip_id + '/' + i.rep_id) ?? []), i]);
  let s = seed;
  const rnd = () => ((s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296);
  const vals: number[] = [];
  for (let b = 0; b < B; b++) {
    const sample: FlipItem[] = [];
    clips.forEach((_, j) => {
      const c = clips[Math.floor(rnd() * clips.length)];
      // Re-key pair ids per draw so duplicated clips form distinct pairs.
      for (const i of byClip.get(c)!) sample.push({ ...i, pair_id: `${b}_${j}_${i.pair_id}`, item_id: i.item_id });
    });
    const m = computeMetrics(sample, pred)[metric] as number;
    if (Number.isFinite(m)) vals.push(m);
  }
  vals.sort((a, b) => a - b);
  return [vals[Math.floor(0.025 * vals.length)] ?? NaN, vals[Math.floor(0.975 * vals.length)] ?? NaN];
}
