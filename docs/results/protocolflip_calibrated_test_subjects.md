# ProtocolFlip results

- reps: 66 (arm_abduction, standing_hip_abduction, squat); items: 2562; flip pairs: 497; invariance pairs: 784
- pairs by variant: threshold 318, week 102, side 37, patient_id 196, irrelevant_rule 196, order 196, paraphrase 196, approach 40
- gold verdicts: unsafe 1113, needs_work 656, on_track 793; hard stratum (|gt − limit| < seed δ): 397

| predictor | accuracy | coverage | selective_accuracy | protocol_sensitivity | protocol_invariance | violation_recall | unsafe_clearance_rate |
|---|---|---|---|---|---|---|---|
| gold-check | 100.0 | 100.0 | 100.0 | 100.0 | 100.0 | 100.0 | 0.0 |
| blind:on_track | 31.0 | 100.0 | 31.0 | 0.0 | 100.0 | 0.0 | 100.0 |
| blind:majority | 62.5 | 100.0 | 62.5 | 0.0 | 100.0 | 93.2 | 6.8 |
| PC (gate) | 44.1 | 44.1 | 100.0 | 16.1 | 100.0 | 43.9 | 0.0 |
| A1 (no gate) | 65.0 | 68.8 | 94.6 | 49.9 | 100.0 | 58.0 | 4.3 |

## PC (gate): 95% bootstrap CIs (resampled by repetition)
- protocol_sensitivity: 16.1 [10.4, 21.2]
- unsafe_clearance_rate: 0.0 [0.0, 0.0]
- coverage: 44.1 [34.9, 51.6]
- hard stratum: accuracy 7.6, coverage 7.6, unsafe clearance 0.0
- easy stratum: accuracy 50.8, coverage 50.8, unsafe clearance 0.0

## A1 (no gate): 95% bootstrap CIs (resampled by repetition)
- protocol_sensitivity: 49.9 [36.2, 61.6]
- unsafe_clearance_rate: 4.3 [0.5, 10.0]
- coverage: 68.8 [56.8, 77.9]
- hard stratum: accuracy 56.4, coverage 67.0, unsafe clearance 5.8
- easy stratum: accuracy 66.6, coverage 69.1, unsafe clearance 4.1

## PC (gate): coverage by exercise and camera view
- arm_abduction / front: n=162 coverage 56.8% selective accuracy 100.0%
- arm_abduction / half-profile: n=216 coverage 0.0% selective accuracy –
- squat / half-profile: n=770 coverage 41.3% selective accuracy 100.0%
- squat / side: n=630 coverage 72.2% selective accuracy 100.0%
- standing_hip_abduction / front: n=502 coverage 52.8% selective accuracy 100.0%
- standing_hip_abduction / half-profile: n=282 coverage 0.0% selective accuracy –

## PC (gate): coverage by distance of the true angle from the nearest safety limit
- <5°: n=57 coverage 21.1% selective accuracy 100.0%
- 5–10°: n=327 coverage 5.5% selective accuracy 100.0%
- 10–20°: n=438 coverage 14.2% selective accuracy 100.0%
- ≥20°: n=859 coverage 48.5% selective accuracy 100.0%
- no safety rule: n=881 coverage 70.5% selective accuracy 100.0%

## PC (gate): causes of abstention (abstaining safety-rule rows; an item can have several)
- out_of_plane: 758
- jitter: 228
- intrinsic: 111
- range_end: 23
- low_visibility: 12
