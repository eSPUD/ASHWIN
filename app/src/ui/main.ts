// ASHWIN (Adaptive System for Healing, Wellness, and Integrated Neuro-rehabilitation): exercise
// session page. Patient-facing flow: plan → today's exercises → hands-free set (waits until the
// patient is in position, ends by itself) → plain-language result, pain check-in, next step.
// Pipeline: webcam → MediaPipe → kinematics → SetRecorder (±δ) → rule engine + gate → policy
// (spoken at once) → local VLM narration (validated) → UI / TTS / local log.
import { CARDS, TEMPLATES } from '../core/library';
import { EXERCISES, ExerciseId } from '../core/exercises';
import { MEASURES, MeasureId, bodyYawDeg, computeMeasures, key, outOfPlaneDeg, skeletonFromMediaPipe2D, skeletonFromMediaPipeWorld, MpLandmark } from '../core/kinematics';
import { Card, CompiledProtocol, compile } from '../core/protocol';
import { RepSummary, SetRecorder } from '../core/recorder';
import { Evaluation, EvidenceRow, evaluate } from '../core/rules';
import { Decision, decide } from '../core/policy';
import { Narration, listVisionModels, narrate, templateNarration, unload, warmUp } from '../core/narrator';
import { DeltaModel, SEED_MODEL, withCalibration } from '../core/uncertainty';
import { Cue, CueEngine, REST_S, limitState } from '../core/cues';
import { TargetAngle, targetAngles } from '../core/target';
import { simDayKey, simNow } from '../core/clock';
import { SetRecord, buildReport, loadRecords, reportText, saveRecord } from '../core/report';
import { activeExercises, cardFromPlan, currentPlan, doseFor, loadPlan, therapyOf } from '../core/plan';
import { PHASES, PhaseEntry, RED_FLAGS, entryFor, exerciseForPhase, phaseFor, phaseLabel, rpeFor } from '../core/progression';
import { Answers, Part, QResponse, QUESTIONS, findResponse, isTriage, loadResponses, postOutcome, preHistory, preOutcome, reducesRange, saveResponse } from '../core/questionnaire';
import { HOLD_GRACE_S } from '../core/rules';
import { explainQuestion } from '../core/agents/explainer';
import { logAgent, pickModel } from '../core/agents/llm';
import { CHECKIN_ADVICE, HEADLINE, PAIN_ADVICE, PainLevel, WORD, checkinConcern, checklist, nextStepLabel, planTitle, setupText } from '../core/plain';
import { Pose, PoseVariant } from './pose';
import { AngleLabel, drawSkeleton } from './draw';
import { currentVoice, femaleVoices, onVoices, say, sayCue, sayWhenAllowed, setSpeech, setVoice, speechDone } from './speech';
import { Dashboard, RepStatus } from './dashboard';
import { Box, FaceTracker, MultiFaceTracker, faceBox, pixelate } from './privacy';
import { pickNearest } from '../core/select';
import { buildGhost, drawGhost } from './ghost';
import { Demo, mountDemo } from './demo3d';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const video = $<HTMLVideoElement>('video');
const canvas = $<HTMLCanvasElement>('overlay');
const ctx = canvas.getContext('2d')!;

// The patient's own plan (My Therapy) comes first; the example cards follow.
const MY_PLAN = currentPlan(); // this session's plan, else the saved plan
const SAVED_PLAN = loadPlan();
const CARD_SESSION_KEY = 'ashwin:card:session';
const MY_CARD = MY_PLAN ? cardFromPlan(MY_PLAN, TEMPLATES) : null;
const ALL_CARDS: Card[] = MY_CARD ? [MY_CARD, ...CARDS] : CARDS;
const THERAPY = MY_PLAN ? therapyOf(MY_PLAN) : null;
/** This week's progression-table entry for an exercise (own plan only). */
const entryNow = (e: ExerciseId): PhaseEntry | undefined => (state.card === MY_CARD && THERAPY && MY_PLAN ? entryFor(THERAPY.id, e, MY_PLAN.week) : undefined);
/** Every exercise in the therapy, including ones not done this week (shown greyed). */
const allExercises = (c: Card): ExerciseId[] => (c === MY_CARD && THERAPY ? THERAPY.exercises : c.exercises);
/** The plan this session started with: the card chosen earlier in this session, else the patient's plan. */
function initialCard(): Card {
  const id = sessionStorage.getItem(CARD_SESSION_KEY);
  return ALL_CARDS.find((c) => c.card_id === id) ?? ALL_CARDS[0];
}
/** No camera-coached exercise this week (e.g. shoulder repair, weeks 1–4). */
const restWeek = () => state.card.exercises.length === 0;
/** This week's dose for an exercise (Master Exercise Dosage; 3 sets for the example plans). */
const doseNow = (e: ExerciseId = state.exercise) => (state.card === MY_CARD && THERAPY && MY_PLAN ? doseFor(THERAPY.id, e, doseWeek()) : null);
/** Week whose dose applies today: the previous phase after a 24-hour flare (pre-session check). */
function doseWeek(): number {
  if (!MY_PLAN) return 1;
  if (!state.regressed) return MY_PLAN.week;
  const ph = phaseFor(MY_PLAN.week);
  return ph.index > 0 ? PHASES[ph.index - 1].to : MY_PLAN.week;
}
/** Seconds to hold the end position each rep (time at position), from the active rules. */
const holdGoal = (p: CompiledProtocol = compiled()) => p.rules.find((r) => r.type === 'hold_target')?.hold_s;
const setsGoal = (e: ExerciseId = state.exercise) => doseNow(e)?.sets ?? 3;
/** Seconds without a new rep before a set ends by itself. */
const IDLE_END_S = 12;
/** Longest wait for the patient to get into position before starting anyway. */
const POSITION_TIMEOUT_S = 20;

type Phase = 'idle' | 'positioning' | 'countdown' | 'recording' | 'review';

const state = {
  card: initialCard(),
  exercise: (initialCard().exercises[0] ?? allExercises(initialCard())[0]) as ExerciseId,
  phase: 'idle' as Phase,
  recorder: null as SetRecorder | null,
  remeasures: 0,
  vlmModel: '',
  deltaModel: SEED_MODEL as DeltaModel,
  lastReps: [] as RepSummary[],
  keyframes: new Map<number, { raw: string; overlay: string }>(),
  startFrame: '' as string,
  lastLandmarks: null as null | { lms: MpLandmark[] },
  log: [] as unknown[],
  targets: [] as TargetAngle[],
  sets: {} as Record<string, number>,
  readySince: 0,
  lastRepAt: 0,
  setStartedAt: 0,
  lastDecision: null as Decision | null,
  /** Hip centre of the person being coached (normalised), for sticky tracking. */
  tracked: null as { x: number; y: number } | null,
  othersInView: 0,
  /** Exercises already explained aloud today (key: day:card:exercise). */
  explained: new Set<string>(),
  lastRecord: null as SetRecord | null,
  /** Visual feedback on the camera view: glow colour and "not in clear view" tinge. */
  viewClear: false,
  glowBadUntil: 0,
  /** Break between reps: movement isn't counted until this time (performance.now ms). */
  restUntil: 0,
  otherFaces: [] as Box[],
  /** Today's questionnaire answers for this plan (pre: before the first set; post: at the end). */
  pre: null as QResponse | null,
  post: null as QResponse | null,
  /** Today's sets and reps drop to the previous phase (24-hour soreness rule). */
  regressed: false,
  /** Today's targets are lowered by a quarter (moderate resting pain or recent pain medication). */
  reduceRange: false,
  /** When the pre-session answers were saved (real time), for the short "change my answers" window. */
  preSavedAt: 0,
};

const pose = new Pose();
const dash = new Dashboard();
let cues: CueEngine | null = null;
const faces = new FaceTracker();
const otherFaces = new MultiFaceTracker();
const privacyOn = () => $<HTMLInputElement>('pixelate').checked;
const liveCuesOn = () => $<HTMLInputElement>('live-cues').checked;
const recording = () => state.phase === 'recording';

// ---------------------------------------------------------------- setup
async function init() {
  loadSets();
  loadQuestionnaires();
  renderRedFlags();
  populateCards();
  bindControls();
  // A new simulated day starts a fresh set count.
  window.addEventListener('ashwin:simclock', () => { loadSets(); loadQuestionnaires(); renderPlan(); });
  { const ex = EXERCISES[state.exercise]; dash.reset({ measure: ex.primary, stat: 'max' }, performance.now()); dash.stop(performance.now()); }
  try {
    const cal = await fetch('/calibration.json');
    if (cal.ok) { state.deltaModel = withCalibration(await cal.json()); renderPlan(); }
  } catch { /* literature seeds */ }
  await loadPose('full');
  await syncCamera(); // the camera only runs in weeks that have camera-coached exercises
  initVlm();
  requestAnimationFrame(loop);
}

