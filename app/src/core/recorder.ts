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
  private active = false;
  private activeSince = 0;
  private windowStart: number | null = null;
  private peak = NaN;
  private model: DeltaModel;

  constructor(private o: RecorderOptions) {
    this.model = o.deltaModel ?? SEED_MODEL;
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
    const state: FrameState = { t: f.t, filtered: {}, repActive: this.active, primaryValue: NaN };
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
      const val = this.filters.get(k)!.filter(corrected, f.t);
      const sd = this.jitter.get(k)!.push(corrected - val);
      const d = computeDelta({ measure, value: val, vis: raw.vis, oopDeg: oop, jitterSd: sd }, this.model);
      this.trackers.get(k)!.push({ value: val, delta: d, t: f.t });
      state.filtered[k] = { value: val, delta: d, vis: raw.vis, oop };
    }

    if (this.o.externalSegmentation) return state;
    const ex = this.o.exercise;
    const pk = MEASURES[ex.primary].axial ? key(ex.primary, 'left') : key(ex.primary, this.o.primarySide);
    const p = state.filtered[pk]?.value ?? NaN;
    state.primaryValue = p;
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
        }
      }
    }
    state.repActive = this.active;
    return state;
  }

  /** External segmentation: discard extremes gathered so far (e.g. filter pre-roll). */
  beginRep(t: number) {
    this.trackers = new Map([...this.trackers.keys()].map((k) => [k, new Tracker()]));
    this.windowStart = t;
  }

  /** External segmentation: close the current repetition at time t. */
  endRep(t: number): RepSummary {
    this.closeRep(t);
    return this.reps[this.reps.length - 1];
  }

  private closeRep(t: number) {
    const extremes: RepSummary['extremes'] = {};
    for (const [k, tr] of this.trackers) if (tr.ex) extremes[k] = tr.ex;
    const rep: RepSummary = { index: this.reps.length, tStart: this.windowStart ?? t, tEnd: t, extremes };
    this.reps.push(rep);
    this.trackers = new Map([...this.trackers.keys()].map((k) => [k, new Tracker()]));
    this.windowStart = t;
    this.o.onRep?.(rep);
  }
}
