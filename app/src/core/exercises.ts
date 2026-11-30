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
  /** Target muscles and primary goal (Master Exercise Dosage table). */
  muscles?: string;
  /** Key form cue and what to watch for (red flags). */
  cue?: string;
  watch?: string;
  /** Why the exercise is prescribed, in plain words. */
  purpose?: string;
  /** Step-by-step instructions for the patient. */
  steps?: string[];
  /** Equipment needed. */
  equipment?: string;
  /** Default seconds to hold the end position of each rep ("time at position"). */
  holdS: number;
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
    muscles: 'Quadriceps, glutes and hamstrings working together to steady the joint.',
    cue: 'Start with a slight hip hinge, keep your knees over your 2nd and 3rd toes, and keep your back neutral.',
    watch: 'Knees collapsing inward, heels lifting, pinching at the front of the knee or groin, or rounding your lower back.',
    purpose: 'Strengthens the thighs and hips so standing, sitting and stairs get easier.',
    steps: ['Stand side-on to the camera with feet hip-width apart, holding a stable surface if you need to.', 'Push your hips back and bend your knees slowly, keeping your chest up.', 'Stop at the green outline, or sooner if it hurts, then pause for a moment.', 'Stand back up tall, squeezing your buttocks.'],
    equipment: 'A sturdy counter or chair back to hold',
    goals: [{ measure: 'knee_flexion', stat: 'max', value: 90 }, { measure: 'hip_flexion', stat: 'max', value: 85 }, { measure: 'trunk_lean', stat: 'max', value: 40, cap: true }],
    direction: 'up', enter: 35, exit: 15, minActiveSec: 0.4, holdS: 1,
    tracked: ['knee_flexion', 'hip_flexion', 'trunk_lean'],
    bilateral: true,
    setup: 'Stand side-on to the camera, operated leg nearest the lens, whole body in frame.',
    rehab24Id: 6,
  },
  sit_to_stand: {
    id: 'sit_to_stand', label: 'Sit to stand', view: 'side', primary: 'hip_flexion',
    muscles: 'Quadriceps, gluteus maximus and core stability; restores independence getting up and down.',
    cue: '"Nose over toes", push evenly through both heels, squeeze your buttocks at the top.',
    watch: 'Shifting your weight away from the operated leg, knees collapsing inward, or dropping down fast.',
    purpose: 'Practises getting up from a chair safely, a key everyday movement after surgery.',
    steps: ['Sit on a firm, high chair without wheels, side-on to the camera.', 'Slide forward, feet flat, operated leg slightly in front.', 'Lean forward only as far as the green outline, then push through your legs to stand.', 'Reach back for the chair and sit down slowly with control.'],
    equipment: 'A firm, high chair with armrests (no wheels)',
    goals: [{ measure: 'hip_flexion', stat: 'max', value: 95 }, { measure: 'knee_flexion', stat: 'max', value: 90 }, { measure: 'trunk_lean', stat: 'max', value: 40, cap: true }],
    direction: 'down', enter: 30, exit: 60, minActiveSec: 0.4, holdS: 1,
    tracked: ['hip_flexion', 'knee_flexion', 'trunk_lean'],
    bilateral: true,
    setup: 'Sit side-on to the camera on a firm, non-rolling chair, operated leg nearest the lens.',
  },
  standing_hip_abduction: {
    id: 'standing_hip_abduction', label: 'Standing hip abduction', view: 'front', primary: 'hip_abduction',
    muscles: 'Gluteus medius and minimus; prevents the pelvis dropping and a limping walk.',
    cue: 'Keep the standing knee soft and toes pointing straight ahead; lift the leg strictly out to the side without leaning.',
    watch: 'Hiking the hip towards your ribs, turning the foot outward, or leaning your body away.',
    purpose: 'Strengthens the muscles on the side of the hip that keep you steady when walking.',
    steps: ['Face the camera and hold a stable support with both hands.', 'Keep your body upright and your toes pointing forward.', "Lift the operated leg out to the side towards the green outline. Don't lean.", 'Lower it slowly back to the start without crossing the middle.'],
    equipment: 'A stable support to hold',
    goals: [{ measure: 'hip_abduction', stat: 'max', value: 20 }],
    direction: 'up', enter: 12, exit: 6, minActiveSec: 0.3, holdS: 1,
    tracked: ['hip_abduction', 'trunk_lean'],
    setup: 'Face the camera, hold a stable support, whole body in frame.',
    rehab24Id: 4,
  },
  seated_knee_extension: {
    id: 'seated_knee_extension', label: 'Seated knee extension', view: 'side', primary: 'knee_flexion',
    muscles: 'Quadriceps (inner and outer thigh) to switch the thigh back on after surgery.',
    cue: 'Sit tall with your back supported, squeeze the front of the thigh hard to straighten fully, then lower slowly.',
    watch: 'Lifting your hip off the seat to swing the leg up, or not reaching full straightening (except the early ACL arc).',
    purpose: 'Builds the thigh muscle and helps you get the knee fully straight.',
    steps: ['Sit side-on to the camera on a firm chair, operated leg nearest the lens.', 'Tighten the thigh and straighten the knee until the leg is level with the green outline.', 'Hold at the top for the time shown in this week\'s plan, keeping the thigh on the chair.', 'Lower the foot slowly back to the floor.'],
    equipment: 'A firm chair',
    goals: [{ measure: 'knee_flexion', stat: 'min', value: 5 }],
    direction: 'down', enter: 40, exit: 60, minActiveSec: 0.3, holdS: 2,
    tracked: ['knee_flexion', 'hip_flexion'],
    setup: 'Sit side-on to the camera, operated leg nearest the lens, feet visible.',
  },
  arm_abduction: {
    id: 'arm_abduction', label: 'Arm abduction', view: 'front', primary: 'shoulder_abduction',
    muscles: 'Supraspinatus, deltoid and the muscles that rotate the shoulder blade upward.',
    cue: 'Lift in the scapular plane (about 30° forward of your body) and keep the shoulder blade down, away from your ear.',
    watch: 'Shrugging the shoulder, leaning your body sideways, or sharp pinching at the top of the shoulder.',
    purpose: "Gently restores the shoulder's ability to lift the arm out to the side.",
    steps: ['Face the camera, standing or sitting tall, arms by your sides.', 'Keep the thumb pointing up and the elbow straight.', 'Raise the operated arm out to the side, only up to the green outline.', "Lower slowly. Don't shrug or lean away."],
    equipment: 'None',
    goals: [{ measure: 'shoulder_abduction', stat: 'max', value: 120 }],
    direction: 'up', enter: 40, exit: 25, minActiveSec: 0.3, holdS: 1,
    tracked: ['shoulder_abduction', 'trunk_lean'],
    setup: 'Face the camera, arms by your sides, upper body and hips in frame.',
    rehab24Id: 1,
  },
};
