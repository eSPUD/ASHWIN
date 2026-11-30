# Measurement checks

Generated 2026-11-30T19:16:29.283Z by `app/eval/measurement-checks.ts`.

## 1. Peak knee flexion vs motion capture, REHAB24-6 squats (side view, all subjects)

Glitches: 3% of frames offset by +20–35° (seeded random). Error = peak − mocap peak, uncorrected for bias.

| condition | n | One-Euro only: MAE | worst | median + One-Euro (current recorder): MAE | worst |
|---|---|---|---|---|---|
| clean | 26 | 5.9 | 12.6 | 5.9 | 12.6 |
| glitches | 26 | 6.9 | 15.0 | 5.9 | 12.6 |

## 2. Frame-to-frame jitter of the knee angle (clean squats)

Mean over reps of the standard deviation of the second difference (degrees).

| signal | jitter |
|---|---|
| raw | 0.97 |
| One-Euro only | 0.49 |
| median + One-Euro (current) | 0.48 |

## 3. Hold timer (synthetic squats through SetRecorder)

| true pause (s) | movement speed (°/s) | measured hold (s) |
|---|---|---|
| 0 | 50 | 0.20 |
| 0 | 20 | 0.50 |
| 1 | 50 | 1.00 |
| 2 | 50 | 2.00 |
| 2 | 20 | 2.20 |
