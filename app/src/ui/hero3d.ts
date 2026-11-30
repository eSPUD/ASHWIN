// Landing hero: a live 3D illustration (three.js, bundled locally, no network).
// A mannequin facing a laptop works through three exercises (3 reps each): squat, arm raise to
// the side, and standing leg raise to the side. The figure is green while the movement is
// correct and turns red when a rep crosses the limit (one deliberate mistake per exercise).
// The blue skeleton tracks it, the green dashed pose marks the safe target, the face is a pixel
// mosaic, and the laptop screen mirrors the tracked skeleton. Renders at a steady 30 FPS, pauses
// when off-screen, holds a still pose for reduced motion, and falls back to a 2D drawing.
import * as THREE from 'three';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import { Line2 } from 'three/examples/jsm/lines/Line2.js';
import { LineGeometry } from 'three/examples/jsm/lines/LineGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';

const host = document.getElementById('hero3d');
const fallback = document.querySelector<SVGElement>('.hero-ill');
const isDark = () => document.documentElement.dataset.theme !== 'light';
function cssColor(name: string, dflt: string) {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  try { return new THREE.Color(v || dflt); } catch { return new THREE.Color(dflt); }
}

type V = THREE.Vector3;
const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const D = Math.PI / 180;
const L = { shank: 0.44, thigh: 0.44, torso: 0.52, neck: 0.1, upper: 0.29, fore: 0.27, hipW: 0.1, shW: 0.17 };
const GOOD = new THREE.Color(0x22c55e), BAD = new THREE.Color(0xef4444);
const FPS = 30;

interface Body {
  toeL: V; ankleL: V; kneeL: V; hipL: V; toeR: V; ankleR: V; kneeR: V; hipR: V;
  shL: V; elL: V; wrL: V; shR: V; elR: V; wrR: V; neck: V; head: V; pelvis: V; chest: V;
}

/** Sagittal squat (figure faces +x, towards the laptop) with knee bend K. */
function squatBody(K: number): Body {
  const s = 0.45 * K * D, t = 0.55 * K * D, r = Math.max(0, Math.min(0.95 * K, 85) * D - t) * 0.9;
  const leg = (z: number) => {
    const ankle = v3(0, 0.06, z);
    const knee = ankle.clone().add(v3(Math.sin(s), Math.cos(s), 0).multiplyScalar(L.shank));
    const hip = knee.clone().add(v3(-Math.sin(t), Math.cos(t), 0).multiplyScalar(L.thigh));
    return { toe: ankle.clone().add(v3(0.17, -0.03, 0)), ankle, knee, hip };
  };
  const l = leg(-L.hipW), rr = leg(L.hipW);
  const pelvis = l.hip.clone().add(rr.hip).multiplyScalar(0.5);
  const dir = v3(Math.sin(r), Math.cos(r), 0);
  const chest = pelvis.clone().add(dir.clone().multiplyScalar(L.torso));
  const neck = chest.clone().add(dir.clone().multiplyScalar(L.neck));
  const head = neck.clone().add(dir.clone().multiplyScalar(0.13));
  const armA = (60 + 0.35 * K) * D; // arms rise forward for balance as the squat deepens
  const arm = (z: number) => {
    const sh = chest.clone().setZ(z);
    const el = sh.clone().add(v3(Math.sin(armA), -Math.cos(armA), 0).multiplyScalar(L.upper));
    const wr = el.clone().add(v3(Math.sin(armA + 0.15), -Math.cos(armA + 0.15), 0).multiplyScalar(L.fore));
    return { sh, el, wr };
  };
  const al = arm(-L.shW), ar = arm(L.shW);
  return { toeL: l.toe, ankleL: l.ankle, kneeL: l.knee, hipL: l.hip, toeR: rr.toe, ankleR: rr.ankle, kneeR: rr.knee, hipR: rr.hip,
    shL: al.sh, elL: al.el, wrL: al.wr, shR: ar.sh, elR: ar.el, wrR: ar.wr, neck, head, pelvis, chest };
}

const hangArm = (sh: V, z: number): [V, V] => [sh.clone().add(v3(0.02, -L.upper, z)), sh.clone().add(v3(0.04, -L.upper - L.fore, z * 1.5))];

/** Standing; the right arm raised out to the side by A degrees (frontal plane = z). */
function armBody(A: number): Body {
  const b = squatBody(3);
  const dir = v3(0, -Math.cos(A * D), Math.sin(A * D));
  b.elR = b.shR.clone().add(dir.clone().multiplyScalar(L.upper));
  b.wrR = b.elR.clone().add(dir.clone().multiplyScalar(L.fore));
  [b.elL, b.wrL] = hangArm(b.shL, -0.03);
  return b;
}

