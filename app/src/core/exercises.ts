// Exercise library: which measures to track, which camera view is required, and how a
// repetition is detected on the primary measure (hysteresis on the filtered angle).
import { MeasureId, View } from './kinematics';

export type ExerciseId =
  | 'squat'
  | 'sit_to_stand'
  | 'standing_hip_abduction'
  | 'seated_knee_extension'
  | 'arm_abduction';

export interface ExerciseDef {
  id: ExerciseId;
  label: string;
  view: View;
  primary: MeasureId;
  /** 'up': a rep is an excursion above `enter` that returns below `exit`; 'down' is the mirror. */
  direction: 'up' | 'down';
  enter: number;
  exit: number;
  minActiveSec: number;
  tracked: MeasureId[];
  setup: string;
  /** Target posture angles for the guide skeleton (adjusted per protocol in target.ts). */
  goals?: { measure: MeasureId; stat: 'max' | 'min'; value: number }[];
  /** Both legs do the same movement: measure the camera-facing side when evaluating clips. */
  bilateral?: boolean;
  /** REHAB24-6 exercise id, when the exercise exists in that dataset. */
  rehab24Id?: number;
}

export const EXERCISES: Record<ExerciseId, ExerciseDef> = {
  squat: {
    id: 'squat', label: 'Squat (mini squat)', view: 'side', primary: 'knee_flexion',
    goals: [{ measure: 'knee_flexion', stat: 'max', value: 90 }, { measure: 'hip_flexion', stat: 'max', value: 85 }],
    direction: 'up', enter: 35, exit: 15, minActiveSec: 0.4,
    tracked: ['knee_flexion', 'hip_flexion', 'trunk_lean'],
    bilateral: true,
    setup: 'Stand side-on to the camera, operated leg nearest the lens, whole body in frame.',
    rehab24Id: 6,
  },
  sit_to_stand: {
    id: 'sit_to_stand', label: 'Sit to stand', view: 'side', primary: 'hip_flexion',
    goals: [{ measure: 'hip_flexion', stat: 'max', value: 95 }, { measure: 'knee_flexion', stat: 'max', value: 90 }],
    direction: 'down', enter: 30, exit: 60, minActiveSec: 0.4,
    tracked: ['hip_flexion', 'knee_flexion', 'trunk_lean'],
    bilateral: true,
    setup: 'Sit side-on to the camera on a firm, non-rolling chair, operated leg nearest the lens.',
  },
  standing_hip_abduction: {
    id: 'standing_hip_abduction', label: 'Standing hip abduction', view: 'front', primary: 'hip_abduction',
    goals: [{ measure: 'hip_abduction', stat: 'max', value: 20 }],
    direction: 'up', enter: 12, exit: 6, minActiveSec: 0.3,
    tracked: ['hip_abduction', 'trunk_lean'],
    setup: 'Face the camera, hold a stable support, whole body in frame.',
    rehab24Id: 4,
  },
  seated_knee_extension: {
    id: 'seated_knee_extension', label: 'Seated knee extension', view: 'side', primary: 'knee_flexion',
    goals: [{ measure: 'knee_flexion', stat: 'min', value: 5 }],
    direction: 'down', enter: 40, exit: 60, minActiveSec: 0.3,
    tracked: ['knee_flexion', 'hip_flexion'],
    setup: 'Sit side-on to the camera, operated leg nearest the lens, feet visible.',
  },
  arm_abduction: {
    id: 'arm_abduction', label: 'Arm abduction', view: 'front', primary: 'shoulder_abduction',
    goals: [{ measure: 'shoulder_abduction', stat: 'max', value: 120 }],
    direction: 'up', enter: 40, exit: 25, minActiveSec: 0.3,
    tracked: ['shoulder_abduction', 'trunk_lean'],
    setup: 'Face the camera, arms by your sides, upper body and hips in frame.',
    rehab24Id: 1,
  },
};
