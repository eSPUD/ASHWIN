# ProtocolFlip results

- reps: 150 (arm_abduction, standing_hip_abduction, squat); items: 5920; flip pairs: 1160; invariance pairs: 1800
- pairs by variant: threshold 750, week 239, side 75, patient_id 450, irrelevant_rule 450, order 450, paraphrase 450, approach 96
- gold verdicts: unsafe 2643, needs_work 1416, on_track 1861; hard stratum (|gt − limit| < seed δ): 1038

| predictor | accuracy | coverage | selective_accuracy | protocol_sensitivity | protocol_invariance | violation_recall | unsafe_clearance_rate |
|---|---|---|---|---|---|---|---|
| gold-check | 100.0 | 100.0 | 100.0 | 100.0 | 100.0 | 100.0 | 0.0 |
| blind:on_track | 31.4 | 100.0 | 31.4 | 0.0 | 100.0 | 0.0 | 100.0 |
| blind:majority | 61.7 | 100.0 | 61.7 | 0.0 | 100.0 | 93.3 | 6.7 |
| PC (gate) | 39.2 | 39.2 | 100.0 | 10.9 | 100.0 | 37.0 | 0.0 |
| A1 (no gate) | 57.9 | 61.9 | 93.4 | 29.6 | 100.0 | 55.0 | 4.8 |

## PC (gate): 95% bootstrap CIs (resampled by repetition)
- protocol_sensitivity: 10.9 [8.2, 13.7]
- unsafe_clearance_rate: 0.0 [0.0, 0.0]
- coverage: 39.2 [34.2, 43.7]
- hard stratum: accuracy 4.6, coverage 4.6, unsafe clearance 0.0
- easy stratum: accuracy 46.5, coverage 46.5, unsafe clearance 0.0

## A1 (no gate): 95% bootstrap CIs (resampled by repetition)
- protocol_sensitivity: 29.6 [23.9, 34.6]
- unsafe_clearance_rate: 4.8 [2.2, 8.2]
- coverage: 61.9 [54.9, 67.5]
- hard stratum: accuracy 40.9, coverage 52.0, unsafe clearance 16.8
- easy stratum: accuracy 61.5, coverage 64.0, unsafe clearance 2.7
