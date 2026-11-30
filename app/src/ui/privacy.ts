// Face pixelation for identity protection. The face box comes from MediaPipe Pose's own face
// landmarks (0–10: nose, eyes, ears, mouth), so no extra model runs. Applied to the live
// preview, to keyframes sent to the local VLM, and therefore to any screenshot.
import { MpLandmark } from '../core/kinematics';

export interface Box { x: number; y: number; w: number; h: number }

/** Square box (video pixels) covering the head, sized from the face landmarks and the torso. */
export function faceBox(lms: MpLandmark[], W: number, H: number): Box | null {
  const face = lms.slice(0, 11);
  if (face.length < 11) return null;
  const xs = face.map((p) => p.x * W), ys = face.map((p) => p.y * H);
  const cx = xs.reduce((a, b) => a + b, 0) / xs.length;
  const cy = ys.reduce((a, b) => a + b, 0) / ys.length;
  const span = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
  // Head height is roughly half the shoulder–hip distance; this keeps the box large enough
  // even in a side view, where the face landmarks bunch together.
  const midSh = { x: ((lms[11].x + lms[12].x) / 2) * W, y: ((lms[11].y + lms[12].y) / 2) * H };
  const midHip = { x: ((lms[23].x + lms[24].x) / 2) * W, y: ((lms[23].y + lms[24].y) / 2) * H };
  const torso = Math.hypot(midSh.x - midHip.x, midSh.y - midHip.y);
  const size = Math.max(span * 2.4, torso * 0.6, 24);
  return { x: cx - size / 2, y: cy - size * 0.6, w: size, h: size * 1.1 };
}

const small = typeof document !== 'undefined' ? document.createElement('canvas') : null;

/**
 * Pixelate `box` (source pixels) of `source` onto `ctx`, which draws the source scaled by `scale`.
 * `blocks` = mosaic cells across the box (14: fine mosaic, still unrecognisable at webcam resolution).
 */
/** Smallest mosaic cell in source-video pixels: small (distant) faces get fewer, larger cells. */
export const MIN_CELL_PX = 9;

export function pixelate(ctx: CanvasRenderingContext2D, source: CanvasImageSource, box: Box, scale = 1, blocks = 14) {
  if (!small) return;
  const n = Math.max(4, Math.min(blocks, Math.floor(box.w / MIN_CELL_PX)));
  const m = Math.max(1, Math.round((n * box.h) / box.w));
  small.width = n; small.height = m;
  const s = small.getContext('2d')!;
  s.imageSmoothingEnabled = true;
  s.drawImage(source, box.x, box.y, box.w, box.h, 0, 0, n, m);
  const prev = ctx.imageSmoothingEnabled;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(small, 0, 0, n, m, box.x * scale, box.y * scale, box.w * scale, box.h * scale);
  ctx.imageSmoothingEnabled = prev;
}

/** Keeps the last face box alive briefly so a dropped detection frame never reveals the face. */
export class FaceTracker {
  private box: Box | null = null;
  private t = 0;
  constructor(private holdMs = 1000) {}
  update(b: Box | null, now: number) { if (b) { this.box = b; this.t = now; } }
  current(now: number): Box | null {
    if (!this.box) return null;
    if (now - this.t > this.holdMs) return null;
    // Grow the held box while the person is untracked, to cover movement.
    const g = 1 + Math.min(0.5, (now - this.t) / this.holdMs / 2);
    const b = this.box;
    return { x: b.x - (b.w * (g - 1)) / 2, y: b.y - (b.h * (g - 1)) / 2, w: b.w * g, h: b.h * g };
  }
}

/** Face boxes of everyone else in view, each held briefly so a missed detection never reveals a face. */
export class MultiFaceTracker {
  private items: { box: Box; t: number }[] = [];
  constructor(private holdMs = 1000) {}
  update(boxes: Box[], now: number) {
    for (const b of boxes) {
      const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
      const m = this.items.find((it) => Math.hypot(it.box.x + it.box.w / 2 - cx, it.box.y + it.box.h / 2 - cy) < Math.max(b.w, it.box.w));
      if (m) { m.box = b; m.t = now; } else this.items.push({ box: b, t: now });
    }
    this.items = this.items.filter((it) => now - it.t <= this.holdMs);
  }
  /** Boxes to pixelate, excluding any that overlap `exclude` (the patient's own, handled separately). */
  current(): Box[] { return this.items.map((it) => it.box); }
}
