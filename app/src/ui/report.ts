// Session report page: summarises a day's saved sets for the care team. Built on the device from
// localStorage; it only leaves the computer if the patient prints, emails or copies it.
import { EXERCISES } from '../core/exercises';
import { TEMPLATES } from '../core/library';
import { cardFromPlan, currentPlan, doseFor, therapyOf } from '../core/plan';
import { simDayKey } from '../core/clock';
import { Report, SetRecord, buildReport, heldCount, loadRecords, reportText, setPeak } from '../core/report';
import { QResponse, QUESTIONS, answerText, isTriage, loadResponses } from '../core/questionnaire';
import { RED_FLAGS } from '../core/progression';
import { ReviewDraft, reviewWeek } from '../core/agents/reviewer';
import { pickModel } from '../core/agents/llm';
import { weekFacts } from '../core/agents/tools';
import { planInfo } from './planinfo';
import { checkinConcern } from '../core/plain';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const deg = (x?: number) => (x === undefined || !Number.isFinite(x) ? '—' : `${Math.round(x)}°`);
const time = (iso: string) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
const dayLabel = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const VERDICT: Record<string, [string, string]> = { on_track: ['✓', 'On track'], needs_work: ['•', 'Needs work'], uncertain: ['?', 'Too close to call'], unsafe: ['✕', 'Precaution crossed'] };

const records = loadRecords();
const responses = loadResponses();
let report: Report | null = null;
let review: ReviewDraft | null = null;

function prescribedFor(planId: string) {
  // If this is the patient's own current plan, list every exercise prescribed today, done or not.
  const mine = currentPlan();
  if (mine) {
    const card = cardFromPlan(mine, TEMPLATES);
    if (card.card_id === planId) {
      return card.exercises.map((e) => ({ exercise: e, label: EXERCISES[e].label, setsGoal: doseFor(therapyOf(mine).id, e, mine.week).sets }));
    }
  }
  return undefined;
}

function populate() {
  const days = [...new Set([...records.map((r) => r.day), ...responses.map((q) => q.day)])].sort().reverse();
  const today = simDayKey();
  const daySel = $<HTMLSelectElement>('rep-day');
  daySel.innerHTML = days.length ? days.map((d) => `<option value="${d}">${dayLabel(d)}${d === today ? ' (today)' : ''}</option>`).join('') : '<option value="">No sessions yet</option>';
  daySel.value = days.includes(today) ? today : days[0] ?? '';
  daySel.onchange = () => { populatePlans(); render(); bindReview(); };
  populatePlans();
}

function populatePlans() {
  const day = $<HTMLSelectElement>('rep-day').value;
  const plans = new Map<string, { id: string; title: string; mine?: boolean }>();
  for (const q of responses.filter((x) => x.day === day)) plans.set(q.plan.id, { ...q.plan, mine: q.plan.id.startsWith('my_') });
  for (const r of records.filter((x) => x.day === day)) plans.set(r.plan.id, r.plan);
  const sel = $<HTMLSelectElement>('rep-plan');
  sel.innerHTML = plans.size ? [...plans.values()].map((p) => `<option value="${p.id}">${esc(p.title)}${p.mine ? '' : ' (example plan)'}</option>`).join('') : '<option value="">—</option>';
  sel.onchange = () => { render(); bindReview(); };
}

