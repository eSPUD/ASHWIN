# Monocular Pose Estimation for Clinical Joint Angles / ROM in a Browser (ASHWIN) — research notes, Nov 2026

Scope: browser-deployable 2D/3D pose models for a MacBook webcam, how accurate they are for joint angles against goniometer or mocap, goniometer MDC values, per-frame uncertainty methods, and a recommended stack.

Labels used below:
- **[verified]**: read in a fetched page or a search-result snippet this session.
- **[unverified]**: background knowledge I did not re-fetch this session. Check these before quoting them.

---

## Q1. Which model gives the best angle accuracy and runs in the browser at ≥15 FPS on an M2 Pro?

### Takeaway
MediaPipe Pose Landmarker (BlazePose GHUM, `@mediapipe/tasks-vision`, GPU delegate) is the only option that does three things at once:
- runs in the browser with essentially no integration work;
- returns both 2D image landmarks and metric 3D "world landmarks";
- returns per-landmark visibility/presence scores.

The lite and full variants should clear 15 FPS on an M2 Pro. Heavy probably will too, but no Apple-Silicon browser benchmark exists, so measure it. RTMPose via ONNX Runtime Web is the best "more-accurate 2D" alternative, but it is unbenchmarked on WebGPU and gives no 3D. Every SMPL mesh-recovery model (HMR2.0, SMPLer-X, Multi-HMR, CameraHMR, NLF, SAM 3D Body) needs a Python/GPU backend and is not feasible in the browser within a 20-hour budget. No study found compares these models head-to-head on clinical joint-angle accuracy.

### Cited Findings

