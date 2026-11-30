// Guide skeleton ("ghost"): the protocol-safe target posture drawn on the patient's own body.
// It uses their measured segment lengths, is anchored where they stand (feet for side-view
// exercises, hip/shoulder for front-view ones), and is posed at the angles from target.ts.
import { MP, MpLandmark, Side } from '../core/kinematics';
import { ExerciseId } from '../core/exercises';
import { TargetAngle } from '../core/target';

type P = { x: number; y: number };
const DEG = Math.PI / 180;
const sub = (a: P, b: P): P => ({ x: a.x - b.x, y: a.y - b.y });
const add = (a: P, b: P): P => ({ x: a.x + b.x, y: a.y + b.y });
const mul = (a: P, k: number): P => ({ x: a.x * k, y: a.y * k });
const len = (a: P) => Math.hypot(a.x, a.y);
const unit = (a: P): P => { const n = len(a) || 1; return { x: a.x / n, y: a.y / n }; };
const rot = (a: P, deg: number): P => ({ x: a.x * Math.cos(deg * DEG) - a.y * Math.sin(deg * DEG), y: a.x * Math.sin(deg * DEG) + a.y * Math.cos(deg * DEG) });

export interface Ghost { chain: P[]; label: P; text: string }

/** Pixel-space ghost for one exercise, or null if the needed joints are not visible. */
export function buildGhost(ex: ExerciseId, lms: MpLandmark[], W: number, H: number, side: Side, targets: TargetAngle[]): Ghost | null {
  const px = (i: number): P => ({ x: lms[i].x * W, y: lms[i].y * H });
  const m = MP[side], o = MP[side === 'left' ? 'right' : 'left'];
  const tv = (measure: string) => targets.find((t) => t.measure === measure)?.value;
  const S = px(m.shoulder), Hp = px(m.hip), K = px(m.knee), A = px(m.ankle), E = px(m.elbow), Wr = px(m.wrist);
  const thigh = len(sub(K, Hp)), shank = len(sub(A, K)), torso = len(sub(S, Hp));

  if (ex === 'squat' || ex === 'sit_to_stand') {
    const footIdx = side === 'left' ? 31 : 32;
    const toe = px(footIdx);
    // Facing direction: toes point forward; fall back to nose vs. ear.
    let f = Math.sign(toe.x - A.x);
    if (Math.abs(toe.x - A.x) < 4) f = Math.sign(px(0).x - px(side === 'left' ? 7 : 8).x) || 1;
    const Kt = tv('knee_flexion') ?? 90, Ht = tv('hip_flexion') ?? 85;
    let s: number, t: number, r: number;
    if (ex === 'squat') {
      s = 0.45 * Kt; t = Kt - s; r = Math.max(0, Ht - t); // shank lean, thigh angle, trunk lean (from vertical)
    } else {
      r = 15; t = Math.max(0, Ht - r); s = Math.max(0, Kt - t); // seated/rising: hips above knees if needed
    }
    r = Math.min(r, tv('trunk_lean') ?? 90); // e.g. keep the back upright after spine surgery
    const knee = add(A, mul({ x: f * Math.sin(s * DEG), y: -Math.cos(s * DEG) }, shank));
    const hip = add(knee, mul({ x: -f * Math.sin(t * DEG), y: -Math.cos(t * DEG) }, thigh));
    const sh = add(hip, mul({ x: f * Math.sin(r * DEG), y: -Math.cos(r * DEG) }, torso));
    return { chain: [toe, A, knee, hip, sh], label: hip, text: `target · knee ${Math.round(Kt)}° · hip ${Math.round(Ht)}°` };
  }

  if (ex === 'seated_knee_extension') {
    const v = tv('knee_flexion') ?? 5;
    const u = unit(sub(K, Hp));
    // Bend by v from straight, towards the floor.
    const a = rot(u, v), b = rot(u, -v);
    const dir = a.y > b.y ? a : b;
    const ankle = add(K, mul(dir, shank));
    return { chain: [Hp, K, ankle], label: ankle, text: `target: straighten to ${Math.round(v)}°` };
  }

  // Front view: rotate the limb out from the trunk-down axis by the target angle.
  const midSh = { x: (px(11).x + px(12).x) / 2, y: (px(11).y + px(12).y) / 2 };
  const midHip = { x: (px(23).x + px(24).x) / 2, y: (px(23).y + px(24).y) / 2 };
  const down = unit(sub(midHip, midSh));
  if (ex === 'standing_hip_abduction') {
    const a = tv('hip_abduction') ?? 20;
    const out = unit(sub(Hp, px(o.hip)));
    const dir = unit(add(mul(down, Math.cos(a * DEG)), mul(out, Math.sin(a * DEG))));
    const knee = add(Hp, mul(dir, thigh));
    const ankle = add(knee, mul(dir, shank));
    return { chain: [Hp, knee, ankle], label: knee, text: `target ${Math.round(a)}° out to the side` };
  }
  if (ex === 'arm_abduction') {
    const a = tv('shoulder_abduction') ?? 90;
    const out = unit(sub(S, px(o.shoulder)));
    const dir = unit(add(mul(down, Math.cos(a * DEG)), mul(out, Math.sin(a * DEG))));
    const elbow = add(S, mul(dir, len(sub(E, S))));
    const wrist = add(elbow, mul(dir, len(sub(Wr, E))));
    return { chain: [S, elbow, wrist], label: elbow, text: `target ${Math.round(a)}° arm raise` };
  }
  return null;
}

/** Dashed guide; turns solid when the live angle is within tolerance of the target. */
export function drawGhost(ctx: CanvasRenderingContext2D, g: Ghost, w: number, matched: boolean) {
  const lw = Math.max(2, w / 260);
  ctx.save();
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.strokeStyle = matched ? 'rgba(74, 222, 128, 0.95)' : 'rgba(74, 222, 128, 0.7)';
  ctx.lineWidth = matched ? lw * 2.2 : lw * 1.6;
  ctx.setLineDash(matched ? [] : [lw * 4, lw * 3]);
  ctx.beginPath();
  g.chain.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = 'rgba(12, 10, 9, 0.6)';
  for (const p of g.chain) { ctx.beginPath(); ctx.arc(p.x, p.y, lw * 1.6, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
  ctx.font = `500 ${Math.max(11, Math.round(w / 52))}px ui-sans-serif, -apple-system, system-ui`;
  ctx.fillStyle = 'rgba(134, 239, 172, 1)';
  ctx.shadowColor = 'rgba(0,0,0,0.7)'; ctx.shadowBlur = 6;
  ctx.fillText(g.text, g.label.x - ctx.measureText(g.text).width - 14, g.label.y + 4);
  ctx.restore();
}
