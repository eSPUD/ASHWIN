import { describe, expect, it } from 'vitest';
import { computeMeasures, bodyYawDeg, Skeleton, Joint } from '../src/core/kinematics';
import { v } from '../src/core/vec';

const J = (x: number, y: number, z = 0): Joint => ({ ...v(x, y, z), vis: 1 });
// Image space (y down). Standing person facing camera, left side on image right.
function standing(): Skeleton {
  return {
    left: { shoulder: J(120, 100), elbow: J(125, 160), wrist: J(125, 220), hip: J(115, 250), knee: J(115, 350), ankle: J(115, 450) },
    right: { shoulder: J(80, 100), elbow: J(75, 160), wrist: J(75, 220), hip: J(85, 250), knee: J(85, 350), ankle: J(85, 450) },
    up: v(0, -1, 0),
  };
}

describe('kinematics', () => {
  it('standing straight gives ~0 knee/hip flexion and ~0 trunk lean', () => {
    const m = computeMeasures(standing());
    expect(Math.abs(m['knee_flexion:left']!.value)).toBeLessThan(1);
    expect(Math.abs(m['hip_flexion:left']!.value)).toBeLessThan(5);
    expect(m['trunk_lean:left']!.value).toBeLessThan(5);
    expect(Math.abs(m['hip_abduction:left']!.value)).toBeLessThan(5);
  });
  it('90° knee bend in side view reads 90°', () => {
    const s = standing();
    s.left.knee = J(115, 350); s.left.ankle = J(215, 350); // shank horizontal
    expect(computeMeasures(s)['knee_flexion:left']!.value).toBeCloseTo(90, 0);
  });
  it('hip abduction is positive moving outward and negative crossing midline', () => {
    const s = standing();
    s.left.knee = J(115 + 100 * Math.tan((20 * Math.PI) / 180), 350); // 20° outward (left is +x here)
    expect(computeMeasures(s)['hip_abduction:left']!.value).toBeCloseTo(20, 0);
    s.left.knee = J(115 - 100 * Math.tan((15 * Math.PI) / 180), 350);
    expect(computeMeasures(s)['hip_abduction:left']!.value).toBeCloseTo(-15, 0);
  });
  it('arm raised to horizontal reads 90° shoulder abduction', () => {
    const s = standing();
    s.left.elbow = J(180, 100);
    expect(Math.abs(computeMeasures(s)['shoulder_abduction:left']!.value - 90)).toBeLessThan(3);
  });
  it('body yaw: 0 facing camera, ~90 side-on', () => {
    const front: Skeleton = { ...standing(), left: { ...standing().left, hip: J(0.1, 0, 0), shoulder: J(0.18, -0.5, 0) }, right: { ...standing().right, hip: J(-0.1, 0, 0), shoulder: J(-0.18, -0.5, 0) } };
    expect(bodyYawDeg(front)).toBeLessThan(1);
    const side: Skeleton = { ...front, left: { ...front.left, hip: J(0, 0, 0.1), shoulder: J(0, -0.5, 0.18) }, right: { ...front.right, hip: J(0, 0, -0.1), shoulder: J(0, -0.5, -0.18) } };
    expect(bodyYawDeg(side)).toBeGreaterThan(89);
  });
});
