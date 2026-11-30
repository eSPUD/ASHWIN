// REHAB24-6 × MediaPipe: (1) make pose-extraction jobs for the sampled reps, choosing the
// camera that gives each exercise its required view; (2) convert extracted landmarks into
// RepRecords measured by the *same* browser code path (kinematics → One-Euro → δ → extremes);
// (3) calibrate δ against mocap on held-out subjects (split-conformal) and report angle error.
//
//   npx tsx eval/rehab24-mediapipe.ts jobs    --per-exercise 50
//   (run eval/extract_pose.py on the jobs file)
//   npx tsx eval/rehab24-mediapipe.ts convert [--calibration ../eval_out/calibration.json]
//   npx tsx eval/rehab24-mediapipe.ts calibrate --cal-subjects 1,2,3,4
import { readFileSync, writeFileSync, readdirSync, existsSync, mkdirSync, statSync } from 'node:fs';
import { join, basename } from 'node:path';
import { EXERCISES, ExerciseId } from '../src/core/exercises';
import { MEASURES, MeasureId, MeasureKey, bodyYawDeg, computeMeasures, key, skeletonFromMediaPipe2D, skeletonFromMediaPipeWorld, MpLandmark } from '../src/core/kinematics';
import { RepRecord } from '../src/core/protocolflip';
import { SetRecorder } from '../src/core/recorder';
import { DeltaModel, SEED_MODEL, withCalibration } from '../src/core/uncertainty';
import { readNpy } from './npy';
import { arg } from './lib';
import { readSegmentation, SegRow } from './rehab24-gt';

const data = arg('data', '../data/rehab24-6')!;
const outDir = arg('out', '../eval_out')!;
const mpDir = join(outDir, 'mediapipe');
const cmd = process.argv[2];

const EX_BY_ID = new Map<number, ExerciseId>(Object.values(EXERCISES).filter((e) => e.rehab24Id).map((e) => [e.rehab24Id!, e.id]));

/** Camera giving the exercise's required view. cam17 'front' ⇒ cam18 'side' (Segmentation.txt). */
export function pickCamera(ex: ExerciseId, orient: string): { cam: 'Camera17' | 'Camera18'; view: string } {
  const needSide = EXERCISES[ex].view === 'side';
  if (orient === 'half-profile') return { cam: 'Camera17', view: 'half-profile' };
  if (orient === 'front') return needSide ? { cam: 'Camera18', view: 'side' } : { cam: 'Camera17', view: 'front' };
  /* profile */ return needSide ? { cam: 'Camera17', view: 'side' } : { cam: 'Camera18', view: 'front' };
}

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => { const p = join(dir, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
}

function videoIndex(): Map<string, string> {
  const vdir = join(data, 'videos');
  const idx = new Map<string, string>();
  for (const p of walk(vdir).filter((p) => /\.(mp4|avi|mov|mkv)$/i.test(p))) {
    const b = basename(p);
    const id = /PM_\d+/.exec(b)?.[0];
    const cam = /(?:Camera|cam|c)[-_ ]?(17|18)/i.exec(b)?.[1];
    if (id && cam) idx.set(`${id}/Camera${cam}`, p);
  }
  return idx;
}

function sampledRows(): SegRow[] {
  const per = Number(arg('per-exercise', '50'));
  const rows = readSegmentation(join(data, 'Segmentation.csv')).filter((r) => EX_BY_ID.has(Number(r.exercise_id)) && r.mocap_erroneous !== '1');
  const gt: RepRecord[] = JSON.parse(readFileSync(join(outDir, 'rehab24_gt_reps.json'), 'utf8'));
  const keep = new Set(gt.map((r) => `${r.clip_id}/${r.rep_id}`));
  const by = new Map<string, SegRow[]>();
  rows.filter((r) => keep.has(`${r.video_id}/${r.repetition_number}`)).forEach((r) => by.set(r.exercise_id, [...(by.get(r.exercise_id) ?? []), r]));
  // Same deterministic spread as run-protocolflip --per-exercise.
  return [...by.values()].flatMap((rs) => rs.filter((_, i) => i % Math.max(1, Math.floor(rs.length / per)) === 0).slice(0, per));
}

function makeJobs() {
  const idx = videoIndex();
  if (!idx.size) throw new Error(`no videos found under ${join(data, 'videos')}`);
  const jobs = new Map<string, { video: string; out_id: string; ranges: number[][] }>();
  let missing = 0;
  for (const r of sampledRows()) {
    const ex = EX_BY_ID.get(Number(r.exercise_id))!;
    const { cam } = pickCamera(ex, r.cam17_orientation);
    const video = idx.get(`${r.video_id}/${cam}`);
    if (!video) { missing++; continue; }
    const id = `${r.video_id}_${cam}`;
    const j = jobs.get(id) ?? { video, out_id: id, ranges: [] };
    j.ranges.push([Number(r.first_frame), Number(r.last_frame)]);
    jobs.set(id, j);
  }
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, 'pose_jobs.json'), JSON.stringify([...jobs.values()], null, 1));
  console.log(`${jobs.size} videos, ${[...jobs.values()].reduce((a, j) => a + j.ranges.length, 0)} reps (${missing} missing video)`);
}

