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
  /** Why the exercise is prescribed, in plain words. */
  purpose?: string;
  /** Step-by-step instructions for the patient. */
  steps?: string[];
  /** Equipment needed. */
  equipment?: string;
  /** Target posture angles for the guide skeleton (adjusted per protocol in target.ts). */
  goals?: { measure: MeasureId; stat: 'max' | 'min'; value: number; cap?: boolean }[];
  /** Both legs do the same movement: measure the camera-facing side when evaluating clips. */
  bilateral?: boolean;
  /** REHAB24-6 exercise id, when the exercise exists in that dataset. */
  rehab24Id?: number;
}

export const EXERCISES: Record<ExerciseId, ExerciseDef> = {
  squat: {
    id: 'squat', label: 'Squat (mini squat)', view: 'side', primary: 'knee_flexion',
    purpose: 'Strengthens the thighs and hips so standing, sitting and stairs get easier.',
    steps: ['Stand side-on to the camera with feet hip-width apart, holding a stable surface if you need to.', 'Push your hips back and bend your knees slowly, keeping your chest up.', 'Stop at the green outline, or sooner if it hurts, then pause for a moment.', 'Stand back up tall, squeezing your buttocks.'],
    equipment: 'A sturdy counter or chair back to hold',
    goals: [{ measure: 'knee_flexion', stat: 'max', value: 90 }, { measure: 'hip_flexion', stat: 'max', value: 85 }, { measure: 'trunk_lean', stat: 'max', value: 40, cap: true }],
    direction: 'up', enter: 35, exit: 15, minActiveSec: 0.4,
    tracked: ['knee_flexion', 'hip_flexion', 'trunk_lean'],
    bilateral: true,
    setup: 'Stand side-on to the camera, operated leg nearest the lens, whole body in frame.',
    rehab24Id: 6,
  },
  sit_to_stand: {
    id: 'sit_to_stand', label: 'Sit to stand', view: 'side', primary: 'hip_flexion',
    purpose: 'Practises getting up from a chair safely, a key everyday movement after surgery.',
    steps: ['Sit on a firm, high chair without wheels, side-on to the camera.', 'Slide forward, feet flat, operated leg slightly in front.', 'Lean forward only as far as the green outline, then push through your legs to stand.', 'Reach back for the chair and sit down slowly with control.'],
    equipment: 'A firm, high chair with armrests (no wheels)',
    goals: [{ measure: 'hip_flexion', stat: 'max', value: 95 }, { measure: 'knee_flexion', stat: 'max', value: 90 }, { measure: 'trunk_lean', stat: 'max', value: 40, cap: true }],
    direction: 'down', enter: 30, exit: 60, minActiveSec: 0.4,
    tracked: ['hip_flexion', 'knee_flexion', 'trunk_lean'],
    bilateral: true,
    setup: 'Sit side-on to the camera on a firm, non-rolling chair, operated leg nearest the lens.',
  },
  standing_hip_abduction: {
    id: 'standing_hip_abduction', label: 'Standing hip abduction', view: 'front', primary: 'hip_abduction',
    purpose: 'Strengthens the muscles on the side of the hip that keep you steady when walking.',
    steps: ['Face the camera and hold a stable support with both hands.', 'Keep your body upright and your toes pointing forward.', "Lift the operated leg out to the side towards the green outline. Don't lean.", 'Lower it slowly back to the start without crossing the middle.'],
    equipment: 'A stable support to hold',
    goals: [{ measure: 'hip_abduction', stat: 'max', value: 20 }],
    direction: 'up', enter: 12, exit: 6, minActiveSec: 0.3,
    tracked: ['hip_abduction', 'trunk_lean'],
    setup: 'Face the camera, hold a stable support, whole body in frame.',
    rehab24Id: 4,
  },
  seated_knee_extension: {
    id: 'seated_knee_extension', label: 'Seated knee extension', view: 'side', primary: 'knee_flexion',
    purpose: 'Builds the thigh muscle and helps you get the knee fully straight.',
    steps: ['Sit side-on to the camera on a firm chair, operated leg nearest the lens.', 'Tighten the thigh and straighten the knee until the leg is level with the green outline.', 'Hold for 3 seconds, keeping the thigh on the chair.', 'Lower the foot slowly back to the floor.'],
    equipment: 'A firm chair',
    goals: [{ measure: 'knee_flexion', stat: 'min', value: 5 }],
    direction: 'down', enter: 40, exit: 60, minActiveSec: 0.3,
    tracked: ['knee_flexion', 'hip_flexion'],
    setup: 'Sit side-on to the camera, operated leg nearest the lens, feet visible.',
  },
  arm_abduction: {
    id: 'arm_abduction', label: 'Arm abduction', view: 'front', primary: 'shoulder_abduction',
    purpose: "Gently restores the shoulder's ability to lift the arm out to the side.",
    steps: ['Face the camera, standing or sitting tall, arms by your sides.', 'Keep the thumb pointing up and the elbow straight.', 'Raise the operated arm out to the side, only up to the green outline.', "Lower slowly. Don't shrug or lean away."],
    equipment: 'None',
    goals: [{ measure: 'shoulder_abduction', stat: 'max', value: 120 }],
    direction: 'up', enter: 40, exit: 25, minActiveSec: 0.3,
    tracked: ['shoulder_abduction', 'trunk_lean'],
    setup: 'Face the camera, arms by your sides, upper body and hips in frame.',
    rehab24Id: 1,
  },
};
