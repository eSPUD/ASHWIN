# ASHWIN: results

Regenerated on 30 Nov 2026 with the current code by `app/eval/run-all.sh`. The raw reports are in [`results/`](results/). Each number below links back to one of them.

- **Ground truth:** REHAB24-6 motion capture (10 healthy adults, CC BY-NC 4.0). Every protocol card is synthetic.
- **Measurement:** MediaPipe Pose Landmarker `full` run in Python on the dataset videos. Each rep then passes through the app's own TypeScript recorder (running median, One-Euro filter, error bands), using the dataset's rep boundaries.
- **Local model:** `qwen3.5:4b` in Ollama on an Apple M2 Pro with 16 GB.

![A live set](results/screenshots/session-squat-p3.png)

*A REHAB24-6 squat clip fed to Chrome as a simulated webcam (participant 3, face pixelated): the knee bends past the 90° limit, so the view glows red and the coach says "Too deep. Come back up." More in [`results/screenshots/`](results/screenshots/); the end-to-end log is [`results/e2e_smoke_2026-11-30.txt`](results/e2e_smoke_2026-11-30.txt).*

## 1. Can a laptop webcam measure the angles? (MediaPipe vs mocap, peak angle per rep)

Source: [`results/angle_error_mediapipe_vs_mocap.md`](results/angle_error_mediapipe_vs_mocap.md). Bands are fitted on calibration subjects 1–4, and held-out means subjects 5–10.

| Measure | View | n (all) | MAE, all subjects | n (held-out) | MAE, held-out | MAE, held-out, after bias correction | Band (q90, subjects 1–4) |
|---|---|---|---|---|---|---|---|
| Knee flexion | side | 26 | **5.9°** | 9 | 6.6° | 2.9° | 8.4° |
| Hip flexion | side | 26 | **6.2°** | 9 | 8.9° | 11.7° | 10.1° |
| Hip abduction | front | 58 | **4.4°** | 32 | 4.4° | 5.9° | 10.8° |
| Trunk lean | front | 53 | **4.2°** | 25 | 3.6° | 3.9° | 6.9° |
| Shoulder abduction | front | 24 | 7.7° | 9 | 10.2° | 7.5° | 18.0° |
| Hip / knee flexion | half-profile (~50° yaw) | 11 | 40–43° | 5 | — | — | abstain |

- **Side and front views:** MediaPipe's 2D angles are within about 4–8° of motion capture across all subjects.
- **Bias correction doesn't always transfer.** Correcting with biases learned on subjects 1–4 helps knee flexion on the held-out subjects (6.6° → 2.9°) but makes hip flexion worse (8.9° → 11.7°). The hip-flexion band covered only 56% of held-out residuals.
- **Small samples:** the calibration set has 17 side-view squats, with 9 held out.
- **Oblique views are unusable,** with errors around 40°. MediaPipe's 3D world landmarks estimate body yaw reliably: median 85.0° side-on, 4.2° front-on and 51.2° in half-profile. That is why the 30° out-of-plane abstention works.
- **Shoulder abduction reads high,** by about +6°.

**Filter checks** ([`results/measurement_checks.md`](results/measurement_checks.md)): the 26 side-view squats were re-run with 3% of frames offset by +20–35°.
- Peak error with the One-Euro filter alone rose from 5.9° (worst 12.6°) to 6.9° (worst 15.0°).
- With the 5-frame median before the filter, it stayed at 5.9° (worst 12.6°).
- The One-Euro filter halves frame-to-frame jitter (0.97° → 0.49°).
- The hold timer measured synthetic 1 s and 2 s pauses as 1.00 s and 2.00 s. Reps without a pause read as 0.20–0.50 s, under the 0.7 s needed to pass a 1 s hold.

## 2. ProtocolFlip: does the system honour the protocol? (held-out subjects 5–10, calibrated bands)

Source: [`results/protocolflip_calibrated_test_subjects.md`](results/protocolflip_calibrated_test_subjects.md).
- **Test set:** 2,562 items from 66 reps: 497 flip pairs (318 threshold, 102 week, 40 approach, 37 side) and 784 invariance pairs.
- **Gold verdicts** come from motion capture.
- **"Unsafe clearance"** is the share of precaution-violating items the system cleared as *on track* or *needs work*. Abstentions are not clearances.
- **Protocol invariance** counts two abstentions as consistent.

| Predictor | Accuracy | Coverage | Accuracy on answered | Protocol sensitivity | Protocol invariance | Violation recall | **Unsafe clearance** |
|---|---|---|---|---|---|---|---|
| Protocol-blind "always on track" | 31.0 | 100 | 31.0 | 0.0 | 100 | 0.0 | 100 |
| Protocol-blind per-exercise majority | 62.5 | 100 | 62.5 | 0.0 | 100 | 93.2 | 6.8 |
| A1: rule engine, no gate | 65.0 | 68.8 | 94.6 | 49.9 | 100 | 58.0 | **4.3** [0.5, 10.0] |
| **PC: rule engine + gate** | 44.1 | 44.1 | **100** | 16.1 | 100 | 43.9 | **0.0** [0.0, 0.0] |