**MediaPipe Pose Landmarker (BlazePose lite/full/heavy)**
- Ships as three bundles (lite, full, heavy). Pipeline is a 224×224 detector plus a 256×256 landmarker with float16 inputs. The official page gives no latency numbers. [verified] — [Google AI Edge: Pose Landmarker](https://developers.google.com/edge/mediapipe/solutions/vision/pose_landmarker)
- Outputs:
  - normalized image landmarks: x, y in [0,1]; z is depth relative to the hip midpoint;
  - world landmarks in **meters with origin at the hip midpoint**;
  - per-landmark `visibility` and `presence` probabilities in [0,1].
  [verified] — [Google AI Edge: Pose Landmarker](https://developers.google.com/edge/mediapipe/solutions/vision/pose_landmarker)
- Web specifics: `npm install @mediapipe/tasks-vision`, WASM fileset, `delegate: "GPU"`. Web supports only the IMAGE and VIDEO running modes, so live webcam use means VIDEO mode driven by `requestAnimationFrame`. Confidence thresholds are `minPoseDetectionConfidence`, `minPosePresenceConfidence` and `minTrackingConfidence` (all default 0.5). `numPoses` defaults to 1. The page lists no smoothing option. [verified] — [Google AI Edge: Pose Landmarker](https://developers.google.com/edge/mediapipe/solutions/vision/pose_landmarker)
- Speeds, as quoted second-hand from the 2021 BlazePose GHUM model card (Pixel 3):

  | Variant | CPU FPS | GPU FPS | PDJ |
  |---|---|---|---|
  | lite | ~44 | ~49 | 87.0% |
  | full | ~18 | ~40 | 91.8% |
  | heavy | ~4 | ~19 | 94.2% |

  Secondary write-up, original model card not checked. [verified-secondary] — [aifitnessapi.com: Lite vs Full vs Heavy](https://aifitnessapi.com/motion/mediapipe-pose-landmarker-models)
- Desktop Xeon CPU at 640×480: heavy 142.6 ms, full 55.3 ms, lite 35.4 ms per frame. [verified snippet] — [arXiv 2110.05877 (OpenHands)](https://arxiv.org/pdf/2110.05877)
- The web GPU delegate can silently fall back to CPU, so confirm that GPU actually loaded. [verified snippet] — [pose-lab-spike GitHub](https://github.com/grot666/pose-lab-spike)
- No Apple-Silicon (M1/M2/M3) browser FPS benchmark for any variant was found.

**TensorFlow.js pose-detection (MoveNet Lightning/Thunder, BlazePose-tfjs)**
- [unverified] MoveNet returns 17 COCO keypoints, 2D only. TF.js BlazePose returns 33 keypoints plus 3D keypoints. These are the same underlying models as MediaPipe, with no accuracy advantage. — [tfjs-models/pose-detection](https://github.com/tensorflow/tfjs-models/tree/master/pose-detection) (not fetched)

**RTMPose / RTMW / RTMO / RTMW3D via ONNX Runtime Web**
- RTMPose-m (native, not browser) runs at 90+ FPS on an i7-11700 CPU and 430+ FPS on a GPU. [verified snippet] — [RTMPose, arXiv 2303.07399](https://arxiv.org/pdf/2303.07399.pdf)
- A Harvard MMLA tool runs RTMPose-s plus RTMDet-nano fully in-browser on ONNX Runtime Web (WASM). It reports no FPS. An RTMW3D tool page also exists. [verified snippet] — [MMLA RTMPose tool](https://mmla.gse.harvard.edu/tools/rtmpose/); [MMLA RTMW3D](https://mmla.gse.harvard.edu/tools/rtmw3d)
- rtmlib-ts (TypeScript port) reports about 85 ms per frame (roughly 12 FPS) for its WASM PoseDetector (416×416 detector + 384×288 pose). It gives no WebGPU pose timing. This is a blog figure, not a controlled benchmark. [verified snippet] — [dev.to rtmlib-ts](https://dev.to/gohdev_1/rtmlib-ts-real-time-pose-estimation-object-detection-in-browser-with-typescript-yolo12-48ep)
- ONNX Runtime Web's WebGPU execution provider has been non-experimental since v1.17. [verified snippet] — [Microsoft Open Source blog, Feb 2024](https://opensource.microsoft.com/blog/2024/02/29/onnx-runtime-web-unleashes-generative-ai-in-the-browser-using-webgpu/)

**YOLO-pose (v8/v11) via ONNX web**
- Browser demos exist (YOLO11 ONNX; YOLO26 WebGPU on HF Spaces). [verified snippet] — [yolo11-onnx](https://pranta-barua007.github.io/yolo11-onnx/about); [HF YOLO26-WebGPU](https://huggingface.co/spaces/ipepe/YOLO26-WebGPU/blob/main/index.html)
- Clinical data point: in a hip/knee comparison, YOLOv8n gave **ICC = 0.03 for right knee flexion/extension**, which the authors attribute to occlusion and depth issues. MediaPipe 2D and YOLO-Pose 8x-p6 were more reliable at the hip. [verified snippet] — [Frontiers Sports Act Living 2025, 10.3389/fspor.2025.1712332](https://www.frontiersin.org/journals/sports-and-active-living/articles/10.3389/fspor.2025.1712332/full)

**ViTPose**
- [unverified] Large ViT backbones, ONNX-exportable. No browser deployment or clinical-angle validation was found.

**Monocular 3D lifters (MotionBERT, VideoPose3D, MotionAGFormer)**
- [unverified] These need 2D keypoint sequences, typically 27 to 243 frames, which adds latency. All are PyTorch; ONNX export is possible but no browser demos were found.
- [unverified] Reported H36M MPJPE is roughly 39 mm (MotionBERT), 47 mm (VideoPose3D) and 38 mm (MotionAGFormer).
- MPJPE does not translate directly into joint-angle error. No clinical joint-angle validation of these lifters was found.

**Mesh recovery (HMR2.0/4DHumans, SMPLer-X, Multi-HMR, CameraHMR, NLF, SAM 3D Body)**
- **SAM 3D Body (Meta) exists.** Its paper is dated Nov 2025 / arXiv Feb 2026. Inference takes several seconds per image. [verified snippet] — [SAM 3D Body (alphaXiv 2602.15989)](https://www.alphaxiv.org/abs/2602.15989v1); [Fast SAM 3D Body, arXiv 2603.15603](https://arxiv.org/abs/2603.15603)
- Fast SAM 3D Body: training-free, up to 10.9× speedup, about 65 ms per frame **on an RTX 5090**. [verified snippet] — [arXiv 2603.15603](https://arxiv.org/abs/2603.15603)
- InstantHMR (arXiv 2611.09195, Nov 2026):
  - calls NLF "the fastest state-of-the-art model designed for phones";
  - benchmarks NLF-S/L, CameraHMR, SAM 3D Body and Fast SAM 3D Body on a Samsung Galaxy;
  - lists **Apple silicon support as future work**.
  [verified snippet] — [InstantHMR arXiv 2611.09195](https://arxiv.org/pdf/2611.09195)
- No Apple Silicon (MPS/MLX/CoreML) FPS figures were found for HMR2.0, SMPLer-X, Multi-HMR, CameraHMR, NLF or SAM 3D Body.

### Inferences
- For a 20-hour build, MediaPipe Pose Landmarker **full** (default) with the GPU delegate is the pragmatic choice. Try **heavy** if the measured FPS stays ≥15 on the M2 Pro. Heavy has a higher PDJ (94.2% vs 91.8%), and since the phone GPU numbers are about 19 FPS, an M2 Pro GPU is likely well above that. This is an estimate; benchmark it.
- RTMPose offers better COCO-style 2D accuracy, but it only has 17 body keypoints (no 3D, no heel/foot-index without RTMW), needs a separate detector, and has no documented browser FPS beyond about 12 FPS on WASM. It costs more integration time and does not add the 3D needed for out-of-plane checks.
- Mesh recovery and temporal lifters would need a local Python server. They are a "phase 2" option, not something for this prototype.

### Gaps
- Measured FPS for MediaPipe lite/full/heavy and RTMPose-s/m (WebGPU vs WASM) in Chrome/Safari on M2 Pro: no published figures.
- No head-to-head clinical joint-angle comparison of MediaPipe vs RTMPose vs ViTPose vs HMR models against goniometry.
- The MotionBERT / MotionAGFormer / ViTPose / HMR2.0 / SMPLer-X / Multi-HMR / CameraHMR / NLF details above are from memory, not fetched.

---

## Q2. Are MediaPipe 3D world landmarks better or worse than 2D image-plane angles for sagittal-plane joints? What do validation studies show?

### Takeaway
No study found directly compares MediaPipe 2D vs world-landmark angles against the same reference. The indirect evidence points one way:
- For **sagittal-plane joints filmed from a true side view** (knee flexion, hip flexion, shoulder flexion, trunk flexion), 2D image-plane angles are well supported. Single-camera lateral-view studies report knee limits of agreement around ±8° under ideal conditions and RMSE of about 9° during squats.
- World-landmark z (depth) is the noisiest axis and is error-prone.
- World landmarks are useful for **frontal-plane movements that are not parallel to the image** and for **detecting out-of-plane posture** (quality control).
- Errors depend strongly on view, confidence/occlusion, and angle range, with larger errors at deep flexion.

### Cited Findings

**Knee: Yue, Gu & Yu 2026, JMIR Rehabil Assist Technol 13:e102399 (BlazePose, single lateral camera)**
- 15 healthy adults; static targets at 30/60/90/120° checked against goniometer; dynamic tasks checked against Kinovea 2D annotation.
- **Static:** ICC 0.874 (95% CI 0.834–0.904), RMSE 15.49°. Error was angle-dependent: overestimation at shallow flexion, underestimation at deep flexion.
- **Squat** (frames with target confidence ≥0.3): ICC 0.773 (0.225–0.910), RMSE 8.78°, 71/75 trials retained.
- **All-output stress test** including low-confidence frames: squat ICC fell to 0.428 and RMSE rose to 25.43°.
- **Single-leg stance:** ICC 0.136 (−0.150–0.401), 48/60 retained.
- Session-to-session bias drift was also noted.
- Conclusion: supports "screening-level evaluation under controlled acquisition with per-recording quality checks", not replacement of goniometry.

[verified, preprint/abstract-level; full text not read] — [JMIR preprint 102399](https://preprints.jmir.org/preprint/102399)

**Knee after TKA: Saiki et al. 2023, Bone Joint Res 12(5):313–320 (OpenPose)**
- 35 TKA knees. Still 2D lateral images, camera perpendicular to the leg plane at knee height; radiography as reference.
- **Flexion:**
  - Bland–Altman mean difference 0.68°, LoA −7.51 to +8.87° (width 16.4°);
  - ICC(2,1) vs radiography 0.953;
  - no fixed or proportional bias.
- **Extension:**
  - mean difference 2.25°, LoA −1.63 to +6.13° (fixed bias present);
  - ICC 0.815.
- **Goniometer vs radiography:**
  - flexion LoA −8.89 to +5.47°;
  - extension mean difference 4.11°, ICC 0.593.
  So OpenPose was about as good as or better than goniometry.
- Test-retest ICC(1,1) = 1.000. This is trivial because the same image was processed twice.
- The paper reports no MAE or RMSE. The "Key messages" box cites 0.892 for extension, which conflicts with 0.815 in the tables.

[verified] — [PMC10164488](https://pmc.ncbi.nlm.nih.gov/articles/PMC10164488)

**Shoulder and upper limb: Shrestha et al. 2026, Sensors 26(19):6248 (MediaPipe complexity 2, world landmarks, no smoothing)**
- 8-camera Vicon reference; N = 10. Three anterior views: C1 frontal at eye level, C2 elevated oblique, C3 45° oblique.

| Movement | View | ICC | RMSE | Bias | 95% LoA |
|---|---|---|---|---|---|
| Shoulder abduction | C1 | 0.82 | 11.1° | +6.8° | −9.3 to 22.8° |
| | C2 | 0.63 | 9.0° | +13.6° | — |
| | C3 | 0.77 | 11.2° | +5.5° | — |
| Shoulder rotation | all | 0.47–0.68 | 17.7–22.5° | — | — |
| Elbow flexion | all | 0.18–0.31 | 23.8–30.9° | 14–42° | — |

- No pure sagittal view was tested.

[verified] — [PMC13667498 / DOI 10.3390/s26196248](https://pmc.ncbi.nlm.nih.gov/articles/PMC13667498/)

**Other shoulder studies**
- MediaPipe smartphone shoulder abduction (10 volunteers) "exhibited a tendency for errors" and needed ML correction. [verified snippet] — [PMC10416158](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC10416158/)
- iBalance single-camera system (not MediaPipe) vs goniometer: flexion ICC 0.85 (0.68–0.92), abduction ICC 0.95 (0.94–0.96), including adhesive-capsulitis patients. [verified snippet] — [PMC11991502](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC11991502/)
- Monocular HPE in a mobile app: good for shoulder flexion and abduction, poorer for elbow flexion, wide per-subject variability. [verified snippet] — [Sensors 2024, 24(24):7983](https://www.mdpi.com/1424-8220/24/24/7983)

**Hip**
- DensePose-based app, test-retest ICC: hip flexion 0.82 (0.63–0.92), extension 0.82, IR 0.93, ER 0.83, knee flexion 0.74. MDC was >2° in 4 of 5 directions. This is reliability only; goniometer validity numbers were not retrieved. [verified snippet] — [Ristolainen/Hellstén et al. 2025, Healthc Technol Lett, PMC11783685](https://pmc.ncbi.nlm.nih.gov/articles/PMC11783685/)
- Single-camera pose vs multi-camera mocap: hip flexion ROM ICC 0.990 (left) and 0.985 (right) during treadmill gait and sit-to-stand. [verified snippet; full text blocked by captcha] — [PMC13229575](https://pmc.ncbi.nlm.nih.gov/articles/PMC13229575/)
- MediaPipe + ML hip ROM using an IMU reference. Agreement statistics not retrieved. — [PMC13317231](https://pmc.ncbi.nlm.nih.gov/articles/PMC13317231/)
- Post-THA single-camera markerless study (RealSense D435 + Kinetisense): ROM means only, **no agreement statistics**, so it cannot support accuracy claims. [verified] — [Roustemis et al. 2024, Cureus, PMC11364358](https://pmc.ncbi.nlm.nih.gov/articles/PMC11364358/)
- MediaPipe hip landmarks lie closer to the skin surface than a mocap hip-joint centre. This causes a systematic offset. [verified snippet, preprint] — [Arogya preprint 202611.2477](https://www.preprints.org/manuscript/202611.2477)
- MediaPipe gait vs Vicon: the hip "suffers as well", the knee is mislabeled when the leg crosses the midline, and OpenPose did better. [verified snippet] — [Frontiers Rehab Sci 2023, 10.3389/fresc.2023.1238134](https://www.frontiersin.org/journals/rehabilitation-sciences/articles/10.3389/fresc.2023.1238134/full)
- Dual-camera MediaPipe vs Vicon in sit-to-stand: errors highest along the anterior–posterior (depth) axis, especially at the hip, and worse in the lumbar-disease group. [verified snippet] — [Sensors 2025, 10.3390/s25103122](https://doi.org/10.3390/s25103122)

**Trunk**
- Single-camera MediaPipe angles tracked mocap closely for trunk, hip and knee, less so for elbow. [verified snippet, preprint] — [Arogya preprint](https://www.preprints.org/manuscript/202611.2477)
- Review-level figure: markerless sagittal-plane kinematics RMSE ≤7°, with poor agreement for transverse rotations. [verified snippet; secondary citation inside a thesis] — [AUT repository](https://openrepository.aut.ac.nz/bitstreams/33a246d6-3e40-450d-bffd-aea55a299f74/download)
- No MediaPipe frontal-plane trunk lateral-lean RMSE was found.

**View, 2D vs 3D, and depth**
- MediaPipe accuracy "strongly depends on the viewing angle", with increased error under occlusion. [verified snippet] — [Dill et al. 2023, Curr Dir Biomed Eng, DOI 10.1515/cdbme-2023-1141](https://doaj.org/article/b1b1d4db2666494cacf7bcbcee8cdaa3)
- Same group: stereo fusion gives median RMSE 30.1 vs 56.3 for monocular 3D HPE (units as in the paper, likely mm). The z axis perpendicular to the image "suffers from high noise". [verified snippet] — [Dill et al. 2024, Sensors 24(23):7772, PMC11644880](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC11644880/)
- Frontal-view 2D is adequate for shoulder and hip, inadequate for knee; a lateral camera is recommended for knee angles. A 22.6° knee MAE is reported, but the view/model behind it is unverified. [verified snippet] — [A Deep Dive Into MediaPipe Pose for Postural Assessment (ResearchGate)](https://www.researchgate.net/publication/398607117_A_Deep_Dive_into_MediaPipe_Pose_for_Postural_Assessment_A_Comparative_Investigation)
- The SUMediPose squat benchmark computes 2D angles against projected Vicon centres and 3D world-landmark angles against Vicon 3D centres, and warns that the two MAEs are not directly comparable. It publishes no MAE values. [verified] — [kinelo-sumedipose GitHub](https://github.com/Youngkwon-Lee/kinelo-sumedipose); dataset: [Data in Brief 10.1016/j.dib.2025.111579](https://doi.org/10.1016/j.dib.2025.111579), [PMC12088771](https://pmc.ncbi.nlm.nih.gov/articles/PMC12088771/)
- A 3-camera MediaPipe system vs Vicon (squats/lunges) gives mean overall angle error 6.4°, segment orientation error 9.6° and joint position error 45.4 mm. Shoulder and hip landmarks had consistently high visibility because they define the ROI. This is a multi-view lower bound, not monocular. [verified snippet; exact source ambiguous between these two] — [BMC Res Notes 2026, 10.1186/s13104-026-07886-4](https://link.springer.com/article/10.1186/s13104-026-07886-4) / [Sensors 26:6773](https://doi.org/10.3390/s26216773)
- Webcam ML 3D ROM vs optical mocap (25 adults): test-retest ICC "substantial to almost perfect" for most joints, lower agreement for shoulder flexion and elbow. No numbers in the abstract. [verified] — [Wang, Smith, Zhu, arXiv 2310.07322](https://arxiv.org/abs/2310.07322)

### Inferences
- **Sagittal joints from a side view** (knee flex/ext, hip flexion, shoulder flexion, trunk flexion): use 2D image-plane angles as the primary measurement. They avoid the noisiest axis (z), and the best clinical evidence (Saiki, Yue) is 2D lateral-view. Use world landmarks only for QC, for example to estimate body yaw relative to the camera.
- **Frontal-plane joints** (hip abduction, shoulder abduction, trunk lateral lean): use a frontal view with 2D angles. A frontal view puts the frontal plane parallel to the image, so the same logic applies. World-landmark shoulder abduction from a frontal camera still had about 11° RMSE with +5 to +14° bias (Shrestha 2026).
- Angle-dependent bias (Yue) means δ should grow near the ends of the range, especially deep flexion above 90°. That is exactly where the hip-precaution threshold sits.

### Gaps
- No direct MediaPipe 2D vs world-landmark joint-angle comparison against the same mocap reference was found.
- No monocular validation of hip flexion against goniometer in a lateral view, or in post-THA patients.
- No MediaPipe trunk lateral-lean (frontal) RMSE.
- No shoulder flexion RMSE from a pure sagittal view.
- The Dill 2023 per-angle numbers, the full Yue text and the PMC13229575 full text could not be read (paywall/captcha).

---

## Q3. Goniometer MDC / minimal significant difference (the floor for ASHWIN's δ)

### Takeaway
Clinical goniometry itself carries roughly 6–18° of measurement noise depending on joint and tool. The knee long-arm goniometer MDC is about 10°, shoulder flexion inter-rater MDC about 8–10°, and hip flexion MDC about 12–18° (FAI patients). A webcam system with δ ≈ 8–12° is therefore in the same range as standard clinical practice.

### Cited Findings

**Knee: Hancock, Hepworth & Wembridge 2018, J Exp Orthop**
- Minimal significant difference (1.96×SD):

  | Tool | MSD |
  |---|---|
  | Halo digital goniometer/inclinometer | 6° (5.83°) |
  | Long-arm (50 cm) goniometer | 10° (9.62°) |
  | Smartphone app (Goniometer Pro) | 12° (11.72°) |
  | Short-arm goniometer | 14° (14.23°) |
  | Visual estimation | 14° (14.31°) |

- Very small sample: 3 subjects, 6 knees, 3 raters. No gold standard reference.

[verified] — [PMC6195503](https://pmc.ncbi.nlm.nih.gov/articles/PMC6195503)

**Shoulder flexion, in-person goniometry**
- Inter-rater SEM about 3.0–3.7°; 95% MDC about 8.4–10.2°; intra-rater SEM about 3.1°. [verified snippet] — [PMC10399114](https://pmc.ncbi.nlm.nih.gov/articles/PMC10399114/)

**Hip, manual goniometer in FAI patients: Nussbaumer et al. 2010, BMC Musculoskelet Disord 11:194**
- Hip flexion was the most reliable measure, with MDC about 12–18°. Abstract versions differ (12–18° vs 15–18°).
- Goniometer–electronic agreement was high for abduction and IR, but low for flexion.

[verified snippet; full text redirect-blocked] — [BMC Musculoskelet Disord 11:194](https://bmcmusculoskeletdisord.biomedcentral.com/articles/10.1186/1471-2474-11-194)

**Hip abduction (older data, summarized)**
- Per-rater SEM 3.7–6.9°; between-examiner SEM 5.3–5.6°. [verified snippet, secondary] — [musculoskeletalkey summary](https://musculoskeletalkey.com/reliability-and-validity-of-measurements-of-range-of-motion-and-muscle-length-testing-of-the-lower-extremity/)

**Goniometer vs radiograph after TKA**
- Extension had a fixed bias of +4.1° and ICC 0.593, worse than OpenPose. [verified] — [Saiki 2023, PMC10164488](https://pmc.ncbi.nlm.nih.gov/articles/PMC10164488)

### Inferences
- A defensible floor is δ_min ≈ 5° for any joint, since even a perfect model is limited by landmark-to-joint-centre mismatch and soft tissue.
- For posterior-THA hip-flexion precautions at 90°, a δ of about 10–12° means abstaining or warning from about 78° upward. That is clinically reasonable, because hip-precaution compliance is normally coached with margin anyway.

### Gaps
- Exact Nussbaumer per-motion SEM/MDC values were not retrieved.
- No shoulder abduction goniometer MDC was found in this session.
- No goniometer MDC for trunk lean; inclinometer values would be needed.

---

## Q4. Practical per-frame uncertainty methods; what error magnitudes should seed δ per joint/view?

### Takeaway
In about 20 hours, build a heuristic δ, then calibrate it on a handful of goniometer-checked poses. The heuristic is:

- base error per joint/view, taken from the literature;
- multiplied by penalties for low visibility, out-of-plane rotation, near-range-extreme angles and temporal jitter;
- plus a hard abstain when key landmarks fall below visibility 0.5 (or Yue's 0.3).

Proper conformal calibration needs paired mocap/goniometer data. A lightweight split-conformal step on 50–200 goniometer-labelled frames is feasible, but true mocap is not.

### Cited Findings
- Gating on confidence matters enormously. Yue 2026 squat RMSE was 8.78° with frames gated at confidence ≥0.3, versus 25.43° with all frames. [verified] — [JMIR preprint 102399](https://preprints.jmir.org/preprint/102399)
- MediaPipe supplies per-landmark `visibility` and `presence` in [0,1]. [verified] — [Google AI Edge: Pose Landmarker](https://developers.google.com/edge/mediapipe/solutions/vision/pose_landmarker)
- Depth (z) is the noisiest axis in monocular MediaPipe. [verified snippet] — [Dill 2024, PMC11644880](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC11644880/)
- Error grows at off-perpendicular views; perpendicular camera alignment is emphasized. [verified] — [Shrestha 2026](https://pmc.ncbi.nlm.nih.gov/articles/PMC13667498/); [Dill 2023](https://doaj.org/article/b1b1d4db2666494cacf7bcbcee8cdaa3)
- Angle-dependent bias: overestimates shallow flexion, underestimates deep flexion. [verified] — [Yue 2026](https://preprints.jmir.org/preprint/102399)
- Single-leg stance and midline-crossing are failure modes, giving ICC 0.136 for single-leg stance and knee mislabeling when the legs cross. [verified] — [Yue 2026](https://preprints.jmir.org/preprint/102399); [Frontiers 2023](https://www.frontiersin.org/journals/rehabilitation-sciences/articles/10.3389/fresc.2023.1238134/full)
- Within-session test-retest bias drift was observed. [verified] — [Yue 2026](https://preprints.jmir.org/preprint/102399)
- Split-conformal prediction gives distribution-free coverage from a small calibration set. [unverified, not fetched] — [Angelopoulos & Bates, arXiv 2107.07511](https://arxiv.org/abs/2107.07511)

### Inferences

**Seed δ (one-sided ±, roughly 95%) per joint and view.** All values are inferred from the studies above. Calibrate them.

| Joint / motion | Recommended view | Measure | Seed δ | Basis |
|---|---|---|---|---|
| Knee flexion/extension | Sagittal (side) | 2D image angle | 9° in mid-range; 15° at >100° flexion or near full extension | Saiki LoA ±8.2°; Yue squat RMSE 8.8°, static 15.5° |
| Hip flexion | Sagittal | 2D trunk–thigh angle | 10–12° | No direct monocular validity; knee-like plus hip-centre offset; goniometer MDC 12–18° |
| Hip abduction | Frontal | 2D angle | 10° | Extrapolated from frontal shoulder data; no direct study |
| Shoulder flexion | Sagittal | 2D | 12° | Weaker shoulder-flexion agreement (Wang 2023); no RMSE found |
| Shoulder abduction | Frontal | 2D or world | 11–14° (note positive bias of +5 to +14°) | Shrestha 2026 |
| Trunk flexion/lean | Sagittal (flexion) or frontal (lateral lean) | Angle vs vertical | 6–7° | Review RMSE ≤7° sagittal; trunk among the best-tracked segments |

**Per-frame δ model:**

δ = δ_base(joint, view) · f_vis · f_oop · f_range + k·σ_jitter

| Term | Definition |
|---|---|
| f_vis | 1 if min visibility of the 3 landmarks ≥0.8; rises linearly to 2 at 0.5; **abstain if <0.5** (or <0.3 per Yue) |
| f_oop (out-of-plane) | 1/cos(θ_oop), capped; **abstain if θ_oop > 30°** |
| f_range | 1.5 when the angle is within 15° of the range extreme (e.g. >100° knee flexion) |
| σ_jitter | Rolling SD of the angle over ~0.5 s (about 10–15 frames) after a light One-Euro/EMA filter; k ≈ 2 |

How to estimate θ_oop:
- **(a) 3D method:** from world landmarks, take the pelvis vector p = R_hip − L_hip.
  - Sagittal view: θ_oop = angle between p and the camera z-axis, i.e. acos(|p_z|/‖p‖).
  - Frontal view: use the angle between p and the image x-axis.
- **(b) 2D cross-check:** segment foreshortening, θ ≈ acos(L_2D / L_ref), where L_ref is the 2D thigh length captured in a calibration pose.

Decision rule: **abstain/warn if [angle − δ, angle + δ] contains the threshold**. For "must stay <90°", that means warn if angle + δ ≥ 90.

Feasible calibration in 20 hours:
1. Collect 5–10 static poses per joint with a long-arm goniometer (or a smartphone inclinometer).
2. Compute residuals.
3. Set δ_base as the split-conformal quantile ⌈(n+1)(1−α)⌉/n of |residual|.
4. Optionally fit a linear bias correction against angle (Yue-type slope).

Not feasible in 20 hours: mocap collection, ensembles of multiple models, and test-time augmentation. TTA such as flip/scale is possible in principle but doubles inference. A cheap alternative is to run lite and full concurrently and use their disagreement as an extra uncertainty term, but only if FPS allows.

### Gaps
- No published validation of MediaPipe `visibility` as a calibrated predictor of angle error.
- No study quantifying angle error vs camera yaw in degrees for monocular MediaPipe (Dill 2023 likely has it but could not be read).
- No conformal-prediction-for-joint-angles clinical study was found.

---

## Q5. Recommended stack, angle formulas, and camera placement

### Takeaway
Recommended stack:
- **Model and delegate:** `@mediapipe/tasks-vision` Pose Landmarker (full, or heavy if ≥15 FPS) in VIDEO mode with the GPU delegate.
- **Primary measurement:** 2D image-plane angles from a camera perpendicular to the movement plane. Use a side view for sagittal joints and a front view for frontal joints.
- **QC:** world landmarks used only to estimate out-of-plane rotation.
- **Smoothing and gating:** One-Euro smoothing, visibility gating, and the δ model above.

### Cited Findings
- Lateral (sagittal) view is recommended for knee angles; frontal view is adequate for shoulder and hip frontal-plane motions. [verified snippet] — [Deep Dive into MediaPipe Pose](https://www.researchgate.net/publication/398607117_A_Deep_Dive_into_MediaPipe_Pose_for_Postural_Assessment_A_Comparative_Investigation)
- Best clinical agreement came with the camera perpendicular to the leg plane at knee height, whole body in frame. [verified] — [Saiki 2023](https://pmc.ncbi.nlm.nih.gov/articles/PMC10164488)
- A frontal eye-level camera gave better shoulder-abduction ICC than an elevated camera (0.82 vs 0.63; the elevated camera had bias +13.6°). [verified] — [Shrestha 2026](https://pmc.ncbi.nlm.nih.gov/articles/PMC13667498/)
- Web needs VIDEO mode plus `requestAnimationFrame`, not LIVE_STREAM. [verified] — [Google AI Edge](https://developers.google.com/edge/mediapipe/solutions/vision/pose_landmarker)

### Inferences

**Angle formulas.** Use 2D pixel coordinates and multiply normalized x by image width and y by image height before computing angles, otherwise the aspect ratio distorts them. Define ang(u, v) = atan2(|u×v|, u·v) in degrees.

| Measure | View | Formula |
|---|---|---|
| Knee flexion | Side | 180° − ang(KNEE→HIP, KNEE→ANKLE), i.e. 180° minus the interior angle at the knee. Extension deficit = negative of the same. Landmarks 23/24, 25/26, 27/28. |
| Hip flexion | Side | 180° − ∠(SHOULDER, HIP, KNEE) (trunk–thigh angle). Alternative: thigh vs vertical (hip→knee vs image down-vector), which ignores pelvic tilt. |
| Hip abduction | Front | ∠ between the thigh vector (hip→knee) and the pelvic perpendicular n (the pelvis vector L_hip→R_hip rotated 90° toward the feet). Report the stance-leg-relative difference to cancel pelvic obliquity: abduction = ∠(thigh, n) − (contralateral thigh's angle). |
| Shoulder flexion | Side | ∠(SHOULDER→HIP, SHOULDER→ELBOW) at the shoulder. 0° with the arm at the side, 180° overhead. Landmarks 11/12, 23/24, 13/14. |
| Shoulder abduction | Front | Same formula. Watch the positive bias (Shrestha). |
| Trunk flexion | Side | ∠(mid-hip→mid-shoulder, image up-vector) |
| Trunk lateral lean | Front | ∠(mid-hip→mid-shoulder, image up-vector) |

Notes on these formulas:
- **Hip flexion:** the trunk–thigh angle includes lumbar flexion, so it **over-reads** hip flexion when the patient slumps or bends forward. That is conservative (safe) for a <90° precaution, and it matches how precautions are coached ("don't bend past 90° at the waist").
- **Trunk angles:** these require a level camera. Instruct a check of laptop tilt, or estimate camera roll from a stance calibration frame.
- **World landmarks:** compute the same angles with 3D vectors only for display or cross-check. Flag frames where 2D and 3D disagree by more than δ.

**Camera placement instructions:**
- MacBook on a table or stand at roughly hip-to-chest height (about 0.8–1.1 m), screen tilted so the lens is level.
- Distance about 2–3 m so the whole body (head to feet) is in frame.
- Good, even front lighting; plain background; fitted clothing.
- **Hip/knee flexion and shoulder flexion:** patient stands or sits side-on, with the measured limb nearest the camera, perpendicular to the optical axis. The app verifies θ_oop < 15–20° via the pelvis vector.
- **Hip/shoulder abduction and trunk lean:** patient faces the camera squarely.
- Exercises that need both planes should be split into separate sets, each recorded with one camera orientation.
- Avoid single-leg stance measurement, or flag it as low-confidence by default (Yue ICC 0.136).

**20-hour build order:**
1. MediaPipe web wiring plus FPS check of lite/full/heavy (2 h).
2. Angle module plus One-Euro filter (3 h).
3. θ_oop and visibility QC (2 h).
4. δ model plus abstain logic (2 h).
5. Calibration session with a goniometer on 1–3 people, then conformal quantile fitting (3–4 h).
6. Remaining time for UI and threshold configuration.

### Gaps
- No validated hip-flexion or abduction formula exists for MediaPipe in post-THA patients.
- All δ seeds for hip abduction, shoulder flexion and trunk lean are extrapolations.
- Sagittal-view hip flexion may suffer contralateral-limb occlusion of hip landmarks. No study quantifies this.
- Laptop webcam (wide-angle, about 720p) vs the smartphone/DSLR used in most studies: no study quantifies the effect of lens distortion at 2–3 m.