/** Small per-exercise chart: each set's peak (± error) against the target and the limit. */
function chart(sets: SetRecord[], target?: number, limit?: number): string {
  if (!sets.length) return '';
  const W = 360, H = 120, pl = 30, pr = 60, pt = 10, pb = 18;
  const vals = sets.map(setPeak).filter((x): x is number => x !== undefined);
  const top = Math.ceil((Math.max(30, ...vals.map((v) => v + 15), target ?? 0, limit ?? 0)) / 30) * 30;
  const y = (v: number) => pt + (H - pt - pb) * (1 - Math.max(0, v) / top);
  const slot = (W - pl - pr) / Math.max(sets.length, 4), bw = Math.min(20, slot - 4);
  const bars = sets.map((s, i) => {
    const v = setPeak(s); if (v === undefined) return '';
    const cx = pl + slot * (i + 0.5);
    const color = s.verdict === 'unsafe' ? '#dc2626' : s.verdict === 'uncertain' ? '#d97706' : '#16a34a';
    const d = Math.max(...s.peaks.map((p) => p.delta));
    return `<rect x="${cx - bw / 2}" y="${y(v)}" width="${bw}" height="${y(0) - y(v)}" rx="3" fill="${color}"><title>Set ${i + 1} (${time(s.t)}): ${deg(v)} ± ${Math.round(d)}°, ${VERDICT[s.verdict][1]}</title></rect>
      <line x1="${cx}" x2="${cx}" y1="${y(v + d)}" y2="${y(v - d)}" stroke="currentColor" stroke-opacity="0.5" stroke-width="1.5"/>
      <text x="${cx}" y="${H - 4}" text-anchor="middle" class="c-x">${i + 1}</text>`;
  }).join('');
  const ref = (v: number | undefined, color: string, label: string, dy = 0) => v === undefined ? '' :
    `<line x1="${pl}" x2="${W - pr}" y1="${y(v)}" y2="${y(v)}" stroke="${color}" stroke-width="1"/><text x="${W - pr + 4}" y="${y(v) + 4 + dy}" class="c-ref">${label} ${deg(v)}</text>`;
  const ticks = [0, top / 2, top].map((t) => `<text x="${pl - 4}" y="${y(t) + 3}" text-anchor="end" class="c-x">${t}°</text><line x1="${pl}" x2="${W - pr}" y1="${y(t)}" y2="${y(t)}" stroke="currentColor" stroke-opacity="0.12"/>`).join('');
  const near = target !== undefined && limit !== undefined && Math.abs(y(target) - y(limit)) < 12;
  return `<svg class="rep-chart-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Peak angle per set">${ticks}${ref(limit, '#dc2626', 'limit', near && (limit ?? 0) < (target ?? 0) ? 10 : 0)}${ref(target, '#16a34a', 'target', near && (target ?? 0) < (limit ?? 0) ? 10 : 0)}${bars}</svg>`;
}

