// Live verbal coaching during a set. Deterministic and grounded in the same measurements and
// error bands as the verdict, and rate-limited so it never talks over itself. The VLM is not
// used here: at ~2 s per call it is too slow for in-movement cues.
import { ExerciseDef } from './exercises';
import { MEASURES, MeasureId, MeasureKey, Side, key } from './kinematics';
import { ActiveRule } from './protocol';
import { FrameState, RepSummary } from './recorder';
import { TargetAngle } from './target';
import { HOLD_GRACE_S } from './rules';

export type CueId =
  | 'safety_over' | 'view_turn' | 'view_visible' | 'safety_near' | 'form'
  | 'target_hit' | 'hold' | 'hold_done' | 'count' | 'last_one' | 'undershoot' | 'pace';

export interface Cue { id: CueId; text: string; priority: number; interrupt: boolean }

const PRIORITY: Record<CueId, number> = {
  safety_over: 100, view_turn: 80, view_visible: 80, safety_near: 70, form: 60,
  last_one: 45, hold: 42, target_hit: 40, hold_done: 35, count: 30, undershoot: 20, pace: 10,
};
const COOLDOWN_S: Record<CueId, number> = {
  safety_over: 3, view_turn: 6, view_visible: 6, safety_near: 4, form: 6,
  last_one: 0, hold: 2, target_hit: 4, hold_done: 2, count: 0, undershoot: 8, pace: 10,
};
/** Break between repetitions (s): the coach counts it down and says "go". */
export const REST_S = 10;
/** Say "hold it" once the patient has paused this long at the end of the range (s). */
export const HOLD_PROMPT_S = 0.4;
/** Minimum silence between non-interrupting cues (s). */
export const GLOBAL_GAP_S = 1.8;
/** A view or pace problem must persist this long before it is mentioned (s). */
export const PERSIST_S = 1.0;

const NUM = ['zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen'];

export interface CueOptions {
  exercise: ExerciseDef;
  rules: ActiveRule[];
  targets: TargetAngle[];
  side: Side;
  minReps?: number;
  /** Seconds to hold the end position each rep ("time at position"). */
  holdS?: number;
  /** Don't ask for more depth or height (e.g. targets lowered today because of pain). */
  noDeeper?: boolean;
}

export class CueEngine {
  private lastSpoken = -Infinity;
  private lastById = new Map<CueId, number>();
  private perRep = new Set<CueId>();
  private since = new Map<string, number>();
  private repPeak = NaN;

  constructor(private o: CueOptions) {}

  private k(m: MeasureId): MeasureKey { return key(m, MEASURES[m].axial ? 'left' : this.o.side); }

  /** True once `cond` has held continuously for PERSIST_S. */
  private persisted(name: string, cond: boolean, t: number): boolean {
    if (!cond) { this.since.delete(name); return false; }
    if (!this.since.has(name)) this.since.set(name, t);
    return t - this.since.get(name)! >= PERSIST_S;
  }

  private words() {
    const v = this.o.exercise.view, m = this.o.exercise.primary;
    const deep = m === 'knee_flexion' || m === 'hip_flexion';
    return {
      over: deep ? 'Too deep. Come back up.' : m === 'shoulder_abduction' ? 'Too high. Lower your arm.' : 'Too far. Ease back.',
      near: deep ? "That's deep enough." : "That's high enough.",
      under: this.o.targets.find((t) => t.measure === m)?.stat === 'min' ? 'Straighten a little more next time.' : deep ? 'A bit deeper next time.' : 'A bit higher next time.',
      turn: v === 'side' ? 'Turn side-on to the camera.' : 'Face the camera.',
    };
  }

