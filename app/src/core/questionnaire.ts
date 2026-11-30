// Pre- and post-session questionnaire (multiple choice), from the project's "Pre- and
// Post-Session Physiotherapy Questionnaire". Pre-session screens for red flags and calibrates
// today's session (24-hour soreness rule); post-session guides the next session. The decision
// matrix (Part 3) is applied here, deterministically. Answers are saved on this device only.

export type Part = 'pre' | 'post';
export interface QOption { id: string; label: string; detail?: string; stop?: boolean }
export interface Question { id: string; part: Part; title: string; text: string; multi?: boolean; options: QOption[] }

export const PRE: Question[] = [
  {
    id: 'pre_redflags', part: 'pre', title: 'New symptoms', multi: true,
    text: 'How are you feeling overall, and have you noticed any new symptoms since your last session?',
    options: [
      { id: 'A', label: 'Feeling well; the incision is clean, dry and healing as expected.' },
      { id: 'B', label: 'Mild, expected muscle soreness or stiffness around the operated joint.' },
      { id: 'C', label: 'New calf pain, tenderness, warmth or noticeable swelling in one lower leg.', stop: true },
      { id: 'D', label: 'Fever (over 101°F / 38.3°C), chills, spreading redness, or new drainage or pus from the incision.', stop: true },
      { id: 'E', label: 'New or worsening numbness, pins and needles, or sudden weakness (e.g. foot drop or can\'t lift the arm or leg).', stop: true },
    ],
  },
  {
    id: 'pre_pain', part: 'pre', title: 'Pain at rest',
    text: 'What is your resting pain level right now in the operated area, before warming up?',
    options: [
      { id: 'A', label: '0–2 out of 10', detail: 'No pain or a minimal background ache.' },
      { id: 'B', label: '3–4 out of 10', detail: 'Mild, tolerable discomfort.' },
      { id: 'C', label: '5–6 out of 10', detail: 'Moderate pain.' },
      { id: 'D', label: '7–10 out of 10', detail: 'Severe or sharp pain.' },
    ],
  },
  {
    id: 'pre_24h', part: 'pre', title: 'After your last session',
    text: 'How did your operated joint respond in the 24 hours after your last exercise session?',
    options: [
      { id: 'A', label: 'Felt better or looser; no extra swelling or stiffness.' },
      { id: 'B', label: 'Mild muscle tiredness that was gone within 24 hours.' },
      { id: 'C', label: 'More swelling, warmth or aching that lasted more than 24 hours.' },
      { id: 'D', label: 'A sharp "pop", sudden giving way, or the joint locking.' },
    ],
  },
  {
    id: 'pre_ready', part: 'pre', title: 'Precautions and medication',
    text: 'Before starting today\'s exercises, which of these applies to you?',
    options: [
      { id: 'A', label: 'I know my current precautions, and I haven\'t taken pain medication in the last 2 hours.' },
      { id: 'B', label: 'I took prescription pain medication in the last 1–2 hours.' },
      { id: 'C', label: 'I\'m unsure of my weight-bearing status or movement restrictions.' },
    ],
  },
];