function convert(model: DeltaModel, outName: string) {
  const reps: RepRecord[] = [];
  const cache = new Map<string, { lm: ReturnType<typeof readNpy>; world: ReturnType<typeof readNpy>; w: number; h: number }>();
  for (const r of sampledRows()) {
    const ex = EX_BY_ID.get(Number(r.exercise_id))!;
    const { cam, view } = pickCamera(ex, r.cam17_orientation);
    const dir = join(mpDir, `${r.video_id}_${cam}`);
    if (!existsSync(join(dir, 'size.json'))) continue;
    if (!cache.has(dir)) {
      const size = JSON.parse(readFileSync(join(dir, 'size.json'), 'utf8'));
      cache.set(dir, { lm: readNpy(join(dir, 'lm.npy')), world: readNpy(join(dir, 'world.npy')), w: size.width, h: size.height });
    }
    const v = cache.get(dir)!;
    const f0v = Number(r.first_frame), f1v = Math.min(Number(r.last_frame), v.lm.shape[0] - 1);
    // Bilateral exercises: measure the camera-facing leg (the far leg is occluded in side view).
    const visOf = (idx: number[]) => {
      let s = 0, n = 0;
      for (let f = f0v; f <= f1v; f++) for (const i of idx) { const x = v.lm.data[(f * 33 + i) * 4 + 3]; if (Number.isFinite(x)) { s += x; n++; } }
      return n ? s / n : 0;
    };
    const side = EXERCISES[ex].bilateral
      ? (visOf([23, 25, 27]) >= visOf([24, 26, 28]) ? 'left' : 'right')
      : /left/.test(r.exercise_subtype) ? 'left' : 'right';
    const rec = new SetRecorder({ exercise: EXERCISES[ex], primarySide: side, deltaModel: model, externalSegmentation: true });
    const f0 = Number(r.first_frame), f1 = Math.min(Number(r.last_frame), v.lm.shape[0] - 1);
    const lmAt = (a: ReturnType<typeof readNpy>, f: number): MpLandmark[] | null => {
      const o = f * 33 * 4;
      if (!Number.isFinite(a.data[o])) return null;
      return Array.from({ length: 33 }, (_, i) => ({ x: a.data[o + i * 4], y: a.data[o + i * 4 + 1], z: a.data[o + i * 4 + 2], visibility: a.data[o + i * 4 + 3] }));
    };
    const yaws: number[] = [];
    for (let f = Math.max(0, f0 - 15); f <= f1; f++) {
      if (f === f0) rec.beginRep(f / 30);
      const lms = lmAt(v.lm, f), world = lmAt(v.world, f);
      if (!lms || !world) { rec.push({ t: f / 30, measures: {}, yawDeg: 0 }); continue; }
      const measures = computeMeasures(skeletonFromMediaPipe2D(lms, v.w, v.h));
      const yaw = bodyYawDeg(skeletonFromMediaPipeWorld(world, lms));
      if (f >= f0 && Number.isFinite(yaw)) yaws.push(Math.abs(yaw));
      rec.push({ t: f / 30, measures, yawDeg: yaw });
    }
    const rep = rec.endRep(f1 / 30);
    const yawMedian = yaws.length ? [...yaws].sort((a, b) => a - b)[Math.floor(yaws.length / 2)] : NaN;
    reps.push({ clip_id: r.video_id, rep_id: r.repetition_number, subject: r.person_id, exercise: ex, side, view, correctness: Number(r.correctness), yaw_median_deg: Math.round(yawMedian * 10) / 10, gt: { ...rep, index: 0 } } as RepRecord);
  }
  writeFileSync(join(outDir, outName), JSON.stringify(reps));
  console.log(`wrote ${reps.length} MediaPipe-measured reps -> ${join(outDir, outName)} (δ model: ${model.source})`);
}

