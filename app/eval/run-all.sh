#!/bin/bash
# Re-run the full ASHWIN evaluation on the current code, in order. Writes to ../eval_out/.
# Needs: REHAB24-6 in ../data/rehab24-6 (see README), Node + npx tsx, uv (only for pose
# extraction, skipped when ../eval_out/mediapipe already has landmarks), and Ollama with
# qwen3.5:4b for the VLM and agent steps.  Usage: bash eval/run-all.sh [--skip-vlm]
set -euo pipefail
cd "$(dirname "$0")/.."
OUT=../eval_out
mkdir -p "$OUT"
step() { echo; echo "== $* ($(date +%H:%M:%S))"; }

step "1/9 mocap ground truth per rep"
npx tsx eval/rehab24-gt.ts

if [ ! -d "$OUT/mediapipe" ] || [ -z "$(ls -A "$OUT/mediapipe" 2>/dev/null)" ]; then
  step "2/9 MediaPipe pose extraction (Python, one-off)"
  npx tsx eval/rehab24-mediapipe.ts jobs --per-exercise 50
  uv run --no-project --python 3.12 --with mediapipe --with opencv-python --with numpy \
    python -I eval/extract_pose.py --jobs "$OUT/pose_jobs.json" --out "$OUT/mediapipe" \
    --model public/models/pose_landmarker_full.task
else
  step "2/9 MediaPipe landmarks already extracted: skipping"
fi

step "3/9 reps through the app's recorder (literature-seed bands)"
npx tsx eval/rehab24-mediapipe.ts convert
step "4/9 angle error + split-conformal calibration on subjects 1-4"
npx tsx eval/rehab24-mediapipe.ts calibrate --cal-subjects 1,2,3,4
step "5/9 reps with calibrated bands"
npx tsx eval/rehab24-mediapipe.ts convert --calibration "$OUT/calibration.json"

step "6/9 ProtocolFlip, calibrated, held-out subjects 5-10 (Table + Figure 3)"
npx tsx eval/run-protocolflip.ts --pred "$OUT/rehab24_mediapipe_reps_calibrated.json" --test-subjects 5,6,7,8,9,10 --out "$OUT/pf_calibrated"
step "7/9 ProtocolFlip, seed bands, all subjects, 50 reps per exercise (items for the VLM comparison)"
npx tsx eval/run-protocolflip.ts --pred "$OUT/rehab24_mediapipe_reps_seed.json" --per-exercise 50 --out "$OUT/pf_seed"

step "8/9 measurement checks: glitch robustness, hold timer, filter jitter"
npx tsx eval/measurement-checks.ts

if [ "${1:-}" != "--skip-vlm" ]; then
  step "9/9 local model: VLM conditions (V0/V1/V2/PC/E1) and advisory agents"
  npx tsx eval/run-vlm-conditions.ts --model qwen3.5:4b --pairs 40
  npx tsx eval/run-agents.ts qwen3.5:4b
fi
echo; echo "Done. Outputs in $OUT"
