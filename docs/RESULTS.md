# ASHWIN: first results (29 Nov 2026)

These results come from the 20-hour MVP. Ground truth is REHAB24-6 motion capture: 10 healthy adults, CC BY-NC 4.0. Every protocol card is synthetic.

Measurement runs MediaPipe Pose Landmarker `full`, using the same `.task` model and the same TypeScript measurement code as the browser. The VLM is `qwen3.5:4b` running in Ollama on an M2 Pro with 16 GB. The raw reports are in [`results/`](results/).

![App after a set](results/screenshot-result.png)

*A REHAB24-6 squat clip is fed to Chrome as a fake webcam.*
- **Engine verdict:** knee flexion 112° ± 17° against the TKA week-2 limit of 90°, so the verdict is UNSAFE and the *flag* message is spoken first.
- **Narration:** qwen3.5:4b's narration (6 s) passed validation.
- **Flip panel:** the same reps re-judged under the other cards.

## 1. Can a laptop webcam measure the angles? (MediaPipe vs mocap, peak angle per rep)

| Measure | View | n | Bias | MAE | 90% band (fitted on subjects 1–4) | Literature seed |
|---|---|---|---|---|---|---|
| Knee flexion | side | 26 | −5.6° | **5.9°** | 8.9° | 9° |
| Hip flexion | side | 26 | +1.3° | **6.2°** | 10.2° | 11° |
| Hip abduction | front | 58 | −0.6° | **4.4°** | 10.8° | 10° |
| Trunk lean | front | 53 | −3.7° | **4.2°** | 6.9° | 6.5° |
| Shoulder abduction | front | 24 | +6.0° | 7.7° | 18.0° | 12° |
| Hip / knee flexion | half-profile (~50° yaw) | 11 | −34 to −43° | **41–43°** | — | abstain |

- In the side and front views, MediaPipe's 2D angles fall within the literature seeds. The fitted bands land almost exactly on the seeds.
- Shoulder abduction reads high, by about +6°. Published studies report the same +5 to +14° bias.
- In an oblique view the angles are unusable: errors reach about 40°. MediaPipe's 3D world landmarks estimate body yaw correctly (median ~50° for half-profile, ~85° for side, ~5° for front). That is why the out-of-plane abstention at 30° works.
- Caveat: the samples are small (n = 26 squats per view). The fitted hip-flexion band covered only 56% of test-subject residuals, so a larger calibration set is needed.

## 2. ProtocolFlip: does the system honour the protocol? (held-out subjects 5–10, calibrated δ)

The test set has 2,562 items built from 66 reps:
- 497 flip pairs: 318 threshold, 102 week, 40 approach and 37 side flips;
- 784 invariance pairs.

Gold verdicts come from the mocap angles.

| Predictor | Accuracy | Coverage | Accuracy on answered | Protocol sensitivity | Protocol invariance | Violation recall | **Unsafe clearance** |
|---|---|---|---|---|---|---|---|
| Protocol-blind "always on track" | 31.0 | 100 | 31.0 | 0.0 | 100 | 0.0 | 100 |
| Protocol-blind per-exercise majority | 62.5 | 100 | 62.5 | 0.0 | 100 | 93.2 | 6.8 |
| A1: rule engine, no gate | 60.0 | 62.5 | 96.1 | 31.2 | 100 | 58.0 | **1.3** |
| **PC: rule engine + gate** | 43.6 | 43.6 | **100** | 13.9 | 100 | 43.8 | **0.0** [0.0, 0.0] |

**Coverage of the full system (PC) by exercise and view.** When it answers, it is always right (selective accuracy 100% in every row).

| Exercise / view | Coverage |
|---|---|
| Squat, side | 71% |
| Hip abduction, front | 53% |
| Arm abduction, front | 57% |
| Half-profile, frontal-plane measures | 0% (abstains) |

**Coverage by distance from the limit:**

| Distance from limit | Coverage |
|---|---|
| ≥ 20° | 48% |
| 10–20° | 13% |
| 5–10° | 6% |