export const POST: Question[] = [
  {
    id: 'post_pain', part: 'post', title: 'Highest pain',
    text: 'What was the highest pain you felt while doing today\'s exercises?',
    options: [
      { id: 'A', label: '0–2 out of 10', detail: 'Pain-free, or just a stretch.' },
      { id: 'B', label: '3–4 out of 10', detail: 'Mild discomfort that settled straight away between sets.' },
      { id: 'C', label: '5–6 out of 10', detail: 'Moderate discomfort; I had to adjust my form or go lighter.' },
      { id: 'D', label: '7–10 out of 10', detail: 'Sharp, pinching or catching pain in the joint.' },
    ],
  },
  {
    id: 'post_rpe', part: 'post', title: 'Effort',
    text: 'Overall, how hard did today\'s exercises feel?',
    options: [
      { id: 'A', label: 'Very light (1–2 out of 10)', detail: 'Effortless, like a warm-up.' },
      { id: 'B', label: 'Light to moderate (3–4)', detail: 'Controlled; I could easily hold a conversation.' },
      { id: 'C', label: 'Challenging (5–6)', detail: 'Tired muscles on the last 2–3 reps, form still good.' },
      { id: 'D', label: 'Hard (7–8)', detail: 'Real effort that needed full concentration.' },
      { id: 'E', label: 'Maximal (9–10)', detail: 'My form broke down, or it felt overly strained.' },
    ],
  },
  {
    id: 'post_quality', part: 'post', title: 'Movement control', multi: true,
    text: 'How did your movement control feel during the main exercises today?',
    options: [
      { id: 'A', label: 'Smooth, controlled and even from start to finish.' },
      { id: 'B', label: 'I needed extra concentration or support (counter, chair or cane) to stop wobbling or shifting my weight.' },
      { id: 'C', label: 'I noticed compensations as I tired (leaning, hiking a hip, shrugging, or knees caving in).' },
      { id: 'D', label: 'Stiffness or tightness limited my range, without sharp pain.' },
    ],
  },
  {
    id: 'post_status', part: 'post', title: 'How it feels now',
    text: 'How does the operated area feel now, compared with when you started?',
    options: [
      { id: 'A', label: 'Warmer, looser and moving better; I feel confident.' },
      { id: 'B', label: 'About the same, with normal mild muscle tiredness.' },
      { id: 'C', label: 'Tighter, more swollen or throbbing.' },
      { id: 'D', label: 'Anxious or unsure about a particular exercise.' },
    ],
  },
];

export const QUESTIONS: Record<Part, Question[]> = { pre: PRE, post: POST };
export type Answers = Record<string, string[]>; // question id → chosen option ids

/**
 * What today's session does after the pre-session answers, most serious last:
 *   halt    urgent: contact the surgical team today (red flags, or a "pop" / giving way)
 *   refer   worsening recovery: see a doctor before continuing physiotherapy
 *   hold    (older records only) session held for the day
 *   regress a single flare: today drops to the previous phase's dose
 *   caution go ahead, with guidance
 */
export type PreAction = 'halt' | 'refer' | 'hold' | 'regress' | 'caution' | 'proceed';
/** What the next session should do after the post-session answers. */
export type PostAction = 'reduce' | 'hold_load' | 'progress' | 'maintain';
export interface Outcome<A extends string> {
  action: A; title: string; messages: string[];
  /** Triage only: what to do now, in order. */
  steps?: string[];
  /** Triage only: how soon to contact the doctor. */
  urgency?: 'today' | 'soon';
}

const has = (a: Answers, q: string, ...ids: string[]) => (a[q] ?? []).some((x) => ids.includes(x));

/** Answers that lower today's targets by a quarter (moderate resting pain, or recent pain medication). */
export const reducesRange = (a: Answers) => has(a, 'pre_pain', 'C') || has(a, 'pre_ready', 'B');
/** Resting pain as a level 0–3 (0–2, 3–4, 5–6, 7–10 out of 10), or undefined. */
const painLevel = (a?: Answers) => { const i = ['A', 'B', 'C', 'D'].indexOf((a?.pre_pain ?? [])[0]); return i < 0 ? undefined : i; };
const PAIN_WORDS = ['0–2', '3–4', '5–6', '7–10'];
const EMERGENCY = 'Chest pain, trouble breathing or coughing blood: call your emergency number now.';

/** Blocks the exercises: urgent today, or worsening recovery that needs a doctor first. */
export const isTriage = (action: string) => action === 'halt' || action === 'refer' || action === 'hold';

/**
 * Pre-session decision: the questionnaire's decision matrix, plus triage for worsening recovery.
 * `history`: earlier pre-session answers for this patient, most recent first (used for trends).
 */
