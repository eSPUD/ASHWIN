"""Run MediaPipe Pose Landmarker (same .task model as the browser) on REHAB24-6 clips.

Only frames inside the requested repetitions are processed. Output: one folder per video with
  lm.npy    (F, 33, 4)  normalized image landmarks x, y, z, visibility (NaN where not processed/detected)
  world.npy (F, 33, 4)  world landmarks (metres)
  size.json           width, height, fps, frames

Usage (from app/):
  uv run --no-project --python 3.12 --with mediapipe --with opencv-python --with numpy \
      python -I eval/extract_pose.py --jobs ../eval_out/pose_jobs.json --out ../eval_out/mediapipe \
      --model public/models/pose_landmarker_full.task
"""
import argparse
import json
import os
import sys
import time

import cv2
import numpy as np
import mediapipe as mp
from mediapipe.tasks.python import BaseOptions
from mediapipe.tasks.python import vision


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--jobs", required=True, help="JSON: [{video, out_id, ranges: [[f0, f1], ...]}]")
    ap.add_argument("--out", required=True)
    ap.add_argument("--model", required=True)
    args = ap.parse_args()
    jobs = json.load(open(args.jobs))
    os.makedirs(args.out, exist_ok=True)
    t_all = time.time()
    n_frames = 0
    for j, job in enumerate(jobs):
        dst = os.path.join(args.out, job["out_id"])
        if os.path.exists(os.path.join(dst, "size.json")):
            continue
        opts = vision.PoseLandmarkerOptions(
            base_options=BaseOptions(model_asset_path=args.model),
            running_mode=vision.RunningMode.VIDEO,
            num_poses=1,
        )
        cap = cv2.VideoCapture(job["video"])
        if not cap.isOpened():
            print(f"cannot open {job['video']}", file=sys.stderr)
            continue
        total = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
        fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
        w, h = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH)), int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
        need = np.zeros(total + 1, dtype=bool)
        for f0, f1 in job["ranges"]:
            need[max(0, f0 - 15): min(total, f1 + 1)] = True  # 0.5 s pre-roll for tracking/filter warm-up
        last = int(np.nonzero(need)[0].max()) if need.any() else -1
        lm = np.full((total, 33, 4), np.nan, dtype=np.float32)
        world = np.full((total, 33, 4), np.nan, dtype=np.float32)
        t0 = time.time()
        with vision.PoseLandmarker.create_from_options(opts) as det:
            f = 0
            while f <= last:
                if not need[f]:
                    ok = cap.grab()
                    f += 1
                    if not ok:
                        break
                    continue
                ok, frame = cap.read()
                if not ok:
                    break
                img = mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(frame, cv2.COLOR_BGR2RGB))
                res = det.detect_for_video(img, int(f * 1000 / fps))
                if res.pose_landmarks:
                    lm[f] = [[p.x, p.y, p.z, p.visibility] for p in res.pose_landmarks[0]]
                    world[f] = [[p.x, p.y, p.z, p.visibility] for p in res.pose_world_landmarks[0]]
                n_frames += 1
                f += 1
        cap.release()
        os.makedirs(dst, exist_ok=True)
        np.save(os.path.join(dst, "lm.npy"), lm)
        np.save(os.path.join(dst, "world.npy"), world)
        json.dump({"width": w, "height": h, "fps": fps, "frames": total}, open(os.path.join(dst, "size.json"), "w"))
        print(f"[{j + 1}/{len(jobs)}] {job['out_id']}: {int(need.sum())} frames in {time.time() - t0:.1f}s", flush=True)
    print(f"done: {n_frames} frames in {time.time() - t_all:.0f}s")


if __name__ == "__main__":
    main()