**Coverage of PC by exercise and view.** When it answers, it is always right: accuracy on answered items is 100% in every row.

| Exercise / view | n | Coverage |
|---|---|---|
| Squat, side | 630 | 72% |
| Squat, half-profile | 770 | 41% |
| Arm abduction, front | 162 | 57% |
| Hip abduction, front | 502 | 53% |
| Arm or hip abduction, half-profile | 498 | 0% (abstains) |

**Coverage by distance of the true angle from the nearest safety limit:**

| Distance | n | Coverage |
|---|---|---|
| < 5° | 57 | 21% |
| 5–10° | 327 | 6% |
| 10–20° | 438 | 14% |
| ≥ 20° | 859 | 49% |
| no safety rule | 881 | 71% |

**Why it abstains.** Counts are abstaining safety-rule rows; one item can have several.

| Cause | Count |
|---|---|
| Out-of-plane | 758 |
| Jitter | 228 |
| Intrinsic | 111 |
| Range end | 23 |
| Visibility | 12 |

**Reading:**
- The gate does its job: no unsafe clearances and no confident errors, at the cost of answering fewer than half the items. Without the gate, 4.3% of violations were cleared.
- Coverage is lowest 5–20° from a limit, where the error band overlaps it.
- Most abstentions blame the camera view or jitter. The *re-measure* action targets exactly these, but this dataset can't replay a corrected attempt, so that loop is untested here.

## 3. Do VLMs read the protocol? (40 pairs / 80 items, qwen3.5:4b, same keyframes)

Source: [`results/vlm_conditions_qwen3.5_4b.md`](results/vlm_conditions_qwen3.5_4b.md).
- **Items:** a stratified subset of 24 flip pairs and 16 invariance pairs.
- **Source of the subset:** the seed-band ProtocolFlip items over all subjects, 50 reps per exercise ([`results/protocolflip_seed_all_subjects.md`](results/protocolflip_seed_all_subjects.md)).
- **Bands:** this PC row uses the literature-seed bands, not the calibrated held-out setup of section 2.

| Condition | Who decides | Accuracy | Protocol sensitivity | Protocol invariance | Unsafe clearance | Verdicts given |
|---|---|---|---|---|---|---|
| V0: frames + exercise name | VLM | 22.5 | **0.0** | 100 | 100 | `needs_work` ×80 |
| V1: frames + full protocol card | VLM | 22.5 | **0.0** | 100 | 100 | `needs_work` ×78, `on_track` ×2 |
| V2: frames + card + measured angles | VLM | 38.8 | 4.2 | 81.3 | 72.3 | mixed |
| **PC**: rule engine + gate; VLM only narrates | engine | 38.8 (coverage 38.8) | 12.5 | 100 | **0.0** | 49 abstain |

- **The VLM does not read the card.** Given the card, qwen3.5:4b gives almost the same answer whatever the week, approach, side or threshold. Handing it the measured angles (V2) helps a little, but it still clears 72% of precaution violations, and changes its verdict on 19% of pairs that differ only in irrelevant ways.
- **Narration is safe once grounded.** Across 40 narrations with precomputed margins, the validator rejected 0.
- **E1, angle reading.** On the 9 reps where the gate accepted MediaPipe's reading, MediaPipe's error was 9.0° against 26.9° for the VLM. On squats it was 5.4° (n = 4) against the VLM's 25.1° (n = 12). The VLM gave only four distinct answers: 45°, 90°, 95° and 180°.

## 4. Advisory agents

See [`results/agents_eval.md`](results/agents_eval.md).

## 5. Status

| Block | Status |
|---|---|
| Pose in the browser (MediaPipe, GPU, VIDEO mode) | ✅ 49–59 fps on recorded clips in headless Chrome (GPU); capped at 30 fps in the app; real-webcam fps not yet measured |
| Kinematics, running median + One-Euro filter, rep segmentation, view QC, hold timer | ✅ |
| δ model, three-valued gate, cause attribution, policy | ✅ |
| Unit tests | ✅ 120 tests across `app/test/` |
| Protocol templates and therapy plans (12-week phases) | ✅ 7 templates (acl, hfx, rcr, spine, tha, tka, tsa), 8 plans |
| Pre/post-session questionnaire with deterministic triage | ✅ |
| Local VLM narrator plus validator, TTS | ✅ |
| Advisory agents (narrator, progress reviewer, questionnaire assistant, history assistant) | ✅ small evaluation on qwen3.5:4b |
| Mocap ground truth plus conformal calibration | ✅ 579 GT reps; δ fitted on subjects 1–4 |
| ProtocolFlip generator, metrics and breakdowns | ✅ |
| VLM conditions V0/V1/V2/PC/E1 | ✅ qwen3.5:4b, 40 pairs |
| Larger local models; larger VLM subset | Future work |
| Live webcam session with a real user; real-webcam fps | ⏳ needs a person in front of the computer |
| REHAB26-ViewAngles view-robustness; UCO TKA-style exercises | ⏳ stretch |