  /** Pick the highest-priority eligible cue, honouring cooldowns and the global gap. */
  private choose(cands: Omit<Cue, 'priority' | 'interrupt'>[], t: number): Cue | null {
    const ok = cands
      // "Relax back to the start" ends the hold, so it cuts in rather than wait its turn.
      .map((c) => ({ ...c, priority: PRIORITY[c.id], interrupt: c.id === 'safety_over' || c.id === 'hold_done' }))
      .filter((c) => t - (this.lastById.get(c.id) ?? -Infinity) >= COOLDOWN_S[c.id])
      .filter((c) => c.interrupt || t - this.lastSpoken >= GLOBAL_GAP_S)
      .sort((a, b) => b.priority - a.priority);
    const c = ok[0];
    if (!c) return null;
    this.lastSpoken = t;
    this.lastById.set(c.id, t);
    return c;
  }

  frame(fs: FrameState): Cue | null {
    const t = fs.t;
    const w = this.words();
    const cands: Omit<Cue, 'priority' | 'interrupt'>[] = [];
    const ex = this.o.exercise;
    const prim = fs.filtered[this.k(ex.primary)];
    if (prim && fs.repActive) this.repPeak = Number.isFinite(this.repPeak) ? Math.max(this.repPeak, prim.value) : prim.value;

    // Safety and form limits, using the same ± band as the gate.
    for (const r of this.o.rules) {
      if (!r.measure || r.limit_deg === undefined) continue;
      if (r.type !== 'precaution_ceiling' && r.type !== 'precaution_floor' && r.type !== 'form_limit') continue;
      const f = fs.filtered[this.k(r.measure)];
      if (!f || f.delta.hardAbstain) continue;
      const lo = f.value - f.delta.delta, hi = f.value + f.delta.delta;
      if (r.type === 'precaution_ceiling') {
        if (lo > r.limit_deg) cands.push({ id: 'safety_over', text: w.over });
        else if (hi > r.limit_deg && !this.perRep.has('safety_near')) cands.push({ id: 'safety_near', text: w.near });
      } else if (r.type === 'precaution_floor') {
        if (hi < r.limit_deg) cands.push({ id: 'safety_over', text: "Don't cross your midline. Bring the leg back out." });
      } else if (lo > r.limit_deg) {
        cands.push({ id: 'form', text: ex.view === 'side' ? 'Keep your chest up.' : 'Stay upright. No leaning.' });
      }
    }

    // View and visibility problems that persist.
    const pk = prim?.delta.hardAbstain;
    if (this.persisted('oop', pk === 'out_of_plane' || (!!prim && prim.oop > 25), t)) cands.push({ id: 'view_turn', text: w.turn });
    // Operated limb hidden but the other one clearly visible in side view: they face the wrong way.
    const otherSide: Side = this.o.side === 'left' ? 'right' : 'left';
    const otherVis = MEASURES[ex.primary].axial ? undefined : fs.filtered[key(ex.primary, otherSide)]?.vis;
    const hidden = !prim || pk === 'low_visibility' || pk === 'not_detected';
    const wrongWay = hidden && ex.view === 'side' && (otherVis ?? 0) >= 0.7;
    if (this.persisted('vis', hidden, t)) {
      cands.push(wrongWay
        ? { id: 'view_visible', text: `Turn around so your ${this.o.side} leg is nearest the camera.` }
        : { id: 'view_visible', text: 'Step back so I can see all of you, including your feet.' });
    }
    if (this.persisted('jitter', prim?.delta.dominant === 'jitter', t)) cands.push({ id: 'pace', text: 'Nice and slow.' });

    // Target reached (once per rep, and only if no limit is being approached).
    const need = this.o.holdS ?? 0;
    const safe = !cands.some((c) => c.id.startsWith('safety'));
    const tgt = this.o.targets.find((x) => x.measure === ex.primary);
    if (tgt && prim && fs.repActive && !this.perRep.has('target_hit') && safe) {
      const reached = tgt.stat === 'max' ? prim.value >= tgt.value - 5 : prim.value <= tgt.value + 5;
      if (reached) cands.push({ id: 'target_hit', text: need ? "That's the spot. Hold it." : "Good, that's the spot." });
    }
    // Time at position: prompt the hold at the end of the range, then release it when done.
    if (need && fs.repActive && safe) {
      if (fs.holdS >= HOLD_PROMPT_S && fs.holdS < need && !this.perRep.has('hold') && !this.perRep.has('target_hit')) cands.push({ id: 'hold', text: 'Hold it there.' });
      if (fs.holdS >= need && !this.perRep.has('hold_done')) cands.push({ id: 'hold_done', text: 'Good. Now relax back to the start.' });
    }

    const c = this.choose(cands, t);
    if (c && (c.id === 'safety_near' || c.id === 'target_hit' || c.id === 'hold' || c.id === 'hold_done')) this.perRep.add(c.id);
    if (c?.id === 'target_hit' && need) this.perRep.add('hold');
    return c;
  }

