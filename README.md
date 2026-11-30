# ASHWIN
Adaptive System for Healing, Wellness, and Integrated Neuro-rehabilitation

ASHWIN is a browser app for guided home physiotherapy after surgery. It runs on a laptop with one webcam and uses local models only: no video, pose data or text leaves the machine.

> **Research prototype, not medical advice.** It is not a medical device and must not guide real patients. See [Caveats](#caveats).

## What it does

- **On-device pose.** MediaPipe Pose runs in the browser (GPU, VIDEO mode) and measures 2D joint angles. Faces are pixelated on screen and in every frame a model sees.
- **Error band and three-valued gate.** Every angle carries an error band δ (visibility, out-of-plane rotation, end of range, jitter). A deterministic rule engine checks each rep against the protocol and answers *pass*, *fail* or *uncertain*: a precaution passes only if the whole band is inside the limit. The coach then picks one action: clear, flag, re-measure ("turn side-on", "slow down") or escalate ("check with your physio").
- **Protocol cards and phase plans.** 7 templates (`acl`, `hfx`, `rcr`, `spine`, `tha`, `tka`, `tsa`) give 8 therapy plans, including two hip-replacement approaches (posterior and anterior). Each has a 12-week phase plan with exercises, angle limits, targets and hold times per phase ([`app/src/core/progression.ts`](app/src/core/progression.ts)).
- **Live coaching.** Spoken cues during the set (setup, target reached, rep counts, safety cues that interrupt), a hold at the end position, and 10 s rest between reps.
- **Questionnaires.** A pre- and post-session questionnaire with deterministic triage: red flags stop the session and refer to the surgical team; the post-session answers set the next session (go lighter, stay at this level, keep the plan, or ask the physiotherapist about progressing) ([`app/src/core/questionnaire.ts`](app/src/core/questionnaire.ts)).
- **Session report.** Per-set results, holds, questionnaire outcomes and the progress reviewer's weekly notes. Sessions are saved in the browser's local storage only.
- **Multi-agent design.** One deterministic safety engine decides. Four advisory agents run on a local model ([`app/src/core/agents/`](app/src/core/agents/)), and each answer is checked (numbers must come from the evidence, verdicts cannot change) and replaced by a standard sentence if it fails:
  - *Narrator*: after-set feedback in plain words. The only agent given images (three pixelated keyframes), for optional visual flags such as loss of balance.
  - *Progress reviewer*: a weekly draft for the physiotherapist.
  - *Questionnaire assistant*: explains a question and its options; never suggests an answer.
  - *History assistant*: a chat that answers questions about your own saved sessions from read-only lookups.
- **Simulated clock.** For demos the app's "today" is a moment between 1 and 25 Nov 2026 that then runs forward in real time ([`app/src/core/clock.ts`](app/src/core/clock.ts)).

### Pages

| Page | File | Purpose |
|---|---|---|
| Landing | `index.html` | Overview and entry points |
| Start Session | `coach.html` | Questionnaire, live camera session, after-set feedback |
| My Therapy | `settings.html` | Pick the therapy, operated side and week; see the week's plan |
| Session Report | `report.html` | Results of saved sessions and the weekly review |
| Ask My History | `history.html` | Chat with the history assistant |
| How it works | `how.html` | Pipeline and agents, with diagrams (Mermaid bundled, works offline) |

## Prerequisites

- **Node 22.12 or newer** (Vite 8 needs 20.19+ or 22.12+; Vitest 5 needs 22.12+).
- **Ollama** with the one model the app uses: `ollama pull qwen3.5:4b`. The app works without Ollama; the advisory agents then fall back to standard sentences.
- **Google Chrome**, for the end-to-end smoke test (`scripts/e2e-smoke.mjs` drives it through Playwright).
- **uv**, for the one-off Python pose extraction in the evaluation.
- **ffmpeg**, to turn a video into a `.y4m` clip for the smoke test.

## Setup and run

```bash
cd app
npm install
npm run setup     # copies the MediaPipe WASM runtime and downloads the pose models into public/ (offline afterwards)
npm run dev       # http://localhost:5173
```

Ollama's default CORS settings allow `localhost`, so no extra configuration is needed.

## Data: REHAB24-6

The evaluation uses REHAB24-6 ([Zenodo record 13305826](https://zenodo.org/records/13305826), DOI [10.5281/zenodo.13305826](https://doi.org/10.5281/zenodo.13305826)), licensed CC BY-NC 4.0 (non-commercial use only). You need `Segmentation.csv`, `3d_joints.zip` (551 MB) and `videos.zip` (2.7 GB): about 3.3 GB to download. Unpack into `data/rehab24-6/` (gitignored):

```
data/rehab24-6/
  Segmentation.csv                 # rep boundaries
  3d_joints/Ex<N>/<video>-30fps.npy   # from 3d_joints.zip (30 fps mocap joints)
  videos/Ex<N>/<video>-Camera17-30fps.mp4 ...   # from videos.zip
```

Only exercises Ex1, Ex4 and Ex6 (arm abduction, hip abduction, squat) are used.

## Evaluation

```bash
cd app
bash eval/run-all.sh             # full re-run; writes to ../eval_out/
bash eval/run-all.sh --skip-vlm  # everything except the local-model steps
npm test                         # unit tests (vitest)
```

`eval/run-all.sh` runs, in order:
1. Mocap ground-truth angles per rep.
2. MediaPipe pose extraction from the videos (Python via uv; skipped if `eval_out/mediapipe/` already has landmarks).
3. Reps through the app's own recorder, with literature-seed error bands.
4. Angle error against mocap and split-conformal calibration on subjects 1–4 (writes `eval_out/calibration.json`).
5. Reps again with the calibrated bands.
6. ProtocolFlip on held-out subjects 5–10 with calibrated bands.
7. ProtocolFlip with seed bands on all subjects (items for the VLM comparison).
8. Measurement checks: glitch robustness, hold timer, filter jitter.
9. Local model (skipped by `--skip-vlm`): VLM conditions V0/V1/V2/PC/E1 and the advisory-agent evaluation, both on `qwen3.5:4b`.

The app ships with a committed `app/public/calibration.json`. Copy a regenerated `eval_out/calibration.json` to `app/public/` to update the error bands the app uses.

**End-to-end smoke test.** Real Chrome with a video file as the webcam, the real pose model and the real local model. Start `npm run dev` first; screenshots go to `.context/` (gitignored).

```bash
ffmpeg -i some_clip.mp4 -pix_fmt yuv420p clip.y4m
node scripts/e2e-smoke.mjs --y4m clip.y4m
node scripts/e2e-smoke.mjs --y4m clip.y4m --plan tka:left:6 --card my_tka_left_wk6   # use a My Therapy plan
```

Results: [`docs/RESULTS.md`](docs/RESULTS.md) and the advisory-agent evaluation [`docs/results/agents_eval.md`](docs/results/agents_eval.md). Background research: [`reports/`](reports/) and `research_notes/`.

## Layout

```
app/src/core/          pure TypeScript, shared by the browser and the evaluation
  kinematics.ts, recorder.ts, uncertainty.ts   angles, rep segmentation, error bands
  rules.ts, policy.ts                          rule engine, three-valued gate, coaching action
  protocol.ts, plan.ts, progression.ts         cards, therapy plans, 12-week phases
  cues.ts, questionnaire.ts, report.ts         live cues, triage, session records
  narrator.ts, agents/                         local-model agents and their checkers
  clock.ts                                     simulated clock
app/src/protocols/     the 7 synthetic templates (YAML)
app/src/cards/         example cards used by the evaluation
app/src/ui/            browser pages
app/eval/              REHAB24-6 evaluation (run-all.sh)
app/test/              unit tests
```

## Data and attribution

The evaluation uses the REHAB24-6 dataset:

> Černek, A., Sedmidubsky, J., Budikova, P. "REHAB24-6: Physical Therapy Dataset for Analyzing Pose Estimation Methods." Similarity Search and Applications (SISAP 2024), LNCS, Springer. doi:[10.1007/978-3-031-75823-2_2](https://doi.org/10.1007/978-3-031-75823-2_2). Dataset: doi:[10.5281/zenodo.13305826](https://doi.org/10.5281/zenodo.13305826), CC BY-NC 4.0.

The screenshots `docs/results/screenshot-*.png` show a dataset participant, with the face pixelated.

## Licence

The code is under the [MIT licence](LICENSE). Material derived from REHAB24-6 (`docs/results/screenshot-*.png` and the evaluation outputs) is subject to the dataset's CC BY-NC 4.0 licence and may not be used commercially.

## Caveats

- Research prototype; not medical advice and not a medical device.
- Protocol cards, phase plans, questionnaire triage rules and the hold and rest settings are synthetic or the author's design choices, not clinical guidance.
- The app's date comes from a simulated clock (1–25 Nov 2026).
- The advisory-agent evaluation uses a made-up, seeded history, not real patient data.
- The narrator's visual flags are not evaluated.
- Only `qwen3.5:4b` has been tested; larger local models are future work.
