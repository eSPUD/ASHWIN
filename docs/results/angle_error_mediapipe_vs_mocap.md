# MediaPipe (full, 2D image-plane) vs REHAB24-6 mocap — peak-angle error

Calibration subjects: 1, 2, 3, 4; test = the rest. Residual = MediaPipe − mocap (deg).

| measure | view | n | bias | MAE | RMSE | |res| q90 (cal) | coverage of q90 on test |
|---|---|---|---|---|---|---|---|
| hip_abduction | front | 58 | -0.6 | 4.4 | 5.7 | 10.8 | 88% |
| hip_abduction | half-profile | 4 | -1.0 | 15.8 | 19.9 | 32.6 | 0% |
| hip_flexion | half-profile | 11 | -33.9 | 40.9 | 51.4 | 33.0 | 0% |
| hip_flexion | side | 26 | 1.3 | 6.2 | 7.5 | 10.2 | 56% |
| knee_flexion | half-profile | 11 | -43.0 | 43.0 | 54.7 | 47.4 | 40% |
| knee_flexion | side | 26 | -5.6 | 5.9 | 6.3 | 8.9 | 100% |
| shoulder_abduction | front | 24 | 6.0 | 7.7 | 9.8 | 18.0 | 100% |
| trunk_lean | front | 53 | -3.7 | 4.2 | 5.6 | 6.9 | 96% |
| trunk_lean | half-profile | 2 | -25.8 | 25.8 | 28.6 | 12.3 | 0% |