  /**
   * Called when a repetition completes: how many reps are done, a nudge if the rep fell short,
   * and (unless the set is complete) the break before the next one.
   */
  rep(count: number, rep: RepSummary, t: number, restS = 0): Cue | null {
    const min = this.o.minReps;
    const n = NUM[count] ?? String(count);
    const done = `${n} ${count === 1 ? 'rep' : 'reps'} done.`;
    const finished = !!min && count >= min;
    let id: CueId = 'count';
    let text = done;
    if (min && count === min - 1) { id = 'last_one'; text = `${done} One more to go.`; }
    else if (finished) text = `${n}. All done.`;
    const tgt = this.o.targets.find((x) => x.measure === this.o.exercise.primary);
    const short = !this.o.noDeeper && tgt?.stat === 'max' && Number.isFinite(this.repPeak) && this.repPeak < tgt.value - 10
      && !this.perRep.has('target_hit') && !this.perRep.has('safety_near');
    const need = this.o.holdS ?? 0;
    const quick = need > 0 && rep.holdS !== undefined && rep.holdS < need - HOLD_GRACE_S;
    if ((short || quick) && t - (this.lastById.get('undershoot') ?? -Infinity) >= COOLDOWN_S.undershoot) {
      const nudge = short ? this.words().under : `Hold ${need === 1 ? 'one second' : `${need} seconds`} at the end.`;
      text = `${text.endsWith('.') ? text : text + '.'} ${nudge}`;
      this.lastById.set('undershoot', t);
    }
    if (restS > 0 && !finished) text += ` Rest for ${NUM[restS]?.toLowerCase() ?? restS} seconds.`;
    this.perRep.clear();
    this.repPeak = NaN;
    // Counts are short and expected, so they pass the global gap (but never interrupt).
    this.lastSpoken = t;
    this.lastById.set(id, t);
    return { id, text, priority: PRIORITY[id], interrupt: false };
  }
}

/**
 * Glow state for visual feedback, using the same ± band as the gate and the spoken cues:
 * 'bad' when any precaution, floor or form limit is crossed beyond the measurement error,
 * 'good' when the patient is tracked and inside every limit, 'none' when nothing is measured.
 */
export function limitState(fs: FrameState, rules: ActiveRule[], side: Side): 'good' | 'bad' | 'none' {
  let measured = false;
  for (const r of rules) {
    if (!r.measure || r.limit_deg === undefined) continue;
    if (r.type !== 'precaution_ceiling' && r.type !== 'precaution_floor' && r.type !== 'form_limit') continue;
    const f = fs.filtered[key(r.measure, MEASURES[r.measure].axial ? 'left' : side)];
    if (!f || f.delta.hardAbstain) continue;
    measured = true;
    const lo = f.value - f.delta.delta, hi = f.value + f.delta.delta;
    if (r.type === 'precaution_floor' ? hi < r.limit_deg : lo > r.limit_deg) return 'bad';
  }
  return measured || Object.keys(fs.filtered).length ? 'good' : 'none';
}
