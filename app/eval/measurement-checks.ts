// Measurement checks behind three statements in the report, written to ../eval_out/measurement_checks.md:
//  1. Glitch robustness: peak knee flexion vs mocap on REHAB24-6 side-view squats, clean and with
//     injected webcam-style glitches, for the previous filter (One-Euro only) and the current
//     recorder (5-frame running median, then One-Euro; via SetRecorder).
//  2. Frame-to-frame jitter of the angle: raw, One-Euro only, median + One-Euro.
//  3. Hold timer: synthetic repetitions with a known pause, through SetRecorder.
// Usage: npx tsx eval/measurement-checks.ts   (needs ../data/rehab24-6 and ../eval_out from steps 1-3)
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { readNpy } from './npy';
import { readSegmentation } from './rehab24-gt';
import { pickCamera } from './rehab24-mediapipe';
import { arg } from './lib';
import { computeMeasures, skeletonFromMediaPipe2D, MpLandmark, key, FrameMeasures } from '../src/core/kinematics';
import { OneEuro } from '../src/core/filter';
import { SetRecorder, median } from '../src/core/recorder';
import { EXERCISES } from '../src/core/exercises';
import { RepRecord } from '../src/core/protocolflip';

const data = arg('data', '../data/rehab24-6')!;
const out = arg('out', '../eval_out')!;
const GLITCH_RATE = 0.03, GLITCH_MIN = 20, GLITCH_SPAN = 15;

const gt = new Map((JSON.parse(readFileSync(join(out, 'rehab24_gt_reps.json'), 'utf8')) as RepRecord[]).map((r) => [`${r.clip_id}/${r.rep_id}`, r]));
const mp = new Map((JSON.parse(readFileSync(join(out, 'rehab24_mediapipe_reps_seed.json'), 'utf8')) as RepRecord[]).map((r) => [`${r.clip_id}/${r.rep_id}`, r]));
const squats = readSegmentation(join(data, 'Segmentation.csv')).filter((r) => r.exercise_id === '6');

type Row = { prev: number; cur: number };
const results: Record<'clean' | 'glitches', Row[]> = { clean: [], glitches: [] };
const jit: Record<string, number[]> = { raw: [], 'One-Euro only': [], 'median + One-Euro (current)': [] };
const sd2 = (s: number[]) => { const d = s.slice(2).map((v, i) => v - 2 * s[i + 1] + s[i]); const mu = d.reduce((a, b) => a + b, 0) / d.length; return Math.sqrt(d.reduce((a, b) => a + (b - mu) ** 2, 0) / d.length); };

for (const cond of ['clean', 'glitches'] as const) {
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (const r of squats) {
    const k = `${r.video_id}/${r.repetition_number}`;
    const g = gt.get(k), m = mp.get(k);
    if (!g || !m || m.view !== 'side') continue;
    const { cam } = pickCamera('squat', r.cam17_orientation);
    const dir = join(out, 'mediapipe', `${r.video_id}_${cam}`);
    if (!existsSync(join(dir, 'size.json'))) continue;
    const size = JSON.parse(readFileSync(join(dir, 'size.json'), 'utf8'));
    const lm = readNpy(join(dir, 'lm.npy'));
    const KK = key('knee_flexion', m.side);
    const truth = g.gt.extremes[KK]!.max.value;
    const at = (f: number): MpLandmark[] | null => { const o = f * 33 * 4; if (!Number.isFinite(lm.data[o])) return null; return Array.from({ length: 33 }, (_, i) => ({ x: lm.data[o + i * 4], y: lm.data[o + i * 4 + 1], z: lm.data[o + i * 4 + 2], visibility: lm.data[o + i * 4 + 3] })); };
    const f0 = Number(r.first_frame), f1 = Number(r.last_frame);
    const euro = new OneEuro(), medEuro = new OneEuro(), win: number[] = [];
    const rec = new SetRecorder({ exercise: EXERCISES.squat, primarySide: m.side, externalSegmentation: true });
    const raw: number[] = [], prev: number[] = [], cur: number[] = [];
    for (let f = Math.max(0, f0 - 15); f <= f1; f++) {
      const L = at(f); if (!L) continue;
      const t = f / 30;
      const measures = computeMeasures(skeletonFromMediaPipe2D(L, size.width, size.height));
      const a = measures[KK]; if (!a) continue;
      const glitch = cond === 'glitches' && rnd() < GLITCH_RATE ? GLITCH_MIN + rnd() * GLITCH_SPAN : 0;
      const v = a.value + glitch;
      const fm: FrameMeasures = { ...measures, [KK]: { ...a, value: v } };
      if (f === f0) rec.beginRep(t);
      rec.push({ t, measures: fm, yawDeg: 90 });
      const e = euro.filter(v, t);
      win.push(v); if (win.length > 5) win.shift();
      const me = medEuro.filter(median(win), t);
      if (f < f0) continue;
      raw.push(v); prev.push(e); cur.push(me);
    }
    if (raw.length < 10) continue;
    const peak = rec.endRep(f1 / 30).extremes[KK]!.max.value;
    results[cond].push({ prev: Math.max(...prev) - truth, cur: peak - truth });
    if (cond === 'clean') { jit.raw.push(sd2(raw)); jit['One-Euro only'].push(sd2(prev)); jit['median + One-Euro (current)'].push(sd2(cur)); }
  }
}

