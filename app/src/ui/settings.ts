// My Therapy settings: pick the therapy, operated side and week since surgery; preview the
// exercises the plan prescribes, each illustrated at this week's protocol-safe target, with
// steps, precautions and reps × sets. Saved locally; the session page follows it.
import { TEMPLATES } from '../core/library';
import { EXERCISES } from '../core/exercises';
import { compile } from '../core/protocol';
import { targetAngles } from '../core/target';
import { SEED_MODEL, withCalibration, DeltaModel } from '../core/uncertainty';
import { DEFAULT_PLAN, PLAN_KEY, PlanChoice, THERAPIES, cardFromPlan, loadPlan, therapyOf } from '../core/plan';
import { WORD } from '../core/plain';
import { illustrate } from './illustrate';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

let plan: PlanChoice = loadPlan() ?? { ...DEFAULT_PLAN };
let model: DeltaModel = SEED_MODEL;

function phase(week: number) {
  return week <= 2 ? 'Early recovery' : week <= 6 ? 'Protected phase' : week <= 12 ? 'Strengthening' : 'Return to activity';
}

function render() {
  // 1. Therapy options
  $('therapy-options').innerHTML = THERAPIES.map((t) => `
    <button role="radio" aria-checked="${t.id === plan.therapy}" data-id="${t.id}" class="therapy-opt ${t.id === plan.therapy ? 'chosen' : ''}">
      <span class="t-title">${esc(t.title)}</span><span class="t-sum">${esc(t.summary)}</span>
      <span class="t-meta">${t.exercises.length} exercise${t.exercises.length > 1 ? 's' : ''} · ${t.setsPerExercise} sets each</span>
    </button>`).join('');
  $('therapy-options').querySelectorAll<HTMLButtonElement>('button').forEach((b) => (b.onclick = () => { plan = { ...plan, therapy: b.dataset.id! }; dirty(); }));

  // 2–3. Side and week
  document.querySelectorAll<HTMLButtonElement>('.segmented button').forEach((b) => {
    b.classList.toggle('chosen', b.dataset.side === plan.side);
    b.setAttribute('aria-checked', String(b.dataset.side === plan.side));
    b.onclick = () => { plan = { ...plan, side: b.dataset.side as 'left' | 'right' }; dirty(); };
  });
  $('week-val').textContent = String(plan.week);
  $('week-phase').textContent = phase(plan.week);

  // Exercises prescribed by the plan, illustrated at this week's targets.
  const t = therapyOf(plan);
  const card = cardFromPlan(plan, TEMPLATES);
  const tpl = TEMPLATES.get(card.template)!;
  const allSafety = new Map<string, string>();
  $('exercise-cards').innerHTML = card.exercises.map((e) => {
    const ex = EXERCISES[e];
    const p = compile(card, tpl, e);
    const targets = targetAngles(p, model);
    const count = p.rules.find((r) => r.type === 'count_target')?.min_reps ?? 10;
    const safety = p.rules.filter((r) => r.severity === 'safety');
    safety.forEach((r) => allSafety.set(r.id, r.text));
    const goals = p.rules.filter((r) => r.severity === 'progress' && r.type === 'rom_target');
    const tgtText = targets.map((x) => `${WORD[x.measure]} ${x.stat === 'min' ? 'to within' : 'about'} ${x.value}°`).join(', ');
    return `<article class="ex-card">
      <div class="ex-ill">${illustrate(e, targets, plan.side)}</div>
      <div class="ex-body">
        <div class="ex-top"><h3>${esc(ex.label)}</h3><span class="dose">${count} reps × ${t.setsPerExercise} sets</span></div>
        <p class="ex-purpose">${esc(ex.purpose ?? '')}</p>
        <ol class="ex-steps">${(ex.steps ?? []).map((s) => `<li>${esc(s)}</li>`).join('')}</ol>
        <dl class="ex-facts">
          <dt>This week's target</dt><dd>${esc(tgtText || '—')}</dd>
          ${safety.length ? `<dt>Precautions</dt><dd class="warn">${safety.map((r) => esc(r.text)).join(' ')}</dd>` : ''}
          ${goals.length ? `<dt>Goal</dt><dd>${goals.map((r) => esc(r.text)).join(' ')}</dd>` : ''}
          <dt>Camera</dt><dd>${esc(ex.setup)}</dd>
          <dt>You'll need</dt><dd>${esc(ex.equipment ?? '—')}</dd>
        </dl>
      </div>
    </article>`;
  }).join('');
  $('precaution-summary').innerHTML = allSafety.size
    ? `<b>Your precautions in week ${plan.week}:</b> ${[...allSafety.values()].map(esc).join(' ')}`
    : `<b>Week ${plan.week}:</b> no movement precautions in this plan. Work steadily towards your goals.`;
}

function dirty() {
  render();
  const saved = loadPlan();
  const same = saved && saved.therapy === plan.therapy && saved.side === plan.side && saved.week === plan.week;
  $('saved').textContent = same ? 'This is your current plan.' : 'Not saved yet.';
}

$('week-dec').onclick = () => { plan = { ...plan, week: Math.max(0, plan.week - 1) }; dirty(); };
$('week-inc').onclick = () => { plan = { ...plan, week: Math.min(52, plan.week + 1) }; dirty(); };
$('save').onclick = () => {
  localStorage.setItem(PLAN_KEY, JSON.stringify(plan));
  $('saved').innerHTML = 'Saved on this device. <a href="/coach.html">Start a session →</a>';
};

(async () => {
  try { const r = await fetch('/calibration.json'); if (r.ok) model = withCalibration(await r.json()); } catch { /* seeds */ }
  dirty();
})();
