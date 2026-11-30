// My Therapy, in three tabs:
//   1. Select surgery   2. Side and week (week 1 by default)   3. This week's plan
// Tab 3 explains the recovery phase, this week's precautions and goals, and shows the
// prescribed exercises illustrated at this week's protocol-safe targets, with reps × sets.
// The plan is saved on this device and the session page follows it.
import { TEMPLATES } from '../core/library';
import { EXERCISES } from '../core/exercises';
import { compile } from '../core/protocol';
import { targetAngles } from '../core/target';
import { SEED_MODEL, withCalibration, DeltaModel } from '../core/uncertainty';
import { DEFAULT_PLAN, MAX_WEEK, MIN_WEEK, PLAN_KEY, PlanChoice, THERAPIES, cardFromPlan, doseFor, doseText, loadPlan, phaseOf, therapyOf } from '../core/plan';
import { WORD, planTitle, setupText } from '../core/plain';
import { illustrate } from './illustrate';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

type Tab = 'surgery' | 'sideweek' | 'details';
const TABS: Tab[] = ['surgery', 'sideweek', 'details'];

const saved = loadPlan();
let plan: PlanChoice = saved ?? { ...DEFAULT_PLAN };
let model: DeltaModel = SEED_MODEL;
let tab: Tab = (TABS.includes(location.hash.slice(1) as Tab) ? location.hash.slice(1) : saved ? 'details' : 'surgery') as Tab;

// ---------------------------------------------------------------- tabs
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function showTab(t: Tab, focus = false) {
  const from = TABS.indexOf(tab), to = TABS.indexOf(t);
  tab = t;
  history.replaceState(null, '', `#${t}`);
  for (const x of TABS) {
    const btn = $(`tab-${x}`), panel = $(`panel-${x}`);
    const on = x === t;
    btn.setAttribute('aria-selected', String(on));
    btn.tabIndex = on ? 0 : -1;
    btn.classList.toggle('done', TABS.indexOf(x) < TABS.indexOf(t));
    if (on && panel.hidden && !reduceMotion) {
      // Slide in from the side we are moving towards, so the step change is unmistakable.
      panel.classList.remove('enter-fwd', 'enter-back');
      void panel.offsetWidth;
      panel.classList.add(to >= from ? 'enter-fwd' : 'enter-back');
    }
    panel.hidden = !on;
    btn.querySelector('.tab-num')!.textContent = TABS.indexOf(x) < to ? '✓' : String(TABS.indexOf(x) + 1);
  }
  // Sliding highlight under the active tab, and a progress line through the steps.
  $('tab-indicator').style.transform = `translateX(${to * 100}%)`;
  $('tab-progress-fill').style.width = `${(to / TABS.length) * 100}%`;
  if (focus) $(`tab-${t}`).focus();
  window.scrollTo({ top: 0 });
}

document.querySelectorAll<HTMLButtonElement>('[role="tab"]').forEach((b) => {
  b.onclick = () => showTab(b.dataset.tab as Tab);
  b.onkeydown = (e) => {
    const i = TABS.indexOf(tab);
    if (e.key === 'ArrowRight') { e.preventDefault(); showTab(TABS[(i + 1) % TABS.length], true); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); showTab(TABS[(i + TABS.length - 1) % TABS.length], true); }
  };
});
document.querySelectorAll<HTMLButtonElement>('[data-go]').forEach((b) => (b.onclick = () => showTab(b.dataset.go as Tab)));

