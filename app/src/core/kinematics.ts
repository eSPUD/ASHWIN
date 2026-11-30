// Joint-angle measures computed from a named skeleton. The same functions run on
// MediaPipe landmarks (live webcam / clips) and on REHAB24-6 mocap joints (ground truth),
// so measurement and evaluation share one definition of every angle.
import { V3, angleBetween, dot, jointAngle, mid, orthogonalize, sub, unit, v, DEG } from './vec';

export type Side = 'left' | 'right';
export const SIDES: Side[] = ['left', 'right'];

export type MeasureId =
  | 'knee_flexion'
  | 'hip_flexion'
  | 'hip_abduction'
  | 'shoulder_abduction'
  | 'shoulder_flexion'
  | 'trunk_lean';

export type View = 'side' | 'front';

export interface MeasureDef {
  id: MeasureId;
  label: string;
  /** Camera view in which this measure is valid as a 2D image-plane angle. */
  view: View;
  /** Physiological range used for the range-end uncertainty penalty. */
  range: [number, number];
  /** True for measures that are not per-limb (trunk). */
  axial?: boolean;
}

export const MEASURES: Record<MeasureId, MeasureDef> = {
  knee_flexion: { id: 'knee_flexion', label: 'knee flexion', view: 'side', range: [0, 140] },
  hip_flexion: { id: 'hip_flexion', label: 'hip flexion', view: 'side', range: [-10, 125] },
  hip_abduction: { id: 'hip_abduction', label: 'hip abduction', view: 'front', range: [-30, 50] },
  shoulder_abduction: { id: 'shoulder_abduction', label: 'shoulder abduction', view: 'front', range: [0, 180] },
  shoulder_flexion: { id: 'shoulder_flexion', label: 'shoulder flexion', view: 'side', range: [0, 180] },
  trunk_lean: { id: 'trunk_lean', label: 'trunk lean', view: 'front', range: [0, 60], axial: true },
};

export type JointName =
  | 'shoulder' | 'elbow' | 'wrist' | 'hip' | 'knee' | 'ankle';

export interface Joint extends V3 { vis: number }

/** A skeleton with left/right joints in a consistent coordinate frame. */
export interface Skeleton {
  left: Record<JointName, Joint>;
  right: Record<JointName, Joint>;
  /** Unit "up" direction in this frame (image space: (0,-1,0); mocap: dataset-specific). */
  up: V3;
}

export interface MeasureValue { value: number; vis: number }
export type MeasureKey = `${MeasureId}:${Side}`;
export type FrameMeasures = Partial<Record<MeasureKey, MeasureValue>>;

export const key = (m: MeasureId, s: Side): MeasureKey => `${m}:${s}`;

const minVis = (...js: Joint[]) => Math.min(...js.map((j) => j.vis));
const other = (s: Side): Side => (s === 'left' ? 'right' : 'left');

/**
 * Hip abduction (+) / adduction (−) of `side`, in the frontal plane:
 * signed angle between the thigh and the trunk-down axis orthogonalised against the
 * pelvis line. Positive = thigh moving away from the midline.
 */
function hipAbduction(sk: Skeleton, side: Side): number {
  const h = sk[side].hip, ho = sk[other(side)].hip;
  const p = unit(sub(h, ho)); // pelvis line, pointing outward on `side`
  const midSh = mid(sk.left.shoulder, sk.right.shoulder);
  const midHip = mid(sk.left.hip, sk.right.hip);
  const down = unit(orthogonalize(sub(midHip, midSh), p));
  const thigh = sub(sk[side].knee, h);
  return Math.atan2(dot(thigh, p), dot(thigh, down)) * DEG;
}

function trunkLean(sk: Skeleton): number {
  const midSh = mid(sk.left.shoulder, sk.right.shoulder);
  const midHip = mid(sk.left.hip, sk.right.hip);
  return angleBetween(sub(midSh, midHip), sk.up);
}