function render() {
  const day = $<HTMLSelectElement>('rep-day').value;
  const planId = $<HTMLSelectElement>('rep-plan').value;
  const el = $('report');
  review = null;
  if (!day || !planId) {
    el.innerHTML = `<div class="report-empty"><h2>No sessions recorded yet</h2><p>Complete a set on the <a href="/coach.html">Start Session</a> page and your report will appear here.</p></div>`;
    report = null;
    return;
  }
  const r = buildReport(records, day, planId, prescribedFor(planId), responses);
  report = r;
  const notes: string[] = [];
  if (r.pre && isTriage(r.pre.outcome.action)) {
    const label = r.pre.outcome.action === 'halt' ? 'Urgent: patient told to contact the surgical team today' : r.pre.outcome.action === 'refer' ? 'Worsening recovery: patient referred to a doctor before continuing physiotherapy' : 'Session held';
    notes.push(`<b class="bad">${label} (pre-session check, ${time(r.pre.t)}).</b> ${esc(r.pre.outcome.messages.join(' '))} Exercises were paused for the day.`);
  }
  else if (r.pre && r.pre.outcome.action !== 'proceed') notes.push(`<b>Pre-session check (${time(r.pre.t)}):</b> ${esc(r.pre.outcome.title)} ${esc(r.pre.outcome.messages.join(' '))}`);
  if (r.post) notes.push(`<b>Post-session check (${time(r.post.t)}):</b> ${esc(r.post.outcome.title)} ${esc(r.post.outcome.messages.join(' '))}`);
  for (const e of r.exercises.filter((x) => x.holdGoal && x.timedReps && x.heldReps < x.timedReps * 0.8)) notes.push(`${esc(e.label)}: held the end position for ${e.holdGoal} s in ${e.heldReps} of ${e.timedReps} reps.`);
  for (const s of r.unsafe) for (const f of s.flags.filter((x) => x.severity === 'safety' && x.status === 'fail')) notes.push(`<b>${time(s.t)} · ${esc(s.exerciseLabel)}:</b> precaution crossed. ${esc(f.text)} (measured ~${deg(f.measured)}, limit ${deg(f.limit)}).`);
  if (r.pain.severe) notes.push(`<b>Severe pain</b> reported after ${r.pain.severe} set(s); the patient was advised to stop for the day.`);
  else if (r.pain.moderate) notes.push(`Moderate pain reported after ${r.pain.moderate} set(s).`);
  if (r.uncertain.length) notes.push(`${r.uncertain.length} set(s) were too close to a limit for the webcam to judge; the patient was asked to check with their physiotherapist.`);
  for (const e of r.exercises.filter((x) => x.setsGoal && x.sets < x.setsGoal)) notes.push(`${esc(e.label)}: ${e.sets} of ${e.setsGoal} prescribed sets completed.`);
  for (const a of r.otherAnswers) {
    const c = checkinConcern(a.question, a.answer);
    if (c === 'none') continue;
    const q = esc(a.question.replace(/^ask_/, '').replace(/_/g, ' '));
    notes.push(c === 'stop' ? `<b class="bad">Warning symptom reported at ${time(a.t)}:</b> answered "${esc(a.answer)}" to ${q}; the patient was told to stop for the day and contact the care team.` : `Check-in at ${time(a.t)}: answered "${esc(a.answer)}" to ${q}.`);
  }
  if (!notes.length) notes.push('No precaution events, uncertain readings or pain concerns in this session.');

  const pct = Math.round(r.adherence * 100);
  el.innerHTML = `
    <header class="rep-head">
      <div><p class="eyebrow">ASHWIN session report</p><h1>${dayLabel(r.day)}</h1>
        <p class="muted">${r.firstAt ? `${time(r.firstAt)}–${time(r.lastAt!)} (simulated clock)` : ''}</p></div>
      <div class="rep-plan"><b>${esc(r.plan?.title ?? '')}</b><span>${esc([r.plan?.detail, r.plan?.phase].filter(Boolean).join(' · '))}</span><span class="muted">${r.plan?.mine ? 'Patient\'s own plan' : 'Example plan'}</span></div>
    </header>
    <section class="rep-kpis">
      <div class="kpi"><span class="label">Adherence</span><b>${pct}%</b><small>${r.setsDone} of ${r.setsPrescribed} prescribed sets</small><i class="bar"><i style="width:${Math.min(100, pct)}%"></i></i></div>
      <div class="kpi"><span class="label">Repetitions</span><b>${r.totalReps}</b><small>across ${r.records.length} set(s)</small></div>
      <div class="kpi ${r.unsafe.length ? 'bad' : 'good'}"><span class="label">Precaution events</span><b>${r.unsafe.length}</b><small>${r.unsafe.length ? '✕ limit crossed' : '✓ none'}</small></div>
      <div class="kpi ${r.uncertain.length ? 'warn' : ''}"><span class="label">Too close to call</span><b>${r.uncertain.length}</b><small>${r.escalations} escalation(s)</small></div>
      <div class="kpi ${r.pain.maxLevel === 'severe' ? 'bad' : r.pain.maxLevel === 'moderate' ? 'warn' : ''}"><span class="label">Highest pain</span><b class="small">${r.pain.maxLevel === 'not asked' ? '—' : r.pain.maxLevel === 'none' ? 'None/mild' : r.pain.maxLevel[0].toUpperCase() + r.pain.maxLevel.slice(1)}</b><small>${r.pain.none + r.pain.moderate + r.pain.severe} check-in(s)</small></div>
    </section>
    <section class="rep-sec"><h2>Notes for the clinician</h2><ul class="rep-notes">${notes.map((n) => `<li>${n}</li>`).join('')}</ul></section>
    <section class="rep-sec"><h2>Weekly notes for the physiotherapist</h2><div id="rep-review" class="rep-review">${reviewHtml()}</div></section>
    <section class="rep-sec"><h2>Patient questionnaire</h2><div class="rep-q">${qCard('pre', r.pre)}${qCard('post', r.post)}</div></section>
    <section class="rep-sec"><h2>By exercise</h2>
      <div class="rep-ex">${r.exercises.map((e) => {
        const sets = r.records.filter((s) => s.exercise === e.exercise);
        return `<div class="rep-ex-card"><div class="rep-ex-head"><b>${esc(e.label)}</b><span>${e.sets}/${e.setsGoal || e.sets} sets · ${e.reps} reps${e.repsGoal ? ` (goal ${e.repsGoal}/set)` : ''}</span></div>
          <dl><dt>${e.stat === 'min' ? 'Straightest' : 'Best'} ${esc(e.measure)}</dt><dd>${deg(e.best)}</dd><dt>Target</dt><dd>${deg(e.target)}</dd><dt>Limit</dt><dd>${deg(e.limit)}</dd>
          <dt>Sets</dt><dd>✓ ${e.safeSets} · ? ${e.uncertainSets} · ✕ ${e.unsafeSets}</dd>
          ${e.holdGoal ? `<dt>Held ${e.holdGoal} s</dt><dd>${e.timedReps ? `${e.heldReps} of ${e.timedReps} reps` : '—'}</dd>` : ''}</dl>
          ${sets.length ? chart(sets, e.target, e.limit) : '<p class="muted">Not done today.</p>'}</div>`;
      }).join('')}</div></section>
    <section class="rep-sec"><h2>All sets</h2>
      <table class="rep-table"><thead><tr><th>Time</th><th>Exercise</th><th>Reps</th><th>Peak (± error)</th><th>Held at end</th><th>Result</th><th>Coach action</th><th>Pain</th></tr></thead><tbody>
      ${r.records.map((s) => { const pk = setPeak(s); const d = Math.max(0, ...s.peaks.map((p) => p.delta)); const [g, w] = VERDICT[s.verdict];
        const pain = Object.entries(s.checkins).find(([k]) => /pain/.test(k))?.[1];
        return `<tr class="v-${s.verdict}"><td>${time(s.t)}</td><td>${esc(s.exerciseLabel)}</td><td>${s.reps}${s.repsGoal ? `/${s.repsGoal}` : ''}</td><td>${deg(pk)} ± ${Math.round(d)}°</td><td>${s.holdGoal && s.holds?.length ? `${heldCount(s)}/${s.holds.length} ≥ ${s.holdGoal} s` : '—'}</td><td><span class="vt">${g} ${w}</span></td><td>${esc(s.action)}</td><td>${pain ?? '—'}</td></tr>`; }).join('')}
      </tbody></table></section>
    <section class="rep-sec rep-foot">
      <p><b>About these measurements.</b> Joint angles are measured by a single webcam on the patient's computer and carry an error band (shown per set, typically ±6–15°). A set is marked "too close to call" when that band overlaps a limit. Values are indicative, not goniometer readings.</p>
      <p><b>Warning signs the patient was shown:</b> ${RED_FLAGS.map((f) => esc(`${f.group}: ${f.text}`)).join(' ')}</p>
      <p class="muted">Generated by ASHWIN on the patient's own device. Research prototype; exercise plans are synthetic examples and not medical advice.</p>
    </section>`;
}

