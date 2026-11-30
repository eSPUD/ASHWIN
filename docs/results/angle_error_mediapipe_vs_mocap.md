# MediaPipe (full, 2D image-plane) vs REHAB24-6 mocap — peak-angle error

Calibration subjects: 1, 2, 3, 4; test = the rest. Residual = MediaPipe − mocap (deg).

| measure | view | n (all) | bias (all) | MAE (all) | RMSE (all) | |res| q90 (cal) | coverage of q90 on test | n (test) | bias (test) | MAE (test) | MAE (test, after cal. bias correction) |
|---|---|---|---|---|---|---|---|---|---|---|---|
| hip_abduction | front | 58 | -0.7 | 4.4 | 5.6 | 10.8 | 88% | 32 | -2.9 | 4.4 | 5.9 |
| hip_abduction | half-profile | 4 | -2.2 | 14.8 | 19.1 | 31.5 | 0% | 0 | 0.0 | 0.0 | 0.0 |
| hip_flexion | half-profile | 11 | -33.2 | 39.9 | 49.8 | 33.5 | 0% | 5 | 1.9 | 12.9 | 64.3 |
| hip_flexion | side | 26 | 1.2 | 6.2 | 7.5 | 10.1 | 56% | 9 | 8.9 | 8.9 | 11.7 |
| knee_flexion | half-profile | 11 | -43.4 | 43.4 | 54.5 | 47.5 | 60% | 5 | -17.3 | 17.3 | 47.9 |
| knee_flexion | side | 26 | -5.7 | 5.9 | 6.4 | 8.4 | 100% | 9 | -6.6 | 6.6 | 2.9 |
| shoulder_abduction | front | 24 | 6.0 | 7.7 | 9.8 | 18.0 | 100% | 9 | 7.4 | 10.2 | 7.5 |
| trunk_lean | front | 53 | -3.7 | 4.2 | 5.6 | 6.9 | 96% | 25 | -2.8 | 3.6 | 3.9 |
| trunk_lean | half-profile | 13 | -13.4 | 13.4 | 16.1 | 19.5 | 100% | 5 | -5.3 | 5.3 | 13.3 |
| trunk_lean | side | 26 | -2.8 | 3.0 | 3.8 | 5.2 | 100% | 9 | -1.7 | 2.0 | 1.9 |

## Body yaw from 3D world landmarks, by camera view

| view | reps | median |yaw| (deg) |
|---|---|---|
| front | 53 | 4.2 |
| half-profile | 71 | 51.2 |
| side | 26 | 85.0 |