/** Compute every measure for both sides. Values are degrees. */
export function computeMeasures(sk: Skeleton): FrameMeasures {
  const out: FrameMeasures = {};
  for (const s of SIDES) {
    const j = sk[s];
    out[key('knee_flexion', s)] = { value: 180 - jointAngle(j.hip, j.knee, j.ankle), vis: minVis(j.hip, j.knee, j.ankle) };
    // Trunk-referenced hip flexion: over-reads when the patient slumps forward, which errs
    // on the safe side for a hip-flexion ceiling precaution.
    out[key('hip_flexion', s)] = { value: 180 - jointAngle(j.shoulder, j.hip, j.knee), vis: minVis(j.shoulder, j.hip, j.knee) };
    out[key('hip_abduction', s)] = { value: hipAbduction(sk, s), vis: minVis(j.hip, j.knee, sk[other(s)].hip, sk.left.shoulder, sk.right.shoulder) };
    const sa = jointAngle(j.hip, j.shoulder, j.elbow);
    out[key('shoulder_abduction', s)] = { value: sa, vis: minVis(j.hip, j.shoulder, j.elbow) };
    out[key('shoulder_flexion', s)] = { value: sa, vis: minVis(j.hip, j.shoulder, j.elbow) };
  }
  const tl = trunkLean(sk);
  const tv = minVis(sk.left.shoulder, sk.right.shoulder, sk.left.hip, sk.right.hip);
  out[key('trunk_lean', 'left')] = { value: tl, vis: tv };
  out[key('trunk_lean', 'right')] = { value: tl, vis: tv };
  return out;
}

/**
 * Body yaw relative to the camera from 3D world landmarks, degrees:
 * 0 = facing the camera (frontal view), 90 = side-on (sagittal view).
 * Uses the mean of the shoulder and hip lines projected onto the ground (x–z) plane.
 */
export function bodyYawDeg(world: Skeleton): number {
  const hip = sub(world.left.hip, world.right.hip);
  const sh = sub(world.left.shoulder, world.right.shoulder);
  const dx = Math.abs(hip.x) + Math.abs(sh.x);
  const dz = Math.abs(hip.z) + Math.abs(sh.z);
  return Math.atan2(dz, dx) * DEG;
}

/**
 * Out-of-plane angle for a measure given the body yaw: 0 = ideal view for this measure.
 * Axial measures (trunk lean) are valid in whichever view the exercise uses: forward lean
 * from the side, lateral lean from the front — pass `exerciseView` for those.
 */
export function outOfPlaneDeg(measure: MeasureId, yawDeg: number, exerciseView?: View): number {
  const view = MEASURES[measure].axial && exerciseView ? exerciseView : MEASURES[measure].view;
  return view === 'side' ? 90 - yawDeg : yawDeg;
}

// ---- Adapters -------------------------------------------------------------

/** MediaPipe Pose 33-landmark indices. */
export const MP = {
  left: { shoulder: 11, elbow: 13, wrist: 15, hip: 23, knee: 25, ankle: 27 },
  right: { shoulder: 12, elbow: 14, wrist: 16, hip: 24, knee: 26, ankle: 28 },
} as const;

export interface MpLandmark { x: number; y: number; z: number; visibility?: number }

/** 2D image-plane skeleton in aspect-corrected pixels (x·W, y·H). */
export function skeletonFromMediaPipe2D(lms: MpLandmark[], width: number, height: number): Skeleton {
  const pick = (side: Side) => {
    const m = MP[side];
    const o = {} as Record<JointName, Joint>;
    for (const name of Object.keys(m) as JointName[]) {
      const l = lms[m[name]];
      o[name] = { ...v(l.x * width, l.y * height, 0), vis: l.visibility ?? 1 };
    }
    return o;
  };
  return { left: pick('left'), right: pick('right'), up: v(0, -1, 0) };
}

/** 3D world skeleton (metres, hip-centred, y down) — used for view QC only. */
export function skeletonFromMediaPipeWorld(world: MpLandmark[], image: MpLandmark[]): Skeleton {
  const pick = (side: Side) => {
    const m = MP[side];
    const o = {} as Record<JointName, Joint>;
    for (const name of Object.keys(m) as JointName[]) {
      const l = world[m[name]];
      o[name] = { ...v(l.x, l.y, l.z), vis: image[m[name]]?.visibility ?? l.visibility ?? 1 };
    }
    return o;
  };
  return { left: pick('left'), right: pick('right'), up: v(0, -1, 0) };
}

/** REHAB24-6 26-joint OptiTrack skeleton indices (see joints_names.txt). */
export const REHAB24 = {
  left: { shoulder: 7, elbow: 8, wrist: 9, hip: 16, knee: 17, ankle: 18 },
  right: { shoulder: 12, elbow: 13, wrist: 14, hip: 21, knee: 22, ankle: 23 },
} as const;

/** Build a skeleton from a flat joint array (2D pixel or 3D mocap). */
export function skeletonFromJointArray(
  joints: number[][],
  map: typeof REHAB24,
  up: V3,
): Skeleton {
  const pick = (side: Side) => {
    const o = {} as Record<JointName, Joint>;
    for (const name of Object.keys(map[side]) as JointName[]) {
      const p = joints[map[side][name]];
      o[name] = { ...v(p[0], p[1], p[2] ?? 0), vis: 1 };
    }
    return o;
  };
  return { left: pick('left'), right: pick('right'), up };
}
