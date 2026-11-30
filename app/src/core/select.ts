// Multiple people in view: follow only the nearest person (the patient), ignore the rest.
// "Nearest" = largest body in the image (torso length), since a person closer to the camera
// appears bigger. To avoid jumping to someone walking past,
// the previously tracked person is kept while they are still about as large as the nearest one.

export interface Pt { x: number; y: number; visibility?: number }
export interface Pick { index: number; others: number; center: { x: number; y: number } | null }


/**
 * Apparent body size and hip centre of one person. Size = torso length (mid-shoulder to mid-hip,
 * normalised): always in view and scales with distance, unlike a bounding box, which shrinks
 * when the near person's feet are cropped out of the frame.
 */
export function bodySize(lms: Pt[]): { area: number; center: { x: number; y: number } } {
  const ls = lms[11], rs = lms[12], lh = lms[23], rh = lms[24];
  const center = { x: (lh.x + rh.x) / 2, y: (lh.y + rh.y) / 2 };
  const sh = { x: (ls.x + rs.x) / 2, y: (ls.y + rs.y) / 2 };
  return { area: Math.hypot(sh.x - center.x, sh.y - center.y), center };
}

/**
 * Pick the person to coach. `prev` is the hip centre tracked last frame (normalised).
 * Stickiness: keep the previous person if they are within `stickDist` of where they were and
 * at least `stickRatio` of the largest body's size.
 */
export function pickNearest(people: Pt[][], prev: { x: number; y: number } | null, stickDist = 0.12, stickRatio = 0.7): Pick {
  if (!people.length) return { index: -1, others: 0, center: null };
  const sizes = people.map(bodySize);
  let best = 0;
  sizes.forEach((s, i) => { if (s.area > sizes[best].area) best = i; });
  if (prev) {
    let near = -1, nearD = Infinity;
    sizes.forEach((s, i) => { const d = Math.hypot(s.center.x - prev.x, s.center.y - prev.y); if (d < nearD) { nearD = d; near = i; } });
    if (near >= 0 && nearD <= stickDist && sizes[near].area >= stickRatio * sizes[best].area) best = near;
  }
  return { index: best, others: people.length - 1, center: sizes[best].center };
}
