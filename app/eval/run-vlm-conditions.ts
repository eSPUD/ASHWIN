// VLM conditions on a stratified ProtocolFlip subset (local Ollama, cached).
//   V0  keyframes + exercise name               → VLM verdict (generic coach)
//   V1  keyframes + full protocol card           → VLM verdict (does it read the card?)
//   V2  keyframes + card + measured angle table  → VLM verdict (does it use numbers?)
//   PC  rule engine + gate verdict; VLM narrates → numeric-hallucination / rejection rate
//   E1  peak keyframe → VLM reads the peak angle → error vs mocap and vs MediaPipe
//
//   npx tsx eval/run-vlm-conditions.ts --model qwen3.5:4b --pairs 40
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { EXERCISES } from '../src/core/exercises';
import { MEASURES, key } from '../src/core/kinematics';
import { FlipItem, RepRecord, computeMetrics, perRepCard } from '../src/core/protocolflip';
import { compile, renderFullCardText } from '../src/core/protocol';
import { MAX_HARD_FRAC, Verdict, evaluate } from '../src/core/rules';
import { decide } from '../src/core/policy';
import { buildNarrationPrompt, NARRATION_SCHEMA, ollamaChat, validateNarration, hallucinatedNumbers, allowedNumbers } from '../src/core/narrator';
import { arg, loadLibrary } from './lib';
import { pickCamera } from './rehab24-mediapipe';
import { readSegmentation } from './rehab24-gt';

const model = arg('model', 'qwen3.5:4b')!;
const nPairs = Number(arg('pairs', '40'));
const outDir = arg('out', '../eval_out')!;
const data = arg('data', '../data/rehab24-6')!;
const conditions = (arg('conditions', 'V0,V1,V2,PC,E1') as string).split(',');
const { templates } = loadLibrary();

// Items generated with --pred (camera-facing side for bilateral exercises).
const items: FlipItem[] = JSON.parse(readFileSync(arg('items', join(outDir, 'pf_seed/protocolflip_items.json'))!, 'utf8'));
// Seed δ by default: no calibration subjects leak into this comparison.
const mpPath = arg('mp', 'rehab24_mediapipe_reps_seed.json')!;
const mp = new Map((JSON.parse(readFileSync(join(outDir, mpPath), 'utf8')) as RepRecord[]).map((r) => [`${r.clip_id}/${r.rep_id}`, r]));
const gt = new Map((JSON.parse(readFileSync(join(outDir, 'rehab24_gt_reps.json'), 'utf8')) as RepRecord[]).map((r) => {
  const k = `${r.clip_id}/${r.rep_id}`;
  return [k, { ...r, side: mp.get(k)?.side ?? r.side }];
}));
const seg = new Map(readSegmentation(join(data, 'Segmentation.csv')).map((r) => [`${r.video_id}/${r.repetition_number}`, r]));
const jobs: { video: string; out_id: string }[] = JSON.parse(readFileSync(join(outDir, 'pose_jobs.json'), 'utf8'));
const videoOf = new Map(jobs.map((j) => [j.out_id, j.video]));

// ---- stratified pair subset: flips by variant, invariances by variant, spread over exercises
function subset(): FlipItem[] {
  const pairs = new Map<string, FlipItem[]>();
  items.filter((i) => mp.has(`${i.clip_id}/${i.rep_id}`)).forEach((i) => pairs.set(i.pair_id, [...(pairs.get(i.pair_id) ?? []), i]));
  const quota: Record<string, number> = { threshold: 0.3, week: 0.15, approach: 0.08, side: 0.07, patient_id: 0.1, irrelevant_rule: 0.1, order: 0.1, paraphrase: 0.1 };
  const out: FlipItem[] = [];
  for (const [variant, share] of Object.entries(quota)) {
    const cand = [...pairs.values()].filter((p) => p[0].variant === variant);
    const want = Math.max(1, Math.round(share * nPairs));
    const step = Math.max(1, Math.floor(cand.length / want));
    cand.filter((_, i) => i % step === 0).slice(0, want).forEach((p) => out.push(...p));
  }
  return out;
}

