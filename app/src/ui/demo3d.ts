// Animated 3D exercise demo: a mannequin performs the exercise at this week's protocol-safe
// target (from target.ts), with a dashed green outline of the target pose and a live angle label.
// Renders at 30 FPS, pauses when off-screen, holds a still pose for reduced motion, and
// returns null without WebGL so the caller can keep its 2D illustration.
import * as THREE from 'three';
import { ExerciseId } from '../core/exercises';
import { TargetAngle } from '../core/target';
import { Body, armBody, buildMannequin, legBody, seatedExtBody, sitStandBody, squatBody } from './mannequin';
import { LineGeometry } from 'three/examples/jsm/lines/LineGeometry.js';
import { Line2 } from 'three/examples/jsm/lines/Line2.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';

export interface Demo { dispose(): void; setFps(fps: number): void }

const tv = (t: TargetAngle[], m: string, d: number) => t.find((x) => x.measure === m)?.value ?? d;
const REP_S = 4.6;
const FPS = 30; // default; lowered while a live set is being tracked

interface Plan {
  pose: (p: number) => { body: Body; seatY?: number }; // p: 0 rest → 1 target
  label: (p: number) => string;
  ghost: () => THREE.Vector3[];
  view: 'side' | 'front';
}

function planFor(ex: ExerciseId, targets: TargetAngle[], side: 'left' | 'right'): Plan {
  const trunkCap = tv(targets, 'trunk_lean', 90);
  if (ex === 'squat') {
    const K = tv(targets, 'knee_flexion', 90), H = tv(targets, 'hip_flexion', 85);
    const at = (p: number) => squatBody(4 + p * (K - 4), 4 + p * (H - 4), trunkCap);
    const g = at(1);
    return { pose: (p) => ({ body: at(p) }), label: (p) => `${Math.round(4 + p * (K - 4))}° knee`, ghost: () => [g.toeR, g.ankleR, g.kneeR, g.hipR, g.chest, g.head], view: 'side' };
  }
  if (ex === 'sit_to_stand') {
    const H = tv(targets, 'hip_flexion', 95);
    const g = sitStandBody(0, H, trunkCap).body;
    return { pose: (p) => sitStandBody(1 - p, H, trunkCap), label: (p) => (p > 0.5 ? 'seated · hips above knees' : 'standing tall'), ghost: () => [g.toeR, g.ankleR, g.kneeR, g.hipR, g.chest, g.head], view: 'side' };
  }
  if (ex === 'seated_knee_extension') {
    const target = tv(targets, 'knee_flexion', 0);
    const at = (p: number) => seatedExtBody(90 - p * (90 - target), side);
    const g = at(1).body;
    const knee = side === 'right' ? g.kneeR : g.kneeL, ankle = side === 'right' ? g.ankleR : g.ankleL, hip = side === 'right' ? g.hipR : g.hipL;
    return { pose: at, label: (p) => `${Math.round(90 - p * (90 - target))}° knee`, ghost: () => [hip, knee, ankle], view: 'side' };
  }
  if (ex === 'standing_hip_abduction') {
    const B = tv(targets, 'hip_abduction', 20);
    const g = legBody(B, side);
    return { pose: (p) => ({ body: legBody(p * B, side) }), label: (p) => `${Math.round(p * B)}° out`, ghost: () => (side === 'right' ? [g.hipR, g.kneeR, g.ankleR] : [g.hipL, g.kneeL, g.ankleL]), view: 'front' };
  }
  const A = tv(targets, 'shoulder_abduction', 90);
  const g = armBody(A, side);
  return { pose: (p) => ({ body: armBody(4 + p * (A - 4), side) }), label: (p) => `${Math.round(4 + p * (A - 4))}° arm`, ghost: () => (side === 'right' ? [g.shR, g.elR, g.wrR] : [g.shL, g.elL, g.wrL]), view: 'front' };
}

