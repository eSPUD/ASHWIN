// Live set dashboard: rep counter (hero number + HUD on the video), set stats, the last spoken
// cue as a caption, and a per-rep column chart of the peak angle with its ± band, the
// protocol target and the safety limit. Status colours always come with a glyph and a word.
import { MEASURES, MeasureId } from '../core/kinematics';

export type RepStatus = 'pass' | 'uncertain' | 'fail' | 'none';

export interface RepPoint { n: number; peak: number; delta: number; status: RepStatus; seconds: number; reachedTarget: boolean; /** Seconds held at the end position. */ hold?: number; held?: boolean; /** Active seconds for this rep (excluding the rest before it). */ dur?: number }

const STATUS: Record<RepStatus, { color: string; glyph: string; word: string }> = {
  pass: { color: '#0ca30c', glyph: '✓', word: 'inside limit' },
  uncertain: { color: '#fab219', glyph: '?', word: 'too close to call' },
  fail: { color: '#d03b3b', glyph: '✕', word: 'past limit' },
  none: { color: 'var(--accent)', glyph: '', word: 'no precaution' },
};

const $ = (id: string) => document.getElementById(id)!;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export class Dashboard {
  private reps: RepPoint[] = [];
  private t0 = 0;
  private tStop = 0;
  private running = false;
  private minReps?: number;
  private measure: MeasureId = 'knee_flexion';
  private stat: 'max' | 'min' = 'max';
  private target?: number;
  private limit?: number;
  private holdGoal?: number;

  reset(o: { minReps?: number; measure: MeasureId; stat: 'max' | 'min'; target?: number; limit?: number; holdGoal?: number }, now: number) {
    Object.assign(this, { reps: [], t0: now, running: true, holdGoal: undefined, ...o });
    this.setCue('');
    this.setHold(0);
    this.render(now);
  }

  /** Live "time at position": a timer on the video while the patient holds the end of the range. */
  setHold(seconds: number) {
    const hud = $('hud-hold');
    const g = this.holdGoal;
    const show = !!g && this.running && seconds >= 0.2;
    hud.classList.toggle('show', show);
    if (!show) return;
    const done = seconds >= g!;
    hud.classList.toggle('done', done);
    hud.querySelector('.hh-time')!.textContent = done ? `${g} s ✓` : `${seconds.toFixed(1)} / ${g} s`;
    (hud.querySelector('.hh-bar i') as HTMLElement).style.width = `${Math.min(100, (100 * seconds) / g!)}%`;
    $('stat-hold').textContent = `${Math.min(seconds, g!).toFixed(1)} / ${g} s`;
  }

  stop(now: number) { this.running = false; this.tStop = now; this.render(now); }

  addRep(p: RepPoint, now: number) { this.reps.push(p); this.render(now); }

  setCue(text: string) {
    $('stat-cue').textContent = text || '—';
    const hud = $('hud-cue');
    hud.textContent = text;
    hud.classList.toggle('show', !!text);
  }

  /** Cheap per-frame update: the clock only. */
  tick(now: number) { if (this.running) $('stat-time').textContent = clock((now - this.t0) / 1000); }

  render(now: number) {
    const n = this.reps.length;
    const goal = this.minReps;
    $('stat-reps').textContent = String(n);
    $('stat-reps-goal').textContent = goal ? `/ ${goal}` : '';
    ($('stat-reps-bar') as HTMLElement).style.width = goal ? `${Math.min(100, (100 * n) / goal)}%` : '0%';
    $('hud-reps').innerHTML = `${n}<span>${goal ? ` / ${goal}` : ''}</span>`;
    $('stat-time').textContent = clock(((this.running ? now : this.tStop) - this.t0) / 1000);
    const durs = this.reps.map((r, i) => r.dur ?? r.seconds - (i ? this.reps[i - 1].seconds : 0));
    $('stat-tempo').textContent = n ? `${(durs.reduce((a, b) => a + b, 0) / n).toFixed(1)} s` : '—';
    const best = n ? (this.stat === 'max' ? Math.max(...this.reps.map((r) => r.peak)) : Math.min(...this.reps.map((r) => r.peak))) : NaN;
    $('stat-peak').textContent = Number.isFinite(best) ? `${Math.round(best)}°` : '—';
    $('stat-peak-label').textContent = `${this.stat === 'max' ? 'Peak' : 'Straightest'} ${MEASURES[this.measure].label}`;
    $('stat-hold-label').textContent = this.holdGoal ? `Hold at end (${this.holdGoal} s)` : 'Hold at end';
    $('stat-hold').textContent = !this.holdGoal ? '—' : n ? `${this.reps.filter((r) => r.held).length} of ${n} reps` : `goal ${this.holdGoal} s`;
    this.chart();
  }

  private chart() {
    const el = $('rep-chart');
    const W = el.clientWidth || 600, H = 150;
    const pad = { l: 34, r: 74, t: 14, b: 22 };
    const ys = [...this.reps.map((r) => r.peak + r.delta), this.target ?? 0, this.limit ?? 0, 60];
    const yMax = Math.ceil((Math.max(...ys) + 5) / 30) * 30;
    const y = (v: number) => pad.t + (H - pad.t - pad.b) * (1 - Math.max(0, v) / yMax);
    const slots = Math.max(this.minReps ?? 0, this.reps.length, 8);
    const slotW = (W - pad.l - pad.r) / slots;
    const bw = Math.min(24, slotW - 2);
    const ticks = Array.from({ length: yMax / 30 + 1 }, (_, i) => i * 30);
    // Reference-line labels sit at the right edge; keep them ≥ 13 px apart (higher value above).
    const labelY = new Map<string, number>();
    const refs = [['limit', this.limit], ['target', this.target]].filter((x): x is [string, number] => x[1] !== undefined).sort((a, b) => b[1] - a[1]);
    let prevY = -Infinity;
    for (const [name, v] of refs) { const ly = Math.max(y(v) + 4, prevY + 13); labelY.set(name, ly); prevY = ly; }
    const ref = (v: number | undefined, cls: string, label: string) =>
      v === undefined ? '' : `<line class="${cls}" x1="${pad.l}" x2="${W - pad.r}" y1="${y(v)}" y2="${y(v)}"/><text class="ref-label" x="${W - pad.r + 6}" y="${labelY.get(label)}">${label} ${Math.round(v)}°</text>`;
    const bars = this.reps.map((r, i) => {
      const cx = pad.l + slotW * (i + 0.5), x = cx - bw / 2, top = y(r.peak), base = y(0);
      const s = STATUS[r.status];
      const h = Math.max(1, base - top), rr = Math.min(4, h);
      const path = `M${x},${base} V${top + rr} Q${x},${top} ${x + rr},${top} H${x + bw - rr} Q${x + bw},${top} ${x + bw},${top + rr} V${base} Z`;
      const tip = `Rep ${r.n}: ${Math.round(r.peak)}° ± ${Math.round(r.delta)}°${r.status !== 'none' ? ` · ${s.glyph} ${s.word}` : ''}${r.reachedTarget ? ' · target reached' : ''}${r.hold !== undefined && this.holdGoal ? ` · held ${r.hold.toFixed(1)} s${r.held ? ' ✓' : ` (goal ${this.holdGoal} s)`}` : ''}`;
      return `<g class="bar" data-tip="${esc(tip)}">
        <rect class="hit" x="${cx - slotW / 2}" y="${pad.t}" width="${slotW}" height="${H - pad.t - pad.b}"/>
        <path d="${path}" fill="${s.color}"/>
        <line class="whisker" x1="${cx}" x2="${cx}" y1="${y(r.peak + r.delta)}" y2="${y(r.peak - r.delta)}"/>
        ${s.glyph ? `<text class="glyph" x="${cx}" y="${y(r.peak + r.delta) - 4}">${s.glyph}</text>` : ''}
        <text class="xlab" x="${cx}" y="${H - 6}">${r.n}</text>
      </g>`;
    }).join('');
    const last = this.reps.at(-1);
    el.innerHTML = `<svg width="${W}" height="${H}" role="img" aria-label="Peak ${MEASURES[this.measure].label} per repetition">
      ${ticks.map((t) => `<line class="grid" x1="${pad.l}" x2="${W - pad.r}" y1="${y(t)}" y2="${y(t)}"/><text class="ytick" x="${pad.l - 6}" y="${y(t) + 3}">${t}°</text>`).join('')}
      ${ref(this.limit, 'ref-limit', 'limit')}
      ${ref(this.target, 'ref-target', 'target')}
      ${bars}
      ${last ? `<text class="val" x="${pad.l + slotW * (this.reps.length - 0.5)}" y="${y(last.peak + last.delta) - 16}">${Math.round(last.peak)}°</text>` : ''}
      ${this.reps.length ? '' : `<text class="empty" x="${(W - pad.r + pad.l) / 2}" y="${H / 2}">Peak angle of each rep appears here</text>`}
    </svg><div class="tip" id="rep-tip"></div>`;
    const tipEl = $('rep-tip');
    el.querySelectorAll<SVGGElement>('g.bar').forEach((g) => {
      g.addEventListener('mouseenter', () => { tipEl.textContent = g.dataset.tip ?? ''; tipEl.classList.add('show'); });
      g.addEventListener('mousemove', (e) => { const b = el.getBoundingClientRect(); tipEl.style.left = `${e.clientX - b.left + 12}px`; tipEl.style.top = `${e.clientY - b.top - 28}px`; });
      g.addEventListener('mouseleave', () => tipEl.classList.remove('show'));
    });
    $('rep-legend').innerHTML = (['pass', 'uncertain', 'fail'] as RepStatus[])
      .map((k) => `<span><i style="background:${STATUS[k].color}"></i>${STATUS[k].glyph} ${STATUS[k].word}</span>`).join('');
  }
}

const clock = (s: number) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.floor(Math.max(0, s) % 60)).padStart(2, '0')}`;