async function loadPose(v: PoseVariant) {
  chip('chip-pose', `pose: loading ${v}…`);
  await pose.load(v);
  chip('chip-pose', `pose: ${v} · ${pose.delegate}`, pose.delegate === 'GPU' ? 'ok' : 'warn');
}

async function startWebcam() {
  const stream = await navigator.mediaDevices.getUserMedia({ video: { width: 1280, height: 720 }, audio: false });
  video.srcObject = stream; video.loop = false;
  await video.play();
}

function stopCamera() {
  setFeedback('none', true);
  (video.srcObject as MediaStream | null)?.getTracks().forEach((t) => t.stop());
  video.srcObject = null;
  video.removeAttribute('src');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
}

/** Camera on only when this week has something to coach; off (and never requested) otherwise. */
async function syncCamera() {
  if (restWeek() || blockedToday()) { stopCamera(); return; } // nothing to coach, or referred to a doctor
  if (video.srcObject || video.getAttribute('src')) return;
  await startWebcam().catch((e) => { console.warn('webcam unavailable', e); $('setup-hint').textContent = 'Camera unavailable: allow camera access, or choose Settings → Camera → Video file.'; });
}

/** First week after this one that has a camera-coached exercise (own plan only). */
function nextCoachedWeek(): number | null {
  if (!THERAPY || !MY_PLAN) return null;
  for (let w = MY_PLAN.week + 1; w <= 52; w++) if (activeExercises(THERAPY, w).length) return w;
  return null;
}

/** 3D "how to do it" demo of the current exercise at this week's target, in the right-hand panel. */
let demo: Demo | null = null, demoKey = '';
function syncDemo() {
  const box = $('demo-box');
  const show = !restWeek();
  const k = `${state.card.card_id}:${state.exercise}:${show}`;
  if (k !== demoKey) {
    demoKey = k;
    demo?.dispose(); demo = null;
    box.hidden = !show;
    if (show) demo = mountDemo($('ex-demo'), state.exercise, state.targets, state.card.operated_side);
    if (show && !demo) box.hidden = true; // no WebGL: the written steps remain
  }
  if (show) {
    const tp = state.targets.find((x) => x.measure === EXERCISES[state.exercise].primary);
    $('demo-caption').textContent = `${EXERCISES[state.exercise].label}${tp ? ` · ${tp.stat === 'min' && tp.value === 0 ? 'straighten fully' : `about ${tp.value}° ${WORD[tp.measure]}`}` : ''}. Match the green outline.`;
  }
  // Keep the camera tracking smooth: the demo slows to 12 FPS while a set is live.
  demo?.setFps(state.phase === 'idle' || state.phase === 'review' ? 30 : 12);
}

/** Rest weeks: hide the camera stage and say clearly why, what to do instead, and when coaching starts. */
function renderRestPanel() {
  const rest = restWeek();
  $('rest-panel').hidden = !rest;
  $('qn').hidden = rest || !qn;
  for (const sel of ['.video-wrap', '.start-row', '.gauge', '.dash']) document.querySelector<HTMLElement>(`.stage ${sel}`)!.hidden = rest || !!qn;
  $('result-box').hidden = rest; // no sets this week, so no after-set feedback
  if (!rest) return;
  const ph = MY_PLAN ? phaseFor(MY_PLAN.week) : null;
  $('rest-why').textContent = `In ${ph ? `${ph.name.toLowerCase()} (${phaseLabel(ph)})` : 'this phase'}, your plan has no exercises for the camera to coach. These movements are done gently on your own or with your therapist:`;
  $('rest-todo').innerHTML = allExercises(state.card).map((e) => {
    const en = entryNow(e);
    return `<li><b>${esc(EXERCISES[e].label)}</b> <span class="tag">${en?.mode === 'passive' ? 'with your therapist' : 'not yet'}</span><br>${esc(en?.text ?? '')}</li>`;
  }).join('');
  const nw = nextCoachedWeek();
  $('rest-next').innerHTML = nw ? `Camera coaching starts in <b>week ${nw}</b>. Until then, follow your therapist's instructions and watch for the warning signs listed on this page.` : '';
}

async function initVlm() {
  const sel = $<HTMLSelectElement>('vlm-model');
  try {
    const models = await listVisionModels();
    if (!models.length) throw new Error('no vision models');
    sel.innerHTML = models.map((m) => `<option>${m}</option>`).join('');
    state.vlmModel = models.find((m) => m.startsWith('qwen3.5')) ?? models[0];
    sel.value = state.vlmModel;
    chip('chip-vlm', `AI: warming ${state.vlmModel}…`, 'warn');
    await warmUp({ model: state.vlmModel });
    chip('chip-vlm', `AI: ${state.vlmModel} (local)`, 'ok');
  } catch (e) {
    chip('chip-vlm', 'AI: offline (standard wording)', 'bad');
    console.warn('Ollama unavailable', e);
  }
}

// ---------------------------------------------------------------- plan & exercises
const setsKey = () => `ashwin:sets:${simDayKey()}:${state.card.card_id}`; // per simulated day
function loadSets() { try { state.sets = JSON.parse(localStorage.getItem(setsKey()) ?? '{}'); } catch { state.sets = {}; } }
function saveSets() { localStorage.setItem(setsKey(), JSON.stringify(state.sets)); }

function populateCards() {
  const sel = $<HTMLSelectElement>('card');
  sel.innerHTML = ALL_CARDS.map((c) => { const t = planTitle(c); return `<option value="${c.card_id}">${c === MY_CARD ? 'My therapy: ' : 'Example: '}${esc(t.title)}${t.detail ? ` (${esc(t.detail.toLowerCase())})` : ''}</option>`; }).join('');
  sel.value = state.card.card_id;
  if (!state.card.exercises.includes(state.exercise)) state.exercise = state.card.exercises[0] ?? allExercises(state.card)[0];
  renderPlan();
}

const compiled = (c: Card = state.card, ex: ExerciseId = state.exercise): CompiledProtocol => {
  const p = compile(c, TEMPLATES.get(c.template)!, ex);
  let rules = p.rules;
  // Example plans get the exercise's default hold; own plans take theirs from the phase plan.
  if (!rules.some((r) => r.type === 'hold_target')) {
    const h = EXERCISES[ex].holdS;
    rules = [...rules, { id: 'hold_default', type: 'hold_target', side: c.operated_side, stat: 'max', hold_s: h, text: `Hold the end position for ${h} second${h === 1 ? '' : 's'} each repetition.`, severity: 'progress' }];
  }
  // Moderate pain or recent pain medication: range-of-motion goals are lowered by a quarter today.
  if (state.reduceRange) rules = rules.map((r) => (r.type === 'rom_target' && r.stat !== 'min' && r.target_deg !== undefined ? { ...r, target_deg: Math.round(r.target_deg * 0.75), text: `${r.text} (lowered by a quarter today)` } : r));
  return { ...p, rules };
};

