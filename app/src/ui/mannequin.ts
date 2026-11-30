// Shared 3D mannequin: joint positions for each exercise and a clay figure built from capsules.
// Used by the landing hero and the exercise demos. The figure faces +x; y is up; z is lateral
// (the patient's right is +z).
import * as THREE from 'three';

export type V = THREE.Vector3;
export const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const D = Math.PI / 180;
export const SEG = { shank: 0.44, thigh: 0.44, torso: 0.52, neck: 0.1, upper: 0.29, fore: 0.27, hipW: 0.1, shW: 0.17 };

export interface Body {
  toeL: V; ankleL: V; kneeL: V; hipL: V; toeR: V; ankleR: V; kneeR: V; hipR: V;
  shL: V; elL: V; wrL: V; shR: V; elR: V; wrR: V; neck: V; head: V; pelvis: V; chest: V;
}

/**
 * Sagittal pose built up from the ankles: s = shank lean, t = thigh angle, r = trunk lean
 * (degrees from vertical, positive forward), armA = arm angle from hanging (forward).
 */
export function sagittal(s: number, t: number, r: number, armA: number): Body {
  const leg = (z: number) => {
    const ankle = v3(0, 0.06, z);
    const knee = ankle.clone().add(v3(Math.sin(s * D), Math.cos(s * D), 0).multiplyScalar(SEG.shank));
    const hip = knee.clone().add(v3(-Math.sin(t * D), Math.cos(t * D), 0).multiplyScalar(SEG.thigh));
    return { toe: ankle.clone().add(v3(0.17, -0.03, 0)), ankle, knee, hip };
  };
  const l = leg(-SEG.hipW), rr = leg(SEG.hipW);
  return upper(l, rr, r, armA);
}

function upper(l: { toe: V; ankle: V; knee: V; hip: V }, rr: { toe: V; ankle: V; knee: V; hip: V }, r: number, armA: number): Body {
  const pelvis = l.hip.clone().add(rr.hip).multiplyScalar(0.5);
  const dir = v3(Math.sin(r * D), Math.cos(r * D), 0);
  const chest = pelvis.clone().add(dir.clone().multiplyScalar(SEG.torso));
  const neck = chest.clone().add(dir.clone().multiplyScalar(SEG.neck));
  const head = neck.clone().add(dir.clone().multiplyScalar(0.13));
  const arm = (z: number) => {
    const sh = chest.clone().setZ(z);
    const el = sh.clone().add(v3(Math.sin(armA * D), -Math.cos(armA * D), 0).multiplyScalar(SEG.upper));
    const wr = el.clone().add(v3(Math.sin(armA * D + 0.15), -Math.cos(armA * D + 0.15), 0).multiplyScalar(SEG.fore));
    return { sh, el, wr };
  };
  const al = arm(-SEG.shW), ar = arm(SEG.shW);
  return { toeL: l.toe, ankleL: l.ankle, kneeL: l.knee, hipL: l.hip, toeR: rr.toe, ankleR: rr.ankle, kneeR: rr.knee, hipR: rr.hip,
    shL: al.sh, elL: al.el, wrL: al.wr, shR: ar.sh, elR: ar.el, wrR: ar.wr, neck, head, pelvis, chest };
}

/** Squat with knee bend K; trunk lean follows the hip target H, never past the trunk cap. */
export function squatBody(K: number, H = Math.min(0.95 * K, 85), trunkCap = 90): Body {
  const s = 0.45 * K, t = 0.55 * K;
  const r = Math.min(Math.max(0, H - t) * 0.9, trunkCap);
  return sagittal(s, t, r, 60 + 0.35 * K);
}

const hang = (sh: V, z: number): [V, V] => [sh.clone().add(v3(0.02, -SEG.upper, z)), sh.clone().add(v3(0.04, -SEG.upper - SEG.fore, z * 1.5))];

/** Standing; the operated arm (side) raised out to the side by A degrees. */
export function armBody(A: number, side: 'left' | 'right' = 'right'): Body {
  const b = squatBody(3);
  const zs = side === 'right' ? 1 : -1;
  const dir = v3(0, -Math.cos(A * D), zs * Math.sin(A * D));
  const sh = side === 'right' ? b.shR : b.shL;
  const el = sh.clone().add(dir.clone().multiplyScalar(SEG.upper));
  const wr = el.clone().add(dir.clone().multiplyScalar(SEG.fore));
  if (side === 'right') { b.elR = el; b.wrR = wr; [b.elL, b.wrL] = hang(b.shL, -0.03); }
  else { b.elL = el; b.wrL = wr; [b.elR, b.wrR] = hang(b.shR, 0.03); }
  return b;
}

