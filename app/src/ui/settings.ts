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
import { DEFAULT_PLAN, MAX_WEEK, MIN_WEEK, PLAN_KEY, PlanChoice, THERAPIES, cardFromPlan, currentPlan, loadPlan, phaseOf, rememberForSession, therapyOf } from '../core/plan';
import { WORD, planTitle, setupText } from '../core/plain';
import { illustrate } from './illustrate';
import { Demo, mountDemo } from './demo3d';

// 3D exercise demos in the cards; disposed before every re-render (one WebGL context each).
let demos: Demo[] = [];
const demoTargets = new Map<string, ReturnType<typeof targetAngles>>();
import { CLINICAL_NOTE, CLINICAL_RULES, DOSAGE, EXIT_CRITERIA, KEY_PRECAUTIONS, PHASES, RED_FLAGS, doseFor, doseLabel, entryFor, holdFor, phaseLabel, rpeFor } from '../core/progression';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

type Tab = 'surgery' | 'sideweek' | 'details';
const TABS: Tab[] = ['surgery', 'sideweek', 'details'];

const saved = loadPlan();
// Start from this session's plan (if one was being edited), else the saved plan, else week 1 defaults.
let plan: PlanChoice = currentPlan() ?? { ...DEFAULT_PLAN };
// Opened with ?therapy=id (deep link): pre-select it and go to side & week.
const preset = new URLSearchParams(location.search).get('therapy');
if (preset && THERAPIES.some((x) => x.id === preset)) {
  plan = { ...plan, therapy: preset };
  history.replaceState(null, '', '/settings.html#sideweek');
}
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
  $('sum-details').textContent = `${phase.name} · RPE ${rpeFor(plan.week).range}`;

  // 1. Surgery
  $('therapy-options').innerHTML = THERAPIES.map((x) => `
    <button role="radio" aria-checked="${x.id === plan.therapy}" data-id="${x.id}" class="therapy-opt ${x.id === plan.therapy ? 'chosen' : ''}">
      <span class="t-title">${esc(x.title)}</span><span class="t-sum">${esc(x.summary)}</span>
      <span class="t-meta">${x.exercises.length} exercise${x.exercises.length > 1 ? 's' : ''} · 12-week phased plan</span>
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
  const rpe = rpeFor(plan.week);
  $('week-dose').innerHTML = `This week: <b>${esc(phase.name)}</b> · effort RPE ${rpe.range}`;
  $('dose-now').textContent = `RPE ${rpe.range}`;
  $('dose-note').textContent = rpe.focus;
  $('dose-strip').innerHTML = CLINICAL_RULES.map((r) => `<p class="rule"><b>${esc(r.title)}.</b> ${esc(r.text)}</p>`).join('');
  $('exit-criteria').innerHTML = `<b>By week 12:</b> ${esc(EXIT_CRITERIA[t.id] ?? '')}`;
  $('red-flags').innerHTML = RED_FLAGS.map((f) => `<li><b>${esc(f.group)}:</b> ${esc(f.text)}</li>`).join('');
  const card = cardFromPlan(plan, TEMPLATES);
  const tpl = TEMPLATES.get(card.template)!;
  $('phase-eyebrow').textContent = `${phase.name} · ${phase.weeks}`;
  $('week-title').textContent = `Week ${plan.week}: ${planTitle(card).title.replace(/ · week \d+$/, '')}`;
  $('phase-desc').textContent = phase.description;

  const safety = new Map<string, string>(), goals = new Map<string, string>();
  demos.forEach((d) => d.dispose()); demos = [];
  demoTargets.clear();
  $('exercise-cards').innerHTML = t.exercises.map((e) => {
    const ex = EXERCISES[e];
    const entry = entryFor(t.id, e, plan.week);
    if (entry && entry.mode !== 'active') {
      // Not camera-coached this phase: show what to do instead, from the progression table.
      return `<article class="ex-card off">
        <div class="ex-ill">${illustrate(e, [], plan.side)}</div>
        <div class="ex-body">
          <div class="ex-top"><h3>${esc(ex.label)}</h3><span class="dose off-badge">${entry.mode === 'passive' ? 'With your therapist' : 'Not this week'}</span></div>
          <p class="this-week"><b>This week:</b> ${esc(entry.text)}</p>
          <p class="muted">${entry.mode === 'passive' ? 'Done with your therapist or a pulley; the camera coach is not used for passive movement.' : 'The camera coach adds this exercise when your plan reaches the next phase.'}</p>
        </div>
      </article>`;
    }
    const p = compile(card, tpl, e);
    const targets = targetAngles(p, model);
    demoTargets.set(e, targets);
    const d = doseFor(t.id, e, plan.week);
    const curPhase = PHASES.findIndex((ph) => plan.week <= ph.to) === -1 ? PHASES.length - 1 : PHASES.findIndex((ph) => plan.week <= ph.to);
    const prog = PHASES.map((ph, i) => {
      const pd = doseFor(t.id, e, ph.from);
      const off = entryFor(t.id, e, ph.from)?.mode !== 'active';
      return `<span class="mini-step ${i === curPhase ? 'now' : i < curPhase ? 'past' : ''} ${off ? 'off' : ''}" title="${phaseLabel(ph)}: ${off ? 'not camera-coached' : doseLabel(pd)}"><b>${off ? '—' : `${pd.sets}×${pd.reps}`}</b><small>wk ${ph.from}${i === PHASES.length - 1 ? '+' : `–${ph.to}`}</small></span>`;
    }).join('');
    void DOSAGE;
    const exSafety = p.rules.filter((r) => r.severity === 'safety');
    const exGoals = p.rules.filter((r) => r.severity === 'progress' && r.type === 'rom_target');
    exSafety.forEach((r) => safety.set(r.id, r.text));
    exGoals.forEach((r) => goals.set(r.id, r.text));
    const tgtText = targets.map((x) => (x.cap ? `${WORD[x.measure]} no more than ${x.value}°` : x.stat === 'min' && x.value === 0 ? 'full straightening (0°)' : `${WORD[x.measure]} ${x.stat === 'min' ? 'to within' : 'about'} ${x.value}°`)).join(', ');
    return `<article class="ex-card">
      <div class="ex-ill" data-demo="${e}">${illustrate(e, targets, plan.side)}</div>
      <div class="ex-body">
        <div class="ex-top"><h3>${esc(ex.label)}</h3><span class="dose">${d.sets} sets × ${d.reps} reps</span></div>
        ${entry ? `<p class="this-week"><b>This week:</b> ${esc(entry.text)}</p>` : ''}
        <p class="ex-purpose">${esc(ex.purpose ?? '')}${ex.muscles ? ` <span class="muscles">Works: ${esc(ex.muscles)}</span>` : ''}</p>
        <ol class="ex-steps">${(ex.steps ?? []).map((s) => `<li>${esc(s)}</li>`).join('')}</ol>
        <dl class="ex-facts">
          <dt>This week's dose</dt><dd>${esc(doseLabel(d))}</dd>
          <dt>Time at position</dt><dd>Hold the end of each rep for ${holdFor(t.id, e, plan.week)} s</dd>
          <dt>This week's target</dt><dd>${esc(tgtText || '—')}</dd>
          ${ex.cue ? `<dt>Form cue</dt><dd>${esc(ex.cue)}</dd>` : ''}
          ${ex.watch ? `<dt>Watch for</dt><dd class="warn">${esc(ex.watch)}</dd>` : ''}
          ${exSafety.length ? `<dt>Precautions</dt><dd class="warn">${exSafety.map((r) => esc(r.text)).join(' ')}</dd>` : ''}
          ${exGoals.length ? `<dt>Goal</dt><dd>${exGoals.map((r) => esc(r.text)).join(' ')}</dd>` : ''}
          <dt>Camera</dt><dd>${esc(setupText(ex.setup, card.surgery))}</dd>
          <dt>You'll need</dt><dd>${esc(ex.equipment ?? '—')}</dd>
        </dl>
        <div class="mini-prog" aria-label="How this exercise's dose builds up">${prog}</div>
      </div>
    </article>`;
  }).join('');
  $('key-precautions').innerHTML = `<b>Key precautions for ${esc(t.title.toLowerCase())}:</b> ${esc(KEY_PRECAUTIONS[t.id] ?? '')}`;
  $('clinical-note').textContent = CLINICAL_NOTE;
  $('precaution-summary').hidden = !safety.size;
  // Animate each coached exercise in 3D at this week's target; the 2D drawing stays as fallback.
  document.querySelectorAll<HTMLElement>('.ex-ill[data-demo]').forEach((el) => {
    const ex = el.dataset.demo as keyof typeof EXERCISES;
    const d = mountDemo(el, ex, demoTargets.get(ex) ?? [], plan.side);
    if (d) { demos.push(d); el.classList.add('has-demo'); }
  });
  $('precaution-summary').innerHTML = safety.size
    ? `<b>Precautions in week ${plan.week}:</b> ${[...safety.values()].map(esc).join(' ')}`
    : `<b>Week ${plan.week}:</b> no movement precautions in this plan. Work steadily towards your goals.`;
  $('goal-summary').innerHTML = goals.size ? `<b>Goals this week:</b> ${[...goals.values()].map(esc).join(' ')}` : '';
  $('goal-summary').hidden = !goals.size;
}

function update() {
  render();
  // Every choice is kept for this session, so Start Session always opens with this plan.
  rememberForSession(plan);
  const s = loadPlan();
  const same = s && s.therapy === plan.therapy && s.side === plan.side && s.week === plan.week;
  $('saved').innerHTML = same ? 'Saved as your plan.' : 'Selected for this session. Save it to keep it for next time.';
}

$('week-dec').onclick = () => { plan = { ...plan, week: Math.max(MIN_WEEK, plan.week - 1) }; update(); };
$('week-inc').onclick = () => { plan = { ...plan, week: Math.min(MAX_WEEK, plan.week + 1) }; update(); };
$('save').onclick = () => {
  localStorage.setItem(PLAN_KEY, JSON.stringify(plan));
  rememberForSession(plan);
  $('saved').textContent = 'Saved as your plan on this device.';
};
// Choosing a plan here makes it the session's plan; Start Session (left menu) opens it.
sessionStorage.removeItem('ashwin:card:session');

(async () => {
  try { const r = await fetch('/calibration.json'); if (r.ok) model = withCalibration(await r.json()); } catch { /* seeds */ }
  update();
  showTab(tab);
})();
