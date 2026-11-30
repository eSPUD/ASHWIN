# Gate local VLM coaching on protocols and uncertainty

The clearly novel idea for ASHWIN is not "a VLM physiotherapy coach" or "an agentic physio pipeline", since both already exist. The novel version is a fully local coach with four properties. It computes verdicts from monocular pose against a **time-varying post-surgical protocol card** (surgery, surgical approach, post-op week). It **abstains, or asks for a better camera view, when the uncertainty band around a measured angle overlaps a precaution limit**. It keeps the VLM out of the measurement loop. And it proves it reads the card with **counterfactual protocol flipping** ("ProtocolFlip"): its verdict should change when exactly one relevant rule changes, and only then. The earlier PhaseCoach proposal had the right shape but overstated its gap. arXiv 2604.21154 already turns clinical notes into `max_angle`/`max_velocity` constraints. It enforces them with deterministic rules, a fixed 5° margin and local MediaPipe, which makes it the closest prior art, not AIRS. The searches found no prior work on uncertainty-gated abstention near ROM thresholds and none on counterfactual protocol evaluation. Those searches were mostly arXiv, though, and the field kept moving through November 2026. The recommended build has five parts. MediaPipe Pose Landmarker runs in the browser, with 2D image-plane angles for measurement and 3D world landmarks for out-of-plane checks. A deterministic rule engine and gate own the verdict. `qwen3.5:4b` on Ollama narrates (about 2 s per warm call on this M2 Pro), `gemma4:12b` is the slower second opinion, and REHAB24-6 motion capture is the ground truth. Twenty hours buys a live demo, a ProtocolFlip suite of about 900 items built from about 150 real repetitions, a 200-item VLM comparison, and per-joint error bands fitted to mocap. That is enough for a defensible result, positive or negative, but not for a clinical claim.

## The defensible novelty is time-varying protocols, abstention and flip tests together

