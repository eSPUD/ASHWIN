// Protocol-aware target posture. For each angle the exercise is about, choose the depth or
// height the patient should aim for. It reaches the card's ROM target when that is safe, and
// stays inside every ceiling by the measurement band δ, so a set that matches the target
// passes the uncertainty gate.
import { MEASURES, MeasureId } from './kinematics';
import { EXERCISES } from './exercises';
import { CompiledProtocol } from './protocol';
import { DeltaModel, SEED_MODEL } from './uncertainty';

export interface TargetAngle {
  measure: MeasureId;
  /** 'max': the peak to aim for; 'min': how far to straighten. */
  stat: 'max' | 'min';
  value: number;
  /** Short patient-facing reason. */
  reason: string;
  limit?: number;
  /** A ceiling to stay under (e.g. back bend after spine surgery) rather than a depth to reach. */
  cap?: boolean;
}

export function targetAngles(p: CompiledProtocol, model: DeltaModel = SEED_MODEL): TargetAngle[] {
  const ex = EXERCISES[p.exercise];
  return (ex.goals ?? []).map((g): TargetAngle | null => {
    const rules = p.rules.filter((r) => r.measure === g.measure);
    if (g.stat === 'min') {
      const t = rules.find((r) => r.type === 'rom_target' && r.stat === 'min')?.target_deg;
      return t !== undefined
        ? { measure: g.measure, stat: 'min', value: t, reason: `straighten to within ${t}°` }
        : { measure: g.measure, stat: 'min', value: g.value, reason: 'default goal' };
    }
    const ceilings = rules.filter((r) => (r.type === 'precaution_ceiling' || r.type === 'form_limit') && r.limit_deg !== undefined);
    // Cap goals only matter when a precaution limits that angle (e.g. no bending after back surgery).
    if (g.cap && !ceilings.some((r) => r.type === 'precaution_ceiling')) return null;
    const base = (L: number) => (g.measure === 'knee_flexion' && L > 100 ? model.kneeDeepBase : model.base[g.measure]);
    let safeMax = Infinity, limit: number | undefined;
    for (const r of ceilings) {
      const s = r.limit_deg! - base(r.limit_deg!);
      if (s < safeMax) { safeMax = s; limit = r.limit_deg; }
    }
    const rom = rules.find((r) => r.type === 'rom_target' && r.stat !== 'min')?.target_deg;
    let value = rom !== undefined ? Math.max(rom, g.value) : g.value;
    let reason = rom !== undefined && rom >= g.value ? `your week-${p.card.post_op_week} target` : 'default goal';
    if (value > safeMax) {
      value = safeMax;
      reason = `${Math.round(limit! - safeMax)}° inside your ${limit}° limit`;
    }
    const [lo] = MEASURES[g.measure].range;
    return { measure: g.measure, stat: 'max', value: Math.max(lo, Math.round(value)), reason, limit, ...(g.cap && { cap: true }) };
  }).filter((x): x is TargetAngle => x !== null);
}
