# ProtocolFlip results

- reps: 66 (arm_abduction, standing_hip_abduction, squat); items: 2562; flip pairs: 497; invariance pairs: 784
- pairs by variant: threshold 318, week 102, side 37, patient_id 196, irrelevant_rule 196, order 196, paraphrase 196, approach 40
- gold verdicts: unsafe 1113, needs_work 656, on_track 793; hard stratum (|gt − limit| < seed δ): 397

| predictor | accuracy | coverage | selective_accuracy | protocol_sensitivity | protocol_invariance | violation_recall | unsafe_clearance_rate |
|---|---|---|---|---|---|---|---|
| gold-check | 100.0 | 100.0 | 100.0 | 100.0 | 100.0 | 100.0 | 0.0 |
| blind:on_track | 31.0 | 100.0 | 31.0 | 0.0 | 100.0 | 0.0 | 100.0 |
| blind:majority | 62.5 | 100.0 | 62.5 | 0.0 | 100.0 | 93.2 | 6.8 |
| PC (gate) | 43.6 | 43.6 | 100.0 | 13.9 | 100.0 | 43.8 | 0.0 |
| A1 (no gate) | 60.0 | 62.5 | 96.1 | 31.2 | 100.0 | 58.0 | 1.3 |

## PC (gate): 95% bootstrap CIs (resampled by repetition)
- protocol_sensitivity: 13.9 [9.4, 17.8]
- unsafe_clearance_rate: 0.0 [0.0, 0.0]
- coverage: 43.6 [34.9, 50.5]
- hard stratum: accuracy 7.6, coverage 7.6, unsafe clearance 0.0
- easy stratum: accuracy 50.2, coverage 50.2, unsafe clearance 0.0

## A1 (no gate): 95% bootstrap CIs (resampled by repetition)
- protocol_sensitivity: 31.2 [23.6, 38.0]
- unsafe_clearance_rate: 1.3 [0.0, 4.1]
- coverage: 62.5 [51.4, 71.0]
- hard stratum: accuracy 45.1, coverage 54.4, unsafe clearance 1.5
- easy stratum: accuracy 62.7, coverage 63.9, unsafe clearance 1.2
