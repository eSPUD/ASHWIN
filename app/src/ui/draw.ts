// Skeleton + angle overlay, used both live and on keyframes sent to the VLM.
import { MpLandmark, MP, MeasureId, Side, MEASURES } from '../core/kinematics';
import { CONNECTIONS } from './pose';

const ANCHOR: Record<MeasureId, keyof typeof MP.left> = {
  knee_flexion: 'knee', hip_flexion: 'hip', hip_abduction: 'hip', shoulder_abduction: 'shoulder', shoulder_flexion: 'shoulder', trunk_lean: 'hip',
};

export interface AngleLabel { measure: MeasureId; side: Side; value: number; delta: number; color: string }

export function drawSkeleton(ctx: CanvasRenderingContext2D, lms: MpLandmark[], w: number, h: number, highlight: Side, labels: AngleLabel[] = []) {
  const lw = Math.max(1.5, w / 320);
  ctx.lineCap = 'round';
  for (const { start, end } of CONNECTIONS) {
    const a = lms[start], b = lms[end];
    if ((a.visibility ?? 1) < 0.3 || (b.visibility ?? 1) < 0.3) continue;
    const onSide = (i: number) => (highlight === 'left' ? i % 2 === 1 : i % 2 === 0) && i > 10;
    ctx.strokeStyle = onSide(start) && onSide(end) ? '#60a5fa' : 'rgba(255,255,255,0.45)';
    ctx.lineWidth = onSide(start) && onSide(end) ? lw * 1.8 : lw;
    ctx.beginPath(); ctx.moveTo(a.x * w, a.y * h); ctx.lineTo(b.x * w, b.y * h); ctx.stroke();
  }
  // Face landmarks (0–10) are drawn too, on top of the mosaic: tracking is unaffected by pixelation.
  for (let i = 0; i < lms.length; i++) {
    const l = lms[i];
    if ((l.visibility ?? 1) < 0.3) continue;
    ctx.fillStyle = (l.visibility ?? 1) < 0.5 ? '#f59e0b' : 'rgba(255,255,255,0.9)';
    ctx.beginPath(); ctx.arc(l.x * w, l.y * h, lw * 1.2, 0, Math.PI * 2); ctx.fill();
  }
  ctx.font = `500 ${Math.max(11, Math.round(w / 48))}px ui-sans-serif, -apple-system, system-ui`;
  ctx.shadowColor = 'rgba(0,0,0,0.6)';
  labels.forEach((lab) => {
    const j = lms[MP[lab.side][ANCHOR[lab.measure]]];
    const x = j.x * w + 12, y = j.y * h - 10 + (lab.measure === 'trunk_lean' ? 26 : 0);
    const txt = `${MEASURES[lab.measure].label} ${Math.round(lab.value)}°${lab.delta ? ` ±${Math.round(lab.delta)}` : ""}`;
    ctx.shadowBlur = 6;
    ctx.fillStyle = lab.color; ctx.fillText(txt, x, y);
    ctx.shadowBlur = 0;
  });
}
