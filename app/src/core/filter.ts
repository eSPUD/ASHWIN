// One-Euro filter (Casiez et al., CHI 2012) for per-angle smoothing, plus a rolling
// jitter estimate (SD of raw − filtered over a short window) used by the δ model.
export class OneEuro {
  private xPrev: number | null = null;
  private dxPrev = 0;
  private tPrev = 0;
  constructor(private minCutoff = 1.2, private beta = 0.02, private dCutoff = 1.0) {}
  private static alpha(cutoff: number, dt: number) {
    const tau = 1 / (2 * Math.PI * cutoff);
    return 1 / (1 + tau / dt);
  }
  filter(x: number, tSec: number): number {
    if (this.xPrev === null || !Number.isFinite(this.xPrev)) {
      this.xPrev = x; this.tPrev = tSec; return x;
    }
    const dt = Math.max(1e-3, tSec - this.tPrev);
    const dx = (x - this.xPrev) / dt;
    const aD = OneEuro.alpha(this.dCutoff, dt);
    const dxHat = aD * dx + (1 - aD) * this.dxPrev;
    const cutoff = this.minCutoff + this.beta * Math.abs(dxHat);
    const a = OneEuro.alpha(cutoff, dt);
    const xHat = a * x + (1 - a) * this.xPrev;
    this.xPrev = xHat; this.dxPrev = dxHat; this.tPrev = tSec;
    return xHat;
  }
  reset() { this.xPrev = null; this.dxPrev = 0; }
}

export class RollingSd {
  private buf: number[] = [];
  constructor(private size = 15) {}
  push(x: number): number {
    if (Number.isFinite(x)) {
      this.buf.push(x);
      if (this.buf.length > this.size) this.buf.shift();
    }
    return this.value();
  }
  value(): number {
    const n = this.buf.length;
    if (n < 3) return 0;
    const m = this.buf.reduce((a, b) => a + b, 0) / n;
    return Math.sqrt(this.buf.reduce((a, b) => a + (b - m) ** 2, 0) / (n - 1));
  }
  reset() { this.buf = []; }
}