// ---------------------------------------------------------------- render
function render() {
  const t = therapyOf(plan);
  const phase = phaseOf(plan.week);

  // Tab summaries
  $('sum-surgery').textContent = t.title;
  $('sum-sideweek').textContent = t.noSide ? `Week ${plan.week}` : `${plan.side[0].toUpperCase()}${plan.side.slice(1)} ${t.joint} · week ${plan.week}`;
  { const d = doseFor(t, plan.week); $('sum-details').textContent = `${phase.name} · ${t.exercises.length} exercise${t.exercises.length > 1 ? 's' : ''} · ${d.reps} × ${d.sets}`; }

  // 1. Surgery
  $('therapy-options').innerHTML = THERAPIES.map((x) => `
    <button role="radio" aria-checked="${x.id === plan.therapy}" data-id="${x.id}" class="therapy-opt ${x.id === plan.therapy ? 'chosen' : ''}">
      <span class="t-title">${esc(x.title)}</span><span class="t-sum">${esc(x.summary)}</span>
      <span class="t-meta">${x.exercises.length} exercise${x.exercises.length > 1 ? 's' : ''} · builds from ${x.progression[0].reps} × ${x.progression[0].sets} to ${x.progression.at(-1)!.reps} × ${x.progression.at(-1)!.sets}</span>
    </button>`).join('');
  $('therapy-options').querySelectorAll<HTMLButtonElement>('button').forEach((b) => (b.onclick = () => { plan = { ...plan, therapy: b.dataset.id! }; update(); }));

  // 2. Side and week (no side for e.g. spine surgery)
  $('side-picker').hidden = !!t.noSide;
  $('side-na').hidden = !t.noSide;
  $('side-q').textContent = t.noSide ? 'Operated side' : 'Which side was operated on?';
  document.querySelectorAll<HTMLButtonElement>('.segmented button').forEach((b) => {
    b.classList.toggle('chosen', b.dataset.side === plan.side);
    b.setAttribute('aria-checked', String(b.dataset.side === plan.side));
    b.onclick = () => { plan = { ...plan, side: b.dataset.side as 'left' | 'right' }; update(); };
  });
  $('week-val').textContent = String(plan.week);
  $('week-phase').textContent = `${phase.name} (${phase.weeks})`;
  $<HTMLButtonElement>('week-dec').disabled = plan.week <= MIN_WEEK;
  $<HTMLButtonElement>('week-inc').disabled = plan.week >= MAX_WEEK;

  // 3. This week's plan
  const dose = doseFor(t, plan.week);
  $('week-dose').innerHTML = `This week: <b>${doseText(dose)}</b>`;
  $('dose-now').textContent = doseText(dose);
  $('dose-note').textContent = `per exercise · weeks ${dose.from}–${dose.to >= MAX_WEEK ? `${dose.from}+` : dose.to}`.replace(/weeks (\d+)–\1\+/, 'from week $1');
  // Progression strip: each step's reps × sets; bar height = repetitions per session; current step highlighted.
  const perSessionMax = Math.max(...t.progression.map((st) => st.reps * st.sets));
  let from = 1;
  $('dose-strip').innerHTML = t.progression.map((st) => {
    const now = plan.week >= from && plan.week <= st.to;
    const label = st.to >= MAX_WEEK ? `wk ${from}+` : from === st.to ? `wk ${from}` : `wk ${from}–${st.to}`;
    const total = st.reps * st.sets;
    const past = st.to < plan.week;
    const html = `<div role="listitem" class="dose-step ${now ? 'now' : past ? 'past' : ''}" title="${label}: ${doseText(st)} (${total} reps per session)">
      <div class="bar-wrap"><div class="bar" style="height:${Math.round((total / perSessionMax) * 100)}%"></div></div>
      <b>${st.reps} × ${st.sets}</b><small>${st.perDay}× a day</small><span>${label}</span></div>`;
    from = st.to + 1;
    return html;
  }).join('');
  const card = cardFromPlan(plan, TEMPLATES);
  const tpl = TEMPLATES.get(card.template)!;
  $('phase-eyebrow').textContent = `${phase.name} · ${phase.weeks}`;
  $('week-title').textContent = `Week ${plan.week}: ${planTitle(card).title.replace(/ · week \d+$/, '')}`;
  $('phase-desc').textContent = phase.description;

  const safety = new Map<string, string>(), goals = new Map<string, string>();
  $('exercise-cards').innerHTML = card.exercises.map((e) => {
    const ex = EXERCISES[e];
    const p = compile(card, tpl, e);
    const targets = targetAngles(p, model);
    const count = p.rules.find((r) => r.type === 'count_target')?.min_reps ?? 10;
    const exSafety = p.rules.filter((r) => r.severity === 'safety');
    const exGoals = p.rules.filter((r) => r.severity === 'progress' && r.type === 'rom_target');
    exSafety.forEach((r) => safety.set(r.id, r.text));
    exGoals.forEach((r) => goals.set(r.id, r.text));
    const tgtText = targets.map((x) => (x.cap ? `${WORD[x.measure]} no more than ${x.value}°` : `${WORD[x.measure]} ${x.stat === 'min' ? 'to within' : 'about'} ${x.value}°`)).join(', ');
    return `<article class="ex-card">
      <div class="ex-ill">${illustrate(e, targets, plan.side)}</div>
      <div class="ex-body">
        <div class="ex-top"><h3>${esc(ex.label)}</h3><span class="dose">${count} reps × ${dose.sets} sets</span></div>
        <p class="ex-purpose">${esc(ex.purpose ?? '')}</p>
        <ol class="ex-steps">${(ex.steps ?? []).map((s) => `<li>${esc(s)}</li>`).join('')}</ol>
        <dl class="ex-facts">
          <dt>This week's target</dt><dd>${esc(tgtText || '—')}</dd>
          ${exSafety.length ? `<dt>Precautions</dt><dd class="warn">${exSafety.map((r) => esc(r.text)).join(' ')}</dd>` : ''}
          ${exGoals.length ? `<dt>Goal</dt><dd>${exGoals.map((r) => esc(r.text)).join(' ')}</dd>` : ''}
          <dt>Camera</dt><dd>${esc(setupText(ex.setup, card.surgery))}</dd>
          <dt>You'll need</dt><dd>${esc(ex.equipment ?? '—')}</dd>
        </dl>
      </div>
    </article>`;
  }).join('');
  $('precaution-summary').innerHTML = safety.size
    ? `<b>Precautions in week ${plan.week}:</b> ${[...safety.values()].map(esc).join(' ')}`
    : `<b>Week ${plan.week}:</b> no movement precautions in this plan. Work steadily towards your goals.`;
  $('goal-summary').innerHTML = goals.size ? `<b>Goals this week:</b> ${[...goals.values()].map(esc).join(' ')}` : '';
  $('goal-summary').hidden = !goals.size;
}

function update() {
  render();
  const s = loadPlan();
  const same = s && s.therapy === plan.therapy && s.side === plan.side && s.week === plan.week;
  $('saved').textContent = same ? 'This is your current plan.' : 'Not saved yet.';
}

$('week-dec').onclick = () => { plan = { ...plan, week: Math.max(MIN_WEEK, plan.week - 1) }; update(); };
$('week-inc').onclick = () => { plan = { ...plan, week: Math.min(MAX_WEEK, plan.week + 1) }; update(); };
$('save').onclick = () => {
  localStorage.setItem(PLAN_KEY, JSON.stringify(plan));
  $('saved').innerHTML = 'Saved on this device. <a href="/coach.html">Start a session →</a>';
};

(async () => {
  try { const r = await fetch('/calibration.json'); if (r.ok) model = withCalibration(await r.json()); } catch { /* seeds */ }
  update();
  showTab(tab);
})();