function renderPlan() {
  const p = compiled();
  state.targets = targetAngles(p, state.deltaModel).map((t) => (state.reduceRange && t.stat === 'max' && !t.cap ? { ...t, value: Math.round(t.value * 0.75), reason: 'lowered by a quarter today' } : t));
  const t = planTitle(state.card);
  $('plan-title').textContent = t.title;
  const mine = state.card === MY_CARD
    ? (SAVED_PLAN && MY_PLAN && SAVED_PLAN.therapy === MY_PLAN.therapy && SAVED_PLAN.side === MY_PLAN.side && SAVED_PLAN.week === MY_PLAN.week ? 'Your saved plan' : 'Your plan for this session (from My Therapy)')
    : 'Example plan';
  $('plan-detail').textContent = [t.detail, mine].filter(Boolean).join(' · ');

  // Today's exercises.
  $('exercise-list').innerHTML = allExercises(state.card).map((e) => {
    if (!state.card.exercises.includes(e)) {
      // Not coached this week per the progression table: shown greyed with what to do instead.
      const en = entryNow(e);
      const why = en?.mode === 'passive' ? 'With your therapist' : 'Not this week';
      return `<li><button class="off" disabled title="${esc(en?.text ?? '')}"><span class="ex-name">${esc(EXERCISES[e].label)}</span><span>${why}</span></button></li>`;
    }
    const done = state.sets[e] ?? 0;
    const status = done >= setsGoal(e) ? '<span class="done">✓ Done</span>' : `<span>${done} of ${setsGoal(e)} sets</span>`;
    return `<li><button data-ex="${e}" class="${e === state.exercise ? 'active' : ''}"><span class="ex-name">${esc(EXERCISES[e].label)}</span>${status}</button></li>`;
  }).join('');
  $('exercise-list').querySelectorAll<HTMLButtonElement>('button[data-ex]').forEach((b) => (b.onclick = () => selectExercise(b.dataset.ex as ExerciseId)));

  // Exercise header.
  renderRestPanel();
  syncDemo();
  void syncCamera();
  if (restWeek()) {
    const ph = MY_PLAN ? phaseFor(MY_PLAN.week) : null;
    $('exercise-step').textContent = ph ? `${ph.name} · ${phaseLabel(ph)}` : '';
    $('exercise-title').textContent = 'No camera exercises this week';
    $('setup-hint').textContent = 'Your camera is switched off for this week.';
  } else {
  const idx = state.card.exercises.indexOf(state.exercise);
  $('exercise-step').textContent = `Exercise ${idx + 1} of ${state.card.exercises.length} · set ${Math.min((state.sets[state.exercise] ?? 0) + 1, setsGoal())} of ${setsGoal()}`;
  $('exercise-title').textContent = EXERCISES[state.exercise].label;
  const tp = state.targets.find((x) => x.measure === EXERCISES[state.exercise].primary);
  const en = entryNow(state.exercise);
  const exd = EXERCISES[state.exercise];
  const hg = holdGoal(p);
  $('setup-hint').innerHTML = `${en ? `<b>This week:</b> ${esc(en.text)} ` : ''}${exd.cue ? `<b>Cue:</b> ${esc(exd.cue)} ` : ''}${esc(setupText(EXERCISES[state.exercise].setup, state.card.surgery))}${tp ? ` Aim for the green outline: ${tp.stat === 'min' ? 'straighten to' : 'about'} ${tp.value}° ${WORD[tp.measure]}` : ''}${hg ? `${tp ? ', then' : ''} <b>hold ${hg} s</b> at the end of each rep.` : tp ? '.' : ''}${state.regressed && state.card === MY_CARD ? ' <b>Lighter today:</b> previous phase\'s sets and reps (24-hour soreness rule).' : ''}`;
  }

  // Precautions and goals in plain words (safety first).
  const order = { safety: 0, progress: 1, form: 2, ask: 3 } as const;
  const rules = [...p.rules].filter((r) => r.type !== 'count_target').sort((a, b) => order[a.severity] - order[b.severity]);
  const icon = (s: string) => (s === 'safety' ? '<i class="ic warn">!</i>' : s === 'ask' ? '<i class="ic ask">?</i>' : '<i class="ic goal">◎</i>');
  const count = p.rules.find((r) => r.type === 'count_target');
  $('precautions').innerHTML = rules.map((r) => `<li class="sev-${r.severity}">${icon(r.severity)}<span>${esc(r.text)}</span></li>`).join('')
    + (count ? `<li class="sev-progress"><i class="ic goal">◎</i><span>${count.min_reps} repetitions per set, ${setsGoal()} sets${doseNow()?.note ? ` (${esc(doseNow()!.note!)})` : ''}.</span></li>` : '')
    + (state.card === MY_CARD && MY_PLAN ? `<li class="sev-progress"><i class="ic goal">◎</i><span>Effort: RPE ${rpeFor(MY_PLAN.week).range}. ${esc(rpeFor(MY_PLAN.week).focus)}</span></li>` : '');
  updateStartButton();
}

function renderRedFlags() {
  $('redflag-list').innerHTML = RED_FLAGS.map((f) => `<li><b>${esc(f.group)}:</b> ${esc(f.text)}</li>`).join('');
}

function selectExercise(e: ExerciseId) {
  if (state.phase !== 'idle' && state.phase !== 'review') return;
  state.exercise = e; state.remeasures = 0; state.lastReps = []; state.lastDecision = null;
  state.phase = 'idle';
  renderPlan();
  resetResult();
  const ex = EXERCISES[e];
  dash.reset({ measure: ex.primary, stat: 'max' }, performance.now()); dash.stop(performance.now());
}

function bindControls() {
  $<HTMLSelectElement>('card').onchange = (e) => {
    state.card = ALL_CARDS.find((c) => c.card_id === (e.target as HTMLSelectElement).value)!;
    sessionStorage.setItem(CARD_SESSION_KEY, state.card.card_id); // keep this choice for the session
    loadSets();
    loadQuestionnaires();
    state.exercise = state.card.exercises[0] ?? allExercises(state.card)[0];
    state.remeasures = 0;
    renderPlan();
    if (state.lastReps.length) renderFlip();
  };
  $<HTMLSelectElement>('pose-variant').onchange = (e) => loadPose((e.target as HTMLSelectElement).value as PoseVariant);
  $<HTMLSelectElement>('vlm-model').onchange = async (e) => {
    const next = (e.target as HTMLSelectElement).value;
    const prev = state.vlmModel;
    state.vlmModel = next;
    chip('chip-vlm', `AI: switching to ${next}…`, 'warn');
    if (prev && prev !== next) await unload(prev).catch(() => {}); // never keep two VLMs resident on 16 GB
    await warmUp({ model: next }).then(() => chip('chip-vlm', `AI: ${next} (local)`, 'ok')).catch(() => chip('chip-vlm', 'AI: offline', 'bad'));
  };
  $<HTMLInputElement>('tts').onchange = (e) => setSpeech((e.target as HTMLInputElement).checked);
  // Coach voice: female on-device voices only; the choice is remembered on this device.
  onVoices(() => {
    const sel = $<HTMLSelectElement>('voice');
    const vs = femaleVoices();
    sel.innerHTML = vs.length ? vs.map((v) => `<option value="${esc(v.name)}">${esc(v.name.replace(/ \(English \((.*)\)\)/, ' ($1)'))} · ${v.lang}</option>`).join('') : '<option>System default</option>';
    sel.value = currentVoice();
  });
  $<HTMLSelectElement>('voice').onchange = (e) => { setVoice((e.target as HTMLSelectElement).value); say("Hi, I'm your ASHWIN coach.", true); };
  $<HTMLSelectElement>('source').onchange = (e) => {
    if ((e.target as HTMLSelectElement).value === 'file') $<HTMLInputElement>('file').click();
    else { video.src = ''; startWebcam(); }
  };
  $<HTMLInputElement>('file').onchange = (e) => {
    const f = (e.target as HTMLInputElement).files?.[0];
    if (!f) return;
    (video.srcObject as MediaStream | null)?.getTracks().forEach((t) => t.stop());
    video.srcObject = null; video.src = URL.createObjectURL(f); video.loop = true; video.play();
  };
  $('btn-start').onclick = onMainButton;
  $('btn-finish').onclick = () => openQuestionnaire('post');
  $('btn-export').onclick = exportLog;
  // Hands-free friendly: Space starts / stops a set from across the room (e.g. with a remote).
  window.addEventListener('keydown', (e) => {
    if (e.code !== 'Space' || (e.target as HTMLElement).closest('input, select, textarea, button, summary')) return;
    e.preventDefault();
    onMainButton();
  });
}

function onMainButton() {
  if (qn) return; // answer the questions on screen first
  if (state.phase === 'recording') { endSet('button'); return; }
  if (state.phase === 'positioning' || state.phase === 'countdown') { speechSynthesis.cancel(); state.phase = 'idle'; showStageMsg(''); updateStartButton(); syncDemo(); return; }
  if (state.phase === 'review' && state.lastDecision) {
    if (state.lastDecision.action === 'flag') return; // the patient has been told to stop
    const done = state.sets[state.exercise] ?? 0;
    if (state.lastDecision.action !== 'remeasure' && done >= setsGoal()) {
      const i = state.card.exercises.indexOf(state.exercise);
      const next = state.card.exercises.slice(i + 1).find((e) => (state.sets[e] ?? 0) < setsGoal(e));
      if (next) { selectExercise(next); return; }
      if (!state.post) { openQuestionnaire('post'); return; }
      say('That is everything for today. Well done.', true);
      return;
    }
  }
  startSet();
}

function updateStartButton() {
  document.getElementById('sim-clock')?.classList.toggle('rec', state.phase === 'recording'); // ● REC on the video timestamp
  const b = $<HTMLButtonElement>('btn-start');
  b.classList.toggle('stop', state.phase === 'recording');
  b.disabled = false;
  syncFinishButton();
  if (restWeek()) { b.textContent = 'Nothing to coach this week'; b.disabled = true; return; }
  if (blockedToday()) { b.textContent = dayLock()?.label ?? (state.pre!.outcome.action === 'halt' ? 'Stopped: contact your surgical team' : 'Paused: see your doctor first'); b.disabled = true; return; }
  if (exerciseFlagged() && state.phase !== 'recording') { b.textContent = 'Rest, then contact your physio'; b.disabled = true; return; }
  if (!state.pre && state.phase === 'idle') { b.textContent = 'Start: 4 quick questions first'; return; }
  if (state.phase === 'recording') b.textContent = 'Stop set';
  else if (state.phase === 'positioning' || state.phase === 'countdown') b.textContent = 'Cancel';
  else if (state.phase === 'review' && state.lastDecision) {
    const done = state.sets[state.exercise] ?? 0;
    const i = state.card.exercises.indexOf(state.exercise);
    const hasNext = state.card.exercises.slice(i + 1).some((e) => (state.sets[e] ?? 0) < setsGoal(e));
    b.textContent = nextStepLabel(state.lastDecision.action, done, setsGoal(), hasNext);
    b.disabled = state.lastDecision.action === 'flag';
  } else {
    const done = state.sets[state.exercise] ?? 0;
    b.textContent = done >= setsGoal() ? 'Do an extra set' : `Start set ${done + 1} of ${setsGoal()}`;
  }
}

