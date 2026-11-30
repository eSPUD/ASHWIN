# ProtocolFlip results

- reps: 150 (arm_abduction, standing_hip_abduction, squat); items: 5920; flip pairs: 1160; invariance pairs: 1800
- pairs by variant: threshold 750, week 239, side 75, patient_id 450, irrelevant_rule 450, order 450, paraphrase 450, approach 96
- gold verdicts: unsafe 2643, needs_work 1416, on_track 1861; hard stratum (|gt − limit| < seed δ): 1038

| predictor | accuracy | coverage | selective_accuracy | protocol_sensitivity | protocol_invariance | violation_recall | unsafe_clearance_rate |
|---|---|---|---|---|---|---|---|
| gold-check | 100.0 | 100.0 | 100.0 | 100.0 | 100.0 | 100.0 | 0.0 |
| blind:on_track | 31.4 | 100.0 | 31.4 | 0.0 | 100.0 | 0.0 | 100.0 |
| blind:majority | 61.7 | 100.0 | 61.7 | 0.0 | 100.0 | 93.3 | 6.7 |
| PC (gate) | 41.9 | 41.9 | 100.0 | 13.8 | 100.0 | 37.0 | 0.0 |
| A1 (no gate) | 62.8 | 71.1 | 88.3 | 44.1 | 100.0 | 54.2 | 12.7 |

## PC (gate): 95% bootstrap CIs (resampled by repetition)
- protocol_sensitivity: 13.8 [10.1, 17.6]
- unsafe_clearance_rate: 0.0 [0.0, 0.0]
- coverage: 41.9 [36.1, 46.4]
- hard stratum: accuracy 10.6, coverage 10.6, unsafe clearance 0.0
- easy stratum: accuracy 48.6, coverage 48.6, unsafe clearance 0.0

## A1 (no gate): 95% bootstrap CIs (resampled by repetition)
- protocol_sensitivity: 44.1 [34.8, 52.5]
- unsafe_clearance_rate: 12.7 [6.1, 20.2]
- coverage: 71.1 [63.0, 77.4]
- hard stratum: accuracy 50.7, coverage 65.3, unsafe clearance 23.5
- easy stratum: accuracy 65.4, coverage 72.3, unsafe clearance 10.8

## PC (gate): coverage by exercise and camera view
- arm_abduction / front: n=432 coverage 67.4% selective accuracy 100.0%
- arm_abduction / half-profile: n=468 coverage 0.0% selective accuracy –
- squat / half-profile: n=1660 coverage 33.1% selective accuracy 100.0%
- squat / side: n=1796 coverage 71.3% selective accuracy 100.0%
- standing_hip_abduction / front: n=902 coverage 36.5% selective accuracy 100.0%
- standing_hip_abduction / half-profile: n=662 coverage 5.0% selective accuracy 100.0%

## PC (gate): coverage by distance of the true angle from the nearest safety limit
- <5°: n=232 coverage 0.0% selective accuracy –
- 5–10°: n=788 coverage 14.0% selective accuracy 100.0%
- 10–20°: n=997 coverage 19.7% selective accuracy 100.0%
- ≥20°: n=1941 coverage 45.6% selective accuracy 100.0%
- no safety rule: n=1962 coverage 65.8% selective accuracy 100.0%

## PC (gate): causes of abstention (abstaining safety-rule rows; an item can have several)
- out_of_plane: 1790
- jitter: 621
- intrinsic: 159
- range_end: 63
- low_visibility: 26
- visibility: 2