/** Standing; the right leg lifted out to the side by B degrees. */
function legBody(B: number): Body {
  const b = squatBody(3);
  const dir = v3(0, -Math.cos(B * D), Math.sin(B * D));
  b.kneeR = b.hipR.clone().add(dir.clone().multiplyScalar(L.thigh));
  b.ankleR = b.kneeR.clone().add(dir.clone().multiplyScalar(L.shank));
  b.toeR = b.ankleR.clone().add(v3(0.17, -0.02, 0));
  [b.elL, b.wrL] = hangArm(b.shL, -0.03);
  [b.elR, b.wrR] = hangArm(b.shR, 0.03);
  return b;
}

interface Exercise {
  name: string; target: number; limit: number; wrongTo: number; rest: number;
  body: (a: number) => Body; joint: (b: Body) => V; cueGood: string; cueBad: string;
  ghost: () => V[]; screen: 'side' | 'front';
}
const PROGRAM: Exercise[] = [
  { name: 'Squat', target: 81, limit: 90, wrongTo: 104, rest: 6, body: squatBody, joint: (b) => b.kneeR,
    cueGood: '“Good, that\'s the spot.”', cueBad: 'Too deep. Come back up.', screen: 'side',
    ghost: () => { const g = squatBody(81); return [g.toeR, g.ankleR, g.kneeR, g.hipR, g.chest, g.head]; } },
  { name: 'Arm raise to the side', target: 85, limit: 95, wrongTo: 128, rest: 4, body: armBody, joint: (b) => b.shR,
    cueGood: '“Good height. Hold it there.”', cueBad: 'Too high. Lower your arm.', screen: 'front',
    ghost: () => { const g = armBody(85); return [g.shR, g.elR, g.wrR]; } },
  { name: 'Leg raise to the side', target: 25, limit: 30, wrongTo: 44, rest: 0, body: legBody, joint: (b) => b.hipR,
    cueGood: '“Nice and steady.”', cueBad: 'Too far. Ease back.', screen: 'front',
    ghost: () => { const g = legBody(25); return [g.hipR, g.kneeR, g.ankleR]; } },
];
const REPS = 3;
const WRONG_REP = [2, 1, 2]; // which rep (0-based) goes wrong in each exercise
const REP_S = (2 * Math.PI) / 1.15; // seconds per rep

