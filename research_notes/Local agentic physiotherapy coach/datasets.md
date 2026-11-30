# Open Datasets for Evaluating Monocular Pose Estimation + VLM Rehab Feedback (ASHWIN), as of 2026-11-29

Scope: datasets usable to (a) calibrate per-joint angle error of in-browser MediaPipe BlazePose against ground-truth kinematics (mocap/depth) on rehab-like exercises, and (b) evaluate correctness/error verdicts against labels or clinician scores. The project has a budget of about 20 hours, so access friction and download size are weighted heavily.

Verification status: "VERIFIED" means I read the primary page (Zenodo record, paper, or official site) this session. Items I did not re-verify this session are listed under Gaps, with my unverified recollection clearly marked.

---

## Comparison table (summary across all key questions)

| Dataset | Subjects | Hip/knee/shoulder-relevant exercises | RGB / views | 3D GT | Labels | Size | License | Access | Verdict for 20 h |
|---|---|---|---|---|---|---|---|---|---|
| **REHAB24-6** (Zenodo 13305826), VERIFIED | 10 adults (6M/4F, ~25–50 y). Patient status not stated; appear to be non-patients | Ex1 arm abduction, Ex2 arm VW, Ex3 push-up (table), **Ex4 leg abduction**, **Ex5 lunge**, **Ex6 squat** | 2 RGB cams (horizontal wide FOV + vertical narrow FOV), 30 fps, 2 facing directions | OptiTrack, 16 cams, 41 markers, converted to a **26-joint skeleton**. 3D positions plus 2D projections into each camera | 1,072 reps with start/end frames, **binary correctness** per rep, direction, lighting | 5.7 GB total (videos 2.7 GB, 3d_joints 551 MB, 2d_joints 693 MB) | CC BY-NC 4.0 | **Direct download, open** | **PRIMARY.** Best fit |
| **REHAB26-ViewAngles** (Zenodo 23018128; continuation of REHAB24-6), VERIFIED | 5 (2M/3F) | Ex1 arm abduction, **Ex6 squat**, **Ex7 shoulder extension** | 3 synced iPhone 16e cams at 0°/45°/90°. Subject rotates in 10° steps, giving 29 unique view angles, 30 fps | **None from mocap.** Only MediaPipe Pose 33-joint 2D/3D (unfiltered) | 1,665 reps. Correctness (832 correct / 833 incorrect), **error types**, orientation | 9.1 GB (videos 8.4 GB, MediaPipe joints 686 MB) | CC BY-NC 4.0 | Direct download, open | **SECONDARY** for verdict/error-type evaluation and camera-angle robustness. Not for angle-error calibration |
| **UCO Physical Rehabilitation** (Sensors 2023), VERIFIED via paper | 27 healthy (20M/7F, 23–60 y). Moved slowly to simulate post-surgery/injury | **Seated knee bend with and without support (knee extension)**, **supine leg lift (SLR)**, **supine knee bend with bed support (heel-slide-like)**, **seated shoulder flexion**, shoulder ER with band, weighted horizontal openings, pendulum. Each done L and R | 5 RGB cams at 1280×720 with varied heights and side angles | OptiTrack Flex 3 (6 cams), **only 3 joints per exercise** (hip/knee/ankle or shoulder/elbow/wrist), 3D plus 2D projections | Exercise and side only. No quality labels | 2,160 videos (~1.6M frames). GB not stated | Dataset license not stated | **On request** via GitHub AVAuco/ucophyrehab | Excellent exercise match for TKA. Access friction is the risk |
| **UCOPhyRehab++** (Zenodo 17935737; Sci Data 2026), VERIFIED (Zenodo page only) | Not stated on Zenodo page | Standardized rehab exercises, L/R (list not on Zenodo page) | Multi-view. **Zenodo lists only derived modalities** (silhouettes, optical flow, segmentation); raw RGB not listed | OptiTrack 3D joints **plus joint angles** in `dataset_3d_with_angles.json` (230 MB) | Metadata JSONL | 9.7 GB | **CC BY 4.0** | Direct download, open | Angle GT is attractive, but it is unclear whether RGB is included. Inspect `samples.zip` (327 MB) first |
| **KERAAL** (IJCNN 2024, arXiv 2407.00521; ICMST 2025, arXiv 2601.06138), VERIFIED via paper | **12 low-back-pain patients** (clinical trial, CHRU Brest) + 6 healthy + 3 healthy simulating errors | Low-back exercises only: torso rotation, flank stretch, "hiding face" (shoulders/elbows flexed 90°) | RGB videos (Kinect v2 RGB with skeleton drawn; anonymised). OpenPose/BlazePose 2D also provided | Kinect v2 skeleton (positions plus orientations). **Vicon only for Group 3** (3 healthy) | **Clinician annotations**: correct/incorrect, error label (3 per exercise), body part, temporal window, significant vs small. Cohen's κ 0.63 | Not stated | Not verified | nguyensmai.free.fr/KeraalDataset.html, github.com/nguyensmai/KeraalDataset | Optional tertiary source for clinician-labelled patient error data. Exercises do not match hip/knee |
| **KIMORE** (IEEE TNSRE 2019), partially VERIFIED | 78: 44 healthy (expert/non-expert), 34 with motor dysfunction (back pain, Parkinson's, stroke) | 5 low-back exercises | Kinect v2 RGB + depth | Kinect v2 skeleton | **Clinician questionnaire scores** + physician-defined features | Not stated | Free (terms not verified) | SharePoint download. Fetch sub-folders separately | Low priority. Exercises are not hip/knee, and depth skeleton is a weak GT |
| **IntelliRehabDS (IRDS)** (MDPI Data 2021), VERIFIED via search snippets | 29: 15 patients + 14 healthy | 9 gestures (list not verified) | Kinect depth map per frame | Kinect 25-joint 3D | Correctness labels (per KERAAL paper's comparison) | ~41.4 GB | Not verified | **Restricted on Zenodo, on request** | Skip. Too large, request-gated, Kinect GT |
| **UI-PRMD** (Sci Data 2018) | 10 healthy | 10 PT movements (list unverified; see Gaps) | Unverified (see Gaps) | Vicon + Kinect | Correct vs incorrect (by instruction) | ? | PDDL v1.0 (per search snippet) | **Official page webpages.uidaho.edu/ui-prmd/ now redirects to a 404** | Skip unless a mirror is found |
| **Fit3D** (CVPR 2021), partially VERIFIED | 13 subjects (instructors and trainees) | 37–47 fitness exercises (squat/lunge-type likely; not confirmed) | 4 RGB cams | 12-cam Vicon. ~2.96M 3D skeletons + GHUM/SMPL-X | ≥5 annotated reps per sequence | Train 18 GB, test 1.4 GB | License at fit3d.imar.ro/legal (not read) | **Login account required** | Strong for angle-error calibration on squats, but 18 GB and account friction. Fallback |
| **GaitMoText** (Sci Data 2026) | **23 TKA patients pre-op, 15 again 6 weeks post-op** | Gait (other tasks not verified) | Video not confirmed | Optical mocap | Expert textual gait analyses | ? | ? | Zenodo 10.5281/zenodo.19728114 | Only real post-TKA data found, but likely no RGB. Useful for realistic post-op ROM priors |
| **QEVD** (Qualcomm) | Crowd | Fitness | RGB | No mocap (unverified) | Feedback captions | Large | Research-only Data License Agreement | Agreement | Skip for calibration. Possibly useful for feedback-language style |

---

## Which datasets have synchronized RGB video AND 3D joint ground truth for rehab-like exercises?

### Takeaway
Only three datasets have synchronized RGB plus marker-based mocap on rehab-style exercises and are reachable without a long approval: REHAB24-6 (open, full-body 26-joint OptiTrack, includes squat, lunge, leg abduction and arm abduction), UCO Physical Rehabilitation (closest TKA-style exercise set, but only 3 tracked joints and on-request access), and Fit3D (fitness, Vicon, login required). UCOPhyRehab++ has open OptiTrack 3D joints and joint angles, but the Zenodo listing shows only derived visual modalities, not raw RGB.

### Cited Findings
- REHAB24-6 has 10 participants (6M/4F, ~25–50 y), 6 exercises (arm abduction, arm VW, push-ups on a table, leg abduction, leg lunge, squats), each performed in two facing directions, with 65 recordings and 184,825 frames at 30 fps — [Zenodo 13305826](https://zenodo.org/records/13305826)
- REHAB24-6 recording setup: 2 RGB cameras (one horizontal with wider FOV, one vertical with narrower FOV), and 16 OptiTrack cameras (Motive 2.3.0) tracking 41 markers converted to a 26-joint skeleton, with 3D positions and 2D projections into camera pixel coordinates. Some videos were shot in natural evening light (worse visibility) — [Zenodo 13305826](https://zenodo.org/records/13305826)
- REHAB24-6 labels: 1,072 repetitions with temporal segmentation (mostly 2–5 s), binary correctness (~90 per category per exercise; ~50 for Ex3), direction, and lighting condition — [Zenodo 13305826](https://zenodo.org/records/13305826)
- REHAB24-6 paper: Černek, Sedmidubsky, Budikova, "REHAB24-6: Physical Therapy Dataset for Analyzing Pose Estimation Methods," SISAP 2024 (Springer) — [Zenodo 13305826](https://zenodo.org/records/13305826); [Springer](https://link.springer.com/chapter/10.1007/978-3-031-75823-2_2)
- A follow-up journal paper benchmarks and fine-tunes pose estimators on REHAB24-6 — [ScienceDirect, "Pose estimation analysis and fine-tuning on the REHAB24-6 rehabilitation dataset"](https://www.sciencedirect.com/science/article/abs/pii/S0306437925000638)
- UCO Physical Rehabilitation: 27 healthy subjects; 8 exercises × 2 sides = 16 activities, 4 reps each. Lower body: seated knee bend without/with support, supine leg lift, supine knee bend with bed support. Upper body: seated shoulder flexion, standing horizontal weighted openings, standing shoulder ER with elastic band, standing circular pendulum. Movements were done at low speed to simulate recent surgery or injury — [Aguilar-Ortega et al., Sensors 2023 (PMC10648737)](https://pmc.ncbi.nlm.nih.gov/articles/PMC10648737/)
- UCO: 5 RGB cameras at 1280×720 (cams 0/1/2 at the same horizontal angle but heights of 15 cm, 180 cm and 100 cm; cams 3/4 at side angles). OptiTrack Flex 3 with 6 cams (±0.5 mm). Markers only on shoulder/elbow/wrist (upper-body exercises) or hip/knee/ankle (lower-body exercises). 3D GT plus 2D projections. 2,160 videos averaging 30.4 s (~1.6M frames). Some manually labelled 2D frames lack 3D GT — [PMC10648737](https://pmc.ncbi.nlm.nih.gov/articles/PMC10648737/)
- UCOPhyRehab++ (Universidad de Córdoba, v1 15 Dec 2025): multi-view rehab video organized by subject, exercise and camera. The released files are silhouettes, cropped silhouettes, GMFlow and TV-L1 optical flow, semantic segmentation, a samples.zip, and `dataset_3d_with_angles.json` (OptiTrack 3D joints plus joint angles for the articulations involved). Total 9.7 GB, CC BY 4.0 — [Zenodo 17935737](https://zenodo.org/records/17935737)
- UCOPhyRehab++ mocap GT covers the articulation directly involved in each prescribed exercise, and some representations are model-derived — [search summary of Sci Data article](https://www.nature.com/articles/s41597-026-07362-5) (full article was paywall-redirected for my fetcher)
- Fit3D: 611 multi-view sequences, ~2.96M GT 3D skeletons, GHUM and SMPL-X parameters, ≥5 annotated reps per sequence, "over 37" exercises — [fit3d.imar.ro](https://fit3d.imar.ro/). A 2026 evaluation paper describes it as 13 subjects, 47 exercise types, 4 RGB cameras, 12-camera Vicon, with test-split GT withheld for the online benchmark — [arXiv 2611.02929 (via search)](https://arxiv.org/abs/2611.02929)
- A Nov 2026 paper evaluates monocular (TCPFormer, PoseMamba-L, fed by RTMPose/YOLO-Pose) and multi-view (MVGFormer) 3D HPE on Fit3D. The abstract reports no MediaPipe results — [arXiv 2611.02929](https://arxiv.org/abs/2611.02929)
- KERAAL provides RGB, Kinect v2 skeleton (positions plus orientations), and 2D OpenPose/BlazePose skeletons. Vicon mocap was recorded simultaneously **only for Group 3** (3 healthy adults simulating errors) — [arXiv 2407.00521](https://arxiv.org/pdf/2407.00521)
- KIMORE: Kinect v2 RGB, depth and skeleton; 78 subjects (44 healthy, 34 with motor dysfunctions); 5 low-back exercises — [KIMORE page](https://vrai.dii.univpm.it/node/204704); [PubMed 31217121](https://www.pubmed.gov/31217121/)
- IRDS: Kinect 25-joint 3D coordinates plus depth maps; 9 gestures; 29 subjects (15 patients, 14 healthy) — [MDPI Data 6(5):46](https://www.mdpi.com/2306-5729/6/5/46); [Zenodo 4610859](https://zenodo.org/records/4610859)

### Inferences
- REHAB24-6 is the only dataset that has all of the following: open, full-body mocap skeleton, monocular-usable RGB, rehab exercises, and correctness labels. Its two camera framings (wide horizontal vs narrow vertical) also roughly mimic a laptop webcam vs a phone.
- Squat (Ex6) and lunge (Ex5) give knee/hip flexion, a sit-to-stand proxy. Leg abduction (Ex4) is a standing hip-abduction analogue relevant to THA protocols, and arm abduction (Ex1) gives shoulder abduction.
- UCO Physical Rehabilitation is the best match for TKA protocol cards (seated knee extension, SLR, supine heel-slide-like knee bend, shoulder flexion). Its 3-joint GT is enough to compute knee flexion (hip-knee-ankle) or elbow angle, but not shoulder flexion relative to the trunk, since no trunk/hip marker is used in upper-body exercises.
- Kinect skeletons (KIMORE, IRDS, most of KERAAL) are themselves noisy estimators. Using them as "ground truth" for MediaPipe angle error is weak; treat them as comparison, not GT.

### Gaps
- REHAB24-6 video resolution, codec and the internal format of the joint files are not stated on Zenodo. `joints_names.txt` (395 B) should be read to get the 26-joint names.
- I could not confirm whether REHAB24-6 subjects are healthy or patients. The page says only "varied fitness levels."
- UCOPhyRehab++: subject count, exercise list, and **whether raw RGB is downloadable** are unverified (the Nature article redirected to login). If only silhouettes/flow are released, it cannot be used with MediaPipe.
- UCO Physical Rehabilitation: frame rate, size in GB and dataset license are not stated in the paper.
- Fit3D exercise list and license text (fit3d.imar.ro/legal) were not read.
- Not verified this session (unverified recollection, check before use): **Human3.6M** (Vicon + 4 RGB, daily actions, request-gated academic license, large); **AIST++** (dance, multi-view, 3D keypoints and SMPL derived from multi-view reconstruction rather than markers, CC BY 4.0 annotations); **3DPW** (outdoor, IMU+video, SMPL); **HumanEva** (old, small, mocap); **MM-Fit** (fitness, multi-sensor incl. RGB-D, 3D pose estimated); **FLAG3D** (fitness with language instructions, mocap plus rendered/real RGB); **EC3D** (4 cams, 3 subjects, 362 sequences per FLAG3D's table, squats/lunges/planks with error labels; license unknown); **AthletePose3D** (athletic motions, mocap); **Ego-Exo4D** (large, license agreement, includes physical/fitness keystep scenarios); **PoseFix/PoseScript** (text-pose pairs on AMASS, no video); **NTU RGB+D medical subset** (Kinect skeletons only, request form). None of these is a better fit than REHAB24-6 for a 20-hour project.

---

## Which datasets are directly downloadable without a signed agreement, and how large is the minimal useful subset?

### Takeaway
REHAB24-6, REHAB26-ViewAngles and UCOPhyRehab++ are direct Zenodo downloads with no agreement. KIMORE is a free SharePoint download. UCO Physical Rehabilitation and IRDS are on request, Fit3D needs a login account, and QEVD needs a data license agreement. The minimal useful REHAB24-6 subset is about 4.0 GB (videos 2.7 GB + 3d_joints 551 MB + 2d_joints 693 MB + segmentation CSV).

### Cited Findings
- REHAB24-6 files: videos.zip 2.7 GB, 3d_joints.zip 551.3 MB, 2d_joints.zip 693.4 MB, 3d_markers.zip 668.0 MB, 2d_markers.zip 1.1 GB, Segmentation.csv 53.3 kB, joints_names.txt, marker_names.txt. Total ~5.7 GB. Open access, CC BY-NC 4.0 (commercial use requires contacting VisionCraft) — [Zenodo 13305826](https://zenodo.org/records/13305826)
- REHAB26-ViewAngles: videos.zip 8.4 GB, jointSequences-mediapipe.zip 686 MB. Total ~9.1 GB. Open access, CC BY-NC 4.0. Published 28 Sep 2026. Associated paper: Jánošová, Lang, Budikova, Sedmidubsky (2026), "Impact of Patient Orientation in Single- and Multi-View Camera Environments for AI-based Rehabilitation Monitoring," arXiv 2609.35726 — [Zenodo 23018128](https://zenodo.org/doi/10.5281/zenodo.23018127)
- UCOPhyRehab++: 9.7 GB total. `dataset_3d_with_angles.json` is 230.3 MB and `samples.zip` (one subject, all modalities) is 326.8 MB. Open, CC BY 4.0. Note the metadata filename is inconsistent (`ucophyrehab2_data.jsonl` vs `ucophyrehab_data.jsonl`) — [Zenodo 17935737](https://zenodo.org/records/17935737)
- UCO Physical Rehabilitation is available "under request" via github.com/AVAuco/ucophyrehab ([contact on the dataset page]) — [PMC10648737](https://pmc.ncbi.nlm.nih.gov/articles/PMC10648737/)
- Fit3D download requires being "logged in with a valid account." Train set is 18 GB (`fit3d_train.tar.gz`) and test set is 1.4 GB — [fit3d.imar.ro/download](https://fit3d.imar.ro/download)
- QEVD is for research purposes only under a separate Data License Agreement. Subsets include a 289k-clip short-video set and long coaching videos — [Qualcomm QEVD](https://www.qualcomm.com/developer/software/qevd-dataset)
- IRDS files on Zenodo are restricted (request access). The full archive is ~41.4 GB — [Zenodo 3367228](https://zenodo.org/records/3367228)
- KIMORE is hosted on a university SharePoint. The dataset page advises downloading sub-folders (CG/Expert, CG/NotExpert, GPP/BackPain, GPP/Parkinson, GPP/Stroke) separately due to download problems — [KIMORE page](https://vrai.dii.univpm.it/node/204704)
- KERAAL data and code are at nguyensmai.free.fr/KeraalDataset.html and github.com/nguyensmai/KeraalDataset — [arXiv 2407.00521](https://arxiv.org/pdf/2407.00521)
- The UI-PRMD official page (webpages.uidaho.edu/ui-prmd/) returned a 301 redirect to uidaho.edu/404.htm when fetched on 2026-11-29 — [attempted fetch](https://webpages.uidaho.edu/ui-prmd/). The search snippet states a PDDL v1.0 license.

### Inferences
- The licensing caveat matters: CC BY-NC (REHAB24-6, REHAB26) is fine for a research/hackathon prototype and for evaluation, but the data cannot be shipped in, or used to train, a commercial product without contacting VisionCraft. UCOPhyRehab++ (CC BY 4.0) is the most permissive.
- An even smaller REHAB24-6 subset is possible. Download videos.zip and 3d_joints.zip (~3.25 GB), then keep only Ex1/Ex4/Ex5/Ex6 recordings from the horizontal camera.

### Gaps
- KERAAL size, license and whether files download directly from the free.fr/GitHub pages were not verified.
- KIMORE size and license text not verified.
- Whether UCO Physical Rehabilitation requests are approved quickly is unknown. In a 20-hour budget, assume it may not arrive in time.

---

## What file formats and joint conventions are used (to map to MediaPipe 33 landmarks)?

### Takeaway
REHAB26-ViewAngles already ships MediaPipe 33-landmark sequences (x, y, z, visibility). REHAB24-6 uses a 26-joint OptiTrack (Motive) skeleton plus 41 markers in ZIP/CSV/TXT with a joint-name file. UCO uses a minimal 3-joint chain per exercise. KERAAL, KIMORE and IRDS use Kinect v2 25-joint skeletons. Fit3D provides Vicon skeletons plus SMPL-X/GHUM.

### Cited Findings
- REHAB24-6 has a 26-joint skeleton derived from 41 OptiTrack markers, with names in `joints_names.txt` and `marker_names.txt`. 3D joints and 2D projections into each camera's pixel coordinates come as ZIP archives, with segmentation in CSV/TXT — [Zenodo 13305826](https://zenodo.org/records/13305826)
- REHAB26-ViewAngles has 33-joint 2D/3D MediaPipe Pose sequences (x, y, z, visibility per frame, unfiltered). Exercise IDs match REHAB24-6 (Ex1, Ex6, plus new Ex7 shoulder extension) — [Zenodo 23018128](https://zenodo.org/doi/10.5281/zenodo.23018127)
- UCO uses a fixed joint order: shoulder(0), elbow(1), wrist(2) for upper-body exercises, and hip(0), knee(1), ankle(2) for lower-body exercises. It provides 3D OptiTrack coordinates and 2D projections per camera — [PMC10648737](https://pmc.ncbi.nlm.nih.gov/articles/PMC10648737/)
- UCOPhyRehab++ provides a single JSON (`dataset_3d_with_angles.json`) with 3D joints and joint angles, plus JSONL metadata — [Zenodo 17935737](https://zenodo.org/records/17935737)
- KERAAL provides Kinect v2 joint positions and orientations, plus OpenPose and BlazePose 2D estimates from the RGB. Annotations were made in Anvil at frame level — [arXiv 2407.00521](https://arxiv.org/pdf/2407.00521)
- IRDS has 25 Kinect body joints in 3D plus depth — [MDPI Data](https://www.mdpi.com/2306-5729/6/5/46)
- Fit3D provides 3D skeletons plus GHUM and SMPL-X parameters — [fit3d.imar.ro](https://fit3d.imar.ro/)

### Inferences
- For angle-error calibration, compare angles rather than positions. Compute knee flexion (hip-knee-ankle), hip abduction/flexion (trunk vector vs thigh), and shoulder abduction/flexion (trunk vs upper arm) from both the GT skeleton and MediaPipe landmarks (e.g., MP 23/24 hips, 25/26 knees, 27/28 ankles, 11/12 shoulders, 13/14 elbows). This sidesteps joint-center definition mismatches between the OptiTrack skeleton and MediaPipe.
- REHAB24-6's 2D projections let you also compute 2D pixel error per joint without needing camera calibration.
- MediaPipe's z / world landmarks are hip-centred and metric-ish. Align with Procrustes per frame or compare only angles.

### Gaps
- The exact 26 joint names of REHAB24-6 and their axis/units were not read. Download `joints_names.txt` (395 B) first.
- Camera intrinsics/extrinsics for REHAB24-6 are not mentioned on the Zenodo page.

---

## Any datasets with real post-surgical (THA/TKA/ACL) patients?

### Takeaway
I found no open RGB-video dataset of post-THA/TKA/ACL patients with pose ground truth. The closest is GaitMoText (Sci Data 2026): optical mocap plus expert text gait analyses for 23 TKA patients pre-op and 15 at 6 weeks post-op (gait only; video not confirmed). Real-patient rehab video with clinician labels exists only for low-back pain (KERAAL, KIMORE), mixed neuro/MSK (KIMORE, IRDS), and stroke (a 2026 upper-limb stroke video dataset without mocap).

### Cited Findings
- GaitMoText: a multimodal dataset of optical motion capture and textual expert gait analyses from TKA patients. 23 recorded pre-surgery, 15 re-recorded 6 weeks post-op. Archived on Zenodo, DOI 10.5281/zenodo.19728114 — [Sci Data s41597-026-07791-2](https://www.nature.com/articles/s41597-026-07791-2); [PMC13452811](https://pmc.ncbi.nlm.nih.gov/articles/PMC13452811/); [PubMed 42570955](https://pubmed.ncbi.nlm.nih.gov/42570955/)
- Video-based knee OA/TKA pose studies (e.g., OpenPose HKA angle validity in knee OA gait) did not release their data — [Sci Rep 2025, s41598-025-09627-2](https://www.nature.com/articles/s41598-025-09627-2)
- KERAAL: 12 low-back-pain patients from a randomized clinical trial (CHRU Brest, Oct 2017–May 2019). 14 annotated recordings per exercise among 6 patients (Group 1a); 6 healthy adults with 51 annotated recordings per exercise (Group 2a); 3 healthy adults simulating errors, with Vicon (Group 3). Annotations by a physiotherapy MD and a physiotherapist, with inter-annotator Cohen's κ = 0.63 and Krippendorff's α = 0.62 — [arXiv 2407.00521](https://arxiv.org/pdf/2407.00521)
- KERAAL errors per exercise: torso rotation (arms not raised enough, insufficient rotation, body leaned sideways); flank stretch (opposite arm not along body, body not tilted, upper arm not bent); hiding face (arms not raised enough, arms not outspread enough) — [arXiv 2407.00521](https://arxiv.org/pdf/2407.00521)
- The 2026 KERAAL paper (ICMST Nov 2025, arXiv 5 Jan 2026) frames four tasks: motion assessment, error recognition, spatial localization, and temporal localization — [arXiv 2601.06138](https://arxiv.org/abs/2601.06138)
- KIMORE includes patients with back pain, Parkinson's and stroke, plus clinician questionnaire scores — [KIMORE page](https://vrai.dii.univpm.it/node/204704)
- An upper-limb stroke rehab exercise video dataset (Data in Brief 2026) is open access but has no mocap ground truth — [ScienceDirect S2352340926003719 (via search; direct fetch returned 403)](https://www.sciencedirect.com/science/article/pii/S2352340926003719)

### Inferences
- For hip/knee replacement evaluation, the realistic approach is healthy-subject RGB+mocap (REHAB24-6, UCO) combined with **synthetic protocol cards** (e.g., "post-THA: hip abduction ≤ 30°, no hip flexion > 90°"; "post-TKA week 2: knee flexion target ≥ 90°"). Gold verdicts then come from mocap-derived angles against the card thresholds. UCO's deliberately slow, "simulate recent surgery" movements make it the most realistic proxy.
- GaitMoText could supply realistic post-TKA ROM/gait parameter ranges for writing protocol cards, but not video for pose evaluation.

### Gaps
- I did not find the Toronto Rehab Stroke Pose dataset or an "EHE elderly home exercise" dataset this session, so their access status is unknown. My unverified recollection is that the Toronto Rehab stroke dataset has Kinect-based upper-body poses of stroke patients and is access-by-request.
- GaitMoText license, file size and whether any video is included are not verified (Nature redirected to login).
- No dataset with **goniometer** ground truth surfaced in my searches.
- Details of the upper-limb stroke video dataset (subjects, labels, license) are unverified due to a 403.

---

## Recommendation and concrete plan (synthesizes the above)

### Takeaway
Primary: **REHAB24-6**. Secondary: **REHAB26-ViewAngles** for correctness/error-type verdicts and camera-angle robustness, and **UCO Physical Rehabilitation / UCOPhyRehab++** for TKA-specific seated/supine knee and shoulder-flexion exercises (request UCO on hour 0; probe UCOPhyRehab++ `samples.zip` for RGB). KERAAL is an optional tertiary source if clinician-labelled real-patient error data is needed for the VLM feedback demo.

### Cited Findings
- REHAB24-6 is open, 5.7 GB, has mocap 26-joint 3D plus 2D projections for 2 RGB views, and correctness labels per rep, under CC BY-NC 4.0 — [Zenodo 13305826](https://zenodo.org/records/13305826)
- REHAB26-ViewAngles has balanced correct/incorrect labels with error types and 29 view angles, but only MediaPipe joints — [Zenodo 23018128](https://zenodo.org/doi/10.5281/zenodo.23018127)
- UCO's exercise set covers seated knee extension, supine leg lift, supine knee bend, and seated shoulder flexion, with 5 views and OptiTrack hip/knee/ankle or shoulder/elbow/wrist — [PMC10648737](https://pmc.ncbi.nlm.nih.gov/articles/PMC10648737/)

### Inferences (plan, ~20 h budget)
1. **Hour 0:** Download REHAB24-6 `videos.zip`, `3d_joints.zip`, `2d_joints.zip`, `Segmentation.csv` and `joints_names.txt` (~4 GB). Email the UCO authors / open the GitHub request in parallel. Download UCOPhyRehab++ `samples.zip` (327 MB) to check for RGB.
2. **Subset:** REHAB24-6 Ex6 squat (knee/hip flexion, sit-to-stand proxy), Ex4 leg abduction (THA hip abduction precaution), Ex5 lunge (knee flexion/valgus), and Ex1 arm abduction (shoulder). Use the **horizontal camera** as the webcam proxy, artificial-light videos first, then evening-light as a stress test. Subsample to e.g. 2 subjects per exercise × both directions × ~10 reps for quick iteration, then run all.
3. **Calibration:** Run MediaPipe BlazePose (same model variant as in-browser, offline in Python or Node) on the videos. Compute knee flexion, hip flexion, hip abduction and shoulder abduction angles from both MP and GT, and report per-joint MAE/bias and Bland–Altman per exercise and view direction. Also report 2D pixel error vs the provided 2D projections.
4. **Gold verdicts:** Write 3–5 synthetic protocol cards (e.g., post-THA: hip abduction ≤ X°, trunk lean ≤ Y°; post-TKA: knee flexion ≥ target). Derive per-rep gold verdicts from GT angles inside the REHAB24-6 segmentation windows. Compare ASHWIN verdicts (MP angles + VLM) against them, and also against REHAB24-6's binary correctness labels.
5. **Secondary eval:** Use REHAB26-ViewAngles squat and arm abduction (optionally only the 0° and 45° cameras, to cut the 8.4 GB) to test correctness/error-type agreement and degradation with camera angle. If UCO access arrives, add seated knee bend and supine knee bend (TKA heel-slide analogue), evaluating knee-angle error from hip/knee/ankle markers.
6. **Fallback:** If more mocap diversity is needed, use Fit3D (login, 18 GB train) for squats/lunges.

### Gaps
- REHAB24-6's CC BY-NC license may conflict with any commercial ASHWIN plans. Flag this to the team.
- Accuracy of MediaPipe on REHAB24-6 specifically was not found in this session; the ScienceDirect fine-tuning paper may report baselines but was not read.