/** The progress reviewer's draft (AI-written, from the week's saved data), or the button to make one. */
function reviewHtml(): string {
  const day = $<HTMLSelectElement>('rep-day').value;
  if (!review) return `<div class="rv-head"><span class="muted">The progress reviewer (a local AI agent) can read the 7 days up to ${esc(day)} and draft notes for your physiotherapist.</span><button type="button" id="rv-make">Draft weekly notes</button></div>`;
  const li = (xs: string[]) => xs.map((x) => `<li>${esc(x)}</li>`).join('');
  return `<div class="rv-head"><b>Week to ${esc(day)}</b><span class="rv-tag">${review.source === 'model' ? `Draft written by the progress reviewer (local AI). Check it against the tables below.` : `Standard summary${review.note ? ` (${esc(review.note)})` : ''}`}</span></div>
    <p>${esc(review.summary)}</p>
    ${review.safetyEvents.length ? `<h3>Precaution events (from the measurements)</h3><ul class="rv-safety">${li(review.safetyEvents)}</ul>` : ''}
    ${review.observations.length ? `<h3>Observations</h3><ul>${li(review.observations)}</ul>` : ''}
    ${review.discuss.length ? `<h3>To discuss with the patient</h3><ul>${li(review.discuss)}</ul>` : ''}`;
}

