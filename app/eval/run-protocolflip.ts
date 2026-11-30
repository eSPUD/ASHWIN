// Generate ProtocolFlip items from REHAB24-6 ground-truth reps and score predictors.
// Usage:
//   npx tsx eval/run-protocolflip.ts --gt ../eval_out/rehab24_gt_reps.json \
//        [--pred ../eval_out/rehab24_mediapipe_reps.json] [--per-exercise 50] [--out ../eval_out]
// Predictors scored:
//   gold-check        rule engine on mocap angles, δ=0 (must be perfect: sanity check)
//   blind:on_track    protocol-blind constant (what a "predict correct" VLM does)
//   blind:majority    protocol-blind per-exercise majority verdict
//   PC                rule engine + gate on MediaPipe angles with δ (needs --pred)
//   A1 (no gate)      rule engine on MediaPipe angles with δ=0 (needs --pred)
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { FlipItem, RepRecord, bootstrapByClip, computeMetrics, generateItems, perRepCard, Metrics } from '../src/core/protocolflip';
import { compile } from '../src/core/protocol';
import { Verdict, evaluate } from '../src/core/rules';
import { RepSummary } from '../src/core/recorder';
import { arg, loadLibrary } from './lib';

const gtPath = arg('gt', '../eval_out/rehab24_gt_reps.json')!;
const predPath = arg('pred');
const outDir = arg('out', '../eval_out')!;
const perExercise = Number(arg('per-exercise', '0')); // 0 = all reps
const testSubjects = arg('test-subjects')?.split(',');

const { cards, templates } = loadLibrary();
let reps: RepRecord[] = JSON.parse(readFileSync(gtPath, 'utf8'));
const pred: Map<string, RepSummary> = new Map(
  predPath ? (JSON.parse(readFileSync(predPath, 'utf8')) as RepRecord[]).map((r) => [`${r.clip_id}/${r.rep_id}`, r.gt]) : [],
);
const predSide = new Map(
  predPath ? (JSON.parse(readFileSync(predPath, 'utf8')) as RepRecord[]).map((r) => [`${r.clip_id}/${r.rep_id}`, r.side]) : [],
);
// Measured side (camera-facing leg for bilateral exercises) also defines which GT side is judged.
if (pred.size) reps = reps.filter((r) => pred.has(`${r.clip_id}/${r.rep_id}`)).map((r) => ({ ...r, side: predSide.get(`${r.clip_id}/${r.rep_id}`) ?? r.side }));
if (testSubjects) reps = reps.filter((r) => testSubjects.includes(r.subject));
if (perExercise) {
  // Deterministic, spread-out subsample per exercise.
  const by = new Map<string, RepRecord[]>();
  reps.forEach((r) => by.set(r.exercise, [...(by.get(r.exercise) ?? []), r]));
  reps = [...by.values()].flatMap((rs) => rs.filter((_, i) => i % Math.max(1, Math.floor(rs.length / perExercise)) === 0).slice(0, perExercise));
}

const items = generateItems(reps, cards, templates);
mkdirSync(outDir, { recursive: true });
writeFileSync(join(outDir, 'protocolflip_items.json'), JSON.stringify(items));

// ---- predictors
const repKey = (i: FlipItem) => `${i.clip_id}/${i.rep_id}`;
const predictors: Record<string, Map<string, Verdict>> = {};
predictors['gold-check'] = new Map(items.map((i) => {
  const rep = reps.find((r) => repKey(i) === `${r.clip_id}/${r.rep_id}`)!;
  return [i.item_id, evaluate(compile(perRepCard(i.card), templates.get(i.card.template)!, i.exercise), [rep.gt]).overall];
}));
predictors['blind:on_track'] = new Map(items.map((i) => [i.item_id, 'on_track' as Verdict]));
const majority = new Map<string, Verdict>();
for (const ex of new Set(items.map((i) => i.exercise))) {
  const counts = new Map<Verdict, number>();
  items.filter((i) => i.exercise === ex).forEach((i) => counts.set(i.gold, (counts.get(i.gold) ?? 0) + 1));
  majority.set(ex, [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0]);
}
predictors['blind:majority'] = new Map(items.map((i) => [i.item_id, majority.get(i.exercise)!]));