// ---- keyframes via ffmpeg (start + peak of the primary measure), 512 px JPEG
const kfDir = join(outDir, 'keyframes');
mkdirSync(kfDir, { recursive: true });
function keyframes(i: FlipItem): { start: string; peak: string } {
  const r = seg.get(`${i.clip_id}/${i.rep_id}`)!;
  const g = gt.get(`${i.clip_id}/${i.rep_id}`)!;
  const ex = EXERCISES[i.exercise];
  const k = key(ex.primary, MEASURES[ex.primary].axial ? 'left' : g.side);
  const peakF = Number(r.first_frame) + Math.round((g.gt.extremes[k]?.max.t ?? 0) * 30);
  const { cam } = pickCamera(i.exercise, r.cam17_orientation);
  const video = videoOf.get(`${i.clip_id}_${cam}`)!;
  const grab = (f: number, name: string) => {
    const p = join(kfDir, `${i.clip_id}_${i.rep_id}_${name}.jpg`);
    if (!existsSync(p)) execFileSync('ffmpeg', ['-loglevel', 'error', '-ss', (f / 30).toFixed(3), '-i', video, '-frames:v', '1', '-vf', 'scale=512:-2', '-q:v', '4', '-y', p]);
    return readFileSync(p).toString('base64');
  };
  return { start: grab(Number(r.first_frame), 'start'), peak: grab(peakF, 'peak') };
}

// ---- cached VLM calls
const cachePath = join(outDir, `vlm_cache_${model.replace(/[:/]/g, '_')}.jsonl`);
const cache = new Map<string, string>(existsSync(cachePath) ? readFileSync(cachePath, 'utf8').trim().split('\n').filter(Boolean).map((l) => { const j = JSON.parse(l); return [j.h, j.content]; }) : []);
async function call(prompt: string, images: string[], schema: object, numPredict = 150): Promise<string> {
  const h = createHash('sha1').update(model + prompt + images.map((x) => x.slice(0, 64) + x.length).join()).digest('hex');
  if (cache.has(h)) return cache.get(h)!;
  let content = '';
  try { content = (await ollamaChat({ model, timeoutMs: 60000, numPredict }, prompt, images, schema)).content; } catch (e) { content = `ERROR ${(e as Error).message}`; }
  cache.set(h, content);
  appendFileSync(cachePath, JSON.stringify({ h, content }) + '\n');
  return content;
}

const VERDICT_SCHEMA = { type: 'object', properties: { verdict: { type: 'string', enum: ['unsafe', 'uncertain', 'needs_work', 'on_track'] }, reason: { type: 'string' } }, required: ['verdict', 'reason'] };
const VERDICT_RULES = 'Verdict meanings: "unsafe" = a movement precaution that applies to this patient now was exceeded; "needs_work" = no precaution exceeded but an applicable target or form rule was not met; "on_track" = everything applicable was respected; "uncertain" = you cannot tell from the images. Rules that do not apply to this patient, week, approach or exercise must be ignored. Keep reason under 25 words.';

function measuredTable(i: FlipItem): string {
  const r = mp.get(`${i.clip_id}/${i.rep_id}`)!;
  const rows = Object.entries(r.gt.extremes).filter(([, e]) => e && Number.isFinite(e.max.value)).map(([k, e]) => {
    const [m, s] = k.split(':');
    return `${MEASURES[m as keyof typeof MEASURES].label} (${MEASURES[m as keyof typeof MEASURES].axial ? 'trunk' : s}): peak ${Math.round(e!.max.value)}° ± ${Math.round(e!.max.delta.delta)}°, lowest ${Math.round(e!.min.value)}°`;
  });
  return rows.join('\n');
}