function init() {
  if (!host) return;
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  host.prepend(renderer.domElement);
  fallback?.classList.add('hidden');

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 50);
  scene.add(new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 0.9));
  const key = new THREE.DirectionalLight(0xffffff, 2.2);
  key.position.set(2.5, 4, 3);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -2, right: 2, top: 2, bottom: -2 });
  key.shadow.radius = 4;
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x93c5fd, 1.1);
  rim.position.set(-3, 2.5, -2);
  scene.add(rim);

  const floorMat = new THREE.MeshStandardMaterial({ roughness: 1 });
  const floor = new THREE.Mesh(new THREE.CircleGeometry(2.6, 64), floorMat);
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  // Mannequin (capsules between joints); colour shows correctness.
  const clay = new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0.05, color: 0x22c55e });
  const limbs: { mesh: THREE.Mesh; a: (b: Body) => V; b: (b: Body) => V }[] = [];
  const limb = (radius: number, a: (b: Body) => V, b: (b: Body) => V) => {
    const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(radius, 1, 6, 16), clay);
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
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.115, 32, 24), clay);
  head.castShadow = true;
  scene.add(head);
  const pix = new THREE.Group(); // pixelated face
  const tones = [0x64748b, 0x94a3b8, 0x475569, 0x7c8aa0];
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
    const tile = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.042, 0.042), new THREE.MeshStandardMaterial({ color: tones[(i + j * 3) % 4], roughness: 0.8 }));
    tile.position.set(0, (i - 1.5) * 0.044, (j - 1.5) * 0.044);
    pix.add(tile);
  }
  scene.add(pix);

  // Tracking overlays, drawn on top so they are always visible: a thick blue skeleton (screen-space
  // lines; WebGL's own lines are 1 px), joint markers with a white outline, and a dashed green target.
  const skelMat = new LineMaterial({ color: 0x60a5fa, linewidth: 4, depthTest: false, transparent: true });
  const skelGeo = new LineSegmentsGeometry();
  const skel = new LineSegments2(skelGeo, skelMat);
  skel.renderOrder = 10; scene.add(skel);
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false, transparent: true });
  const jointMat = new THREE.MeshBasicMaterial({ color: 0x3b82f6, depthTest: false, transparent: true });
  const joints = Array.from({ length: 12 }, () => {
    const g = new THREE.Group();
    const ring = new THREE.Mesh(new THREE.SphereGeometry(0.042, 16, 12), ringMat); ring.renderOrder = 11;
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.031, 16, 12), jointMat); dot.renderOrder = 12;
    g.add(ring, dot); scene.add(g); return g;
  });
  const ghostMat = new LineMaterial({ color: 0x22c55e, linewidth: 3.5, dashed: true, dashSize: 0.06, gapSize: 0.04, depthTest: false, transparent: true });
  const ghosts = PROGRAM.map((ex) => {
    const geo = new LineGeometry();
    geo.setPositions(ex.ghost().flatMap((p) => [p.x, p.y, p.z]));
    const line = new Line2(geo, ghostMat);
    line.computeLineDistances(); line.renderOrder = 9; line.visible = false; scene.add(line); return line;
  });

  // Laptop on a small table in front of the person: keyboard towards them, screen facing them.
  const TX = 1.6, TY = 0.62;
  const metal = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.35, metalness: 0.6 });
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.022, 0.48), metal);
  base.position.set(TX, TY + 0.011, 0); base.castShadow = true; scene.add(base);
  const screenCanvas = document.createElement('canvas');
  screenCanvas.width = 256; screenCanvas.height = 176;
  const screenTex = new THREE.CanvasTexture(screenCanvas);
  screenTex.colorSpace = THREE.SRGBColorSpace;
  // BoxGeometry face order: +x, −x, +y, −y, +z, −z → the −x face (towards the person) is the screen.
  const lid = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.32, 0.48), [metal, new THREE.MeshBasicMaterial({ map: screenTex }), metal, metal, metal, metal]);
  const lidPivot = new THREE.Group();
  lidPivot.position.set(TX + 0.17, TY + 0.022, 0);
  lidPivot.rotation.z = -0.22;
  lid.position.set(0, 0.16, 0); lid.castShadow = true; lidPivot.add(lid);
  const camDot = new THREE.Mesh(new THREE.SphereGeometry(0.007, 8, 8), new THREE.MeshBasicMaterial({ color: 0x22c55e }));
  camDot.position.set(-0.011, 0.305, 0); lidPivot.add(camDot);
  scene.add(lidPivot);
  const stand = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, TY, 16), new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.5 }));
  stand.position.set(TX, TY / 2, 0); stand.castShadow = true; scene.add(stand);
  const top = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.02, 32), new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.6 }));
  top.position.set(TX, TY - 0.01, 0); top.castShadow = true; top.receiveShadow = true; scene.add(top);

  const repsEl = host.querySelector<HTMLElement>('.h3-reps')!;
  const nameEl = host.querySelector<HTMLElement>('.h3-name');
  const angleEl = host.querySelector<HTMLElement>('.h3-angle')!;
  const cueEl = host.querySelector<HTMLElement>('.h3-cue')!;

  const applyTheme = () => { floorMat.color = cssColor('--bg', isDark() ? '#0c0a09' : '#fafaf9').lerp(new THREE.Color(0x3b82f6), isDark() ? 0.08 : 0.06); };
  applyTheme();
  new MutationObserver(applyTheme).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  const resize = () => {
    const w = host.clientWidth, h = host.clientHeight;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
    skelMat.resolution.set(w, h); ghostMat.resolution.set(w, h); // screen-space line widths
  };
  new ResizeObserver(resize).observe(host);
  resize();

  const tmp = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const place = (mesh: THREE.Mesh, a: V, b: V) => {
    mesh.position.copy(a).add(b).multiplyScalar(0.5);
    mesh.scale.set(1, Math.max(0.001, a.distanceTo(b)), 1);
    mesh.quaternion.setFromUnitVectors(up, tmp.copy(b).sub(a).normalize());
  };

  function drawScreen(b: Body, ex: Exercise) {
    const g = screenCanvas.getContext('2d')!;
    g.fillStyle = '#0b1220'; g.fillRect(0, 0, 256, 176);
    // The −x face is seen mirrored: side view maps x mirrored; front view maps z (lateral).
    const map = (v: V) => (ex.screen === 'side' ? [192 - v.x * 150, 168 - v.y * 85] : [128 + v.z * 150, 168 - v.y * 85]) as [number, number];
    const line = (pts: V[], color: string, dash = false) => {
      g.strokeStyle = color; g.lineWidth = 5; g.lineCap = 'round'; g.lineJoin = 'round'; g.setLineDash(dash ? [9, 7] : []);
      g.beginPath(); pts.forEach((p, i) => { const [x, y] = map(p); if (i) g.lineTo(x, y); else g.moveTo(x, y); }); g.stroke();
    };
    line(ex.ghost(), '#22c55e', true);
    const c = '#60a5fa';
    line([b.toeR, b.ankleR, b.kneeR, b.hipR, b.pelvis, b.hipL, b.kneeL, b.ankleL], c);
    line([b.pelvis, b.chest, b.neck], c);
    line([b.wrL, b.elL, b.shL, b.shR, b.elR, b.wrR], c);
    const [hx, hy] = map(b.head); g.fillStyle = c; g.beginPath(); g.arc(hx, hy, 9, 0, Math.PI * 2); g.fill();
    screenTex.needsUpdate = true;
  }

  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let visible = true;
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; }).observe(host);
  const t0 = performance.now();

  function frame(now: number) {
    // The first animation timestamp can precede t0 slightly: clamp so the index never goes negative.
    const t = reduce ? REP_S * 0.5 : Math.max(0, (now - t0) / 1000);
    const repIndex = Math.floor(t / REP_S);
    const exIndex = Math.floor(repIndex / REPS) % PROGRAM.length;
    const rep = repIndex % REPS;
    const ex = PROGRAM[exIndex];
    const phase = (1 - Math.cos(((t % REP_S) / REP_S) * 2 * Math.PI)) / 2; // 0 rest → 1 peak → 0
    const wrongRep = !reduce && rep === WRONG_REP[exIndex];
    const amount = ex.rest + phase * ((wrongRep ? ex.wrongTo : ex.target) - ex.rest);
    const wrong = amount > ex.limit;
    const b = ex.body(amount);

    clay.color.lerp(wrong ? BAD : GOOD, 0.25);
    clay.emissive.copy(clay.color).multiplyScalar(0.12);
    for (const l of limbs) place(l.mesh, l.a(b), l.b(b));
    head.position.copy(b.head);
    pix.position.copy(b.head).add(v3(0.105, 0, 0));

    skelGeo.setPositions([b.toeR, b.ankleR, b.ankleR, b.kneeR, b.kneeR, b.hipR, b.hipR, b.pelvis, b.pelvis, b.hipL, b.hipL, b.kneeL, b.kneeL, b.ankleL, b.ankleL, b.toeL,
      b.pelvis, b.chest, b.chest, b.neck, b.shL, b.shR, b.shL, b.elL, b.elL, b.wrL, b.shR, b.elR, b.elR, b.wrR].flatMap((p) => [p.x, p.y, p.z]));
    [b.ankleL, b.kneeL, b.hipL, b.ankleR, b.kneeR, b.hipR, b.shL, b.elL, b.wrL, b.shR, b.elR, b.wrR].forEach((p, i) => joints[i].position.copy(p));
    ghosts.forEach((g, i) => { g.visible = i === exIndex; });
    drawScreen(b, ex);

    const orbit = reduce ? 0.6 : 0.6 + Math.sin(t * 0.22) * 0.2;
    camera.position.set(0.8 + Math.sin(orbit) * 5.2, 1.55, Math.cos(orbit) * 5.2);
    camera.lookAt(0.8, 0.86, 0);

    const js = ex.joint(b).clone().project(camera);
    angleEl.style.left = `${((js.x + 1) / 2) * 100}%`;
    angleEl.style.top = `${((1 - js.y) / 2) * 100}%`;
    angleEl.textContent = `${Math.round(amount)}°`;
    angleEl.classList.toggle('on-target', !wrong && amount >= ex.target - 6);
    angleEl.classList.toggle('wrong', wrong);
    if (nameEl) nameEl.textContent = ex.name;
    repsEl.innerHTML = `${rep + 1}<span> / ${REPS}</span>`;
    cueEl.textContent = wrong ? ex.cueBad : ex.cueGood;
    cueEl.classList.toggle('wrong', wrong);
    cueEl.classList.toggle('show', wrong || phase > 0.86);

    renderer.render(scene, camera);
  }

  if (reduce) { frame(performance.now()); return; }
  // Steady 30 FPS: skip display refreshes that arrive sooner than one frame interval.
  let last = 0;
  renderer.setAnimationLoop((now) => {
    if (!visible || now - last < 1000 / FPS - 1) return;
    last = now;
    frame(now);
  });
}

try {
  if (!host || !(window.WebGL2RenderingContext || window.WebGLRenderingContext)) throw new Error('no WebGL');
  init();
} catch (e) {
  console.warn('3D hero unavailable, showing the 2D illustration', e);
  fallback?.classList.remove('hidden');
}
