// Turns a stream of per-frame measures into repetitions with per-rep extremes and
// their uncertainty bands. Shared by the live webcam loop, clip mode, and evaluation.
import { FrameMeasures, MeasureId, MeasureKey, Side, key, MEASURES, outOfPlaneDeg } from './kinematics';
import { ExerciseDef } from './exercises';
import { DeltaModel, DeltaResult, HardAbstain, SEED_MODEL, computeDelta } from './uncertainty';
import { OneEuro, RollingSd } from './filter';

export interface Sample { value: number; delta: DeltaResult; t: number }

export interface Extremes {
  max: Sample; min: Sample;
  /** Largest value+δ and value−δ (ceiling gate), smallest value+δ and value−δ (floor gate). */
  maxUpper: Sample; maxLower: Sample; minUpper: Sample; minLower: Sample;
  n: number; nHard: number; hardCauses: Partial<Record<HardAbstain, number>>;
}

export interface RepSummary {
  index: number; tStart: number; tEnd: number;
  extremes: Partial<Record<MeasureKey, Extremes>>;
  /** Longest time (s) the primary angle was held still at the end of its range in this rep. */
  holdS?: number;
}

export interface FrameInput {
  t: number; // seconds
  measures: FrameMeasures; // raw angles
  yawDeg: number; // body yaw from world landmarks (0 front, 90 side)
}

export interface FrameState {
  t: number;
  filtered: Partial<Record<MeasureKey, { value: number; delta: DeltaResult; vis: number; oop: number }>>;
  repActive: boolean;
  primaryValue: number;
  /** Seconds held still at the end of the range so far (0 when moving or not at end range). */
  holdS: number;
}

class Tracker {
  ex: Extremes | null = null;
  push(s: Sample) {
    const up = s.value + s.delta.delta, lo = s.value - s.delta.delta;
    if (s.delta.hardAbstain) {
      if (!this.ex) return this.initHard(s);
      this.ex.n++; this.ex.nHard++;
      this.ex.hardCauses[s.delta.hardAbstain] = (this.ex.hardCauses[s.delta.hardAbstain] ?? 0) + 1;
      return;
    }
    if (!this.ex || !Number.isFinite(this.ex.max.value)) {
      const prev = this.ex;
      this.ex = { max: s, min: s, maxUpper: s, maxLower: s, minUpper: s, minLower: s, n: (prev?.n ?? 0) + 1, nHard: prev?.nHard ?? 0, hardCauses: prev?.hardCauses ?? {} };
      return;
    }
    const e = this.ex;
    e.n++;
    if (s.value > e.max.value) e.max = s;
    if (s.value < e.min.value) e.min = s;
    if (up > e.maxUpper.value + e.maxUpper.delta.delta) e.maxUpper = s;
    if (lo > e.maxLower.value - e.maxLower.delta.delta) e.maxLower = s;
    if (up < e.minUpper.value + e.minUpper.delta.delta) e.minUpper = s;
    if (lo < e.minLower.value - e.minLower.delta.delta) e.minLower = s;
  }
  private initHard(s: Sample) {
    const nan: Sample = { value: NaN, delta: s.delta, t: s.t };
    this.ex = { max: nan, min: nan, maxUpper: nan, maxLower: nan, minUpper: nan, minLower: nan, n: 1, nHard: 1, hardCauses: { [s.delta.hardAbstain!]: 1 } };
  }
}

/**
 * "Time at position": how long the primary angle stays at the end of the rep's range. A frame
 * counts while the angle is within a small window (4°, or 10% of the excursion for large
 * movements) of the deepest or highest point reached so far. Only stretches at the rep's final
 * end point count, so a pause partway through the movement isn't a hold, and the clock restarts
 * while the angle is still moving deeper (by more than the window).
 */