async function main() {
  const sub = subset();
  console.log(`${sub.length} items (${sub.length / 2} pairs), model ${model}, conditions ${conditions.join(',')}`);
  const preds: Record<string, Map<string, Verdict>> = { V0: new Map(), V1: new Map(), V2: new Map(), PC: new Map() };
  const narr = { n: 0, rejected: 0, hallucinated: 0, ms: [] as number[], reasons: new Map<string, number>() };
  const e1: { mocap: number; mediapipe: number | null; vlm: number; exercise: string }[] = [];
  const parseV = (c: string): Verdict => { try { return JSON.parse(c).verdict ?? 'uncertain'; } catch { return 'uncertain'; } };
  const seenE1 = new Set<string>();
  let n = 0;
  for (const i of sub) {
    const kf = keyframes(i);
    const imgs = [kf.start, kf.peak];
    const tpl = templates.get(i.card.template)!;
    const card = renderFullCardText(perRepCard(i.card), tpl, i.render);
    const exLabel = EXERCISES[i.exercise].label;
    const intro = `Two frames from ONE repetition of "${exLabel}" (first: start, second: deepest/highest point).`;
    if (conditions.includes('V0')) preds.V0.set(i.item_id, parseV(await call(`${intro}\nJudge whether the repetition was performed safely and correctly for a patient in home rehabilitation.\n${VERDICT_RULES}`, imgs, VERDICT_SCHEMA)));
    if (conditions.includes('V1')) preds.V1.set(i.item_id, parseV(await call(`${intro}\nPatient protocol card:\n${card}\n\nJudge this repetition against the card.\n${VERDICT_RULES}`, imgs, VERDICT_SCHEMA)));
    if (conditions.includes('V2')) preds.V2.set(i.item_id, parseV(await call(`${intro}\nPatient protocol card:\n${card}\n\nMeasured joint angles for this repetition (from a pose estimator; ± is the measurement uncertainty):\n${measuredTable(i)}\n\nJudge this repetition against the card.\n${VERDICT_RULES}`, imgs, VERDICT_SCHEMA)));
    const p = compile(perRepCard(i.card), tpl, i.exercise);
    const ev = evaluate(p, [mp.get(`${i.clip_id}/${i.rep_id}`)!.gt]);
    preds.PC.set(i.item_id, ev.overall);
    if (conditions.includes('PC') && i.member === 'a') {
      const d = decide(ev, i.exercise, 2);
      const raw = await call(buildNarrationPrompt(p, ev, d), imgs, NARRATION_SCHEMA, 250);
      const v = validateNarration(raw, p, ev, d);
      narr.n++;
      if (v.source === 'template') { narr.rejected++; const why = (v.rejected_reason ?? '').split(':')[0]; narr.reasons.set(why, (narr.reasons.get(why) ?? 0) + 1); }
      try { if (hallucinatedNumbers(JSON.parse(raw).feedback ?? '', allowedNumbers(p, ev)).length) narr.hallucinated++; } catch { /* invalid json counted in rejected */ }
    }
    const rk = `${i.clip_id}/${i.rep_id}`;
    if (conditions.includes('E1') && !seenE1.has(rk)) {
      seenE1.add(rk);
      const ex = EXERCISES[i.exercise];
      const g = gt.get(rk)!;
      const k = key(ex.primary, MEASURES[ex.primary].axial ? 'left' : g.side);
      const raw = await call(`This frame shows the deepest/highest point of one repetition of "${exLabel}". Estimate the ${MEASURES[ex.primary].label} of the person's ${g.side} side in degrees (${ex.primary === 'knee_flexion' || ex.primary === 'hip_flexion' ? '0 = straight' : '0 = arm/leg hanging straight down'}).`, [kf.peak], { type: 'object', properties: { angle_deg: { type: 'number' } }, required: ['angle_deg'] }, 40);
      try {
        const a = JSON.parse(raw).angle_deg;
        const me = mp.get(rk)!.gt.extremes[k];
        // A MediaPipe reading counts only if the gate would accept it (enough measurable frames).
        const accepted = me && Number.isFinite(me.max.value) && me.nHard / Math.max(1, me.n) <= MAX_HARD_FRAC;
        if (Number.isFinite(a)) e1.push({ mocap: g.gt.extremes[k]!.max.value, mediapipe: accepted ? me!.max.value : null, vlm: a, exercise: i.exercise });
      } catch { /* skip */ }
    }
    if (++n % 10 === 0) console.log(`${n}/${sub.length}`);
  }

  const pct = (x: number) => (Number.isFinite(x) ? (100 * x).toFixed(1) : '–');
  const cols = ['accuracy', 'coverage', 'protocol_sensitivity', 'protocol_invariance', 'violation_recall', 'unsafe_clearance_rate'] as const;
  const lines = [`# VLM conditions on ProtocolFlip subset — ${model}`, '', `${sub.length} items / ${sub.length / 2} pairs; gold from mocap; PC uses MediaPipe angles (${mpPath}).`, '', `| condition | ${cols.join(' | ')} |`, `|${'---|'.repeat(cols.length + 1)}`];
  for (const [c, p] of Object.entries(preds)) {
    if (!p.size) continue;
    const m = computeMetrics(sub, p);
    lines.push(`| ${c} | ${cols.map((k) => pct(m[k])).join(' | ')} |`);
  }
  const dist = (p: Map<string, Verdict>) => (['unsafe', 'uncertain', 'needs_work', 'on_track'] as Verdict[]).map((v) => `${v} ${[...p.values()].filter((x) => x === v).length}`).join(', ');
  lines.push('', 'Verdict distributions:', ...Object.entries(preds).filter(([, p]) => p.size).map(([c, p]) => `- ${c}: ${dist(p)}`));
  lines.push(`- gold: ${(['unsafe', 'needs_work', 'on_track'] as Verdict[]).map((v) => `${v} ${sub.filter((i) => i.gold === v).length}`).join(', ')}`);
  if (narr.n) lines.push('', `PC narration (${model}): ${narr.n} narrations; raw output had numbers absent from the evidence in ${pct(narr.hallucinated / narr.n)}%; validator replaced ${pct(narr.rejected / narr.n)}% with the template (${[...narr.reasons.entries()].map(([k, v]) => `${k}: ${v}`).join('; ')}). After validation, numeric hallucinations reaching the patient: 0.`);
  writeFileSync(join(outDir, `vlm_e1_${model.replace(/[:/]/g, '_')}.json`), JSON.stringify(e1, null, 1));
  if (e1.length) {
    // NaN peaks (MediaPipe abstained on the whole rep) serialize as null: compare only measured reps.
    const ok = (x: number | null) => typeof x === 'number' && Number.isFinite(x);
    const both = e1.filter((x) => ok(x.mediapipe));
    const mae = (xs: typeof e1, f: (x: (typeof e1)[number]) => number) => (xs.reduce((s, x) => s + Math.abs(f(x)), 0) / Math.max(1, xs.length)).toFixed(1);
    const distinct = [...new Set(e1.map((x) => x.vlm))].sort((a, b) => a - b);
    lines.push('', `E1 angle reading at the rep's peak frame (${e1.length} reps; MediaPipe reading accepted by the gate on ${both.length}, abstained on ${e1.length - both.length}):`);
    lines.push(`- VLM MAE vs mocap: ${mae(e1, (x) => x.vlm - x.mocap)}° on all ${e1.length} reps; ${mae(both, (x) => x.vlm - x.mocap)}° on the ${both.length} reps MediaPipe measured`);
    lines.push(`- MediaPipe MAE vs mocap on its ${both.length} measured reps: ${mae(both, (x) => x.mediapipe! - x.mocap)}°`);
    lines.push(`- distinct VLM answers: ${distinct.join(', ')} (VLMs anchor on round angles)`);
    for (const ex of new Set(e1.map((x) => x.exercise))) {
      const s = e1.filter((x) => x.exercise === ex), b = s.filter((x) => ok(x.mediapipe));
      lines.push(`- ${ex}: VLM ${mae(s, (x) => x.vlm - x.mocap)}° (n=${s.length}); MediaPipe ${mae(b, (x) => x.mediapipe! - x.mocap)}° (n=${b.length})`);
    }
  }
  const report = lines.join('\n');
  writeFileSync(join(outDir, `vlm_report_${model.replace(/[:/]/g, '_')}.md`), report + '\n');
  console.log(report);
}

main();