// ---------------------------------------------------------------- set lifecycle
function showStageMsg(html: string) {
  const el = $('stage-msg');
  el.innerHTML = html;
  el.classList.toggle('hidden', !html);
}

async function startSet() {
  if (restWeek() || blockedToday()) return;
  if (!state.pre) { openQuestionnaire('pre'); return; }
  // This phase's movement arc (e.g. short-arc or 90°–45° knee extension) drives rep counting.
  const ex = exerciseForPhase(EXERCISES[state.exercise], entryNow(state.exercise));
  // 1. Wait, hands-free, until the patient is in position.
  state.phase = 'positioning'; updateStartButton(); resetResult();
  syncDemo(); // demo slows down so live tracking keeps its full frame rate
  state.readySince = 0;
  // Before the first set of each exercise, read out what is on screen; later sets get a short prompt.
  const firstTime = !state.explained.has(`${simDayKey()}:${state.card.card_id}:${state.exercise}`);
  if (firstTime) {
    state.explained.add(`${simDayKey()}:${state.card.card_id}:${state.exercise}`);
    showStageMsg(`${esc(EXERCISES[state.exercise].label)}<small>Listen to the instructions, then get into position.</small>`);
    say(explanation(), true);
    await speechDone();
    if (state.phase !== 'positioning') return; // cancelled while explaining
  }
  showStageMsg(`Get into position<small>${esc(setupText(ex.setup, state.card.surgery))}</small>`);
  say(firstTime ? 'Now get into position.' : `Get into position. ${setupText(ex.setup, state.card.surgery)}`, true);
  state.readySince = 0;
  const t0 = performance.now();
  while (state.phase === 'positioning') {
    const now = performance.now();
    if (state.readySince && now - state.readySince > 1500) break;
    if (now - t0 > POSITION_TIMEOUT_S * 1000) break;
    await sleep(100);
  }
  if (state.phase !== 'positioning') return; // cancelled
  // 2. Countdown.
  state.phase = 'countdown'; showStageMsg('');
  const cd = $('countdown');
  cd.classList.remove('hidden');
  for (const n of [3, 2, 1]) {
    if (state.phase !== 'countdown') { cd.classList.add('hidden'); return; }
    cd.textContent = String(n); say(['', 'One', 'Two', 'Three'][n], true); await sleep(850);
  }
  cd.classList.add('hidden');
  if (state.phase !== 'countdown') return;
  // 3. Record.
  state.keyframes.clear();
  state.startFrame = snapshot(false);
  const p = compiled();
  const countRule = p.rules.find((r) => r.type === 'count_target');
  state.recorder = new SetRecorder({
    exercise: ex,
    primarySide: state.card.operated_side,
    deltaModel: state.deltaModel,
    onRep: (rep) => {
      const n = rep.index + 1;
      const activeS = (performance.now() - state.lastRepAt) / 1000; // since the set or the last rest ended
      state.lastRepAt = performance.now();
      dash.setHold(0);
      dash.addRep({ ...repPoint(p, rep, n), dur: activeS }, performance.now());
      const last = !!countRule?.min_reps && n >= countRule.min_reps;
      // "N reps done. Rest for ten seconds." Then a counted-down break before the next rep.
      if (cues) speak(cues.rep(n, rep, rep.tEnd, last ? 0 : REST_S), true);
      if (last) endSet('target reached');
      else state.restUntil = performance.now() + REST_S * 1000;
    },
    onNewPeak: (repIdx) => state.keyframes.set(repIdx, { raw: snapshot(false), overlay: snapshot(true) }),
  });
  cues = new CueEngine({ exercise: ex, rules: p.rules, targets: state.targets, side: state.card.operated_side, minReps: countRule?.min_reps, holdS: holdGoal(p), noDeeper: state.reduceRange });
  const tp = state.targets.find((t) => t.measure === ex.primary);
  const lim = p.rules.find((r) => r.severity === 'safety' && r.measure === ex.primary && r.limit_deg !== undefined)?.limit_deg;
  dash.reset({ minReps: countRule?.min_reps, measure: ex.primary, stat: tp?.stat ?? 'max', target: tp?.value, limit: lim, holdGoal: holdGoal(p) }, performance.now());
  state.setStartedAt = state.lastRepAt = performance.now();
  state.phase = 'recording'; updateStartButton(); syncDemo();
  say('Go.', true);
}

async function endSet(_why: string) {
  if (!recording() || !state.recorder) return;
  state.phase = 'review';
  state.restUntil = 0; setRestHud(0);
  dash.setHold(0);
  dash.stop(performance.now());
  const reps = state.recorder.reps;
  state.lastReps = reps;
  const p = compiled();
  const ev = evaluate(p, reps);
  const d = decide(ev, state.exercise, state.remeasures);
  state.lastDecision = d;
  if (d.action === 'flag') flagExercise(); // a precaution was crossed: not this exercise again today
  state.remeasures = d.action === 'remeasure' ? state.remeasures + 1 : 0;
  if (d.action !== 'remeasure' && reps.length) { state.sets[state.exercise] = (state.sets[state.exercise] ?? 0) + 1; saveSets(); }
  renderPlan();

  // The deterministic safety message goes out first; worded feedback follows when ready.
  if (d.action !== 'clear') say(d.instruction, true);
  renderResult(p, ev, d, null);
  renderTech(p, ev, d, null);
  // Saved on this device for the session report the moment the set ends (never uploaded).
  state.lastRecord = reps.length ? setRecord(p, ev, d, reps, '') : null;
  if (state.lastRecord) saveRecord(state.lastRecord);
  renderFlip();

  let narration: Narration;
  if ($<HTMLInputElement>('narrate').checked && state.vlmModel) {
    const kf = state.keyframes.get(worstRep(ev, reps));
    const images = [state.startFrame, kf?.raw, kf?.overlay].filter((x): x is string => !!x);
    narration = await narrate({ model: state.vlmModel }, p, ev, d, images);
    logAgent({ t: new Date().toISOString(), agent: 'narrator', source: narration.source === 'vlm' ? 'model' : 'fallback', ms: narration.latency_ms, note: narration.rejected_reason });
  } else {
    narration = templateNarration(ev, d, state.vlmModel ? 'narration off' : 'no local VLM');
  }
  renderResult(p, ev, d, narration);
  renderTech(p, ev, d, narration);
  if (d.action === 'clear' || narration.source === 'vlm') say(narration.feedback);
  if (d.questions.length) say(/pain/i.test(d.questions.join(' ')) ? 'How much pain did you have during this set?' : d.questions[0]);

  state.log.push({
    t: simNow().toISOString(), card: state.card, exercise: state.exercise, pose: `${pose.variant}/${pose.delegate}`,
    delta_model: state.deltaModel.source, reps: reps.map(summarizeRep), evaluation: ev, decision: d,
    narration: { ...narration, raw: undefined }, vlm: state.vlmModel, checkins: {},
  });
  // Add the worded feedback to the saved record once it arrives.
  if (state.lastRecord) { state.lastRecord.feedback = narration.feedback; saveRecord(state.lastRecord); }
  $('log-count').textContent = `${state.log.length} set(s) saved on this computer`;
}