/** Peak-angle error of MediaPipe vs mocap per measure × view; conformal δ from calibration subjects. */
function calibrate() {
  const calSubjects = (arg('cal-subjects', '1,2,3,4') as string).split(',');
  const gt = new Map((JSON.parse(readFileSync(join(outDir, 'rehab24_gt_reps.json'), 'utf8')) as RepRecord[]).map((r) => [`${r.clip_id}/${r.rep_id}`, r]));
  const mp: RepRecord[] = JSON.parse(readFileSync(join(outDir, 'rehab24_mediapipe_reps_seed.json'), 'utf8'));
  type Res = { m: MeasureId; view: string; subject: string; res: number; stat: 'max' | 'min'; gtv: number };
  const res: Res[] = [];
  for (const r of mp) {
    const g = gt.get(`${r.clip_id}/${r.rep_id}`);
    if (!g) continue;
    for (const m of EXERCISES[r.exercise].tracked) {
      const k: MeasureKey = key(m, MEASURES[m].axial ? 'left' : r.side);
      const a = r.gt.extremes[k], b = g.gt.extremes[k];
      if (!a || !b || !Number.isFinite(a.max.value) || !Number.isFinite(b.max.value)) continue;
      res.push({ m, view: r.view ?? '?', subject: r.subject, res: a.max.value - b.max.value, stat: 'max', gtv: b.max.value });
      if (m === 'hip_abduction') res.push({ m, view: r.view ?? '?', subject: r.subject, res: a.min.value - b.min.value, stat: 'min', gtv: b.min.value });
    }
  }
  const lines = ['# MediaPipe (full, 2D image-plane) vs REHAB24-6 mocap — peak-angle error', '', `Calibration subjects: ${calSubjects.join(', ')}; test = the rest. Residual = MediaPipe − mocap (deg).`, '', '| measure | view | n (all) | bias (all) | MAE (all) | RMSE (all) | |res| q90 (cal) | coverage of q90 on test | n (test) | bias (test) | MAE (test) | MAE (test, after cal. bias correction) |', '|---|---|---|---|---|---|---|---|---|---|---|---|'];
  const cal: { base: Partial<Record<MeasureId, number>>; bias: Partial<Record<MeasureId, number>> } = { base: {}, bias: {} };
  const groups = new Map<string, Res[]>();
  res.forEach((x) => groups.set(`${x.m}|${x.view}`, [...(groups.get(`${x.m}|${x.view}`) ?? []), x]));
  const mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / Math.max(1, a.length);
  const q = (a: number[], p: number) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.ceil(p * (s.length + 1)) - 1)] ?? NaN; };
  for (const [g, xs] of [...groups.entries()].sort()) {
    const [m, view] = g.split('|') as [MeasureId, string];
    const calX = xs.filter((x) => calSubjects.includes(x.subject)), test = xs.filter((x) => !calSubjects.includes(x.subject));
    const bias = mean(calX.map((x) => x.res));
    const q90 = q(calX.map((x) => Math.abs(x.res - bias)), 0.9);
    const cov = mean(test.map((x) => (Math.abs(x.res - bias) <= q90 ? 1 : 0)));
    lines.push(`| ${m} | ${view} | ${xs.length} | ${mean(xs.map((x) => x.res)).toFixed(1)} | ${mean(xs.map((x) => Math.abs(x.res))).toFixed(1)} | ${Math.sqrt(mean(xs.map((x) => x.res ** 2))).toFixed(1)} | ${q90.toFixed(1)} | ${(100 * cov).toFixed(0)}% | ${test.length} | ${mean(test.map((x) => x.res)).toFixed(1)} | ${mean(test.map((x) => Math.abs(x.res))).toFixed(1)} | ${mean(test.map((x) => Math.abs(x.res - bias))).toFixed(1)} |`);
    // Calibrate from the view each measure is meant to be taken in (side for sagittal, front for frontal).
    if (view === MEASURES[m].view && calX.length >= 10) { cal.base[m] = Math.round(q90 * 10) / 10; cal.bias[m] = Math.round(bias * 10) / 10; }
  }
  // Body yaw estimated from the 3D world landmarks, by camera view (median over reps of each rep's median |yaw|).
  const yawBy = new Map<string, number[]>();
  for (const r of mp as (RepRecord & { yaw_median_deg?: number })[]) if (Number.isFinite(r.yaw_median_deg)) yawBy.set(r.view ?? '?', [...(yawBy.get(r.view ?? '?') ?? []), r.yaw_median_deg!]);
  lines.push('', '## Body yaw from 3D world landmarks, by camera view', '', '| view | reps | median |yaw| (deg) |', '|---|---|---|');
  for (const [v, ys] of [...yawBy.entries()].sort()) lines.push(`| ${v} | ${ys.length} | ${[...ys].sort((a, b) => a - b)[Math.floor(ys.length / 2)].toFixed(1)} |`);
  writeFileSync(join(outDir, 'calibration.json'), JSON.stringify(cal, null, 2));
  writeFileSync(join(outDir, 'angle_error_report.md'), lines.join('\n') + '\n');
  console.log(lines.join('\n'));
  console.log('\ncalibration ->', join(outDir, 'calibration.json'), JSON.stringify(cal));
}

const isMain = process.argv[1]?.endsWith('rehab24-mediapipe.ts');
if (!isMain) { /* imported as a library */ } else if (cmd === 'jobs') makeJobs();
else if (cmd === 'convert') {
  const calPath = arg('calibration');
  const model = calPath ? withCalibration(JSON.parse(readFileSync(calPath, 'utf8'))) : SEED_MODEL;
  convert(model, calPath ? 'rehab24_mediapipe_reps_calibrated.json' : 'rehab24_mediapipe_reps_seed.json');
} else if (cmd === 'calibrate') calibrate();
else console.log('usage: rehab24-mediapipe.ts jobs|convert|calibrate');