export function preOutcome(a: Answers, history: Answers[] = []): Outcome<PreAction> {
  // 1. Urgent: possible clot, infection, nerve injury, or a re-injury. Surgical team today.
  const urgent: string[] = [];
  if (has(a, 'pre_redflags', 'C')) urgent.push('New calf pain, warmth or swelling in one leg can be a blood clot (DVT).');
  if (has(a, 'pre_redflags', 'D')) urgent.push('Fever, chills, spreading redness or drainage can mean a wound infection.');
  if (has(a, 'pre_redflags', 'E')) urgent.push('New numbness, pins and needles or weakness can mean a nerve problem.');
  if (has(a, 'pre_24h', 'D')) urgent.push('A "pop", giving way or locking can mean the repair, graft or joint has been injured.');
  if (urgent.length) {
    return {
      action: 'halt', urgency: 'today', title: 'Stop: contact your surgical team today.', messages: urgent,
      steps: [
        "Don't do today's exercises.",
        "Call your surgeon's office or surgical team today. If you can't reach them, go to urgent care.",
        "Share today's session report so they can see your answers.",
        EMERGENCY,
      ],
    };
  }

  // 2. Worsening recovery: severe pain, repeated flares, or resting pain rising over sessions.
  const worse: string[] = [];
  const now = painLevel(a), p1 = painLevel(history[0]), p2 = painLevel(history[1]);
  if (now === 3) worse.push('Severe pain at rest (7–10 out of 10) isn\'t expected at this stage of recovery.');
  else if (now !== undefined && now >= 2 && p1 !== undefined && p2 !== undefined && p2 < p1 && p1 < now) {
    worse.push(`Your resting pain has gone up at each of your last 3 sessions (${PAIN_WORDS[p2]} → ${PAIN_WORDS[p1]} → ${PAIN_WORDS[now]} out of 10).`);
  } else if (now === 2 && p1 === 2 && p2 === 2) {
    worse.push('Your resting pain has stayed moderate (5–6 out of 10) for 3 sessions in a row.');
  }
  const flares = [a, ...history.slice(0, 2)].filter((x) => has(x, 'pre_24h', 'C')).length;
  if (has(a, 'pre_24h', 'C') && flares >= 2) worse.push(`Your joint stayed swollen or sore for more than 24 hours after ${flares} of your last 3 sessions: the exercises may be more than it can handle right now.`);
  if (worse.length) {
    return {
      action: 'refer', urgency: 'soon', title: 'Please see your doctor before continuing physiotherapy.', messages: worse,
      steps: [
        'Pause your exercise programme: no camera exercises today.',
        'Contact your doctor or surgeon\'s office in the next 1–2 days, sooner if it gets worse.',
        'Share today\'s session report so they can see how your recovery is going.',
        'Rest, and ice and elevate as advised. Answer these questions again before your next session.',
        EMERGENCY,
      ],
    };
  }

  // 3. Calibrate today's session.
  const msgs: string[] = [];
  let action: PreAction = 'proceed';
  const bump = (x: PreAction) => { const order: PreAction[] = ['proceed', 'caution', 'regress']; if (order.indexOf(x) > order.indexOf(action)) action = x; };
  if (has(a, 'pre_24h', 'C')) { bump('regress'); msgs.push('Your joint flared for more than 24 hours after last time, so today drops back to the previous phase\'s sets and reps. Ice and elevate as advised.'); }
  if (has(a, 'pre_pain', 'C')) { bump('caution'); msgs.push('Moderate pain (5–6): today\'s targets are lowered by a quarter. Stay at or below the green outline and don\'t push into pain.'); }
  if (has(a, 'pre_pain', 'B')) msgs.push('Mild pain (3–4): fine to go ahead; tell the coach if it rises during a set.');
  if (has(a, 'pre_ready', 'B')) { bump('caution'); msgs.push('Pain medication can hide warning pain: today\'s targets are lowered by a quarter; keep your effort light (4 out of 10 or less).'); }
  if (has(a, 'pre_ready', 'C')) { bump('caution'); msgs.push('Read your precautions under "This week, remember" before you start. If anything is still unclear, ask your physiotherapist before exercising.'); }
  const title = { regress: 'Lighter session today.', caution: 'Go ahead, with care.', proceed: 'You\'re ready to start.' }[action as 'regress' | 'caution' | 'proceed'];
  if (action === 'proceed' && !msgs.length) msgs.push('Thanks. Your exercises are ready below.');
  return { action, title, messages: msgs };
}

/** Earlier pre-session answers for the same patient (own plans share history across weeks), most recent first. */
export function preHistory(all: QResponse[], planId: string, beforeDay: string): Answers[] {
  const same = (id: string) => (planId.startsWith('my_') ? id.startsWith('my_') : id === planId);
  return all.filter((r) => r.part === 'pre' && r.day < beforeDay && same(r.plan.id)).sort((x, y) => y.day.localeCompare(x.day)).map((r) => r.answers);
}

/** Numbers in an RPE range like "2–4 / 10". */
function rpeRange(range: string): [number, number] {
  const m = range.match(/(\d+)\s*[–-]\s*(\d+)/);
  return m ? [Number(m[1]), Number(m[2])] : [0, 10];
}
const RPE_OPTION: Record<string, [number, number]> = { A: [1, 2], B: [3, 4], C: [5, 6], D: [7, 8], E: [9, 10] };