if (pred.size) {
  const run = (zeroDelta: boolean) => new Map(items.map((i) => {
    const r = pred.get(repKey(i))!;
    const rep = zeroDelta ? stripDelta(r) : r;
    return [i.item_id, evaluate(compile(perRepCard(i.card), templates.get(i.card.template)!, i.exercise), [rep]).overall];
  }));
  predictors['PC (gate)'] = run(false);
  predictors['A1 (no gate)'] = run(true);
}

function stripDelta(r: RepSummary): RepSummary {
  const ex: RepSummary['extremes'] = {};
  for (const [k, e] of Object.entries(r.extremes)) {
    if (!e) continue;
    const z = <T extends { delta: { delta: number; hardAbstain?: unknown } }>(s: T): T => ({ ...s, delta: { ...s.delta, delta: 0, hardAbstain: undefined } });
    ex[k as keyof typeof ex] = { ...e, max: z(e.max), min: z(e.min), maxUpper: z(e.max), maxLower: z(e.max), minUpper: z(e.min), minLower: z(e.min), nHard: 0, hardCauses: {} };
  }
  return { ...r, extremes: ex };
}

// ---- report
const pct = (x: number) => (Number.isFinite(x) ? (100 * x).toFixed(1) : '–');
const cols: (keyof Metrics)[] = ['accuracy', 'coverage', 'selective_accuracy', 'protocol_sensitivity', 'protocol_invariance', 'violation_recall', 'unsafe_clearance_rate'];
const lines: string[] = [];
const variants = [...new Set(items.map((i) => i.variant))];
lines.push(`# ProtocolFlip results`, '', `- reps: ${reps.length} (${[...new Set(reps.map((r) => r.exercise))].join(', ')}); items: ${items.length}; flip pairs: ${items.filter((i) => i.kind === 'flip').length / 2}; invariance pairs: ${items.filter((i) => i.kind === 'invariance').length / 2}`);
lines.push(`- pairs by variant: ${variants.map((v) => `${v} ${items.filter((i) => i.variant === v).length / 2}`).join(', ')}`);
lines.push(`- gold verdicts: ${(['unsafe', 'needs_work', 'on_track'] as Verdict[]).map((v) => `${v} ${items.filter((i) => i.gold === v).length}`).join(', ')}; hard stratum (|gt − limit| < seed δ): ${items.filter((i) => i.hard).length}`);
lines.push('', `| predictor | ${cols.join(' | ')} |`, `|${'---|'.repeat(cols.length + 1)}`);
for (const [name, p] of Object.entries(predictors)) {
  const m = computeMetrics(items, p);
  lines.push(`| ${name} | ${cols.map((c) => pct(m[c] as number)).join(' | ')} |`);
}
for (const name of Object.keys(predictors).filter((n) => n.startsWith('PC') || n.startsWith('A1'))) {
  const p = predictors[name];
  lines.push('', `## ${name}: 95% bootstrap CIs (resampled by repetition)`);
  for (const c of ['protocol_sensitivity', 'unsafe_clearance_rate', 'coverage'] as (keyof Metrics)[]) {
    const [lo, hi] = bootstrapByClip(items, p, c, 500);
    lines.push(`- ${c}: ${pct(computeMetrics(items, p)[c] as number)} [${pct(lo)}, ${pct(hi)}]`);
  }
  const hard = items.filter((i) => i.hard), easy = items.filter((i) => !i.hard);
  lines.push(`- hard stratum: accuracy ${pct(computeMetrics(hard, p).accuracy)}, coverage ${pct(computeMetrics(hard, p).coverage)}, unsafe clearance ${pct(computeMetrics(hard, p).unsafe_clearance_rate)}`);
  lines.push(`- easy stratum: accuracy ${pct(computeMetrics(easy, p).accuracy)}, coverage ${pct(computeMetrics(easy, p).coverage)}, unsafe clearance ${pct(computeMetrics(easy, p).unsafe_clearance_rate)}`);
}
const report = lines.join('\n');
writeFileSync(join(outDir, 'protocolflip_report.md'), report + '\n');
console.log(report);
