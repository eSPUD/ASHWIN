// Exercise illustrations: an SVG figure showing the start pose (grey) and this week's
// protocol-safe target pose (green), drawn at the same angles the live guide outline uses.
import { ExerciseId } from '../core/exercises';
import { TargetAngle } from '../core/target';

type P = [number, number];
const D = Math.PI / 180;
const GROUND = 186;
const L = { shank: 44, thigh: 44, torso: 54, neck: 9, head: 9, upper: 30, fore: 28, foot: 16 };
const add = (a: P, len: number, angFromDown: number, dir = 1): P => [a[0] + dir * len * Math.sin(angFromDown * D), a[1] + len * Math.cos(angFromDown * D)];
const up = (a: P, len: number, angFromUp: number, dir = 1): P => [a[0] + dir * len * Math.sin(angFromUp * D), a[1] - len * Math.cos(angFromUp * D)];

interface Figure { lines: P[][]; head: P }

/** Side view, facing right. s = shank lean, t = thigh angle, r = trunk lean (all from vertical). */
function sideFigure(ankle: P, s: number, t: number, r: number, armFwd: number): Figure {
  const toe: P = [ankle[0] + L.foot, ankle[1]];
  const knee = up(ankle, L.shank, s, 1);
  const hip = up(knee, L.thigh, t, -1);
  const sh = up(hip, L.torso, r, 1);
  const neck = up(sh, L.neck, r, 1);
  const head = up(neck, L.head, r, 1);
  const elbow = add(sh, L.upper, armFwd, 1);
  const wrist = add(elbow, L.fore, armFwd, 1);
  return { lines: [[toe, ankle, knee, hip, sh, neck], [sh, elbow, wrist]], head };
}

/** Seated side view: hip on the seat, thigh horizontal; knee flexion k (0 = straight). */
function seatedFigure(k: number): Figure {
  const hip: P = [78, 118];
  const knee: P = [hip[0] + L.thigh, hip[1]];
  const ankle = add(knee, L.shank, 90 - k, 1); // k=90 → straight down, k=0 → straight out
  const dx = Math.sin((90 - k) * D), dy = Math.cos((90 - k) * D); // shank direction
  const toe: P = [ankle[0] + L.foot * dy, ankle[1] - L.foot * dx]; // foot at a right angle to the shank
  const sh = up(hip, L.torso, 5, 1);
  const neck = up(sh, L.neck, 5, 1);
  const head = up(neck, L.head, 5, 1);
  const elbow = add(sh, L.upper, 20, 1);
  const wrist = add(elbow, L.fore, 60, 1);
  return { lines: [[toe, ankle, knee, hip, sh, neck], [sh, elbow, wrist]], head };
}

/** Front view; `side` limb (on image left for the patient's right) moves out by `legOut` / `armOut`. */
function frontFigure(legOut: number, armOut: number, moving: 'left' | 'right'): Figure {
  const cx = 100, hipY = 98, shY = hipY - L.torso;
  const mv = moving === 'right' ? -1 : 1; // patient's right appears on the image left
  const hipM: P = [cx + mv * 9, hipY], hipS: P = [cx - mv * 9, hipY];
  const legLen = L.thigh + L.shank;
  const footM = add(hipM, legLen, legOut, mv), footS: P = [hipS[0], hipS[1] + legLen];
  const shM: P = [cx + mv * 17, shY], shS: P = [cx - mv * 17, shY];
  const handM = add(shM, L.upper + L.fore, armOut, mv), handS = add(shS, L.upper + L.fore, 8, -mv);
  const neck: P = [cx, shY - L.neck];
  return { lines: [[footM, hipM, hipS, footS], [hipM, shM], [hipS, shS], [shM, shS], [shM, handM], [shS, handS], [[cx, shY], neck]], head: [cx, shY - L.neck - L.head] };
}

function draw(f: Figure, cls: string): string {
  const path = f.lines.map((l) => `M${l.map((p) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' L')}`).join(' ');
  return `<g class="${cls}"><path d="${path}"/><circle cx="${f.head[0].toFixed(1)}" cy="${f.head[1].toFixed(1)}" r="${L.head}"/></g>`;
}

const tv = (targets: TargetAngle[], m: string, d: number) => targets.find((t) => t.measure === m)?.value ?? d;

export function illustrate(ex: ExerciseId, targets: TargetAngle[], side: 'left' | 'right'): string {
  let start: Figure, target: Figure, props = '', label = '';
  const ankle: P = [92, GROUND];
  if (ex === 'squat') {
    const K = tv(targets, 'knee_flexion', 90), H = tv(targets, 'hip_flexion', 85);
    const s = 0.45 * K, t = K - s, r = Math.min(Math.max(0, H - t), tv(targets, 'trunk_lean', 90));
    start = sideFigure(ankle, 0, 0, 0, 0);
    target = sideFigure(ankle, s, t, r, 80);
    label = `knee ${Math.round(K)}° · hip ${Math.round(H)}°`;
  } else if (ex === 'sit_to_stand') {
    const K = tv(targets, 'knee_flexion', 90), H = tv(targets, 'hip_flexion', 95);
    const r = Math.min(15, tv(targets, 'trunk_lean', 90)), t = Math.max(0, H - r), s = Math.max(0, K - t);
    start = sideFigure(ankle, 0, 0, 0, 0);
    target = sideFigure(ankle, s, t, r, 60);
    const hip = up(up(ankle, L.shank, s), L.thigh, t, -1);
    props = `<path class="ill-prop" d="M${hip[0] - 26},${hip[1] + 5} H${hip[0] + 6} M${hip[0] - 22},${hip[1] + 5} V${GROUND} M${hip[0] + 2},${hip[1] + 5} V${GROUND} M${hip[0] - 26},${hip[1] + 5} V${hip[1] - 30}"/>`;
    label = `hips above knees · hip ≤ ${Math.round(H)}°`;
  } else if (ex === 'seated_knee_extension') {
    const v = tv(targets, 'knee_flexion', 5);
    start = seatedFigure(90);
    target = seatedFigure(v);
    props = `<path class="ill-prop" d="M58,123 H112 M62,123 V${GROUND} M108,123 V${GROUND} M58,123 V80"/>`;
    label = `straighten to ${Math.round(v)}°`;
  } else if (ex === 'standing_hip_abduction') {
    const a = tv(targets, 'hip_abduction', 20);
    start = frontFigure(0, 25, side);
    target = frontFigure(a, 25, side);
    props = `<path class="ill-prop" d="M40,100 H160 M48,100 V${GROUND} M152,100 V${GROUND}"/>`;
    label = `leg out about ${Math.round(a)}°`;
  } else {
    const a = tv(targets, 'shoulder_abduction', 90);
    start = frontFigure(0, 8, side);
    target = frontFigure(0, a, side);
    label = `arm up to ${Math.round(a)}°`;
  }
  return `<svg class="illustration" viewBox="0 0 200 200" role="img" aria-label="Start position in grey, target position in green: ${label}">
    <line class="ill-ground" x1="20" x2="180" y1="${GROUND + 1}" y2="${GROUND + 1}"/>
    ${props}${draw(start, 'ill-start')}${draw(target, 'ill-target')}
    <text class="ill-label" x="100" y="198">${label}</text>
  </svg>`;
}