/**
 * Post-session decision for the next session. `rpeTarget` is this phase's range, e.g. "5–6 / 10".
 * `unsafeSets`: sets today where the camera saw a precaution crossed; progression waits for the physio.
 */
export function postOutcome(a: Answers, rpeTarget: string, unsafeSets = 0): Outcome<PostAction> {
  const msgs: string[] = [];
  const [lo] = rpeRange(rpeTarget);
  const rpe = RPE_OPTION[(a.post_rpe ?? [])[0]];
  const belowTarget = !!rpe && rpe[1] < lo;
  const onlySmooth = (a.post_quality ?? []).length === 1 && has(a, 'post_quality', 'A');
  let action: PostAction = 'maintain';
  if (has(a, 'post_rpe', 'E')) { action = 'reduce'; msgs.push('It felt maximal or your form broke down: reduce the load or reps next session.'); }
  if (has(a, 'post_quality', 'C')) {
    if (action !== 'reduce') action = 'hold_load';
    msgs.push('You noticed compensations: keep the same depth and reps next time, and focus on slow tempo and the coach\'s form cues before moving up.');
  }
  if (unsafeSets > 0 && action === 'maintain') {
    action = 'hold_load';
    msgs.push(`The camera saw a precaution crossed in ${unsafeSets} set${unsafeSets === 1 ? '' : 's'} today: stay at this level until your physiotherapist has reviewed it.`);
  }
  if (action === 'maintain' && has(a, 'post_pain', 'A', 'B') && onlySmooth && belowTarget) {
    action = 'progress';
    msgs.push(`Low pain, smooth control and effort below this phase's target (RPE ${rpeTarget}). Ask your physiotherapist whether you are ready for more reps or range; this app does not change your plan.`);
  }
  if (has(a, 'post_pain', 'D')) msgs.push('Sharp or catching pain: tell your physiotherapist which exercise caused it so it can be modified.');
  if (has(a, 'post_status', 'C')) msgs.push('Tighter or more swollen: ice and elevate as directed, and watch it over the next 24 hours.');
  if (has(a, 'post_status', 'D')) msgs.push('Unsure about an exercise: ask your physiotherapist about cues or an easier version.');
  if (action === 'maintain' && !msgs.length) msgs.push('Keep the same plan next session.');
  const title = { reduce: 'Next time: go lighter.', hold_load: 'Next time: stay at this level.', progress: 'Ask your physiotherapist about progressing.', maintain: 'Next time: keep the same plan.' }[action];
  return { action, title, messages: msgs };
}

export interface QResponse {
  id: string;
  part: Part;
  t: string;   // ISO time (simulated clock)
  day: string; // YYYY-MM-DD (simulated)
  plan: { id: string; title: string };
  answers: Answers;
  outcome: Outcome<string>;
}

export const Q_KEY = 'ashwin:questionnaires';
type Store = Pick<Storage, 'getItem' | 'setItem'>;

export function loadResponses(s: Store | undefined = globalThis.localStorage): QResponse[] {
  try { return JSON.parse(s?.getItem(Q_KEY) ?? '[]') as QResponse[]; } catch { return []; }
}
/** Save (or replace) a response; one per part, day and plan. */
export function saveResponse(r: QResponse, s: Store | undefined = globalThis.localStorage) {
  const all = loadResponses(s).filter((x) => !(x.part === r.part && x.day === r.day && x.plan.id === r.plan.id));
  all.push(r);
  s?.setItem(Q_KEY, JSON.stringify(all.slice(-400)));
}
export function findResponse(part: Part, day: string, planId: string, s?: Store): QResponse | undefined {
  return loadResponses(s).find((x) => x.part === part && x.day === day && x.plan.id === planId);
}

/** "C, D" → the chosen options' labels, for reports. */
export function answerText(q: Question, ids: string[] = []): string {
  const strip = (t: string) => t.replace(/\.$/, '');
  return ids.map((id) => q.options.find((o) => o.id === id)).filter((o): o is QOption => !!o)
    .map((o) => (o.detail ? `${o.label}: ${strip(o.detail)}` : strip(o.label))).join('; ') || '—';
}