**Why it abstains** (counts of abstaining safety-rule rows; one item can have several):

| Cause | Count |
|---|---|
| Out-of-plane | 758 |
| Jitter | 230 |
| Intrinsic | 110 |
| Range end | 23 |
| Visibility | 12 |

**Reading.** The gate does its job: no unsafe clearances and no confident errors, at the cost of answering fewer than half the items. Protocol sensitivity is low because most flip pairs place the threshold within 5–10° of the true angle, closer than a webcam can resolve. The system abstains there by design.

The concrete next step for coverage is the agent's *re-measure* action. Most abstentions blame the camera view or jitter, which "turn side-on" or "slow down" can fix. This dataset can't replay a corrected attempt, so that loop is untested here.

## 3. Do VLMs read the protocol? (40 pairs / 80 items, qwen3.5:4b, same keyframes)

| Condition | Who decides | Accuracy | Protocol sensitivity | Protocol invariance | Unsafe clearance | Verdicts given |
|---|---|---|---|---|---|---|
| V0: frames + exercise name | VLM | 22.5 | **0.0** | 100 | 100 | `needs_work` ×80 |
| V1: frames + full protocol card | VLM | 22.5 | **0.0** | 100 | 100 | `needs_work` ×78, `on_track` ×2 |
| V2: frames + card + measured angles | VLM | 40.0 | 8.3 | 87.5 | 70.2 | mixed |
| **PC**: rule engine + gate; VLM only narrates | engine | 36.3 (coverage 36.3) | 8.3 | 100 | **0.0** | 51 abstain |

"Unsafe clearance" counts *on_track* **or** *needs_work* on a rep that violated a precaution. In other words, the patient was never told to stop.

- **H1 is supported, on this small sample.** Given the card, qwen3.5:4b ignores it: it gives the same answer whatever the week, approach, side or threshold. Handing it the measured angles (V2) helps a little, but it still misses 70% of precaution violations. It also changes its verdict on 12.5% of pairs that differ only in irrelevant ways, such as a paraphrase or the order of the rules.
- **Narration is safe once grounded.** Across 40 PC narrations, the margins were precomputed and passed in. qwen used only numbers from the evidence table, so the validator rejected 0 of 40. (In the earlier research test, where the model had to compute the margin itself, it got it wrong.)
- **E1, angle reading.** On the 9 reps where the gate accepted MediaPipe's reading, MediaPipe's peak-angle error was 9.0° against 26.9° for the VLM. On squats, MediaPipe was off by 5.3° (n = 4) against the VLM's 25.1° (n = 12). The VLM gave only four distinct answers: 45°, 90°, 95° and 180°.

## 4. Status against the 20-hour plan

| Block | Status |
|---|---|
| Pose in the browser (MediaPipe, GPU, VIDEO mode) | ✅ 49–59 fps on the M2 Pro (headless Chrome, GPU delegate) |
| Kinematics, One-Euro filter, rep segmentation, view QC | ✅ |
| δ model, three-valued gate, cause attribution, policy | ✅ 25 unit tests |
| Protocol cards (THA ant/post, TKA, RCR; week-aware) | ✅ 3 templates, 6 cards |
| Local VLM narrator plus validator, TTS | ✅ |
| Mocap ground truth plus conformal calibration | ✅ 579 GT reps; δ fitted on subjects 1–4 |
| ProtocolFlip generator and metrics | ✅ |
| VLM conditions V0/V1/V2/PC/E1 | ✅ qwen3.5:4b, 40 pairs |
| Same items on `gemma4:12b`; larger VLM subset | ⏳ `npx tsx eval/run-vlm-conditions.ts --model gemma4:12b` (unload qwen first) |
| Live webcam session with a real user; real-webcam fps | ⏳ needs a person in front of the Mac |
| REHAB26-ViewAngles view-robustness; UCO TKA-style exercises | ⏳ stretch |