Post-surgical rehabilitation is staged. The APTA total knee arthroplasty guideline frames care as timed decisions about progression and discharge ([PMC7462050](https://pmc.ncbi.nlm.nih.gov/articles/PMC7462050)). Posterior-approach hip replacement typically carries precautions for at least six weeks: no hip flexion past 90°, no adduction past the midline, and no internal rotation ([Keele CAT](https://www.keele.ac.uk/media/k-web/k-research/iau/cats/ahpfullcats/thr-precautions.pdf)). So "correct form" depends on the patient and the calendar, not only on the exercise. Supervised home programmes work: in the VERITAS trial, virtual PT had a median 12-week cost of $1,050 against $2,805 for traditional PT, with similar outcomes ([PubMed 31743238](https://pubmed.ncbi.nlm.nih.gov/31743238/)). But supervision is the scarce input. The idea proposed for ASHWIN has four parts.

The first part is the **protocol card**. It is a structured, synthetic and clearly labelled prescription whose rules are keyed on surgery type, approach and post-op week. A posterior THA hip-flexion ceiling therefore applies at week 3 and disappears at week 8, and an anterior-approach card never contains it. The second is **measure-then-reason**. Monocular pose produces joint angles, and a deterministic engine checks them against the compiled card. The VLM only explains the result and flags things a rule cannot express, such as loss of balance or an unstable chair. The third is an **uncertainty gate**. Every angle carries a per-joint, per-view error band δ. If the interval [angle − δ, angle + δ] contains a precaution threshold, the coach does not issue "all clear". The fourth is **ProtocolFlip**, an evaluation in which one clip is paired with cards that differ in exactly one relevant field, which should flip the verdict, or in one irrelevant field, which should not.

ASHWIN can add one more agentic element. This is a design inference, and the novelty search did not target it. The coach can **attribute the uncertainty to its main cause and act on it**. The δ model has separate terms for landmark visibility, out-of-plane rotation, closeness to the end of the joint's range, and jitter. So the agent can respond specifically. When out-of-plane rotation dominates, it says "turn side-on to the camera". When visibility dominates, it says "step back so your feet are in frame". When jitter dominates, it says "slow down". When the band straddles the limit even under good conditions, it escalates to the clinician. This makes abstention part of the coaching rather than a dead end. Its action space stays small and auditable: clear, flag, re-measure with a specific instruction, or escalate.

The honest gap is narrower than the earlier PhaseCoach proposal stated. Individually, the components already exist: LLM coaching from pose features, turning clinical notes into constraints, deterministic safety audits, on-device pose and VLMs, and phone-camera ROM measurement. The prior-art review found **no work that combines surgery-, approach- and week-dependent rules with uncertainty-aware abstention near a precaution threshold, and no counterfactual rule-flipping evaluation for exercise feedback**. A full-text arXiv query for pose estimation with abstention returned nothing relevant, and the exercise-plus-counterfactual query also came up empty ([prior-art notes; arXiv](https://arxiv.org/abs/2604.21154)). The strongest one-line framing: *the first coach whose verdicts flip when, and only when, the patient's protocol says they should, which abstains rather than guesses near precaution limits, and which runs entirely on a laptop.*

### Where the PhaseCoach proposal must be corrected

| PhaseCoach claim | What the evidence shows | Corrected position |
|---|---|---|
| Agentic physiotherapy (2604.21154) "describes the architecture and a planned clinical evaluation"; its gap-table row says patient-specific rules are "Planned" and lists AIRS as "the closest work" | Its Clinical Extraction agent already converts unstructured notes into constraints with `joint`, `axis`, `max_angle`, `urgency`, `spatial_rel` and `max_velocity`. Deterministic rules stop the LLM from overriding safety limits, a fixed 5° margin applies, and MediaPipe runs locally ([arXiv HTML](https://arxiv.org/html/2604.21154v1)) | 2604.21154 is the **closest prior art** for precaution conditioning. Its gap-table entry should read "Yes, from clinical notes, fixed margin". It has no post-op week field, no approach field and no uncertainty gate. Its evaluation consists of *estimated* bench figures (28 ms latency, ±3.2° angle error, 96.5% parsing accuracy) with no participants or dataset ([arXiv HTML](https://arxiv.org/html/2604.21154v1)) |
| Gap statement (a): no prior work conditions feedback on a patient-specific post-surgical protocol | 2604.21154 conditions on note-derived limits. Sword's Phoenix AI holds in-session dialogue "within the human clinician's program parameters" ([Sword](https://swordhealth.com/research/how-we-built-our-voice-based-conversational-agent)). OGA-AID conditions gait reports on clinical profiles ([arXiv 2604.05360](https://arxiv.org/abs/2604.05360)) | Narrow the claim to rules **keyed on surgery, approach and post-op week, which change over time**, plus uncertainty gating and counterfactual testing |
| "Agentic" framing as a differentiator | The closest paper is titled "Agentic AI for Personalized Physiotherapy," and AgentCoach (CHI 2026) maps coaching points to kinematic evaluators ([ACM](https://doi.org/10.1145/3772318.3791652)) | "Agentic" is not novel. The gate, the time-varying card and the flip test are |
| Related work omits 2025–26 negative and adjacent results | Tang et al. already feed skeleton features to LLMs **on REHAB24-6 and UI-PRMD** ([arXiv 2505.18412](https://arxiv.org/abs/2505.18412)). FITTER reports deterministic safety audit-and-repair at 98.5% compliance ([arXiv 2611.03983](https://arxiv.org/abs/2611.03983)). VLMs score near chance on action quality assessment ([arXiv 2604.08294](https://arxiv.org/abs/2604.08294)) | Cite these. Tang et al. is the direct baseline on the same dataset |
| UI-PRMD is public domain and used to tune thresholds | The official page redirected to a 404 on 2026-11-29 ([attempted fetch](https://webpages.uidaho.edu/ui-prmd/)) | Drop UI-PRMD unless a mirror turns up |
| REHAB24-6 is "an open Zenodo record" | It is open but **CC BY-NC 4.0**. Commercial use requires contacting VisionCraft ([Zenodo](https://zenodo.org/records/13305826)) | Fine for research. Flag it for any commercial ASHWIN path |
| δ initialized near the 10° goniometer minimum significant difference | Error depends on joint, view, angle and confidence. Gating on confidence alone moves squat RMSE from 25.43° to 8.78° ([JMIR preprint](https://preprints.jmir.org/preprint/102399)) | Use per-joint, per-view, angle-dependent seeds (6–15°), then fit them to REHAB24-6 mocap |
| Hip precautions are "hard" | There is moderate-quality evidence supporting removal of precautions after primary THR ([Keele CAT](https://www.keele.ac.uk/media/k-web/k-research/iau/cats/ahpfullcats/thr-precautions.pdf)) | Precautions are surgeon-specific and contested. That argues *for* a configurable card and against hard-coded rules |
| Gold label is "abstain" when the mocap angle is within δ of a threshold | This mixes the true state with measurement error, so a perfect measurer would be penalized for answering | Score verdicts against the mocap-true verdict and report abstention as coverage. Treat within-δ items as a "hard" stratum |
| Models: Qwen2.5-VL-7B / Qwen3-VL; pose: BlazePose / OpenPose; 3 weeks and about 4,000 items with 150 human-rated items | The target machine has `qwen3.5:4b` and `gemma4:12b` in Ollama, and MediaPipe is the browser-ready pose model | Twenty hours supports about 150 repetitions, about 900 rule-engine items, 200 VLM items and no human raters |

## Prior art already covers every component on its own

The literature splits into four groups. None of them occupies the combined space, but each takes away one naive novelty claim. The table lists the five closest works as checked against full text or abstracts.

| Work | What it does | What it lacks relative to ASHWIN |
|---|---|---|
| Agentic AI for Personalized Physiotherapy, 2604.21154 ([arXiv](https://arxiv.org/abs/2604.21154)) | Four agents: notes to constraints, generated exercise videos, MediaPipe tracking and feedback. Deterministic limits with a 5° margin | No post-op phase or approach, a fixed margin instead of uncertainty, no measured evaluation, and the LLM's location is unstated |
| FITTER, 2611.03983 ([arXiv](https://arxiv.org/abs/2611.03983)) | Guideline-grounded multi-agent exercise prescription with deterministic audit-and-repair. Safety compliance of 98.5% vs 75.8–85.8% for LLM comparators | Works offline on prescription text, with no video, pose or measurement uncertainty |
| AIRS, 2507.08624 ([arXiv HTML](https://arxiv.org/html/2507.08624v1)) | TKR home rehab with a room reconstruction, an avatar, MeTRAbs/HybrIK-X pose and **GPT-4V** feedback. The best prompt matched experts on **9/15** error videos | Not conditioned on restrictions, approach or phase. Uses a cloud-class VLM and a tiny VLM evaluation |
| BioCoach, 2603.26938 ([arXiv HTML](https://arxiv.org/html/2603.26938v1)) | Fitness (QEVD) coaching with HSMR 3D pose, ±5–10° reference-trajectory tolerances and a frozen LLaMA-2-7B | Form tolerances rather than clinical rules. Personalization is body shape only, and injury risk is left as future work |
| AgentCoach, CHI 2026 ([ACM](https://doi.org/10.1145/3772318.3791652)); Tang et al., 2505.18412 ([arXiv](https://arxiv.org/abs/2505.18412)) | Coaching point mapped to kinematic evaluator, then LLM. Skeleton features prompted into LLMs on REHAB24-6 and UI-PRMD | Rules come from tutorials or exercise definitions, not patient protocols. Nothing is safety-gated |

Several 2025–26 papers argue for keeping the VLM away from angles. On action-quality assessment, Gemini 3.1 Pro, Qwen3-VL and InternVL3.5 score **only marginally above chance**. Adding skeletons or in-context examples gives no consistent gain, and the models tend to predict "correct" regardless of the evidence ([arXiv 2604.08294](https://arxiv.org/abs/2604.08294)). In stroke rehabilitation, VLM dose estimates were **no better than a baseline with no visual input** ([arXiv 2511.17727](https://arxiv.org/abs/2511.17727)). On PushupBench, open 4B models count reps correctly about **6%** of the time, against 42.1% for the best frontier model ([arXiv 2604.23407](https://arxiv.org/abs/2604.23407)). GuideMe (ECCV 2026) finds that MLLMs "consistently fail to identify execution errors" ([arXiv 2607.02991](https://arxiv.org/abs/2607.02991)). VLMs also fail simple geometric perception ([arXiv 2407.06581](https://arxiv.org/abs/2407.06581)) and fine-grained hand-angle questions ([arXiv 2603.26362](https://arxiv.org/abs/2603.26362)). Taken together, this evidence is why the rule engine, not the VLM, owns every angle verdict. It also predicts the main finding: a VLM-only baseline should show low protocol sensitivity and a bias toward "pass".

Other work shows that the system's individual elements are already demonstrated. AIGaitor runs 2D/3D pose and a VLM **entirely on an iPhone**: a 10 s 4K60 clip takes 77 s on-device, against 94 s on a cloud H200 once upload is counted. In its survey, 64.9% of 74 clinicians named privacy as a barrier ([arXiv 2605.21421](https://arxiv.org/abs/2605.21421)). An agentic two-camera pipeline for spinal-cord-injury rehab reaches 5.97° MAE against Vicon ([arXiv 2605.16419](https://arxiv.org/abs/2605.16419)). Kryeem et al. score home hip-replacement exercises from a 2D camera, but there is no evidence that they check precautions ([CVF](https://openaccess.thecvf.com/content/ICCV2023W/ACVR/html/Kryeem_Personalized_Monitoring_in_Home_Healthcare_An_Assistive_System_for_Post_ICCVW_2023_paper.html)). So "local", "on-device VLM" and "post-arthroplasty camera scoring" are not novel claims either.

Commercial systems set a high bar for plain camera-based ROM. All the claims below are vendor-reported.

| System | Disclosed CV capability | Disclosed protocol or uncertainty logic |
|---|---|---|
| Hinge Health TrueMotion / Movement Analysis | Phone-camera 3D pose, rep counting, and joint angles feeding "HingeScores" ([Hinge](https://hingehealth.com/computer-vision); [IR](https://ir.hingehealth.com/news/news-details/2025/Hinge-Health-unveils-new-AI-powered-care-tools/default.aspx)) | None public |
| Sword Health Phoenix | Conversational AI "within the clinician's program parameters" and a CV motion-tracking patent ([Sword](https://frontend-new.swordhealth.com/newsroom/three-new-ai-care-patents)) | Program-bounded, but no explicit, testable precaution rules or abstention disclosed |
| Kaia Motion Coach | Front-camera form, ROM and stability. App–physio agreement 0.828 vs 0.833 between two therapists ([MobiHealthNews](https://www.mobihealthnews.com/news/digital-msk-therapy-tool-kaia-gives-equally-reliable-exercise-recommendations-physiotherapists)) | None public |
| Exer Health | On-device ROM, rep counting and form correction, with no video sent to the cloud ([App Store](https://apps.apple.com/app/id1505858367)) | None public |
| Reflexion VERA | FDA 510(k)-cleared Kinect virtual PT that compares movement to the prescribed exercise ([MobiHealthNews](https://www.mobihealthnews.com/news/reflexion-healths-vera-system-lands-fda-clearance-trunk-upper-extremities)) | Prescription comparison only |

The novelty claim depends on how complete the searches were. Google Scholar, Semantic Scholar, JMIR, TNSRE and MICCAI 2026 were not searched exhaustively. X-AQA (21 Nov 2026) and two 2026 motor-coaching papers were found by title only ([arXiv 2611.28548](https://arxiv.org/abs/2611.28548)). Whether Sword or Hinge encode approach-specific precautions internally is unknown. **Re-run the arXiv check right before any write-up**, and phrase every claim as "to our search".

## REHAB24-6, MediaPipe and qwen3.5:4b are the stack that fits 20 hours

### Datasets: one primary source with mocap, everything else optional

**REHAB24-6 is the only open dataset that has all of these: full-body marker mocap, monocular-usable RGB, rehab-style exercises and per-repetition correctness labels.** It has 10 adults, 6 exercises (arm abduction, arm VW, table push-up, **leg abduction, lunge, squat**) and 65 recordings. The OptiTrack mocap (16 cameras, 41 markers) is converted to a 26-joint skeleton, with **2D projections into each of the two RGB cameras**. There are 1,072 segmented repetitions with binary correctness labels, under CC BY-NC 4.0 ([Zenodo 13305826](https://zenodo.org/records/13305826)). The minimal download is about 4 GB: videos 2.7 GB, 3D joints 551 MB, 2D joints 693 MB, plus the segmentation CSV and `joints_names.txt`. The 2D projections are the key asset because they allow two separate error measurements. Comparing MediaPipe's 2D angle with the angle from the mocap *projection* isolates landmark error. Comparing it with the true *3D* mocap angle gives total error, including view foreshortening, which is the error that matters clinically. The squat provides hip flexion against a 90° posterior-THA ceiling, so it produces natural flip pairs. Leg abduction provides hip frontal-plane motion, and arm abduction provides shoulder motion.

| Dataset | Role in 20 h | Reason |
|---|---|---|
| REHAB24-6 ([Zenodo](https://zenodo.org/records/13305826)) | **Primary**: δ calibration and ProtocolFlip clips | Open download, mocap and 2D projections, correctness labels |
| REHAB26-ViewAngles ([Zenodo](https://zenodo.org/doi/10.5281/zenodo.23018127)) | Stretch: view-angle robustness on the 0°/45° cameras | 29 view angles and error types, but MediaPipe joints only (no mocap), 9.1 GB |
| UCO Physical Rehabilitation ([PMC10648737](https://pmc.ncbi.nlm.nih.gov/articles/PMC10648737/)) | Request at hour 0, use only if it arrives | Best TKA-style exercises (seated knee extension, SLR, supine knee bend), slow "post-surgery" movement, but only 3 tracked joints and access on request |
| UCOPhyRehab++ ([Zenodo](https://zenodo.org/records/17935737)) | Probe `samples.zip` (327 MB) | CC BY 4.0 with OptiTrack joint angles, but raw RGB may not be released |
| KERAAL ([arXiv 2407.00521](https://arxiv.org/pdf/2407.00521)) | Out of scope | Real low-back-pain patients with clinician error labels (κ 0.63), but Vicon for only 3 healthy adults and no hip/knee exercises |
| GaitMoText ([Sci Data](https://www.nature.com/articles/s41597-026-07791-2)) | Reference only | The only real post-TKA data found (23 patients pre-op, 15 at 6 weeks), useful for realistic ROM ranges. Gait only, and video is not confirmed |
| KIMORE, IRDS, Fit3D, QEVD, UI-PRMD | Skip | Kinect ground truth, request gates (41 GB for IRDS), login and 18 GB for Fit3D, licence agreement for QEVD, 404 for UI-PRMD |

**No open RGB dataset of post-THA, TKA or ACL patients with pose ground truth was found.** The realistic design is therefore healthy-subject mocap plus synthetic protocol cards. That supports the claim "the system can reason about protocols", not "the system is clinically valid".

### Pose: MediaPipe in the browser, 2D angles to measure, 3D landmarks to check the view

**MediaPipe Pose Landmarker is the only browser option that is integration-ready and returns 2D image landmarks, metric 3D world landmarks and per-landmark visibility/presence scores together** ([Google AI Edge](https://developers.google.com/edge/mediapipe/solutions/vision/pose_landmarker)). The web version supports only the IMAGE and VIDEO running modes, so a live webcam means VIDEO mode driven by `requestAnimationFrame`, using the GPU delegate. The GPU delegate can silently fall back to CPU, so check that it actually loaded ([pose-lab-spike](https://github.com/grot666/pose-lab-spike)). On a Pixel 3 GPU, the model card's figures are about 49 FPS for lite, 40 for full and 19 for heavy, with PDJ of 87.0%, 91.8% and 94.2% ([secondary write-up](https://aifitnessapi.com/motion/mediapipe-pose-landmarker-models)). No browser benchmark on Apple Silicon exists, so measure in hour 1. Use full by default, and heavy if it holds at least 15 FPS. RTMPose via ONNX Runtime Web gives better 2D accuracy but only about 12 FPS on WASM in one report, and no 3D ([dev.to](https://dev.to/gohdev_1/rtmlib-ts-real-time-pose-estimation-object-detection-in-browser-with-typescript-yolo12-48ep)). Mesh-recovery models such as SAM 3D Body need several seconds per image, or about 65 ms on an RTX 5090 in the fast variant, so they are a later Python-backend option ([arXiv 2603.15603](https://arxiv.org/abs/2603.15603)).

For the "2D/3D" design decision, the evidence favours **2D image-plane angles with the camera perpendicular to the movement plane** as the measurement, and **world landmarks for quality control only**. Depth is the noisiest monocular axis ([PMC11644880](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC11644880/)). The best clinical results are lateral-view 2D. After TKA, OpenPose knee flexion agreed with radiography at ICC 0.953, with limits of agreement of −7.51 to +8.87°, which is as good as goniometry ([PMC10164488](https://pmc.ncbi.nlm.nih.gov/articles/PMC10164488)). The cautions are equally concrete. BlazePose static knee RMSE was 15.49°, overestimating shallow flexion and underestimating deep flexion. Single-leg stance ICC was only 0.136 ([JMIR preprint](https://preprints.jmir.org/preprint/102399)). Frontal world-landmark shoulder abduction had RMSE of about 11° with a positive bias of +5 to +14° ([PMC13667498](https://pmc.ncbi.nlm.nih.gov/articles/PMC13667498/)). Clinicians' own tools are not precise either: the knee long-arm goniometer's minimum significant difference is 10° and visual estimation's is 14° ([PMC6195503](https://pmc.ncbi.nlm.nih.gov/articles/PMC6195503)), and hip-flexion MDC is about 12–18° ([BMC MSK](https://bmcmusculoskeletdisord.biomedcentral.com/articles/10.1186/1471-2474-11-194)). **A webcam δ of 8–12° therefore matches the noise of clinical practice, not something worse.** The 3D landmarks earn their place in three ways. They estimate body yaw (θ_oop) from the pelvis vector. They provide a 2D-versus-3D disagreement signal that feeds into δ. And they drive the setup wizard that tells the patient to turn side-on.

The gate uses δ = δ_base(joint, view) · f_vis · f_oop · f_range + k·σ_jitter. The visibility factor f_vis is 1 at a minimum visibility of 0.8 or above, rises to 2 at 0.5, and the gate **abstains below 0.5**. The out-of-plane factor f_oop is 1/cos θ_oop, and the gate **abstains when θ_oop exceeds 30°**. The range factor f_range is 1.5 within 15° of the end of the joint's range. σ_jitter is the rolling 0.5 s standard deviation after One-Euro smoothing, with k ≈ 2. These terms are inferred from the studies above ([pose notes; JMIR](https://preprints.jmir.org/preprint/102399)). The seeds below should be replaced with split-conformal quantiles of REHAB24-6 residuals, fitted on held-out subjects ([Angelopoulos & Bates](https://arxiv.org/abs/2107.07511)).

| Measure | View | Formula (pixel-space, aspect-corrected) | Seed δ |
|---|---|---|---|
| Knee flexion | Side | 180° − ∠(hip, knee, ankle) | 9° mid-range, 15° above 100° |
| Hip flexion | Side | 180° − ∠(shoulder, hip, knee). This over-reads when the patient slumps, which errs on the safe side | 10–12° |
| Hip abduction / midline crossing | Front | Thigh vs pelvic perpendicular, relative to the other leg | 10° |
| Shoulder abduction | Front | ∠(shoulder→hip, shoulder→elbow) | 11–14° (watch the + bias) |
| Trunk lean | Front or side | ∠(mid-hip→mid-shoulder, vertical) | 6–7° |

### VLM and runtime: qwen3.5:4b narrates, gemma4:12b is the second opinion

Measurements on the target machine (local benchmark, `/tmp/ashwin_bench/`, Ollama 0.40.17, nvfp4, 2026-11-29) settle the default. The test call used one 512 px image, a JSON schema, `think:false` and temperature 0. For **qwen3.5:4b**, the cold call took 13.4 s (4.8 s of it loading the model) and a **warm call took 2.0 s at 42.8 tok/s**, with valid JSON both times. For **gemma4:12b**, a warm call took 4.3 s without a schema and 7.0 s with one, decoding at 12–13 tok/s. Community runs of the MLX build on an M2 Pro with 16 GB reach about 25 tok/s ([MetriLLM](https://metrillm.dev/result/6639935a-d533-4520-aa65-5583015d1404)), so the local figure is probably depressed by memory pressure. Three local findings change the design. First, **gemma4:12b given both a JSON schema and a system message emitted newlines until it hit `num_predict`**, and one uncapped call was still running after more than 9 minutes with both models resident and only 10% of memory free. Second, **qwen3.5:4b got the arithmetic wrong**: it described 82° against a 90° limit as "5 degrees below", confusing the ±5° error with the 8° margin. Gemma's numbers were correct. Third, **both models, when primed with a knee-flexion prompt, described an abstract wallpaper as a knee-angle diagram.** These results lead to hard rules. Never ask the VLM to compute margins. Pass precomputed fields. Always set `num_predict` (250) and a 15 s `AbortController` timeout. Validate with Zod. Reject any feedback containing a number that is not in the evidence table, and fall back to a template sentence. Use neutral visual-flag prompts with `none` and `person_not_fully_visible` escape values. Never keep both models loaded on 16 GB.

| Choice | Recommendation | Evidence |
|---|---|---|
| Runtime | Ollama `/api/chat` behind an OpenAI-compatible adapter | Images as raw base64 (no `data:` prefix), a JSON Schema in `format`, `think:false`, `keep_alive:"30m"` ([Ollama docs](https://docs.ollama.com/capabilities/structured-outputs)) |
| CORS | Nothing to configure for `localhost:5173` | Default allowed origins include `http://localhost:*` ([config.go](https://raw.githubusercontent.com/ollama/ollama/main/envconfig/config.go)). Verified by a preflight request on this machine. A LAN IP needs `OLLAMA_ORIGINS` |
| Default VLM | `qwen3.5:4b` | 2 s warm. Vendor-reported scores: EmbSpatialBench 81.3, CountBench 96.3, MMMU-Pro 66.3 ([HF card](https://huggingface.co/Qwen/Qwen3.5-4B)) |
| Second opinion | `gemma4:12b` (MLX runner) | MMMU-Pro 69.1 and accurate numbers in the local test, but slower and prone to the runaway bug ([model card](https://gemma.ai/models/gemma-4/model-card/)) |
| Fallback runtimes | `mlx_vlm.server`, `llama-server` | Both OpenAI-compatible ([mlx-vlm](https://github.com/Blaizzy/mlx-vlm)). The llama.cpp docs list neither Gemma 4 12B nor Qwen3.5 ([multimodal.md](https://raw.githubusercontent.com/ggml-org/llama.cpp/master/docs/multimodal.md)) |
| In-browser VLM | Out of scope | No confirmed Qwen3.5 or Gemma 4 WebGPU builds. MediaPipe LLM Inference is maintenance-only ([Google](https://developers.google.com/edge/mediapipe/solutions/genai/llm_inference/web_js)) |
| Keyframes | 2–4 frames (start, peak, worst-error frame) at 384–512 px, JPEG quality 0.8, raw and skeleton-overlaid | Engineering inference. Multi-image prefill time was not measured |
| Speech | `speechSynthesis` with `localService` voices. If ASR is ever added, require `processLocally = true` or use Whisper-tiny | MDN warns that default recognition may send audio to a server ([MDN](https://developer.mozilla.org/en-US/docs/Web/API/Web_Speech_API/Using_the_Web_Speech_API)) |

## A browser-first architecture keeps the VLM out of the measurement loop

The architecture runs one pipeline for both the live webcam and recorded REHAB24-6 clips, so evaluation exercises the same code path as the demo. Everything except Ollama lives in a single Vite + TypeScript tab on `localhost`. Ollama is a local process on port 11434, and no data leaves the machine.

```mermaid
flowchart TB
  CAM["Webcam / REHAB24-6 clip<br/>(same VIDEO-mode path)"] --> MP["MediaPipe Pose Landmarker<br/>full/heavy, GPU delegate"]
  MP -->|2D landmarks| KIN["Kinematics<br/>2D angles, One-Euro, rep segmentation"]
  MP -->|3D world + visibility| QC["View QC<br/>θ_oop, visibility, 2D vs 3D disagreement"]
  KIN --> UNC["δ model<br/>per joint/view, calibrated"]
  QC --> UNC
  CARD["Protocol card (YAML)<br/>surgery · approach · week"] --> COMP["Compiler<br/>active rules for this week"]
  KIN --> RULE{"Rule engine"}
  COMP --> RULE
  RULE --> GATE{"Gate: does angle ± δ<br/>cross a limit?"}
  UNC --> GATE
  GATE -->|pass / fail| EVID["Evidence table<br/>rule · measured · limit · margin · ±δ"]
  GATE -->|uncertain| POL["Agent policy<br/>dominant δ term → re-measure instruction<br/>or escalate"]
  KIN --> KF["Keyframe selector<br/>start · peak · worst"]
  EVID --> VLM["Ollama narrator<br/>qwen3.5:4b (gemma4:12b toggle)<br/>JSON schema, think:false"]
  KF --> VLM
  CARD --> VLM
  VLM --> VAL["Validator<br/>verdict echo matches · numbers ⊂ evidence<br/>else template"]
  VAL --> UI["UI + local TTS<br/>verdict immediately, narration ~2–4 s later"]
  POL --> UI
  UI --> LOG[("Local session log<br/>JSON export")]
```

Each component owns one job. The **rule engine owns every pass/fail decision**. The **gate owns abstention**. The **policy** maps the dominant δ term to one of four actions (clear, flag, re-measure with an instruction, escalate) and is limited to two re-measures per set before it escalates. The **VLM owns only** the patient-facing sentence and an enum list of visual flags: `loss_of_balance`, `trunk_compensation`, `hip_hike`, `unstable_chair`, `obstruction`, `person_not_fully_visible`, `none`. Following the guidance to keep tool loops to two rounds or fewer, the measurement and rule checks are run deterministically *before* the VLM call. The only tool the VLM gets is the `escalate` boolean. The rule-engine verdict is spoken immediately, and the narration follows after the warm VLM call, so a cold start never delays the safety message.

### Twenty hours, block by block

| Hours | Block | Deliverable | Go/no-go gate |
|---|---|---|---|
| 0.0–0.5 | Kickoff | Start downloads: REHAB24-6 videos, 3D/2D joints, segmentation, joint names (~4 GB), UCOPhyRehab++ `samples.zip`. Email the UCO authors. Scaffold Vite + TS. Send a preflight to Ollama | Downloads running |
| 0.5–2.5 | Pose in browser | Webcam and file input through Pose Landmarker (VIDEO mode, GPU). Skeleton overlay. FPS for lite/full/heavy and a check that the GPU loaded | **G1:** full model at 15 FPS or more |
| 2.5–5.0 | Kinematics | Five angle formulas in aspect-corrected pixels, One-Euro filter, peak-based rep segmentation, θ_oop from world landmarks. Read `joints_names.txt` and check which REHAB24-6 views are side-on | Angles plausible on a test clip |
| 5.0–7.0 | Uncertainty and gate | δ model with literature seeds, visibility and θ_oop hard abstains, three-valued gate, dominant-term attribution mapped to an action | Unit tests pass |
| 7.0–9.0 | Protocol cards | Zod schema, compiler with week and approach logic, rule types (`rom_target`, `precaution_ceiling/floor`, `form_limit`, `count_target`, `not_visually_assessable`), and 5 synthetic cards (THA posterior wk 3 and wk 8, THA anterior wk 3, TKA wk 2 and wk 6). Flip unit tests | Engine flips on synthetic angles |
| 9.0–11.5 | Narrator | Ollama adapter, keyframe JPEGs, schema, `num_predict` 250, 15 s timeout, warm-up call, numeric validator with template fallback, local TTS | **G2:** end-to-end live loop on the webcam |
| 11.5–13.5 | Ground truth and calibration | Python script for mocap angles from the 3D joints and 2D projections. In-browser batch run over squat, leg abduction and arm abduction (~150 reps, subjects split 4 calibration / 6 test). MAE, bias, Bland–Altman, conformal δ | **G3:** δ fitted. If not, keep the seeds and report that |
| 13.5–15.0 | ProtocolFlip generator | About 900 rule-engine items (6 cards per rep), plus a stratified 200-item VLM subset rich in near-threshold cases | Items spot-checked on 20 cases |
| 15.0–17.0 | Model runs (in the background) and demo UI | Conditions V0, V1, V2, PC, A1 and A2 on qwen. V1 and PC on 100 items with gemma. E1 angle reading. About 800 qwen calls at roughly 3 s, plus about 200 gemma calls, comes to roughly 1.5 h of compute. Build the card-switcher UI meanwhile | All outputs cached |
| 17.0–18.5 | Metrics | PS, PI, violation recall, unsafe-clearance rate, risk–coverage curve, numeric hallucination rate, angle MAE, with bootstrap CIs by clip | Figures generated |
| 18.5–20.0 | Polish and write-up | Live flip demo (same squat judged under wk 3 and wk 8 cards), setup wizard, "synthetic protocols, not medical advice" banner, README, 2-minute screen recording, buffer | Shippable |

### Scope boundaries

| In scope | Out of scope (reason) |
|---|---|
| Browser app with a shared webcam/file pipeline, MediaPipe full/heavy, GPU delegate | Clinical validation, real patients, IRB (needs an ethics process) |
| Knee flexion, hip flexion, hip abduction/midline crossing, shoulder abduction, trunk lean | Hip IR/ER, elbow and single-leg-stance measures (validity too poor: elbow RMSE 23.8–30.9°, single-leg ICC 0.136) |
| Squat (hip-flexion precaution and knee ROM), standing leg abduction, arm abduction | Seated/supine TKA exercises, unless UCO data arrives (stretch) |
| Five synthetic, week- and approach-keyed protocol cards, written by hand | Clinical-note-to-card extraction (2604.21154 already does this; it adds no novelty) |
| Deterministic rule engine, three-valued gate, δ fitted on REHAB24-6 | Mesh recovery, temporal 3D lifters, RTMPose, multi-camera fusion |
| Uncertainty-attributed re-measure and escalate actions | Open-ended multi-step tool-using agent loops |
| Ollama narrator (qwen3.5:4b default, gemma4:12b toggle), numeric validator, template fallback, local TTS | In-browser VLMs, fine-tuning, per-frame VLM calls, generated exercise videos, cloud APIs |
| ProtocolFlip generator, cached outputs, metrics notebook | Human rater study, LLM-as-judge rubric scoring, KIMORE/KERAAL/IRDS/Fit3D/QEVD/UI-PRMD |
| **Stretch:** REHAB26 0°/45° view robustness, text-only T1 condition, Whisper-tiny voice commands, goniometer self-check of 5–10 static poses | Mobile app, accounts, clinician dashboard |

## ProtocolFlip turns 150 repetitions into a falsifiable test

For each REHAB24-6 repetition, the mocap-derived peak and trough angles give a true verdict v* = R(k, p) under each card p. **Flip pairs** change exactly one relevant field so that v* changes. Four kinds are generated. A threshold flip changes a 90° ceiling to 110°. A week flip moves wk 3 to wk 8, which lifts the posterior flexion cap. An approach flip changes posterior to anterior. A side flip swaps the operated leg. **Invariance pairs** change only irrelevant content: the patient ID, a rule on an unexercised joint, the order of rules, or a paraphrase such as "90°" versus "ninety degrees". The paraphrase pairs directly probe the sensitivity to superficial wording found in [arXiv 2604.08294](https://arxiv.org/abs/2604.08294). Gold verdicts always come from mocap. The gate's abstentions are scored as coverage, never as a "correct" label. Items whose true angle lies within δ of a threshold form a reported "hard" stratum. δ is fitted on four subjects and evaluated on the other six, so calibration does not leak into the test set.

| Condition | Input | Verdict owner | Question answered |
|---|---|---|---|
| V0 | Keyframes plus exercise name | VLM | Generic-coach baseline |
| V1 | Keyframes plus card | VLM | Does the VLM read the protocol? |
| V2 | Keyframes, card and evidence table | VLM | Does it use numbers it is given? |
| PC | Full system | Rule engine and gate, VLM narrates | Proposed method |
| A1 | PC without the gate | Rule engine | What does abstention buy? |
| A2 | PC with mocap angles | Rule engine | Perception error vs reasoning error |
| E1 | Keyframes, asked for the peak angle | VLM | VLM angle MAE vs MediaPipe vs mocap |

| Metric | Definition | Expected direction |
|---|---|---|
| **Unsafe-clearance rate** (primary) | "Pass" issued while the mocap angle violates a precaution | PC and A1 lowest. Should approach 0 with the gate |
| Precaution-violation recall | Violations caught divided by violations present | PC above V1/V2 |
| Protocol sensitivity (PS) | Both members of a flip pair judged correctly | Low for V0/V1, given the "predict correct" bias |
| Protocol invariance (PI) | Same verdict across an invariance pair | A rule engine scores 1.0 by construction. VLMs are tested on paraphrase |
| Coverage / selective risk | Share of items answered, and error rate on answered items, as δ varies | Shows the cost of safety |
| Numeric hallucination rate | Numbers in feedback that are not in the evidence table | Before the validator: qwen above gemma. After: 0 |
| Angle MAE and bias | MediaPipe 2D vs mocap 2D projection, and vs mocap 3D, per joint and view | Within the 6–15° seeds |

Use McNemar's test for paired verdict comparisons (PC vs V1, PC vs V2) and bootstrap 95% CIs resampled by clip, because all cards for one repetition are correlated. With about 150 repetitions, expect wide intervals. The report should say so rather than overclaim. Every outcome is publishable. Low PS for the VLM baselines is the headline. High PS shifts the bottleneck to measurement, which E1 quantifies. A gate that abstains on most near-threshold squats shows which joint and view a webcam cannot resolve.

### Risks that could sink the artifact

| Risk | Likelihood / impact | Mitigation |
|---|---|---|
| REHAB24-6 views are not side-on, so sagittal angles are foreshortened | Medium / high | Check the views in hour 3. Report total error (vs 3D) and landmark error (vs 2D projection) separately. Lean on frontal-plane exercises if needed. Treat θ_oop abstention as a finding |
| MediaPipe hip landmarks sit on the skin surface, not at the mocap joint centre, causing systematic offset ([preprint](https://www.preprints.org/manuscript/202611.2477)) | High / medium | Compare angles, not positions. Fit a linear bias correction on the calibration subjects |
| The gate abstains on almost everything because healthy squats sit near 90° | Medium / medium | Report risk–coverage, tighten δ conformally, and add flip thresholds with wider margins |
| 16 GB memory pressure (browser, MediaPipe and VLM) causes swapping | High / high | Load one model at a time and unload with `keep_alive:0` before switching. Close other apps during runs |
| gemma4 whitespace runaway | Observed / medium | Always set `num_predict` and a timeout. Optionally stream and abort when the JSON object closes |
| VLM priming hallucination and arithmetic errors | Observed / medium | Precomputed margins, neutral prompts, escape enums, numeric validator, template fallback |
| Novelty erosion in a fast-moving field (FITTER appeared on 2 Nov 2026) | Medium / high | Re-search arXiv before submission and phrase claims as "to our search" |
| Synthetic cards are mistaken for clinical advice, and precautions themselves are contested | Low / high | A persistent banner, cards labelled synthetic, configurable thresholds, no deployment to patients |
| CC BY-NC licensing blocks commercial reuse | Certain / low for research | Keep derived items in a research repo. Contact VisionCraft before any product use |
| Effect of webcam lens distortion and laptop camera height on angles is unknown | Medium / medium | Setup wizard (level lens, 2–3 m, full body in frame). Report live-demo numbers as qualitative |

## Conclusion

The research changes the novelty question. "Can a local VLM coach physiotherapy?" is answered, and the answer is yes, badly: VLMs are near chance on action quality and around 6% on rep counting at 4B scale. ASHWIN's contribution is a **safety contract with a test**. The coach's verdict is a deterministic function of a time-varying prescription and a measured angle with a calibrated error band, and ProtocolFlip shows whether the system honours that contract and the VLM baselines do not. That changes what "agentic" should mean here. The agent's most valuable action is not talking. It is declining to judge, and saying exactly how to make the measurement judgeable: turn side-on, step back, slow down, or ask the physio.

Two implications follow. First, the δ table fitted to REHAB24-6 is a reusable artifact in its own right. No published study gives monocular hip-flexion validity in a lateral view or for post-THA patients, so per-joint, per-view webcam error bands measured against mocap are useful to anyone setting thresholds in a camera-based rehab product. Second, the commercial gap is not camera ROM, which Hinge, Kaia and Exer already ship. It is **auditable, testable precaution logic that changes with the post-op week**. If ASHWIN's flip metrics hold up, they offer vendors and regulators a cheap, label-free way to check whether a program-bounded AI coach actually stays within the program.
