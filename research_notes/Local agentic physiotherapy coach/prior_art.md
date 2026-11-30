# Prior art: VLM/LLM-based and agentic physiotherapy coaching with monocular pose (as of late Nov 2026)

Method note: arXiv metadata was checked with the arXiv export API (`export.arxiv.org/api/query?id_list=...`). The full HTML text was read for BioCoach, AIRS and the Agentic Physiotherapy paper. Everything else comes from abstracts or search snippets, as marked. Commercial claims come from company or press material and are not independently checked.

## Q1. Do the cited works exist, and does the proposal describe them correctly?

### Takeaway
All 13 cited works exist, and their arXiv IDs match the claimed titles. Three of them need careful wording. **BioCoach** is a fitness coach (QEVD), not a rehab coach; its "constraints" are form tolerances, not clinical restrictions. **AIRS** is a TKR home-rehab framework whose VLM step is GPT-4V and was evaluated on only 15 error videos. The **Agentic AI for Personalized Physiotherapy** paper already turns clinical notes into kinematic constraints (`max_angle`), so it is the closest prior art for precaution-conditioning. It has no post-op phase, no uncertainty gate, and no real evaluation.

### Cited Findings
**Verified bibliographic data (arXiv API)**
- 2407.08101: "What to Say and When to Say it: Live Fitness Coaching as a Testbed for Situated Interaction" (Panchal, Bhattacharyya, Berger, Mercier, et al.; Qualcomm), NeurIPS 2024 Datasets & Benchmarks. This is QEVD / Stream-VLM. — [arXiv](https://arxiv.org/abs/2407.08101)
- 2603.26938: "From 3D Pose to Prose: Biomechanics-Grounded Vision–Language Coaching" (Ji, Shen, Zhu, Kong, Liu), submitted 27 Mar 2026. This is BioCoach. — [arXiv](https://arxiv.org/abs/2603.26938)
- 2508.07501: "FormCoach: Lift Smarter, Not Harder" (Zuo, Athanasiou, Delmas, Huang, Fu, Liu), v1 10 Aug 2025, v3 13 Oct 2025. — [arXiv](https://arxiv.org/abs/2508.07501)
- 2408.00672: "ExpertAF: Expert Actionable Feedback from Video" (Ashutosh, Nagarajan, Pavlakos, Kitani), CVPR 2025. — [arXiv](https://arxiv.org/abs/2408.00672)
- 2309.08480: "PoseFix: Correcting 3D Human Poses with Natural Language" (Delmas, Weinzaepfel, Moreno-Noguer, Rogez), ICCV 2023. — [arXiv](https://arxiv.org/abs/2309.08480)
- 2202.14019: "Domain Knowledge-Informed Self-Supervised Representations for Workout Form Assessment" (Parmar, Gharat, Rhodin), ECCV 2022. — [arXiv](https://arxiv.org/abs/2202.14019)
- 2507.08624: "Adaptive Framework for Ambient Intelligence in Rehabilitation Assistance" (Baranyi, Csibi, Fenech, Fóthi, Gaál, Skaf, Lőrincz), 11 Jul 2025, cs.HC. This is AIRS. — [arXiv](https://arxiv.org/abs/2507.08624)
- 2604.21154: "Agentic AI for Personalized Physiotherapy: A Multi-Agent Framework for Generative Video Training and Real-Time Pose Correction" (Dharmaratnakar, Ranganathan, Sinha, Das), 22 Apr 2026, cs.AI. — [arXiv](https://arxiv.org/abs/2604.21154)
- 2407.06581: "Vision language models are blind: Failing to translate detailed visual features into words" (Rahmanzadehgervi, Bolton, Taesiri, Nguyen). — [arXiv](https://arxiv.org/abs/2407.06581)
- 2603.26362: "HandVQA: Diagnosing and Improving Fine-Grained Spatial Reasoning about Hands in VLMs" (Sayem et al.), 27 Mar 2026. It has more than 1.6M MCQs on hand joint angles and distances, built from FreiHAND, InterHand2.6M and FPHA. It tests LLaVA, DeepSeek and Qwen-VL and finds hallucinated finger parts and faulty geometric reasoning. — [arXiv](https://arxiv.org/abs/2603.26362)
- 2003.08767: "A Review of Computational Approaches for Evaluation of Rehabilitation Exercises" (Liao, Vakanski, Xian, Paul), Computers in Biology and Medicine 119, 2020. — [arXiv](https://arxiv.org/abs/2003.08767)
- PoseScript and AIFit (CVPR 2021) were not re-checked here. Both are well-known published works (see Gaps).

**BioCoach (2603.26938), from the full text**
- It is a fitness-coaching VLM with three parts: a DoF selector, a biomechanical context module (individualized morphometrics plus cycle and constraint analysis), and cross-attention feedback generation. Backbones are frozen and only light modules are trained. — [arXiv abstract](https://arxiv.org/abs/2603.26938)
- 3D pose comes from HSMR (SKEL skeleton, 46-D Euler angles). The visual encoder is a frozen Stream-VLM-style 3D CNN, and the LLM is a frozen LLaMA-2-7B. — [arXiv HTML](https://arxiv.org/html/2603.26938v1)
- "Constraint analysis" works as follows. Static joints are checked for variance under 5°. Dynamic joints are checked at key frames against a curated reference trajectory, with tolerances of about ±5–10°. Violations are written into the prompt as text. "Morphometrics" means SMPL shape converted into mass, height and girths. **No clinical, injury or rehab restrictions are used.** Injury-risk estimation is listed as future work. — [arXiv HTML](https://arxiv.org/html/2603.26938v1)
- Data: QEVD-fit-coach, plus a new QEVD-bio-fit-coach augmentation. Metrics: METEOR, ROUGE-L, BERTScore, LLM-Acc (LLaMA-3-70B judge, 1–5), a new LLM-Bio-Acc, and T-F-Score (temporal F1). Baselines include InstructBLIP, Video-LLaVA, Video-ChatGPT, Video-LLaMA, LLaMA-VID, LLaVA-NeXT, Socratic-LLaMA-2 and Stream-VLM. No on-device or latency details. The paper never states that input is monocular, though it processes a single RGB video. — [arXiv HTML](https://arxiv.org/html/2603.26938v1)

**AIRS (2507.08624), from the full text**
- AIRS is a home-rehab framework for **total knee replacement**. It combines smartphone real-time 3D reconstruction of the room, a body-matched avatar (used to plan camera placement and patient positioning), 3D comparison against clinician-recorded reference exercises, and VLM-generated text feedback. The avatar is pitched as addressing privacy and the EU AI Act. — [arXiv abstract](https://arxiv.org/abs/2507.08624)
- Pose comes from MeTRAbs (SMPL joints), plus HybrIK-X refined by SKEL. The main VLM is GPT-4 Vision, compared against Phi-3-vision, InternLM-XComposer-2.5-OL and LLaVA-1.6-Mistral-7B. GPT-4V also acts as the semantic-match judge, and LLaMA-3-8B embeddings are used for cosine similarity. The paper does not say whether models ran locally or in the cloud. — [arXiv HTML](https://arxiv.org/html/2507.08624v1)
- Evaluation: DTW-based error-frame selection was correct in about 89% (234/263) of videos. VLM feedback was tested on **only 15 error videos**, and the best prompt matched expert ground truth 9/15 (60%). **Feedback is not conditioned on patient-specific restrictions, surgical approach or post-op phase.** Prompts contain an exercise description, an error list and body regions. — [arXiv HTML](https://arxiv.org/html/2507.08624v1)

**Agentic AI for Personalized Physiotherapy (2604.21154), from the full text**
- Four agents: Clinical Extraction (unstructured notes to kinematic constraints), Video Synthesis (a generative model makes patient-specific exercise videos), Vision Processing (real-time pose with MediaPipe) and Diagnostic Feedback. — [arXiv abstract](https://arxiv.org/abs/2604.21154)
- The constraint schema (Table I) has `joint`, `axis`, `max_angle` (example: 90° shoulder abduction), `urgency`, `spatial_rel` and `max_velocity`. Deterministic rules stop LLM output from overriding physiological safety limits, and a **fixed 5° error margin** applies. It has **no post-op phase or week field** and no surgical-approach field, and it does no uncertainty-based abstention. — [arXiv HTML](https://arxiv.org/html/2604.21154v1)
- Vision runs "locally to preserve patient privacy". The paper does not say where the LLM or video-generation model runs, and it names neither. — [arXiv HTML](https://arxiv.org/html/2604.21154v1)
- Evaluation is "preliminary bench-testing" with estimated figures: 28 ms pose latency, ±3.2° joint-angle error, 96.5% clinical-text parsing accuracy and 45 s video generation. No participants, dataset or method are given. A clinical trial against IMUs is future work. — [arXiv HTML](https://arxiv.org/html/2604.21154v1)

**Others**
- FormCoach: 1,700 expert-annotated user/reference video pairs across 22 strength and mobility exercises, rubric-based automated VLM evaluation, a web interface demo, and "substantial gaps compared to human-level coaching". — [arXiv](https://arxiv.org/abs/2508.07501)

### Inferences
- If the proposal says no prior work conditions feedback on patient-specific clinical constraints, that is **inaccurate**. 2604.21154 extracts `max_angle` limits from clinical notes and enforces them with deterministic rules. The defensible claim is narrower: no prior work conditions on *surgery type + surgical approach + post-op week*, with protocol rules that change over time, and none gates verdicts on measurement uncertainty near a threshold.
- BioCoach should be described as "biomechanics-grounded fitness feedback with reference-trajectory tolerances", not as clinical or rehab coaching.
- AIRS should be described as "TKR home-rehab with avatar, 3D reference comparison and cloud-class VLM (GPT-4V) text feedback, small-n VLM evaluation". It is not protocol-conditioned.

### Gaps
- PoseScript (Delmas et al., ECCV 2022) and AIFit (Fieraru et al., CVPR 2021) were not re-fetched in this session. Both are widely cited, but their IDs and venues were not re-verified here.
- I do not know the exact wording the proposal uses for each paper, so I checked against the claims named in the brief.
- FormCoach's VLM list and metric names were not read from its full text.

## Q2. What prior art did the proposal miss (2025–2026)?

### Takeaway
There is substantial adjacent 2025–2026 work the proposal does not cite. It includes rehab-specific LLM feedback from skeleton features, multi-agent rehab and clinical gait systems, negative VLM results on fine-grained movement (stroke, AQA), streaming coaching benchmarks, and on-device monocular pipelines. None of it combines post-op-phase and precaution conditioning with uncertainty-gated abstention and counterfactual protocol tests.

### Cited Findings
**LLM/VLM feedback for rehab exercises**
- Tang, Abedi, Colella, Khan, "Rehabilitation Exercise Quality Assessment and Feedback Generation Using LLMs with Prompt Engineering", arXiv 2505.18412 (May 2025). Exercise-specific features from skeletal joints are fed to pre-trained LLMs with zero-shot, few-shot, CoT and role-play prompting. Evaluated on UI-PRMD and REHAB24-6. This is the closest "pose features to LLM text" rehab work. — [arXiv](https://arxiv.org/abs/2505.18412)
- Li, Kamalakannan, Parnandi, Schambra, Fernandez-Granda, "The Potential and Limitations of VLMs for Human Motion Understanding: A Case Study in Data-Driven Stroke Rehabilitation", arXiv 2511.17727 (Nov 2025). 29 controls and 51 stroke survivors. VLM dose estimates were no better than a baseline without visual information, and impairment could not be reliably predicted. — [arXiv](https://arxiv.org/abs/2511.17727)
- Monte e Freitas et al., "Can Vision Language Models Judge Action Quality? An Empirical Evaluation", arXiv 2604.08294 (Apr 2026). Gemini 3.1 Pro, Qwen3-VL and InternVL3.5 score only marginally above chance on AQA, and adding skeleton input, grounding or ICL gives no consistent gain. Two biases: predicting "correct" regardless of the evidence, and sensitivity to superficial wording. — [arXiv](https://arxiv.org/abs/2604.08294)
- Marusic, Nguyen, Tapus, "Skeleton-Based Transformer for Classification of Errors and Better Feedback in Low Back Pain Physical Rehabilitation Exercises", arXiv 2504.13866 (2025). Error classification on KERAAL plus joint-importance scores. Not an LLM system. — [arXiv](https://arxiv.org/abs/2504.13866)
- "Breast-Rehab: A Postoperative Breast Cancer Rehabilitation Training Assessment System Based on Human Action Recognition", arXiv 2512.11245 (Dec 2025). Post-operative rehab assessment, known from title only. — [arXiv](https://arxiv.org/abs/2512.11245)

**Agentic and multi-agent systems in rehab**
- Li et al., "FITTER: A Guideline-Grounded Multi-Agent Framework for Personalized Exercise Prescription from Clinical and Wearable Data", arXiv 2611.03983 (Nov 2026). Generates FITT-VP prescriptions with a **deterministic safety audit-and-repair** step for rule-checkable violations. Safety-constraint compliance was 98.5% vs 75.8–85.8% for LLM comparators (400 All of Us participants: 300 cancer, 100 stroke). Clinicians reviewed 80 prescriptions. This is prescription only, with no video or pose. — [arXiv](https://arxiv.org/abs/2611.03983)
- Nguyen et al., "OGA-AID: Clinician-in-the-loop AI Report Drafting Assistant for Multimodal Observational Gait Analysis in Post-Stroke Rehabilitation", arXiv 2604.05360, CVPR 2026 CV4Clinic workshop. Three LLM agents combine gait video, kinematic trajectories and **clinical profiles** into structured reports, evaluated with expert physiotherapists. It is clinician-facing, not patient coaching. — [arXiv](https://arxiv.org/abs/2604.05360)
- Yu et al., "Agentic Pipeline for Self-Synchronized Multiview Joint Angle Monitoring in Uncalibrated Environments", arXiv 2605.16419, EMBC 2026. MLLM agents handle video sync, self-verification and subject selection over monocular 2D pose from two uncalibrated cameras, for spinal cord injury rehab. MAE is 5.97° ± 2.36° vs Vicon, r = 0.962. — [arXiv](https://arxiv.org/abs/2605.16419)
- Ma, Yu, Wang, Hu, He, Jeong, Ramani, "AgentCoach: LLM-Based Adaptive Coaching Feedback for Motor Skill Learning", CHI 2026, DOI 10.1145/3772318.3791652. It extracts coaching points and builds a per-point evaluator mapped to kinematic parameters from pose estimation, then gives adaptive verbal feedback based on past attempts. — [Purdue project page](https://engineering.purdue.edu/cdesign/wp/agentcoach/); [ACM DOI](https://doi.org/10.1145/3772318.3791652)
- ViSTAR: "Virtual Skill Training with Augmented Reality with 3D Avatars and LLM coaching agent", arXiv 2602.22077 (CHI 2026, basketball). An LLM turns joint-level motion analysis into cues. — [arXiv](https://arxiv.org/abs/2602.22077)
- Also found by title only, not examined: "AI Coaching for Accelerating Human Skill Development with RL" (arXiv 2606.25337) and "AIDE: Automated Instruction via Distilled Expertise for Reference-Free Motor Skill Coaching" (arXiv 2608.03047). — [arXiv 2606.25337](https://arxiv.org/abs/2606.25337); [arXiv 2608.03047](https://arxiv.org/abs/2608.03047)

**Benchmarks for exercise feedback and coaching**
- GuideMe (Liu et al.), arXiv 2607.02991, ECCV 2026. A streaming closed-loop task-guidance benchmark: 2,458 videos, 223.7 h, including fitness, with 47,775 interaction samples. Evaluation uses temporal-semantic bipartite matching, intervention-timing classification and LLM-as-judge. MLLMs "consistently fail to identify execution errors". — [arXiv](https://arxiv.org/abs/2607.02991)
- FLEX (Yin, Gu, Parmar et al.), arXiv 2506.03198. 7,500+ multiview recordings of 20 weight-loaded exercises with RGB, 3D pose and sEMG, plus a Fitness Knowledge Graph and the FLEX-VideoQA benchmark for VLMs. — [arXiv](https://arxiv.org/abs/2506.03198)
- X-AQA: "Unifying Action Quality Assessment with MLLMs and Multi-Domain Learning", arXiv 2611.28548 (Nov 2026). Title only, not examined. — [arXiv](https://arxiv.org/abs/2611.28548)

**Tele-rehab with monocular pose (non-LLM)**
- Pereira et al., "Autonomous Telerehabilitation via Skeletal Motion Prediction and Joint-Level Performance Assessment", arXiv 2608.12145, IEEE RO-MAN 2026. Markerless RGB pipeline. Its BiLSTM quality classifier reached 96.45% on PROZIS squats, and its STARS motion predictor computes per-joint deviation signals. — [arXiv](https://arxiv.org/abs/2608.12145)
- Kryeem et al., "Personalized Monitoring in Home Healthcare: An Assistive System for Post Hip Replacement Rehabilitation", ICCV 2023 Workshops (ACVR). 2D camera with ML for home hip-replacement exercise scoring, at 80% or higher accuracy on execution score. Search snippet only; no evidence that it checks hip precautions. — [CVF open access](https://openaccess.thecvf.com/content/ICCV2023W/ACVR/html/Kryeem_Personalized_Monitoring_in_Home_Healthcare_An_Assistive_System_for_Post_ICCVW_2023_paper.html)
- RGB-D method for hip and knee angular range during home rehab after arthroplasty: 2D pose plus depth. — [PMC8749510](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC8749510/)

**On-device**
- Reddy, Kesar, Kwon, "AIGaitor: Privacy-preserving and cloud-free motion analysis for everyone, using edge computing", arXiv 2605.21421 (May 2026). Runs 2D and 3D pose, pose optimization, skeleton DL and **a VLM entirely on an iPhone**. A 10 s 4K60 clip takes 77 s on an iPhone 14, versus 94 s on a cloud H200 once upload is included. ViTPose-s runs in real time. In a survey of 74 clinicians, 64.9% cited privacy as a barrier. — [arXiv](https://arxiv.org/abs/2605.21421)
- "Clinical Validation of an On-Device AI-Driven Real-Time Human Pose Estimation and Exercise Prescription Program", Healthcare 14(4):482 (2026). Search snippet says pose classification accuracy was 95.8% vs physiotherapist assessment. Not read in full. — [DOI](https://doi.org/10.3390/healthcare14040482)

**Clinical context for precautions**
- Typical THA posterior-approach precautions are no hip flexion past 90°, no adduction past midline and no internal rotation, usually for at least 6 weeks. There is moderate-quality evidence supporting removal of precautions in primary THR. — [Keele CAT (PDF)](https://www.keele.ac.uk/media/k-web/k-research/iau/cats/ahpfullcats/thr-precautions.pdf)
- For comparison, smartphone (IMU) self-measured knee ROM after TKA has MAD of 4.5° for flexion vs goniometer and MDC95 of 3.1–9.0°. This is a useful reference for what "too close to threshold" means. It is not camera-based. — [PMC11449355](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC11449355/)

### Inferences
- The strongest evidence for ASHWIN's architecture (deterministic rule engine for angles, VLM limited to narration and non-angular cues) is the run of negative VLM results: 2604.08294 (AQA near chance), 2511.17727 (stroke), GuideMe (error detection fails), plus "VLMs are blind" and HandVQA. Cite these to justify keeping the VLM out of the angle measurement loop.
- FITTER (2611.03983) is the closest analogue for "LLM plus deterministic safety audit" and reports safety-constraint compliance as a metric. ASHWIN should cite it and contrast: FITTER works on prescriptions offline, while ASHWIN audits live, perception-derived measurements and must handle measurement uncertainty.
- AgentCoach's "coaching point to kinematic evaluator" mapping resembles ASHWIN's "protocol card rule to angle check". The difference is that AgentCoach rules come from tutorial videos, not clinical protocols, and do not change with post-op time.

### Gaps
- No JMIR, IEEE TNSRE or MICCAI 2025–2026 paper was found that combines LLMs, monocular pose and patient-specific post-op protocols. Coverage of non-arXiv venues was limited to web search (no Scholar or Semantic Scholar API access), so a JMIR or TNSRE paper may have been missed.
- No paper was found that does uncertainty-aware abstention or escalation for pose-based ROM near a clinical threshold. The arXiv full-text query `"pose estimation" AND abstain` returned nothing relevant, and the uncertainty + ROM queries found nothing.
- No paper using "counterfactual protocol" or rule-flipping evaluation for exercise feedback was found. The arXiv query for exercise + counterfactual + feedback + video returned nothing.

## Q3. What do commercial and clinical systems disclose about computer vision?

### Takeaway
Major digital-MSK vendors now use phone-camera CV for rep counting, form feedback and ROM. Examples are Hinge Health TrueMotion (3D pose, Movement Analysis with joint angles), Kaia Motion Coach and Exer Health (on-device ROM). Sword pairs its "Phoenix" conversational AI with sensor plus CV motion tracking and holds a CV motion-tracking patent. None publicly discloses protocol- or precaution-conditioned CV feedback with uncertainty gating. All claims are vendor-reported.

### Cited Findings
- **Hinge Health, TrueMotion**: uses the phone camera for real-time 3D movement analysis, automatic rep counting, and "over 100 reference points". The company's own benchmark claims higher accuracy than Apple Vision and MediaPipe. — [Hinge Health TrueMotion](https://hingehealth.com/computer-vision); [Hinge article on 3D pose](https://www.hingehealth.com/resources/articles/truemotions-advanced-3d-pose-estimation-sets-a-new-standard-for/)
- **Hinge Health, Movement Analysis** (Oct 2025): uses TrueMotion to capture joint angles, symmetry and endurance, combined with questionnaires into "HingeScores". — [Hinge IR press release](https://ir.hingehealth.com/news/news-details/2025/Hinge-Health-unveils-new-AI-powered-care-tools/default.aspx)
- **Sword Health**: Phoenix is an AI Care Specialist (launched June 2024) that holds real-time dialogue in sessions "within the human clinician's program parameters", with clinicians able to modify or reject its recommendations. A Nov 2025 patent covers "Computer Vision-Driven Interactive Full-Body Motion Tracking", and Sword describes its tracking as combining wearable sensors and CV. — [Sword newsroom, patents](https://frontend-new.swordhealth.com/newsroom/three-new-ai-care-patents); [Sword voice agent post](https://swordhealth.com/research/how-we-built-our-voice-based-conversational-agent); [Contrary Research](https://research.contrary.com/reports/sword-health)
- **Kaia Health, Motion Coach**: uses the front camera to analyze form, ROM and stability without wearables. A JMIR study (Kaia-affiliated authors) reported app–physiotherapist agreement of 0.828 vs 0.833 between two therapists. — [Kaia Motion Coach](https://kaiahealth.com/motion-coach); [MobiHealthNews](https://www.mobihealthnews.com/news/digital-msk-therapy-tool-kaia-gives-equally-reliable-exercise-recommendations-physiotherapists)
- **Exer Health**: its App Store listing says CV measures ROM, counts reps and gives real-time form correction, with motion measured on-device and no video sent to the cloud. — [App Store](https://apps.apple.com/app/id1505858367)
- **Reflexion Health, VERA**: FDA 510(k)-cleared (first ~2015; May 2019 clearance added trunk and upper extremity) Kinect-based virtual PT with an avatar coach that compares the patient's movement to the prescribed exercise. The trunk module targets pre- and post-spine-surgery patients. — [MobiHealthNews 2019](https://www.mobihealthnews.com/news/reflexion-healths-vera-system-lands-fda-clearance-trunk-upper-extremities); [Becker's Spine](https://www.beckersspine.com/spinal-tech/reflexion-health-receives-fda-clearance-for-vera-4-takeaways/)

### Inferences
- The commercial bar for "phone-camera ROM, rep counting and form feedback" is already met, so ASHWIN cannot claim novelty there. The commercial gaps that remain public are (a) explicit protocol-card / precaution logic that changes with post-op week, (b) stated abstention when measurement uncertainty overlaps a threshold, and (c) fully local VLM narration in a browser.
- Sword's Phoenix "staying within the clinician's program parameters" means LLM-in-session coaching bounded by a clinician-set program exists commercially in some form. ASHWIN should not claim to be first to use an LLM coach bounded by a program, only first to make precaution rules explicit, auditable and counterfactually tested.

### Gaps
- **Not found or not verified:** PhysiApp, Physitrack, Limber Health and PeerWell CV capabilities (no relevant results); "VERITAS" (no product by that name was found; possibly confused with Reflexion VERA); FDA 510(k) numbers for Hinge, Sword, Kaia and Exer (FDA database not queried); and whether TrueMotion or Kaia run inference on-device.
- A search snippet said Omada introduced a CV tool for PTs to measure movement and ROM, but no primary source URL was captured, so this is unverified.

## Q4. Novelty: what is unclaimed, what runs locally, which metrics are used, and which works are closest

### Takeaway
As far as this search can tell, no work combines: (1) a structured protocol card keyed on surgery type, approach and post-op week; (2) an uncertainty gate that abstains or escalates when the angle's confidence interval straddles a precaution threshold; and (3) counterfactual protocol flipping as an evaluation of protocol sensitivity and invariance. Running fully locally in a browser is a real differentiator against cloud VLM coaches, but not against on-device pose apps (Exer, AIGaitor). The strongest framing is: **"Safety-gated, protocol-conditioned rehab feedback: the first coach whose verdicts provably flip when, and only when, the patient's protocol says they should, and which abstains instead of guessing near precaution limits, running entirely on-device."**

### Cited Findings
**Precaution/protocol conditioning: what already exists**
- 2604.21154 turns clinical notes into `max_angle` and `max_velocity` constraints with deterministic enforcement and a fixed 5° margin. It has no post-op phase, no surgical approach, no uncertainty gate and no measured evaluation. — [arXiv HTML](https://arxiv.org/html/2604.21154v1)
- FITTER (2611.03983) uses a deterministic safety audit and repair over LLM prescriptions and reports safety-constraint compliance (98.5%). It does not work on video or pose. — [arXiv](https://arxiv.org/abs/2611.03983)
- OGA-AID (2604.05360) conditions on clinical profiles, but it is a clinician-facing report generator. — [arXiv](https://arxiv.org/abs/2604.05360)
- AIRS (2507.08624) is TKR-specific but does not condition on patient restrictions or post-op phase. — [arXiv HTML](https://arxiv.org/html/2507.08624v1)
- BioCoach (2603.26938) applies form tolerances to reference trajectories, with no clinical restrictions. — [arXiv HTML](https://arxiv.org/html/2603.26938v1)

**On-device / local / browser**
- AIGaitor runs pose plus a VLM entirely on an iPhone. — [arXiv](https://arxiv.org/abs/2605.21421)
- 2604.21154 runs vision (MediaPipe) locally, while its LLM and video-generation location is unspecified. — [arXiv HTML](https://arxiv.org/html/2604.21154v1)
- Exer Health measures motion on-device. — [App Store](https://apps.apple.com/app/id1505858367)
- FormCoach has a web-interface demo. Whether its VLM runs locally was not verified. — [arXiv](https://arxiv.org/abs/2508.07501)
- AIRS uses GPT-4V, with location not stated. BioCoach gives no deployment information. — [AIRS HTML](https://arxiv.org/html/2507.08624v1); [BioCoach HTML](https://arxiv.org/html/2603.26938v1)

**Metrics in prior VLM coaching work**
- QEVD/Stream-VLM lineage, as reported by BioCoach: METEOR, ROUGE-L, BERTScore, LLM-Acc (LLM judge, 1–5) and T-F-Score (temporal F1 of feedback timing). BioCoach adds LLM-Bio-Acc. — [BioCoach HTML](https://arxiv.org/html/2603.26938v1)
- FormCoach: rubric-based automated evaluation against expert annotations. — [arXiv](https://arxiv.org/abs/2508.07501)
- GuideMe: temporal-semantic bipartite matching, intervention-timing classification and LLM-as-judge content quality. — [arXiv](https://arxiv.org/abs/2607.02991)
- AIRS: error-frame detection rate (234/263), plus GPT-4V-judged match to expert corrections (9/15) and LLaMA-3 embedding cosine similarity. — [arXiv HTML](https://arxiv.org/html/2507.08624v1)
- FITTER: safety-constraint compliance %, dosing precision, guideline alignment and clinician Likert review. — [arXiv](https://arxiv.org/abs/2611.03983)
- Pose accuracy: joint-angle MAE and Pearson r vs Vicon (2605.16419, 5.97°, r = 0.962). — [arXiv](https://arxiv.org/abs/2605.16419)
- VLM AQA: accuracy vs chance, and bias analysis (predicting "correct" regardless of evidence; sensitivity to framing). — [arXiv](https://arxiv.org/abs/2604.08294)

**Closest 3–5 works and how ASHWIN differs**
1. **Agentic AI for Personalized Physiotherapy (2604.21154)** — [arXiv](https://arxiv.org/abs/2604.21154). Overlap: notes to constraints, deterministic limits, MediaPipe, local vision. ASHWIN differs in four ways: (a) protocol rules are keyed on surgery, approach and post-op week, so they change over time; (b) it abstains or escalates based on uncertainty instead of applying a fixed 5° margin; (c) it adds a VLM for non-angular observations; (d) it reports measured evaluation, including counterfactual flipping, where 2604.21154 has only estimated bench figures. It also runs fully local, including the LLM.
2. **FITTER (2611.03983)** — [arXiv](https://arxiv.org/abs/2611.03983). Overlap: guideline-grounded agents with a deterministic safety audit and a compliance metric. ASHWIN differs because it works on live perception with measurement uncertainty, not offline prescription text.
3. **AIRS (2507.08624)** — [arXiv](https://arxiv.org/abs/2507.08624). Overlap: post-surgical (TKR) home rehab with VLM feedback and a privacy motivation. ASHWIN differs because it conditions on a protocol card, abstains under uncertainty, and runs local models rather than GPT-4V.
4. **BioCoach (2603.26938)** — [arXiv](https://arxiv.org/abs/2603.26938). Overlap: 3D-pose-grounded VLM feedback with angle-tolerance checks. ASHWIN differs because it uses clinical precautions rather than form tolerances, needs no training, and adds abstention and counterfactual evaluation.
5. **AgentCoach (CHI 2026)** and **Tang et al. (2505.18412)** — [ACM DOI](https://doi.org/10.1145/3772318.3791652); [arXiv](https://arxiv.org/abs/2505.18412). Overlap: kinematic evaluators or skeleton features feeding an LLM's feedback. ASHWIN differs because its rules come from patient-specific clinical protocols and its verdicts are safety-gated.

### Inferences
- **Clearly unclaimed (no evidence found):**
  - (i) post-op-week-aware rule sets, for example a THA posterior-approach flexion cap that relaxes after week 6;
  - (ii) uncertainty-aware abstention or escalation for pose-based ROM near a precaution threshold;
  - (iii) **counterfactual protocol flipping** as an evaluation of protocol sensitivity (the verdict flips when one rule changes) and protocol invariance (the verdict holds when irrelevant fields change);
  - (iv) all of the above plus VLM narration running entirely in a browser on a laptop.
- **Not novel on its own:** LLM/VLM exercise feedback, pose-to-LLM prompting, multi-agent rehab, clinical-note-to-constraint extraction (2604.21154), deterministic safety audits (FITTER), on-device pose or VLM (AIGaitor), and phone-camera ROM (Hinge, Kaia, Exer).
- **Recommended "clearly novel" framing for a 20 h prototype:** present the evaluation as the contribution. Build a small "ProtocolFlip" test suite of paired cases: the same clip with a protocol card that differs in exactly one field (approach, week, ROM target or precaution). Measure:
  - verdict flip rate where a flip is expected (sensitivity);
  - spurious flip rate where it is not (invariance);
  - selective accuracy vs coverage of the uncertainty gate, i.e. how many unsafe "pass" verdicts are avoided near thresholds;
  - for contrast, the same metrics for a VLM-only baseline.

  The VLM-only baseline is expected to show low protocol sensitivity and a "predict correct" bias, as 2604.08294 suggests. This can be done without new video data, and it lands squarely in the unclaimed space. The local-in-browser privacy angle is a strong secondary point. It is backed by AIGaitor's clinician survey (64.9% cite privacy concerns) and AIRS's EU AI Act motivation.
- **Risk:** some of these works appeared in Oct–Nov 2026 (FITTER on 2 Nov 2026, X-AQA on 21 Nov 2026). The field is moving fast, so re-run an arXiv check right before submission.

### Gaps
- Google Scholar and Semantic Scholar were not queried directly, and CHI 2026, MICCAI 2026, JMIR and TNSRE proceedings were not exhaustively searched. Non-arXiv precedent for protocol-conditioned or abstaining coaching cannot be ruled out.
- I found no quantitative validity data for MediaPipe or other monocular-camera joint angles at the hip in flexion. That data is needed to set uncertainty-gate widths. The only ROM agreement figures found were IMU-smartphone knee figures (PMC11449355) and two-camera agentic figures (2605.16419).
- I could not determine whether any commercial system (Sword, Hinge) encodes surgical-approach-specific precautions internally. Nothing is disclosed publicly.