const st = (xs: number[]) => ({ mae: xs.reduce((s, x) => s + Math.abs(x), 0) / xs.length, worst: Math.max(...xs.map(Math.abs)) });
const f1d = (x: number) => x.toFixed(1);
const lines = [
  '# Measurement checks', '',
  `Generated ${new Date().toISOString()} by \`app/eval/measurement-checks.ts\`.`, '',
  '## 1. Peak knee flexion vs motion capture, REHAB24-6 squats (side view, all subjects)', '',
  `Glitches: ${GLITCH_RATE * 100}% of frames offset by +${GLITCH_MIN}–${GLITCH_MIN + GLITCH_SPAN}° (seeded random). Error = peak − mocap peak, uncorrected for bias.`, '',
  '| condition | n | One-Euro only: MAE | worst | median + One-Euro (current recorder): MAE | worst |', '|---|---|---|---|---|---|',
  ...(['clean', 'glitches'] as const).map((c) => { const p = st(results[c].map((r) => r.prev)), q = st(results[c].map((r) => r.cur)); return `| ${c} | ${results[c].length} | ${f1d(p.mae)} | ${f1d(p.worst)} | ${f1d(q.mae)} | ${f1d(q.worst)} |`; }),
  '', '## 2. Frame-to-frame jitter of the knee angle (clean squats)', '',
  'Mean over reps of the standard deviation of the second difference (degrees).', '',
  '| signal | jitter |', '|---|---|',
  ...Object.entries(jit).map(([k, v]) => `| ${k} | ${(v.reduce((a, b) => a + b, 0) / v.length).toFixed(2)} |`),
];

// ---- 3. hold timer on synthetic squats with a known pause (30 fps, ±1.5° sway while holding)
function squat(peak: number, holdS: number, speed: number): number[] {
  const n = Math.round(((peak - 10) / speed) * 30);
  const down = Array.from({ length: n }, (_, i) => 10 + ((peak - 10) * i) / (n - 1));
  const bottom = Array.from({ length: Math.round(holdS * 30) }, (_, i) => peak + 1.5 * Math.sin(i / 3));
  return [...Array(10).fill(10), ...down, ...bottom, ...[...down].reverse(), ...Array(10).fill(10)];
}
lines.push('', '## 3. Hold timer (synthetic squats through SetRecorder)', '', '| true pause (s) | movement speed (°/s) | measured hold (s) |', '|---|---|---|');
for (const [hold, speed] of [[0, 50], [0, 20], [1, 50], [2, 50], [2, 20]]) {
  const rec = new SetRecorder({ exercise: EXERCISES.squat, primarySide: 'left' });
  squat(60, hold, speed).forEach((a, i) => rec.push({ t: i / 30, measures: { 'knee_flexion:left': { value: a, vis: 0.95 }, 'hip_flexion:left': { value: a * 0.9, vis: 0.95 }, 'trunk_lean:left': { value: 15, vis: 0.95 } }, yawDeg: 90 }));
  lines.push(`| ${hold} | ${speed} | ${rec.reps[0]?.holdS?.toFixed(2) ?? 'no rep'} |`);
}
writeFileSync(join(out, 'measurement_checks.md'), lines.join('\n') + '\n');
console.log(lines.join('\n'));
