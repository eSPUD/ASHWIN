// Simulated clock for demos: the app's "now" is a moment between 1 and 25 November 2026 that
// then runs forward in real time. Used for today's set counts and session-log timestamps.

export const SIM_MIN = new Date(2026, 10, 1, 0, 0, 0);     // 1 Nov 2026, 00:00 (local time)
export const SIM_MAX = new Date(2026, 10, 25, 23, 59, 59); // 25 Nov 2026, 23:59
export const SIM_KEY = 'ashwin:simclock';

export interface SimState { start: number; anchor: number } // simulated ms at real time `anchor`

export const clampSim = (ms: number) => Math.min(SIM_MAX.getTime(), Math.max(SIM_MIN.getTime(), ms));

/** A random daytime moment (08:00–19:59) within the range. */
export function randomSimStart(rng: () => number = Math.random): number {
  const days = Math.round((SIM_MAX.getTime() - SIM_MIN.getTime()) / 86_400_000);
  const d = new Date(SIM_MIN);
  d.setDate(1 + Math.floor(rng() * days));
  d.setHours(8 + Math.floor(rng() * 12), Math.floor(rng() * 60), 0, 0);
  return clampSim(d.getTime());
}

type Store = Pick<Storage, 'getItem' | 'setItem'>;
const store = (): Store | undefined => (typeof localStorage === 'undefined' ? undefined : localStorage);

export function loadSim(s: Store | undefined = store(), realNow = Date.now(), rng?: () => number): SimState {
  try {
    const raw = s?.getItem(SIM_KEY);
    if (raw) {
      const v = JSON.parse(raw) as SimState;
      if (Number.isFinite(v.start) && Number.isFinite(v.anchor)) return { start: clampSim(v.start), anchor: v.anchor };
    }
  } catch { /* ignore */ }
  const fresh = { start: randomSimStart(rng), anchor: realNow };
  s?.setItem(SIM_KEY, JSON.stringify(fresh));
  return fresh;
}

/** Set the simulated time to `ms` (clamped to 1–25 Nov) from now on. */
export function setSim(ms: number, s: Store | undefined = store(), realNow = Date.now()): SimState {
  const v = { start: clampSim(ms), anchor: realNow };
  s?.setItem(SIM_KEY, JSON.stringify(v));
  return v;
}

/** The app's current (simulated) time. */
export function simNow(s: Store | undefined = store(), realNow = Date.now()): Date {
  const v = loadSim(s, realNow);
  return new Date(v.start + (realNow - v.anchor));
}

/** Local date key YYYY-MM-DD of the simulated day. */
export function simDayKey(d: Date = simNow()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