export class HoldTimer {
  private peak = NaN;
  private segStart = NaN; private segEnd = NaN; private segTop = NaN; private segFrom = NaN;
  private segs: { dur: number; top: number }[] = [];
  /** Seconds held so far in the current stretch (0 when away from the end of the range). */
  current = 0;
  constructor(private direction: 'up' | 'down', private rest: number) {}
  private tol(v: number) { return Math.max(4, 0.1 * Math.abs(v - this.rest)); }
  push(v: number, t: number): number {
    if (!Number.isFinite(v)) { this.close(); return (this.current = 0); }
    if (!Number.isFinite(this.peak) || (this.direction === 'up' ? v > this.peak : v < this.peak)) this.peak = v;
    if (Math.abs(v - this.peak) > this.tol(this.peak)) { this.close(); return (this.current = 0); }
    // Still moving towards the end of the range (the peak has moved on): start the hold again.
    if (Number.isFinite(this.segStart) && Math.abs(this.peak - this.segFrom) > this.tol(this.peak)) this.close();
    if (!Number.isFinite(this.segStart)) { this.segStart = t; this.segFrom = this.peak; }
    this.segEnd = t; this.segTop = this.peak;
    return (this.current = t - this.segStart);
  }
  private close() {
    if (Number.isFinite(this.segStart)) this.segs.push({ dur: this.segEnd - this.segStart, top: this.segTop });
    this.segStart = NaN;
  }
  /** Longest hold at the rep's final end point (s). */
  get best(): number {
    const open = Number.isFinite(this.segStart) ? [{ dur: this.segEnd - this.segStart, top: this.segTop }] : [];
    const tol = this.tol(this.peak);
    return Math.max(0, ...[...this.segs, ...open].filter((s) => Math.abs(s.top - this.peak) <= tol).map((s) => s.dur));
  }
  reset() { this.peak = NaN; this.segStart = NaN; this.segs = []; this.current = 0; }
}

/** Frames in the running median used for rep peaks (tolerates glitches up to 2 frames long). */
export const MEDIAN_WINDOW = 5;