/** The on-screen instructions, as the coach reads them before the first set of an exercise. */
function explanation(): string {
  const ex = EXERCISES[state.exercise];
  const en = entryNow(state.exercise);
  const tp = state.targets.find((x) => x.measure === ex.primary);
  const dose = doseNow();
  const parts = [
    `Next exercise: ${ex.label.replace(/ \(.*\)$/, '')}.`,
    en ? `This week: ${en.text}` : '',
    dose ? `Do ${dose.reps} repetitions${dose.note ? `, ${dose.note}` : ''}.` : '',
    ex.cue ? `Tip: ${ex.cue}` : '',
    setupText(ex.setup, state.card.surgery),
    tp ? `Aim for the green outline: ${tp.stat === 'min' && tp.value === 0 ? 'straighten your knee fully' : `about ${tp.value} degrees of ${WORD[tp.measure]}`}.` : '',
    holdGoal() ? `Hold each repetition at the end for ${holdGoal() === 1 ? 'one second' : `${holdGoal()} seconds`}. A timer on the screen shows your hold.` : '',
  ];
  // Speech-friendly: "°" → "degrees", "–" → "to", "lb" → "pounds", quotes dropped.
  return parts.filter(Boolean).join(' ')
    .replace(/(\d+)°?\s*–\s*(\d+)°/g, '$1 to $2 degrees').replace(/(\d+)°/g, '$1 degrees').replace(/(\d)\s*–\s*(\d)/g, '$1 to $2').replace(/\blb\b/g, 'pounds').replace(/(\d+)\s*s\b/g, '$1 second').replace(/["“”]/g, '');
}

/** Compact record of one set for the session report. */
function setRecord(p: CompiledProtocol, ev: Evaluation, d: Decision, reps: RepSummary[], feedback: string): SetRecord {
  const ex = EXERCISES[state.exercise];
  const tp = state.targets.find((t) => t.measure === ex.primary);
  const stat = tp?.stat ?? 'max';
  const k = key(ex.primary, MEASURES[ex.primary].axial ? 'left' : state.card.operated_side);
  const peaks = reps.map((r) => { const e = r.extremes[k]; const sm = stat === 'min' ? e?.min : e?.max; return { value: sm && Number.isFinite(sm.value) ? Math.round(sm.value * 10) / 10 : NaN, delta: Math.round((sm?.delta.delta ?? 0) * 10) / 10 }; });
  const lim = p.rules.find((r) => r.severity === 'safety' && r.measure === ex.primary && r.limit_deg !== undefined)?.limit_deg;
  const t = planTitle(state.card);
  const now = simNow();
  return {
    id: `${now.getTime()}-${Math.random().toString(36).slice(2, 7)}`, t: now.toISOString(), day: simDayKey(now),
    plan: { id: state.card.card_id, title: t.title, detail: t.detail, surgery: state.card.surgery, week: state.card.post_op_week, phase: MY_PLAN && state.card === MY_CARD ? phaseFor(MY_PLAN.week).name : undefined, mine: state.card === MY_CARD },
    exercise: state.exercise, exerciseLabel: ex.label, measure: WORD[ex.primary], stat, reps: reps.length,
    repsGoal: p.rules.find((r) => r.type === 'count_target')?.min_reps, setsGoal: setsGoal(),
    peaks, target: tp?.value, limit: lim, verdict: ev.overall, action: d.action, instruction: d.instruction,
    holdGoal: holdGoal(p), holds: reps.map((r) => r.holdS ?? 0),
    flags: ev.rows.filter((r) => r.status !== 'pass' && r.status !== 'ask' && r.type !== 'count_target').map((r) => ({ text: r.text, status: r.status, measured: r.measured_deg, limit: r.limit_deg, severity: r.severity })),
    feedback, checkins: {},
  };
}

function worstRep(ev: Evaluation, reps: RepSummary[]): number {
  const bad = ev.rows.find((r) => r.severity === 'safety' && (r.status === 'fail' || r.status === 'uncertain'));
  return bad?.worst_rep ?? Math.max(0, reps.length - 1);
}

function summarizeRep(r: RepSummary) {
  const ex: Record<string, unknown> = {};
  for (const [k, e] of Object.entries(r.extremes)) {
    if (!e) continue;
    ex[k] = { max: round(e.max.value), min: round(e.min.value), delta_at_max: round(e.max.delta.delta), hard_frac: round(e.nHard / Math.max(1, e.n), 2) };
  }
  return { index: r.index, t: [round(r.tStart, 2), round(r.tEnd, 2)], extremes: ex };
}

/** Speak a live cue (if enabled) and caption it on the HUD and dashboard. */
function speak(c: Cue | null, queueIfBusy = false) {
  if (!c || !liveCuesOn()) return;
  if (sayCue(c.text, c.interrupt, queueIfBusy)) dash.setCue(c.text);
}

/** One bar of the dashboard chart: the rep's peak on the primary measure and its gate status. */
function repPoint(p: CompiledProtocol, rep: RepSummary, n: number) {
  const ex = EXERCISES[state.exercise];
  const tp = state.targets.find((t) => t.measure === ex.primary);
  const e = rep.extremes[key(ex.primary, MEASURES[ex.primary].axial ? 'left' : state.card.operated_side)];
  const s = tp?.stat === 'min' ? e?.min : e?.max;
  const rows = evaluate(p, [rep]).rows.filter((r) => r.severity === 'safety');
  const status: RepStatus = !rows.length ? 'none' : rows.some((r) => r.status === 'fail') ? 'fail'
    : rows.some((r) => r.status === 'uncertain' || r.status === 'not_measured') ? 'uncertain' : 'pass';
  const peak = s && Number.isFinite(s.value) ? s.value : 0;
  const reached = !!tp && (tp.stat === 'min' ? peak <= tp.value + 5 : peak >= tp.value - 5);
  const hg = holdGoal(p);
  return { n, peak, delta: s?.delta.delta ?? 0, status, seconds: (rep.tEnd * 1000 - state.setStartedAt) / 1000, reachedTarget: reached, hold: rep.holdS, held: !!hg && (rep.holdS ?? 0) >= hg - HOLD_GRACE_S };
}

// ---------------------------------------------------------------- questionnaire
// Pre-session screening before the first set of the day, post-session feedback at the end.
// One question at a time on the stage; the answers and the decision are saved for the report.
let qn: { part: Part; i: number; answers: Answers } | null = null;

function loadQuestionnaires() {
  const day = simDayKey();
  state.pre = findResponse('pre', day, state.card.card_id) ?? null;
  state.post = findResponse('post', day, state.card.card_id) ?? null;
  applyPre();
  qn = null;
  if (restWeek()) return;
  if (dayLock() && !(state.pre && isTriage(state.pre.outcome.action))) { renderLockPanel(); return; } // locked from another plan or a check-in
  if (blockedToday()) qn = { part: 'pre', i: QUESTIONS.pre.length, answers: state.pre!.answers }; // keep the hold message on screen
  else if (!state.pre) qn = { part: 'pre', i: 0, answers: {} };
  if (!qn) return;
  renderQn(false);
  // Tell the patient, out loud, that the questions must be answered before exercising.
  if (!blockedToday()) sayWhenAllowed(`${qnIntro('pre')} ${QUESTIONS.pre[0].text}`, () => qn?.part === 'pre' && qn.i === 0);
}

/** Spoken when a questionnaire opens. */
function qnIntro(part: Part): string {
  const n = ['zero', 'one', 'two', 'three', 'four', 'five', 'six'][QUESTIONS[part].length] ?? String(QUESTIONS[part].length);
  return part === 'pre'
    ? `Before we start, please fill in ${n} quick questions on the screen. Your answers keep today's session safe. Question one.`
    : `Well done. Before you finish, please fill in ${n} quick questions on the screen about today's session. Question one.`;
}

/**
 * Day lock: after a stop or see-a-doctor decision, severe pain or a warning symptom, no exercise
 * for the rest of the simulated day, on any plan. Kept on this device.
 */
interface DayLock { source: 'triage' | 'pain' | 'symptom'; label: string; message: string }
const lockKey = () => `ashwin:lock:${simDayKey()}`;
function dayLock(): DayLock | null { try { return JSON.parse(localStorage.getItem(lockKey()) ?? 'null'); } catch { return null; } }
function setDayLock(l: DayLock) { localStorage.setItem(lockKey(), JSON.stringify(l)); }
function clearDayLock(source: DayLock['source']) { if (dayLock()?.source === source) localStorage.removeItem(lockKey()); }
/** After a precaution was crossed, that exercise is not repeated today (on this plan). */
const flagKey = () => `ashwin:flagged:${simDayKey()}`;
const flaggedToday = (): string[] => { try { return JSON.parse(localStorage.getItem(flagKey()) ?? '[]'); } catch { return []; } };
const exerciseFlagged = () => flaggedToday().includes(`${state.card.card_id}:${state.exercise}`);
function flagExercise() { localStorage.setItem(flagKey(), JSON.stringify([...new Set([...flaggedToday(), `${state.card.card_id}:${state.exercise}`])])); }

const blockedToday = () => !!dayLock() || (!!state.pre && isTriage(state.pre.outcome.action));
/** "Change my answers" is offered only briefly after answering (to fix a mis-tap), not later. */
const CHANGE_WINDOW_MS = 60_000;

/** 24-hour flare: today's reps drop to the previous phase's dose (own plan only). */
function applyPre() {
  state.regressed = state.pre?.outcome.action === 'regress';
  state.reduceRange = !!state.pre && !isTriage(state.pre.outcome.action) && reducesRange(state.pre.answers);
  if (!MY_CARD || !THERAPY) return;
  MY_CARD.overrides = MY_CARD.overrides.filter((o) => !/^ph_.*_reps$/.test(o.id));
  if (state.regressed) for (const e of THERAPY.exercises) MY_CARD.overrides.push({ id: `ph_${e}_reps`, min_reps: doseFor(THERAPY.id, e, doseWeek()).reps });
}

/** Shown on any plan once the day is locked. */
function renderLockPanel() {
  const l = dayLock()!;
  qn = { part: 'pre', i: QUESTIONS.pre.length, answers: {} };
  renderRestPanel();
  $('qn').innerHTML = `<p class="eyebrow">Today</p><div class="qn-outcome tone-bad triage"><p class="triage-tag">Exercises paused for today</p><h3>${esc(l.label)}</h3><ul><li>${esc(l.message)}</li></ul>
    <p class="qn-saved">This applies to every plan today. Your answers are in today's session report.</p></div>`;
  updateStartButton();
}

function syncFinishButton() {
  const any = Object.values(state.sets).some((n) => n > 0);
  $('btn-finish').hidden = restWeek() || !!qn || !state.pre || blockedToday() || !!state.post || !any || (state.phase !== 'idle' && state.phase !== 'review');
}

function openQuestionnaire(part: Part) {
  if (state.phase !== 'idle' && state.phase !== 'review') return;
  qn = { part, i: 0, answers: {} };
  renderQn(false);
  say(`${qnIntro(part)} ${QUESTIONS[part][0].text}`, true);
}

function closeQn() {
  qn = null;
  renderRestPanel();
  updateStartButton();
}

function renderQn(speak = true) {
  if (!qn) return;
  renderRestPanel(); // hides the camera stage while the questions are shown
  const box = $('qn');
  const qs = QUESTIONS[qn.part];
  const head = `<p class="eyebrow">${qn.part === 'pre' ? 'Before you start' : 'After your session'}</p>`;
  if (qn.i >= qs.length) { renderQnOutcome(box, head, speak); return; }
  const q = qs[qn.i];
  const chosen = qn.answers[q.id] ?? [];
  box.innerHTML = `${head}
    <div class="qn-progress"><span>Question ${qn.i + 1} of ${qs.length}<button type="button" class="qn-listen" id="qn-listen" title="Read this question aloud">🔊 Read aloud</button><button type="button" class="qn-listen qn-explain-btn" id="qn-explain" title="The questionnaire assistant explains this question in plain words">? Explain this question</button></span><span class="qn-dots">${qs.map((_, k) => `<i class="${k < qn!.i ? 'done' : k === qn!.i ? 'now' : ''}"></i>`).join('')}</span></div>
    <h3 class="qn-q">${esc(q.text)}</h3>
    ${q.multi ? '<p class="qn-hint">Choose all that apply, then press Next.</p>' : ''}
    <div class="qn-options">${q.options.map((o) => `<button type="button" class="qn-opt${chosen.includes(o.id) ? ' chosen' : ''}" data-id="${o.id}" aria-pressed="${chosen.includes(o.id)}"><span class="qn-letter">${o.id}</span><span class="qn-text"><b>${esc(o.label)}</b>${o.detail ? `<small>${esc(o.detail)}</small>` : ''}</span></button>`).join('')}</div>
    <div id="qn-explain-box"></div>
    <div class="qn-nav"><button type="button" class="link" id="qn-back"${qn.i === 0 ? ' disabled' : ''}>← Back</button>${q.multi ? `<button type="button" class="primary" id="qn-next"${chosen.length ? '' : ' disabled'}>Next →</button>` : ''}</div>`;
  box.querySelectorAll<HTMLButtonElement>('.qn-opt').forEach((b) => (b.onclick = () => {
    if (!qn) return;
    const id = b.dataset.id!;
    if (q.multi) {
      const cur = new Set(qn.answers[q.id] ?? []);
      if (cur.has(id)) cur.delete(id); else cur.add(id);
      qn.answers[q.id] = q.options.map((o) => o.id).filter((x) => cur.has(x));
      renderQn(false);
    } else {
      qn.answers[q.id] = [id];
      box.querySelectorAll('.qn-opt').forEach((x) => x.classList.toggle('chosen', x === b));
      setTimeout(() => { if (qn) { qn.i++; renderQn(); } }, 250); // brief confirmation, then the next question
    }
  }));
  box.querySelector<HTMLButtonElement>('#qn-listen')!.onclick = () => {
    if (!qn) return;
    const opts = q.options.map((o) => `${o.id}: ${o.label}`).join(' ');
    say(`${qn.i === 0 ? `${qnIntro(qn.part)} ` : ''}${q.text} ${opts}`.replace(/(\d+)\s*[–-]\s*(\d+)/g, '$1 to $2'), true);
  };
  box.querySelector<HTMLButtonElement>('#qn-explain')!.onclick = async () => {
    const out = box.querySelector<HTMLElement>('#qn-explain-box')!;
    out.innerHTML = '<p class="qn-explain">Explaining…</p>';
    const model = state.vlmModel || (await pickModel());
    const ex = await explainQuestion(model ? { model } : null, q);
    if (!qn || QUESTIONS[qn.part][qn.i] !== q) return; // moved on meanwhile
    out.innerHTML = `<p class="qn-explain">${esc(ex.text)}<small>${ex.source === 'model' ? 'Explained by the questionnaire assistant (local AI). It never suggests an answer.' : 'Standard explanation.'}</small></p>`;
    say(ex.text, true);
  };
  const back = box.querySelector<HTMLButtonElement>('#qn-back');
  if (back) back.onclick = () => { if (qn && qn.i > 0) { qn.i--; renderQn(); } };
  const next = box.querySelector<HTMLButtonElement>('#qn-next');
  if (next) next.onclick = () => { if (qn) { qn.i++; renderQn(); } };
  if (speak) say(q.text, true);
}

function renderQnOutcome(box: HTMLElement, head: string, speak: boolean) {
  const part = qn!.part, answers = qn!.answers;
  const saved = part === 'pre' ? state.pre : state.post;
  // Save once per completed questionnaire (re-showing a saved outcome doesn't save again).
  let resp = saved && saved.answers === answers ? saved : null;
  if (!resp) {
    const rpe = rpeFor(state.card === MY_CARD && MY_PLAN ? MY_PLAN.week : state.card.post_op_week).range;
    const unsafe = loadRecords().filter((r) => r.day === simDayKey() && r.plan.id === state.card.card_id && r.verdict === 'unsafe').length;
    const outcome = part === 'pre' ? preOutcome(answers, preHistory(loadResponses(), state.card.card_id, simDayKey())) : postOutcome(answers, rpe, unsafe);
    const now = simNow();
    resp = { id: `${now.getTime()}-${part}`, part, t: now.toISOString(), day: simDayKey(now), plan: { id: state.card.card_id, title: planTitle(state.card).title }, answers, outcome };
    saveResponse(resp);
    state.log.push({ t: resp.t, questionnaire: resp });
    if (part === 'pre') {
      state.pre = resp; state.preSavedAt = Date.now();
      if (isTriage(outcome.action)) setDayLock({ source: 'triage', label: outcome.action === 'halt' ? 'Stopped: contact your surgical team' : 'Paused: see your doctor first', message: outcome.messages[0] ?? outcome.title });
      applyPre(); renderPlan();
    } else state.post = resp;
  }
  const o = resp.outcome;
  const tone = isTriage(o.action) || o.action === 'reduce' ? 'bad' : o.action === 'regress' || o.action === 'caution' || o.action === 'hold_load' ? 'warn' : 'good';
  const blocked = part === 'pre' && isTriage(o.action);
  const steps = o.steps ?? [];
  box.innerHTML = `${head}
    <div class="qn-outcome tone-${tone}${blocked ? ' triage' : ''}">
      ${blocked ? `<p class="triage-tag">${o.urgency === 'today' ? 'Urgent · contact today' : 'See your doctor · next 1–2 days'}</p>` : ''}
      <h3>${esc(o.title)}</h3>
      ${blocked ? '<p class="triage-why">Why:</p>' : ''}<ul>${o.messages.map((m) => `<li>${esc(m)}</li>`).join('')}</ul>
      ${steps.length ? `<p class="triage-why">What to do now:</p><ol class="triage-steps">${steps.map((x) => `<li${/emergency/i.test(x) ? ' class="emergency"' : ''}>${esc(x)}</li>`).join('')}</ol>` : ''}
      ${blocked ? `<div class="triage-actions"><button type="button" class="primary" id="qn-email">Email my report to my doctor</button><a class="button" href="/report.html">Open today's report</a></div>
        <p class="qn-saved">Your exercises are paused and the camera is off. Your answers are saved in today's session report.</p>` : '<p class="qn-saved">Saved in today\'s session report.</p>'}</div>
    <div class="qn-nav">${part === 'post' || Date.now() - state.preSavedAt < CHANGE_WINDOW_MS ? '<button type="button" class="link" id="qn-redo">Change my answers</button>' : '<span></span>'}
      ${blocked ? '' : `<button type="button" class="primary" id="qn-done">${part === 'pre' ? 'Start exercises →' : 'Done'}</button>`}</div>`;
  const email = box.querySelector<HTMLButtonElement>('#qn-email');
  if (email) email.onclick = () => {
    // Opens the patient's own email app with today's report; nothing is sent automatically.
    const r = buildReport(loadRecords(), resp!.day, state.card.card_id, undefined, loadResponses());
    const body = [`${o.title}`, ...o.messages.map((m) => `- ${m}`), '', reportText(r)].join('\n');
    location.href = `mailto:?subject=${encodeURIComponent(`ASHWIN: please review my recovery (${resp!.day})`)}&body=${encodeURIComponent(body)}`;
  };
  const redo = box.querySelector<HTMLButtonElement>('#qn-redo');
  if (redo) redo.onclick = () => { qn = { part, i: 0, answers: { ...answers } }; if (part === 'pre') { state.pre = null; clearDayLock('triage'); applyPre(); } else state.post = null; renderPlan(); renderQn(); };
  const done = box.querySelector<HTMLButtonElement>('#qn-done');
  if (done) done.onclick = () => { closeQn(); if (part === 'pre') void startSet(); else say('Well done today. Rest well.', true); };
  updateStartButton();
  const spoken = blocked ? `${o.title} ${o.messages[0] ?? ''} ${steps.slice(0, 2).join(' ')}` : `${o.title} ${o.messages[0] ?? ''}`;
  if (speak) say(spoken.replace(/(\d+)\s*[–-]\s*(\d+)/g, '$1 to $2').replace(/→/g, 'then'), true);
}

// ---------------------------------------------------------------- frame loop
let frames = 0, fpsT0 = performance.now(), lastTick = 0;
/** Pose tracking runs at a steady 30 FPS (a webcam's frame rate); faster refreshes only repeat frames. */
const TRACK_FPS = 30;
function loop() {
  requestAnimationFrame(loop);
  const tickNow = performance.now();
  if (tickNow - lastTick < 1000 / TRACK_FPS - 1) return;
  lastTick = tickNow;
  if (video.readyState < 2 || !video.videoWidth) return;
  const W = video.videoWidth, H = video.videoHeight;
  if (canvas.width !== W) { canvas.width = W; canvas.height = H; }
  const res = pose.detect(video);
  frames++;
  const now = performance.now();
  if (now - fpsT0 > 1000) { chip('chip-fps', `${Math.round((frames * 1000) / (now - fpsT0))} / ${TRACK_FPS} fps`, frames >= 25 ? 'ok' : 'warn'); frames = 0; fpsT0 = now; }
  ctx.clearRect(0, 0, W, H);
  // Several people in view: coach only the nearest (largest, and sticky between frames).
  const people = res?.landmarks ?? [];
  const pickd = pickNearest(people, state.tracked);
  state.tracked = pickd.center;
  state.othersInView = pickd.others;
  const lms = pickd.index >= 0 ? people[pickd.index] : undefined;
  const world = pickd.index >= 0 ? res?.worldLandmarks?.[pickd.index] : undefined;
  // Privacy: pixelate every detected face, not just the patient's.
  otherFaces.update(people.filter((_, i) => i !== pickd.index).map((p) => faceBox(p, W, H)).filter((b): b is Box => !!b), now);
  state.otherFaces = otherFaces.current();
  if (privacyOn()) for (const ob of state.otherFaces) pixelate(ctx, video, ob);
  // Identity protection: mosaic the head before anything else is drawn.
  if (lms) faces.update(faceBox(lms, W, H), now);
  const fb = privacyOn() ? faces.current(now) : null;
  if (fb) pixelate(ctx, video, fb);
  const ex = EXERCISES[state.exercise];
  if (!lms || !world) {
    chip('chip-view', 'view: no person', 'bad');
    setPosition('Step into view', 'bad');
    setFeedback('none', false);
    state.lastLandmarks = null; state.readySince = 0;
    updateRest(now);
    if (recording() && !state.restUntil && now - state.lastRepAt > IDLE_END_S * 1000) endSet('idle');
    return;
  }
  state.lastLandmarks = { lms };

  const sk = skeletonFromMediaPipe2D(lms, W, H);
  const yaw = bodyYawDeg(skeletonFromMediaPipeWorld(world, lms));
  const measures = computeMeasures(sk);
  const side = state.card.operated_side;
  const oop = Math.abs(outOfPlaneDeg(ex.primary, yaw, ex.view));
  chip('chip-view', `view: ${ex.view} needed · off by ${Math.round(oop)}°`, oop <= 15 ? 'ok' : oop <= 30 ? 'warn' : 'bad');

  // Friendly position indicator; it also gates the hands-free start.
  const prim = measures[key(ex.primary, MEASURES[ex.primary].axial ? 'left' : side)];
  const other = measures[key(ex.primary, side === 'left' ? 'right' : 'left')];
  let ready = false;
  if (!prim || prim.vis < 0.5) {
    if (ex.view === 'side' && other && other.vis >= 0.7) setPosition(`Turn around: ${side} side towards the camera`, 'warn');
    else setPosition('Step back so your whole body is in view', 'warn');
  } else if (oop > 25) setPosition(ex.view === 'side' ? 'Turn side-on to the camera' : 'Face the camera', 'warn');
  else { setPosition('Good position', 'ok'); ready = true; }
  if (ready) { if (!state.readySince) state.readySince = now; } else state.readySince = 0;

  let labels: AngleLabel[] = [];
  updateRest(now);
  if (recording() && state.recorder && !state.restUntil) {
    const fs = state.recorder.push({ t: now / 1000, measures, yawDeg: yaw });
    if (cues && recording()) speak(cues.frame(fs));
    // Red at once when a limit is crossed; back to green only after a short steady moment.
    const ls = limitState(fs, compiled().rules, side);
    if (ls === 'bad') state.glowBadUntil = now + 400;
    setFeedback(now < state.glowBadUntil ? 'bad' : ls === 'none' ? 'none' : 'good', state.viewClear);
    dash.tick(now);
    dash.setHold(fs.repActive ? fs.holdS : 0);
    labels = ex.tracked.map((m) => {
      const f = fs.filtered[key(m, MEASURES[m].axial ? 'left' : side)];
      return f ? { measure: m, side, value: f.value, delta: f.delta.delta, color: f.delta.hardAbstain ? '#fbbf24' : '#ffffff' } : null;
    }).filter((x): x is AngleLabel => !!x);
    const pf = fs.filtered[key(ex.primary, MEASURES[ex.primary].axial ? 'left' : side)];
    if (pf) updateGauge(ex.primary, pf.value);
    const n = state.recorder.reps.length;
    if (recording() && now - state.lastRepAt > (n ? IDLE_END_S : IDLE_END_S * 2.5) * 1000) endSet('idle');
  } else {
    if (recording()) { dash.tick(now); dash.setHold(0); } // resting between reps
    labels = ex.tracked.map((m) => {
      const r = measures[key(m, MEASURES[m].axial ? 'left' : side)];
      return r ? { measure: m, side, value: r.value, delta: 0, color: 'rgba(255,255,255,0.7)' } : null;
    }).filter((x): x is AngleLabel => !!x);
    if (prim) updateGauge(ex.primary, prim.value);
    setFeedback(state.viewClear ? 'good' : 'none', state.viewClear);
  }
  if ($<HTMLInputElement>('guide').checked) {
    const g = buildGhost(state.exercise, lms, W, H, side, state.targets);
    const tp = state.targets.find((t) => t.measure === ex.primary);
    const matched = !!tp && prim !== undefined && Math.abs(prim.value - tp.value) <= 5;
    if (g) drawGhost(ctx, g, W, matched);
  }
  drawSkeleton(ctx, lms, W, H, side, labels);
}

/** The break between reps: count down on the video, then "Next rep. Go." (idle timing restarts). */
function updateRest(now: number) {
  if (!state.restUntil) return;
  if (!recording()) { state.restUntil = 0; setRestHud(0); return; }
  const left = (state.restUntil - now) / 1000;
  if (left > 0) { setRestHud(Math.ceil(left)); return; }
  state.restUntil = 0;
  setRestHud(0);
  state.lastRepAt = now;
  say('Next rep. Go.', true);
  dash.setCue('Next rep. Go.');
}

function setRestHud(seconds: number) {
  const el = $('hud-rest');
  el.classList.toggle('show', seconds > 0);
  if (seconds > 0) el.querySelector('b')!.textContent = String(seconds);
}

/** Green/red glow around the camera view, red tinge when the patient is not in clear view. */
function setFeedback(glow: 'good' | 'bad' | 'none', clearView: boolean) {
  const w = document.querySelector<HTMLElement>('.video-wrap')!;
  w.classList.toggle('glow-good', glow === 'good' && clearView);
  w.classList.toggle('glow-bad', glow === 'bad');
  w.classList.toggle('unclear', !clearView);
}

function setPosition(text: string, tone: 'ok' | 'warn' | 'bad') {
  state.viewClear = tone === 'ok';
  if (state.othersInView > 0) text += ` · ignoring ${state.othersInView} other ${state.othersInView === 1 ? 'person' : 'people'}`;
  const el = $('position');
  if (el.textContent !== text) el.textContent = text;
  el.className = `position ${tone}`;
}

function updateGauge(m: MeasureId, value: number) {
  const pct = (x: number) => `${Math.max(0, Math.min(100, (x / 180) * 100))}%`;
  const w = WORD[m];
  $('gauge-label').textContent = `${w[0].toUpperCase()}${w.slice(1)}: ${Math.round(value)}°`;
  $('gauge-val').style.left = pct(value);
  $('gauge-band').style.width = '0';
  const lim = compiled().rules.find((r) => r.severity === 'safety' && r.measure === m && r.limit_deg !== undefined);
  const el = $('gauge-limit');
  if (lim) { el.classList.remove('hidden'); el.style.left = pct(lim.limit_deg!); el.title = `your limit: ${lim.limit_deg}°`; } else el.classList.add('hidden');
  const tgt = state.targets.find((t) => t.measure === m);
  const te = $('gauge-target');
  if (tgt) { te.classList.remove('hidden'); te.style.left = pct(tgt.value); te.title = `your target: ${tgt.value}°`; } else te.classList.add('hidden');
}

/** JPEG keyframe (≤ 512 px wide) of the current video frame, optionally with the overlay. */
function snapshot(withOverlay: boolean): string {
  if (!video.videoWidth) return '';
  const w = Math.min(512, video.videoWidth), h = Math.round((w * video.videoHeight) / video.videoWidth);
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d')!;
  x.drawImage(video, 0, 0, w, h);
  // Keyframes for the AI are always pixelated, whatever the on-screen setting. If no face has
  // been located, no frame is kept, so an unprotected face is never stored or sent.
  const fb = faces.current(performance.now());
  if (!fb) return '';
  pixelate(x, video, fb, w / video.videoWidth);
  for (const ob of state.otherFaces) pixelate(x, video, ob, w / video.videoWidth);
  if (withOverlay && state.lastLandmarks) drawSkeleton(x, state.lastLandmarks.lms, w, h, state.card.operated_side);
  return c.toDataURL('image/jpeg', 0.8);
}

// ---------------------------------------------------------------- rendering (patient)
function resetResult() {
  const el = $('result');
  el.className = 'result empty';
  el.textContent = 'Your feedback will appear here after each set.';
}

function renderResult(p: CompiledProtocol, ev: Evaluation, d: Decision, n: Narration | null) {
  const el = $('result');
  el.className = 'result';
  const h = HEADLINE[ev.overall];
  const mark = { ok: '✓', bad: '✕', unsure: '?', info: '•' } as const;
  const items = checklist(ev, p).map((c) => `<li class="m-${c.mark}"><i>${mark[c.mark]}</i><span>${esc(c.text)}</span></li>`).join('');
  const asks = ev.rows.filter((r) => r.status === 'ask');
  const checkins = asks.map((r) => /pain/i.test(r.text)
    ? `<div class="checkin" data-rule="${r.rule_id}" data-kind="pain"><p>How much pain did you have during this set?</p>
        <div class="choices"><button data-v="none">None or mild <small>0–4</small></button><button data-v="moderate">Moderate <small>5–6</small></button><button data-v="severe">Severe <small>7–10</small></button></div><p class="advice"></p></div>`
    : `<div class="checkin" data-rule="${r.rule_id}" data-kind="yesno"><p>${esc(r.text)}</p>
        <div class="choices"><button data-v="yes">Yes</button><button data-v="no">No</button><button data-v="unsure">Not sure</button></div><p class="advice"></p></div>`).join('');
  el.innerHTML = `
    <div class="headline-box tone-${h.tone}"><p class="verdict-title">${h.title}</p>
      ${d.action !== 'clear' ? `<p class="instruction">${esc(d.instruction)}</p>` : ''}</div>
    <ul class="checklist">${items}</ul>
    <div class="coach-words">${n ? esc(n.feedback) : '<span class="muted">Your coach is writing feedback…</span>'}</div>
    ${checkins}`;
  el.querySelectorAll<HTMLDivElement>('.checkin').forEach((box) => {
    box.querySelectorAll<HTMLButtonElement>('button').forEach((b) => (b.onclick = () => answerCheckin(box, b)));
  });
  updateStartButton();
}

function answerCheckin(box: HTMLDivElement, b: HTMLButtonElement) {
  box.querySelectorAll('button').forEach((x) => x.classList.toggle('chosen', x === b));
  const v = b.dataset.v!;
  const isPain = box.dataset.kind === 'pain';
  const concern = isPain ? (v === 'severe' ? 'stop' : 'none') : checkinConcern(box.dataset.rule!, v);
  const advice = isPain ? PAIN_ADVICE[v as PainLevel] : CHECKIN_ADVICE[concern];
  box.querySelector('.advice')!.textContent = advice;
  say(advice, true);
  const last = state.log.at(-1) as { checkins: Record<string, string> } | undefined;
  if (last) last.checkins[box.dataset.rule!] = v;
  if (state.lastRecord) { state.lastRecord.checkins[box.dataset.rule!] = v; saveRecord(state.lastRecord); }
  if (concern === 'stop') {
    setDayLock(isPain
      ? { source: 'pain', label: 'Rest for today', message: 'You reported severe pain during a set. Rest, and contact your care team if it does not settle.' }
      : { source: 'symptom', label: 'Stopped: contact your care team', message: 'You reported a warning symptom (new numbness, weakness, dizziness or unsteadiness). Contact your care team today; if it came on suddenly or is severe, call your emergency number.' });
    void syncCamera();
    updateStartButton();
  }
}

// ---------------------------------------------------------------- rendering (physio)
function renderTech(p: CompiledProtocol, ev: Evaluation, d: Decision, n: Narration | null) {
  const rows = ev.rows.map((r) => `<tr>
      <td title="${esc(r.text)}">${esc(r.rule_id)}</td>
      <td>${r.count !== undefined ? `${r.count} reps` : r.measured_deg !== undefined ? `${Math.round(r.measured_deg)}°` : '–'}</td>
      <td>${limitText(p, r)}</td>
      <td>${r.delta_deg !== undefined ? `±${Math.round(r.delta_deg)}°` : ''}</td>
      <td class="s-${r.status}">${r.status}${r.cause ? ` (${r.cause})` : ''}</td></tr>`).join('');
  $('tech').innerHTML = `
    <p>Verdict <b>${ev.overall}</b> · action <b>${d.action}</b> · ${ev.reps} reps · card ${esc(p.card.card_id)} · error model: ${state.deltaModel.source}</p>
    <table><thead><tr><th>rule</th><th>measured</th><th>limit</th><th>±δ</th><th>status</th></tr></thead><tbody>${rows}</tbody></table>
    ${n ? `<p class="src">${n.source === 'vlm' ? `Feedback worded by ${esc(state.vlmModel)} in ${Math.round(n.latency_ms ?? 0)} ms` : `Standard wording${n.rejected_reason ? ` (AI output rejected: ${esc(n.rejected_reason)})` : ''}`}${n.visual_flags.length ? ` · visual flags: ${n.visual_flags.join(', ')}` : ''}${n.escalate ? ' · escalation recommended' : ''}</p>` : ''}`;
}

function limitText(p: CompiledProtocol, r: EvidenceRow): string {
  if (r.min_reps !== undefined) return `≥ ${r.min_reps}`;
  if (r.limit_deg === undefined) return '';
  const rule = p.rules.find((x) => x.id === r.rule_id);
  const atLeast = r.type === 'precaution_floor' || (r.type === 'rom_target' && rule?.stat !== 'min');
  return `${atLeast ? '≥' : '≤'} ${r.limit_deg}°`;
}

/** The same measured reps, re-judged under every other plan (ProtocolFlip, for the physio). */
function renderFlip() {
  const el = $('flip');
  const cards = ALL_CARDS.filter((c) => c.exercises.includes(state.exercise));
  if (!state.lastReps.length || cards.length < 2) { el.classList.add('hidden'); return; }
  el.classList.remove('hidden');
  const rows = cards.map((c) => {
    const ev = evaluate(compiled(c), state.lastReps);
    const t = planTitle(c);
    return `<tr><td>${esc(t.title)}${t.detail ? ` <span class="muted">(${esc(t.detail.toLowerCase())})</span>` : ''}</td><td><span class="verdict v-${ev.overall}">${ev.overall.replace('_', ' ')}</span></td></tr>`;
  }).join('');
  el.innerHTML = `<h3>Same reps under other plans</h3><table><tbody>${rows}</tbody></table>`;
}

function exportLog() {
  const blob = new Blob([JSON.stringify(state.log, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = `ashwin-session-${Date.now()}.json`; a.click();
}

// ---------------------------------------------------------------- utils
function chip(id: string, text: string, cls?: 'ok' | 'warn' | 'bad') {
  const el = $(id); el.textContent = text; el.className = `chip${cls ? ' ' + cls : ''}`;
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const round = (x: number, d = 1) => (Number.isFinite(x) ? Math.round(x * 10 ** d) / 10 ** d : null);
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

init().catch((e) => { console.error(e); chip('chip-pose', `error: ${(e as Error).message}`, 'bad'); });