async function makeReview() {
  const btn = document.getElementById('rv-make') as HTMLButtonElement | null;
  if (btn) { btn.disabled = true; btn.textContent = 'Drafting…'; }
  const model = await pickModel();
  const facts = weekFacts({ records, responses, today: $<HTMLSelectElement>('rep-day').value, plan: planInfo });
  review = await reviewWeek(model ? { model } : null, facts);
  $('rep-review').innerHTML = reviewHtml();
  bindReview();
}
function bindReview() { const b = document.getElementById('rv-make'); if (b) b.onclick = () => void makeReview(); }

/** One questionnaire's answers as a compact card (stop-sign answers highlighted). */
function qCard(part: 'pre' | 'post', q?: QResponse): string {
  const name = part === 'pre' ? 'Before the session' : 'After the session';
  if (!q) return `<div class="rep-q-card"><h3>${name}</h3><p class="muted">Not answered.</p></div>`;
  const tone = isTriage(q.outcome.action) || q.outcome.action === 'reduce' ? 'bad' : ['regress', 'caution', 'hold_load'].includes(q.outcome.action) ? 'warn' : 'good';
  const rows = QUESTIONS[part].map((qq) => {
    const stop = (q.answers[qq.id] ?? []).some((id) => qq.options.find((o) => o.id === id)?.stop);
    return `<dt>${esc(qq.title)}</dt><dd${stop ? ' class="flag"' : ''}>${esc(answerText(qq, q.answers[qq.id]))}</dd>`;
  }).join('');
  return `<div class="rep-q-card"><h3>${name} <span class="muted">· ${time(q.t)}</span></h3><p class="rq-outcome ${tone}">${esc(q.outcome.title)}</p><dl>${rows}</dl></div>`;
}

populate();
render();
bindReview();

/** Append the weekly notes, clearly labelled, when one has been drafted. */
function withReview(text: string): string {
  if (!review) return text;
  const head = review.source === 'model' ? 'Weekly notes (AI-drafted on the patient\'s device; please verify):' : 'Weekly notes:';
  return [text, '', head, review.summary, ...review.safetyEvents.map((x) => `- Precaution: ${x}`), ...review.observations.map((x) => `- ${x}`), ...review.discuss.map((x) => `- Ask: ${x}`)].join('\n');
}

$('rep-print').onclick = () => window.print();
$('rep-copy').onclick = async () => {
  if (!report) return;
  await navigator.clipboard.writeText(withReview(reportText(report))).catch(() => {});
  $('rep-copy').textContent = 'Copied ✓';
  setTimeout(() => { $('rep-copy').textContent = 'Copy summary'; }, 1800);
};
$('rep-email').onclick = () => {
  if (!report) return;
  // Opens the patient's own email app with the summary; nothing is sent automatically.
  const subject = `ASHWIN session report: ${dayLabel(report.day)}`;
  location.href = `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(withReview(reportText(report)))}`;
};
$('rep-json').onclick = () => {
  if (!report) return;
  const blob = new Blob([JSON.stringify({ sets: report.records, questionnaires: [report.pre, report.post].filter(Boolean) }, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = `ashwin-report-${report.day}.json`; a.click();
};
