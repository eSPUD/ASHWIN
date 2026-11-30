// Minimal 3-vector helpers. 2D image-space points use z = 0.
export interface V3 { x: number; y: number; z: number }

export const v = (x: number, y: number, z = 0): V3 => ({ x, y, z });
export const sub = (a: V3, b: V3): V3 => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
export const add = (a: V3, b: V3): V3 => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
export const scale = (a: V3, s: number): V3 => ({ x: a.x * s, y: a.y * s, z: a.z * s });
export const mid = (a: V3, b: V3): V3 => scale(add(a, b), 0.5);
export const dot = (a: V3, b: V3): number => a.x * b.x + a.y * b.y + a.z * b.z;
export const norm = (a: V3): number => Math.sqrt(dot(a, a));
export const unit = (a: V3): V3 => {
  const n = norm(a);
  return n < 1e-9 ? { x: 0, y: 0, z: 0 } : scale(a, 1 / n);
};
export const DEG = 180 / Math.PI;

/** Unsigned angle between two vectors, degrees in [0, 180]. */
export function angleBetween(a: V3, b: V3): number {
  const na = norm(a), nb = norm(b);
  if (na < 1e-9 || nb < 1e-9) return NaN;
  const c = Math.max(-1, Math.min(1, dot(a, b) / (na * nb)));
  return Math.acos(c) * DEG;
}

/** Interior angle at vertex b of the chain a-b-c, degrees. */
export const jointAngle = (a: V3, b: V3, c: V3): number => angleBetween(sub(a, b), sub(c, b));

/** Remove the component of a along unit vector u. */
export const orthogonalize = (a: V3, u: V3): V3 => sub(a, scale(u, dot(a, u)));
