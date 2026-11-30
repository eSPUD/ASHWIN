# ASHWIN
Adaptive System for Healing, Wellness, and Integrated Neuro-rehabilitation

**ASHWIN** is a local, protocol-conditioned rehab coach with an uncertainty gate. It runs in a browser on a MacBook, uses one webcam, and calls local AI models only. No video, pose or text leaves the machine.

> **Research prototype.** All protocol cards are synthetic. This is not a medical device and must not guide real patients.

## The idea

A post-surgical exercise isn't simply "correct" or "incorrect". The answer depends on the surgery, the surgical approach, the post-op week and the surgeon's precautions. ASHWIN handles this in four ways:

1. **Measure, then reason.** MediaPipe Pose (in the browser) measures 2D image-plane joint angles. A deterministic rule engine checks them against a **protocol card** whose rules depend on surgery, approach and week. The VLM never decides pass or fail.
2. **Uncertainty gate.** Every angle carries an error band δ, built from visibility, out-of-plane rotation, closeness to the end of the joint's range, and jitter. If the angle ± δ straddles a precaution limit, the coach never says "all clear".
3. **The agent acts on its uncertainty.** It works out which factor drives δ and responds with one auditable action:
   - *flag*: a limit was clearly exceeded;
   - *re-measure*: it asks the patient to fix the cause ("turn side-on", "step back", "slow down");
   - *escalate*: the reading is too close to call, so it says "check with your physio";
   - *clear*: everything is inside its limits.
4. **ProtocolFlip evaluation.** Each real repetition is paired with cards that differ in exactly one field: a threshold, the week, the approach or the side. The verdict must flip for those pairs, and must not change for irrelevant edits. Gold labels come from REHAB24-6 motion capture, so no clinician labelling is needed.

In the app:
- **Face pixelation** (on by default) applies on screen and to every keyframe the VLM sees. It uses MediaPipe's own face landmarks, so no extra model runs and tracking is unaffected.
- **Target guide:** a green skeleton on the patient's own body shows the protocol-safe pose. Each target angle is the card's ROM target or the exercise's default depth, whichever is larger, capped at limit − δ.
- **Live verbal coaching:** deterministic, rate-limited cues during the set. A safety cue ("Too deep. Come back up.") interrupts; the others are setup ("Turn side-on", "Turn around so your right leg is nearest the camera"), target ("Good, that's the spot"), rep counts ("Nine. Last one.") and nudges ("A bit deeper next time").
- **Set dashboard:** a large rep counter on the video and in a stat tile, set time, tempo, best peak, the last cue as a caption, and a chart of each rep's peak angle (± band) against the target and limit. Each rep shows ✓ inside limit, ? too close to call, or ✕ past limit.
- **How it works** (`/how.html`) explains the pipeline with Mermaid diagrams. Mermaid is bundled locally, so the page works offline.

The local VLM (Ollama: `qwen3.5:4b` by default, `gemma4:12b` optionally) only narrates the verdict and adds visual flags such as loss of balance or an unstable chair. Its output is rejected and replaced with a template if any of these hold:
- it changes the verdict;
- it uses a number that isn't in the evidence table;
- it uses all-clear language while a safety rule is uncertain.

**First results** are in [`docs/RESULTS.md`](docs/RESULTS.md). On REHAB24-6 held-out subjects, with MediaPipe on real video:
- the full system made **0% unsafe clearances** and was always right when it answered, though it answered only 44% of items;
- qwen3.5:4b, given the same protocol card, returned the same verdict whatever the card said (protocol sensitivity 0%).

Research behind the design: [`reports/Local agentic physiotherapy coach.md`](reports/Local%20agentic%20physiotherapy%20coach.md), with notes in `research_notes/`. It covers prior art and the novelty gap, datasets, pose accuracy, local VLMs, the 20-hour scope and risks.

## Quick start (macOS, Apple Silicon)

```bash
# 1. Local VLM
ollama pull qwen3.5:4b            # gemma4:12b optional; never keep both loaded on 16 GB
# 2. App
cd app
npm install
npm run setup                     # vendors MediaPipe WASM + pose models into public/ (offline afterwards)
npm run dev                       # http://localhost:5173 — Ollama's default CORS allows localhost
```

To use it:
1. Pick a protocol card and an exercise, then follow the setup hint (for example, stand side-on for squats).
2. Press **Start set**.
3. The deterministic safety message is spoken immediately; the VLM narration follows about 2–4 s later.
4. The *Same reps, different protocol* panel re-judges the same reps under every other card. This is the live ProtocolFlip demo: the same squat is *unsafe* at posterior THA week 3 and *on track* at week 8.

## Layout

```
app/src/core/        pure TS, shared by browser + evaluation
  kinematics.ts      angle definitions (2D measurement, 3D world landmarks for view QC); MediaPipe + REHAB24-6 adapters
  uncertainty.ts     δ model + cause attribution + hard abstains (seeded from literature, calibratable)
  recorder.ts        One-Euro filtering, rep segmentation, per-rep extremes with δ
  protocol.ts        card/template schema (zod), week/approach-aware compiler, card renderers
  rules.ts           rule engine + three-valued gate (pass / fail / uncertain)
  policy.ts          clear / flag / re-measure / escalate
  narrator.ts        Ollama client (images, JSON schema, think:false, timeout), validator, template fallback
  protocolflip.ts    flip / invariance item generator, PS / PI / unsafe-clearance metrics, bootstrap by clip
app/src/protocols/   synthetic templates: tha.yaml, tka.yaml, rcr.yaml
app/src/cards/       synthetic patient cards (THA posterior wk3/wk8, THA anterior wk3, TKA wk2/wk6, RCR wk4)
app/src/ui/          browser app (MediaPipe VIDEO mode on GPU, overlay, TTS with on-device voices)
app/eval/            REHAB24-6 ground truth, MediaPipe extraction, calibration, ProtocolFlip + VLM runners
app/test/            unit tests (vitest)
```

## Evaluation pipeline (REHAB24-6, CC BY-NC 4.0)

```bash
# data/rehab24-6/: Segmentation.csv, 3d_joints/ (30 fps .npy), videos/   (≈3.9 GB subset; gitignored)
cd app
npx tsx eval/rehab24-gt.ts                                   # mocap angles per rep -> eval_out/rehab24_gt_reps.json
npx tsx eval/rehab24-mediapipe.ts jobs --per-exercise 50     # camera with the required view per rep
uv run --no-project --python 3.12 --with mediapipe --with opencv-python --with numpy \
  python -I eval/extract_pose.py --jobs ../eval_out/pose_jobs.json --out ../eval_out/mediapipe \
  --model public/models/pose_landmarker_full.task
npx tsx eval/rehab24-mediapipe.ts convert                    # same code path as the browser (seed δ)
npx tsx eval/rehab24-mediapipe.ts calibrate --cal-subjects 1,2,3,4   # angle error + split-conformal δ
npx tsx eval/rehab24-mediapipe.ts convert --calibration ../eval_out/calibration.json
npx tsx eval/run-protocolflip.ts --pred ../eval_out/rehab24_mediapipe_reps_calibrated.json --per-exercise 50
npx tsx eval/run-vlm-conditions.ts --model qwen3.5:4b --pairs 40    # V0 / V1 / V2 / PC narration / E1
npm test                                                      # unit tests
node scripts/e2e-smoke.mjs --y4m clip.y4m                     # real Chrome + fake webcam + real models
```

Copy `eval_out/calibration.json` to `app/public/calibration.json` and the browser will use the calibrated δ instead of the literature seeds.
