# VLM conditions on ProtocolFlip subset — qwen3.5:4b

80 items / 40 pairs; gold from mocap; PC uses MediaPipe angles (rehab24_mediapipe_reps_seed.json).

| condition | accuracy | coverage | protocol_sensitivity | protocol_invariance | violation_recall | unsafe_clearance_rate |
|---|---|---|---|---|---|---|
| V0 | 22.5 | 100.0 | 0.0 | 100.0 | 0.0 | 100.0 |
| V1 | 22.5 | 100.0 | 0.0 | 100.0 | 0.0 | 100.0 |
| V2 | 38.8 | 100.0 | 4.2 | 81.3 | 27.7 | 72.3 |
| PC | 38.8 | 38.8 | 12.5 | 100.0 | 51.1 | 0.0 |

Verdict distributions:
- V0: unsafe 0, uncertain 0, needs_work 80, on_track 0
- V1: unsafe 0, uncertain 0, needs_work 78, on_track 2
- V2: unsafe 18, uncertain 0, needs_work 47, on_track 15
- PC: unsafe 24, uncertain 49, needs_work 2, on_track 5
- gold: unsafe 47, needs_work 18, on_track 15

PC narration (qwen3.5:4b): 40 narrations; raw output had numbers absent from the evidence in 0.0%; validator replaced 0.0% with the template (). After validation, numeric hallucinations reaching the patient: 0.

E1 angle reading at the rep's peak frame (22 reps; MediaPipe reading accepted by the gate on 9, abstained on 13):
- VLM MAE vs mocap: 25.4° on all 22 reps; 26.9° on the 9 reps MediaPipe measured
- MediaPipe MAE vs mocap on its 9 measured reps: 9.0°
- distinct VLM answers: 45, 90, 95, 180 (VLMs anchor on round angles)
- arm_abduction: VLM 48.9° (n=5); MediaPipe 13.8° (n=3)
- standing_hip_abduction: VLM 2.8° (n=5); MediaPipe 9.1° (n=2)
- squat: VLM 25.1° (n=12); MediaPipe 5.4° (n=4)