/** Median of a short window (upper median for even lengths). */
export function median(win: number[]): number {
  const sorted = [...win].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

export interface RecorderOptions {
  exercise: ExerciseDef;
  primarySide: Side;
  deltaModel?: DeltaModel;
  onRep?: (rep: RepSummary) => void;
  /** Called when the primary measure reaches a new extreme within the active phase. */
  onNewPeak?: (repIndex: number, value: number) => void;
  /** Repetition boundaries come from outside (dataset segmentation); disables detection. */
  externalSegmentation?: boolean;
}

export class SetRecorder {
  reps: RepSummary[] = [];
  private filters = new Map<MeasureKey, OneEuro>();
  private jitter = new Map<MeasureKey, RollingSd>();
  private trackers = new Map<MeasureKey, Tracker>();
  /** Last few raw angles per joint, for the spike-proof running median. */
  private recent = new Map<MeasureKey, number[]>();
  private active = false;
  private activeSince = 0;
  private windowStart: number | null = null;
  private peak = NaN;
  private model: DeltaModel;
  private hold: HoldTimer;

  constructor(private o: RecorderOptions) {
    this.model = o.deltaModel ?? SEED_MODEL;
    this.hold = new HoldTimer(o.exercise.direction, o.exercise.exit);
  }

  private keys(): MeasureKey[] {
    const out: MeasureKey[] = [];
    for (const m of this.o.exercise.tracked) {
      if (MEASURES[m].axial) out.push(key(m, 'left'));
      else out.push(key(m, 'left'), key(m, 'right'));
    }
    return out;
  }

  push(f: FrameInput): FrameState {
    if (this.windowStart === null) this.windowStart = f.t;
    const state: FrameState = { t: f.t, filtered: {}, repActive: this.active, primaryValue: NaN, holdS: 0 };
    for (const k of this.keys()) {
      const raw = f.measures[k];
      const measure = k.split(':')[0] as MeasureId;
      if (!this.filters.has(k)) { this.filters.set(k, new OneEuro()); this.jitter.set(k, new RollingSd(15)); this.trackers.set(k, new Tracker()); }
      const oop = outOfPlaneDeg(measure, f.yawDeg, this.o.exercise.view);
      if (!raw || !Number.isFinite(raw.value)) {
        const d = computeDelta({ measure, value: NaN, vis: 0, oopDeg: oop, jitterSd: 0 }, this.model);
        this.trackers.get(k)!.push({ value: NaN, delta: d, t: f.t });
        continue;
      }
      const corrected = raw.value - (this.model.bias[measure] ?? 0);
      // A 5-frame running median of the raw angle goes before the One-Euro filter, so a one- or
      // two-frame tracking glitch never reaches the rep peak (the safety verdict). On REHAB24-6
      // squats with injected webcam-style glitches the peaks then match the glitch-free run
      // (worst error 15.0° -> 12.6°, the clean value); on clean video peaks move < 0.1°.
      const win = this.recent.get(k) ?? [];
      win.push(corrected);
      if (win.length > MEDIAN_WINDOW) win.shift();
      this.recent.set(k, win);
      const med = median(win);
      const val = this.filters.get(k)!.filter(med, f.t);
      // Shakiness is measured on the same glitch-free signal, so a glitch doesn't widen the band.
      const sd = this.jitter.get(k)!.push(med - val);
      const d = computeDelta({ measure, value: val, vis: raw.vis, oopDeg: oop, jitterSd: sd }, this.model);
      this.trackers.get(k)!.push({ value: val, delta: d, t: f.t });
      state.filtered[k] = { value: val, delta: d, vis: raw.vis, oop };
    }

    const ex = this.o.exercise;
    const pk = MEASURES[ex.primary].axial ? key(ex.primary, 'left') : key(ex.primary, this.o.primarySide);
    const p = state.filtered[pk]?.value ?? NaN;
    state.primaryValue = p;
    if (this.o.externalSegmentation) { state.holdS = this.hold.push(p, f.t); return state; }
    if (Number.isFinite(p)) {
      const beyond = (x: number, thr: number) => (ex.direction === 'up' ? x > thr : x < thr);
      if (!this.active && beyond(p, ex.enter)) {
        this.active = true; this.activeSince = f.t; this.peak = p;
        this.o.onNewPeak?.(this.reps.length, p);
      } else if (this.active) {
        if (beyond(p, this.peak) && Math.abs(p - this.peak) > 1) { this.peak = p; this.o.onNewPeak?.(this.reps.length, p); }
        const back = ex.direction === 'up' ? p < ex.exit : p > ex.exit;
        if (back) {
          this.active = false;
          if (f.t - this.activeSince >= ex.minActiveSec) this.closeRep(f.t);
          else this.hold.reset();
        }
      }
    }
    if (this.active) state.holdS = this.hold.push(p, f.t);
    state.repActive = this.active;
    return state;
  }

  /** External segmentation: discard extremes gathered so far (e.g. filter pre-roll). */
  beginRep(t: number) {
    this.trackers = new Map([...this.trackers.keys()].map((k) => [k, new Tracker()]));
    this.windowStart = t;
    this.hold.reset();
  }

  /** External segmentation: close the current repetition at time t. */
  endRep(t: number): RepSummary {
    this.closeRep(t);
    return this.reps[this.reps.length - 1];
  }

  private closeRep(t: number) {
    const extremes: RepSummary['extremes'] = {};
    for (const [k, tr] of this.trackers) if (tr.ex) extremes[k] = tr.ex;
    const rep: RepSummary = { index: this.reps.length, tStart: this.windowStart ?? t, tEnd: t, extremes, holdS: Math.round(this.hold.best * 10) / 10 };
    this.hold.reset();
    this.reps.push(rep);
    this.trackers = new Map([...this.trackers.keys()].map((k) => [k, new Tracker()]));
    this.windowStart = t;
    this.o.onRep?.(rep);
  }
}
