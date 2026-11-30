// Ground-truth repetitions from REHAB24-6 mocap (3D joints, 30 fps, y-up metres).
// Usage: npx tsx eval/rehab24-gt.ts --data ../data/rehab24-6 --out ../eval_out/rehab24_gt_reps.json
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { REHAB24, computeMeasures, skeletonFromJointArray, MeasureKey, Side } from '../src/core/kinematics';
import { v } from '../src/core/vec';
import { EXERCISES, ExerciseId } from '../src/core/exercises';
import { RepRecord, repFromSeries } from '../src/core/protocolflip';
import { readNpy, frame } from './npy';
import { arg } from './lib';

const data = arg('data', '../data/rehab24-6')!;
const out = arg('out', '../eval_out/rehab24_gt_reps.json')!;

const byRehabId = new Map<number, ExerciseId>(
  Object.values(EXERCISES).filter((e) => e.rehab24Id).map((e) => [e.rehab24Id!, e.id]),
);

export interface SegRow {
  video_id: string; repetition_number: string; exercise_id: string; person_id: string;
  first_frame: string; last_frame: string; cam17_orientation: string; mocap_erroneous: string;
  exercise_subtype: string; correctness: string;
}

export function readSegmentation(path: string): SegRow[] {
  const [head, ...lines] = readFileSync(path, 'utf8').trim().split(/\r?\n/);
  const cols = head.split(';');
  return lines.map((l) => Object.fromEntries(l.split(';').map((v, i) => [cols[i], v])) as unknown as SegRow);
}

export function sideOf(sub: string): Side {
  return /left/.test(sub) ? 'left' : 'right'; // squats are bilateral; default right
}

function main() {
  const rows = readSegmentation(join(data, 'Segmentation.csv'));
  const cache = new Map<string, ReturnType<typeof readNpy>>();
  const reps: RepRecord[] = [];
  let skipped = 0;
  for (const r of rows) {
    const ex = byRehabId.get(Number(r.exercise_id));
    if (!ex) continue;
    if (r.mocap_erroneous === '1') { skipped++; continue; }
    const path = join(data, '3d_joints', `Ex${r.exercise_id}`, `${r.video_id}-30fps.npy`);
    if (!existsSync(path)) { skipped++; continue; }
    if (!cache.has(path)) cache.set(path, readNpy(path));
    const a = cache.get(path)!;
    const f0 = Number(r.first_frame), f1 = Math.min(Number(r.last_frame), a.shape[0] - 1);
    const series: Partial<Record<MeasureKey, number[]>> = {};
    for (let f = f0; f <= f1; f++) {
      const m = computeMeasures(skeletonFromJointArray(frame(a, f), REHAB24, v(0, 1, 0)));
      for (const [k, val] of Object.entries(m) as [MeasureKey, { value: number }][]) (series[k] ??= []).push(val.value);
    }
    reps.push({
      clip_id: r.video_id, rep_id: r.repetition_number, subject: r.person_id, exercise: ex,
      side: sideOf(r.exercise_subtype), view: r.cam17_orientation, correctness: Number(r.correctness),
      gt: repFromSeries(0, series),
    });
  }
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify(reps));
  const by = (k: (x: RepRecord) => string) => reps.reduce((m, x) => m.set(k(x), (m.get(k(x)) ?? 0) + 1), new Map<string, number>());
  console.log(`wrote ${reps.length} reps (${skipped} skipped: mocap errors / missing) -> ${out}`);
  console.log('by exercise:', Object.fromEntries(by((x) => x.exercise)));
  // Ground-truth ranges of the angles that drive the synthetic rules.
  const stat = (ex: ExerciseId, k: MeasureKey, which: 'max' | 'min') => {
    const vals = reps.filter((x) => x.exercise === ex).map((x) => x.gt.extremes[k]?.[which].value).filter((x): x is number => Number.isFinite(x)).sort((a, b) => a - b);
    const q = (p: number) => vals[Math.floor(p * (vals.length - 1))]?.toFixed(1);
    return `${ex} ${k} ${which}: p5 ${q(0.05)} · median ${q(0.5)} · p95 ${q(0.95)} (n=${vals.length})`;
  };
  console.log(stat('squat', 'hip_flexion:right', 'max'));
  console.log(stat('squat', 'knee_flexion:right', 'max'));
  console.log(stat('squat', 'trunk_lean:left', 'max'));
  console.log(stat('standing_hip_abduction', 'hip_abduction:right', 'max'));
  console.log(stat('standing_hip_abduction', 'hip_abduction:left', 'max'));
  console.log(stat('arm_abduction', 'shoulder_abduction:right', 'max'));
}

if (process.argv[1]?.endsWith("rehab24-gt.ts")) main();
