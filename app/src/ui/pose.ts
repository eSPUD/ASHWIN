// MediaPipe Pose Landmarker wrapper (VIDEO mode, GPU delegate), served from /wasm and /models.
import { FilesetResolver, PoseLandmarker, PoseLandmarkerResult } from '@mediapipe/tasks-vision';

export type PoseVariant = 'lite' | 'full' | 'heavy';

export class Pose {
  private lm: PoseLandmarker | null = null;
  private lastTs = 0;
  delegate: 'GPU' | 'CPU' = 'GPU';
  variant: PoseVariant = 'full';

  async load(variant: PoseVariant) {
    this.lm?.close();
    this.variant = variant;
    const fileset = await FilesetResolver.forVisionTasks(`${import.meta.env.BASE_URL}wasm`);
    const opts = (delegate: 'GPU' | 'CPU') => ({
      baseOptions: { modelAssetPath: `${import.meta.env.BASE_URL}models/pose_landmarker_${variant}.task`, delegate },
      runningMode: 'VIDEO' as const,
      numPoses: 3, // detect up to 3 people; the app follows only the nearest (see core/select.ts)
      minPoseDetectionConfidence: 0.5,
      minPosePresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
    });
    try {
      this.lm = await PoseLandmarker.createFromOptions(fileset, opts('GPU'));
      this.delegate = 'GPU';
    } catch (e) {
      console.warn('GPU delegate failed, falling back to CPU', e);
      this.lm = await PoseLandmarker.createFromOptions(fileset, opts('CPU'));
      this.delegate = 'CPU';
    }
  }

  detect(video: HTMLVideoElement): PoseLandmarkerResult | null {
    if (!this.lm) return null;
    const ts = Math.max(this.lastTs + 1, performance.now());
    this.lastTs = ts;
    return this.lm.detectForVideo(video, ts);
  }
}

export const CONNECTIONS = PoseLandmarker.POSE_CONNECTIONS;