/** Standing; the operated leg lifted out to the side by B degrees. */
export function legBody(B: number, side: 'left' | 'right' = 'right'): Body {
  const b = squatBody(3);
  const zs = side === 'right' ? 1 : -1;
  const dir = v3(0, -Math.cos(B * D), zs * Math.sin(B * D));
  const hip = side === 'right' ? b.hipR : b.hipL;
  const knee = hip.clone().add(dir.clone().multiplyScalar(SEG.thigh));
  const ankle = knee.clone().add(dir.clone().multiplyScalar(SEG.shank));
  const toe = ankle.clone().add(v3(0.17, -0.02, 0));
  if (side === 'right') { b.kneeR = knee; b.ankleR = ankle; b.toeR = toe; } else { b.kneeL = knee; b.ankleL = ankle; b.toeL = toe; }
  [b.elL, b.wrL] = hang(b.shL, -0.03);
  [b.elR, b.wrR] = hang(b.shR, 0.03);
  return b;
}

/** Sit to stand: p = 0 seated (protocol-safe seat height), 1 standing. Returns the body and seat height. */
export function sitStandBody(p: number, hipTarget = 95, trunkCap = 90): { body: Body; seatY: number } {
  const lean = Math.min(15, trunkCap);
  const tSeat = Math.max(30, Math.min(90, hipTarget - lean)); // hips above knees if the hip limit needs it
  const sSeat = Math.max(0, 90 - tSeat) * 0.35;
  const q = 1 - p;
  // Lean forward most mid-rise ("nose over toes"), upright when seated still and when standing.
  const r = Math.min(trunkCap, lean * q + 22 * Math.sin(Math.PI * Math.min(1, p * 1.2)));
  const body = sagittal(sSeat * q, tSeat * q, r, 20 + 40 * Math.sin(Math.PI * p));
  const seated = sagittal(sSeat, tSeat, lean, 20);
  return { body, seatY: seated.pelvis.y - 0.05 };
}

/** Seated knee extension: knee bend K (90 = foot down, 0 = straight); the operated leg moves. */
export function seatedExtBody(K: number, side: 'left' | 'right' = 'right'): { body: Body; seatY: number } {
  const seatY = 0.5;
  const leg = (z: number, k: number) => {
    const hip = v3(-0.2, seatY + 0.05, z);
    const knee = hip.clone().add(v3(SEG.thigh, 0, 0));
    const a = (90 - k) * D; // shank angle from straight down, forward
    const ankle = knee.clone().add(v3(Math.sin(a), -Math.cos(a), 0).multiplyScalar(SEG.shank));
    const toe = ankle.clone().add(v3(0.17 * Math.cos(a), 0.17 * Math.sin(a), 0));
    return { toe, ankle, knee, hip };
  };
  const moving = side === 'right' ? SEG.hipW : -SEG.hipW;
  const l = leg(-SEG.hipW, -SEG.hipW === moving ? K : 90), rr = leg(SEG.hipW, SEG.hipW === moving ? K : 90);
  return { body: upper(l, rr, 4, 20), seatY };
}

/** Clay mannequin: capsules between joints, a head and a pixelated-face mosaic. */
export function buildMannequin(scene: THREE.Scene, material: THREE.Material, pixelFace = true) {
  const limbs: { mesh: THREE.Mesh; a: (b: Body) => V; b: (b: Body) => V }[] = [];
  const limb = (radius: number, a: (b: Body) => V, b: (b: Body) => V) => {
    const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(radius, 1, 6, 16), material);
    mesh.castShadow = true;
    scene.add(mesh);
    limbs.push({ mesh, a, b });
  };
  limb(0.055, (b) => b.ankleL, (b) => b.kneeL); limb(0.07, (b) => b.kneeL, (b) => b.hipL); limb(0.045, (b) => b.ankleL, (b) => b.toeL);
  limb(0.055, (b) => b.ankleR, (b) => b.kneeR); limb(0.07, (b) => b.kneeR, (b) => b.hipR); limb(0.045, (b) => b.ankleR, (b) => b.toeR);
  limb(0.13, (b) => b.pelvis, (b) => b.chest);
  limb(0.05, (b) => b.chest, (b) => b.neck);
  limb(0.042, (b) => b.shL, (b) => b.elL); limb(0.036, (b) => b.elL, (b) => b.wrL);
  limb(0.042, (b) => b.shR, (b) => b.elR); limb(0.036, (b) => b.elR, (b) => b.wrR);
  limb(0.05, (b) => b.shL, (b) => b.shR);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.115, 32, 24), material);
  head.castShadow = true;
  scene.add(head);
  const pix = new THREE.Group();
  if (pixelFace) {
    const tones = [0x64748b, 0x94a3b8, 0x475569, 0x7c8aa0];
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      const tile = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.042, 0.042), new THREE.MeshStandardMaterial({ color: tones[(i + j * 3) % 4], roughness: 0.8 }));
      tile.position.set(0, (i - 1.5) * 0.044, (j - 1.5) * 0.044);
      pix.add(tile);
    }
    scene.add(pix);
  }
  const tmp = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  return {
    update(b: Body) {
      for (const l of limbs) {
        const a = l.a(b), c = l.b(b);
        l.mesh.position.copy(a).add(c).multiplyScalar(0.5);
        l.mesh.scale.set(1, Math.max(0.001, a.distanceTo(c)), 1);
        l.mesh.quaternion.setFromUnitVectors(up, tmp.copy(c).sub(a).normalize());
      }
      head.position.copy(b.head);
      pix.position.copy(b.head).add(v3(0.105, 0, 0));
    },
  };
}