export function mountDemo(container: HTMLElement, ex: ExerciseId, targets: TargetAngle[], side: 'left' | 'right'): Demo | null {
  let renderer: THREE.WebGLRenderer;
  try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }); } catch { return null; }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.domElement.className = 'demo-canvas';
  container.appendChild(renderer.domElement);
  const label = document.createElement('div');
  label.className = 'demo-label';
  container.appendChild(label);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 30);
  scene.add(new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 0.95));
  const key = new THREE.DirectionalLight(0xffffff, 2.1);
  key.position.set(2.5, 4, 3); key.castShadow = true; key.shadow.mapSize.set(512, 512);
  Object.assign(key.shadow.camera, { left: -1.5, right: 1.5, top: 2, bottom: -1 });
  scene.add(key);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(1.4, 48), new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 1, transparent: true, opacity: 0.35 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);

  const clay = new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0.05, color: 0x22c55e, emissive: 0x22c55e, emissiveIntensity: 0.1 });
  const figure = buildMannequin(scene, clay);
  const plan = planFor(ex, targets, side);

  // Chair for seated exercises.
  let chair: THREE.Group | null = null;
  const initial = plan.pose(0);
  if (initial.seatY !== undefined) {
    chair = new THREE.Group();
    const wood = new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.6 });
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.04, 0.46), wood); seat.castShadow = true; seat.receiveShadow = true;
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.5, 0.46), wood); back.position.set(-0.21, 0.27, 0); back.castShadow = true;
    chair.add(seat, back);
    for (const [x, z] of [[-0.2, -0.2], [-0.2, 0.2], [0.2, -0.2], [0.2, 0.2]]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.035, 1, 0.035), wood); leg.position.set(x, -0.5, z); leg.castShadow = true; chair.add(leg);
    }
    const seated = plan.pose(ex === 'sit_to_stand' ? 1 : 0); // the seated pose positions the chair
    const sy = seated.seatY!;
    chair.position.set(seated.body.pelvis.x - 0.02, sy, 0);
    chair.children.filter((c) => (c as THREE.Mesh).geometry instanceof THREE.BoxGeometry && c.position.y < 0).forEach((c) => { c.scale.y = sy; c.position.y = -sy / 2; });
    scene.add(chair);
  }

  const ghostMat = new LineMaterial({ color: 0x86efac, linewidth: 3, dashed: true, dashSize: 0.05, gapSize: 0.035, depthTest: false, transparent: true });
  const gGeo = new LineGeometry();
  gGeo.setPositions(plan.ghost().flatMap((p) => [p.x, p.y, p.z]));
  const ghost = new Line2(gGeo, ghostMat);
  ghost.computeLineDistances(); ghost.renderOrder = 9; scene.add(ghost);

  const resize = () => {
    const w = container.clientWidth, h = container.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
    ghostMat.resolution.set(w, h);
  };
  const ro = new ResizeObserver(resize); ro.observe(container); resize();

  const yaw = plan.view === 'side' ? 0.15 : 1.15; // side view for sagittal moves, near-front for frontal
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let visible = true;
  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; }); io.observe(container);
  const t0 = performance.now();
  let last = 0, fps = FPS;
  const frame = (now: number) => {
    const t = reduce ? REP_S * 0.5 : Math.max(0, (now - t0) / 1000);
    const p = (1 - Math.cos(((t % REP_S) / REP_S) * 2 * Math.PI)) / 2;
    figure.update(plan.pose(p).body);
    const o = yaw + (reduce ? 0 : Math.sin(t * 0.3) * 0.12);
    // Fit the whole figure and its movement (about 2.1 m tall × 1.7 m wide) to the box's shape.
    const half = Math.tan((camera.fov / 2) * Math.PI / 180);
    const dist = Math.max(1.05 / half, 0.85 / (half * camera.aspect)) * 1.08;
    camera.position.set(0.2 + Math.sin(o) * dist, 0.95 + dist * 0.06, Math.cos(o) * dist);
    camera.lookAt(0.2, 0.82, 0);
    label.textContent = plan.label(p);
    renderer.render(scene, camera);
  };
  if (reduce) frame(performance.now());
  else renderer.setAnimationLoop((now) => { if (!visible || now - last < 1000 / fps - 1) return; last = now; frame(now); });

  return {
    setFps(n: number) { fps = n; },
    dispose() {
      renderer.setAnimationLoop(null);
      ro.disconnect(); io.disconnect();
      renderer.dispose(); renderer.forceContextLoss();
      renderer.domElement.remove(); label.remove();
    },
  };
}
