// Protocol cards. A *template* (e.g. THA) holds rules conditioned on post-op week and
// surgical approach; a *patient card* picks a template and sets the patient's fields.
// Changing exactly one card field (week, approach, side, a limit) is what ProtocolFlip does.
//
// ALL TEMPLATES AND CARDS IN THIS REPO ARE SYNTHETIC RESEARCH ARTIFACTS, NOT CLINICAL ADVICE.
import { z } from 'zod';
import { parse as parseYaml } from 'yaml';
import { MEASURES, MeasureId, Side } from './kinematics';
import { EXERCISES, ExerciseId } from './exercises';

const measureIds = Object.keys(MEASURES) as [MeasureId, ...MeasureId[]];
const exerciseIds = Object.keys(EXERCISES) as [ExerciseId, ...ExerciseId[]];

export const RuleType = z.enum([
  'precaution_ceiling', // safety: measured max must stay ≤ limit
  'precaution_floor', // safety: measured min must stay ≥ limit
  'rom_target', // progress: reach target (stat=max: max ≥ target; stat=min: min ≤ target)
  'form_limit', // form: measured max ≤ limit (e.g. trunk compensation)
  'count_target', // progress: reps ≥ min_reps
  'hold_target', // progress: hold the end of the range ≥ hold_s seconds in most reps
  'not_visually_assessable', // must ask the patient, never guess (pain, dizziness…)
]);
export type RuleType = z.infer<typeof RuleType>;

export const SideSpec = z.enum(['operated', 'non_operated', 'left', 'right', 'both']);

export const Rule = z.object({
  id: z.string(),
  type: RuleType,
  measure: z.enum(measureIds).optional(),
  side: SideSpec.default('operated'),
  limit_deg: z.number().optional(),
  target_deg: z.number().optional(),
  stat: z.enum(['max', 'min']).default('max'),
  min_reps: z.number().int().optional(),
  hold_s: z.number().optional(),
  exercises: z.array(z.enum(exerciseIds)).optional(),
  when: z
    .object({
      weeks: z.tuple([z.number(), z.number()]).optional(),
      approaches: z.array(z.string()).optional(),
    })
    .optional(),
  text: z.string(),
  rationale: z.string().optional(),
});
export type Rule = z.infer<typeof Rule>;

export const Template = z.object({
  template_id: z.string(),
  surgery: z.string(),
  synthetic: z.literal(true),
  source_note: z.string().optional(),
  rules: z.array(Rule),
});
export type Template = z.infer<typeof Template>;

export const Card = z.object({
  card_id: z.string(),
  synthetic: z.literal(true),
  patient_id: z.string(),
  template: z.string(),
  surgery: z.string(),
  approach: z.string().default('n/a'),
  operated_side: z.enum(['left', 'right']),
  post_op_week: z.number(),
  exercises: z.array(z.enum(exerciseIds)),
  overrides: z
    .array(z.object({ id: z.string(), limit_deg: z.number().optional(), target_deg: z.number().optional(), min_reps: z.number().optional(), enabled: z.boolean().optional() }))
    .default([]),
  extra_rules: z.array(Rule).default([]),
  notes: z.string().optional(),
});
export type Card = z.infer<typeof Card>;

export interface ActiveRule extends Omit<Rule, 'side'> {
  side: Side | 'both';
  severity: 'safety' | 'progress' | 'form' | 'ask';
}

export interface CompiledProtocol {
  card: Card;
  exercise: ExerciseId;
  rules: ActiveRule[];
  /** Rules that exist in the template but are inactive for this week/approach/exercise. */
  inactive: { id: string; reason: string }[];
}

export const parseTemplate = (yamlText: string): Template => Template.parse(parseYaml(yamlText));
export const parseCard = (yamlText: string): Card => Card.parse(parseYaml(yamlText));

const severityOf = (t: RuleType): ActiveRule['severity'] =>
  t.startsWith('precaution') ? 'safety' : t === 'form_limit' ? 'form' : t === 'not_visually_assessable' ? 'ask' : 'progress';

function resolveSide(spec: z.infer<typeof SideSpec>, operated: Side): Side | 'both' {
  if (spec === 'operated') return operated;
  if (spec === 'non_operated') return operated === 'left' ? 'right' : 'left';
  return spec;
}

/** Compile a card + template into the rules active for one exercise right now. */
export function compile(card: Card, template: Template, exercise: ExerciseId): CompiledProtocol {
  if (card.template !== template.template_id) throw new Error(`card ${card.card_id} expects template ${card.template}`);
  const ex = EXERCISES[exercise];
  const overrides = new Map(card.overrides.map((o) => [o.id, o]));
  const rules: ActiveRule[] = [];
  const inactive: CompiledProtocol['inactive'] = [];

  for (const r0 of [...template.rules, ...card.extra_rules]) {
    const o = overrides.get(r0.id);
    if (o?.enabled === false) { inactive.push({ id: r0.id, reason: 'disabled on card' }); continue; }
    const r: Rule = { ...r0, ...(o?.limit_deg !== undefined && { limit_deg: o.limit_deg }), ...(o?.target_deg !== undefined && { target_deg: o.target_deg }), ...(o?.min_reps !== undefined && { min_reps: o.min_reps }) };
    const w = r.when;
    if (w?.weeks && (card.post_op_week < w.weeks[0] || card.post_op_week > w.weeks[1])) {
      inactive.push({ id: r.id, reason: `applies weeks ${w.weeks[0]}–${w.weeks[1]}` }); continue;
    }
    if (w?.approaches && !w.approaches.includes(card.approach)) {
      inactive.push({ id: r.id, reason: `applies to ${w.approaches.join('/')} approach` }); continue;
    }
    if (r.exercises && !r.exercises.includes(exercise)) { inactive.push({ id: r.id, reason: 'other exercise' }); continue; }
    if (!r.exercises && r.measure && !ex.tracked.includes(r.measure)) { inactive.push({ id: r.id, reason: `${r.measure} not measured in ${exercise}` }); continue; }
    rules.push({ ...r, side: resolveSide(r.side, card.operated_side), severity: severityOf(r.type) });
  }
  return { card, exercise, rules, inactive };
}

/** Human-readable card for VLM prompts. `paraphrase` renders numbers as words (invariance probe). */
export function renderCardText(p: CompiledProtocol, opts: { paraphrase?: boolean } = {}): string {
  const num = (n: number) => (opts.paraphrase ? numberToWords(n) : String(n));
  const c = p.card;
  const lines = [
    `SYNTHETIC protocol card ${c.card_id} (patient ${c.patient_id})`,
    `Surgery: ${c.surgery}; approach: ${c.approach}; operated side: ${c.operated_side}; post-op week: ${num(c.post_op_week)}`,
    `Exercise: ${EXERCISES[p.exercise].label}`,
    'Active rules:',
  ];
  for (const r of p.rules) {
    const what = r.measure ? `${MEASURES[r.measure].label} (${r.side})` : '';
    let rule = '';
    if (r.type === 'precaution_ceiling') rule = `PRECAUTION: ${what} must never exceed ${num(r.limit_deg!)} degrees`;
    else if (r.type === 'precaution_floor') rule = `PRECAUTION: ${what} must never go below ${num(r.limit_deg!)} degrees`;
    else if (r.type === 'form_limit') rule = `FORM: ${what} should stay at or below ${num(r.limit_deg!)} degrees`;
    else if (r.type === 'rom_target') rule = r.stat === 'max' ? `TARGET: ${what} should reach at least ${num(r.target_deg!)} degrees` : `TARGET: ${what} should get down to ${num(r.target_deg!)} degrees or less`;
    else if (r.type === 'count_target') rule = `TARGET: at least ${num(r.min_reps!)} repetitions`;
    else if (r.type === 'hold_target') rule = `TARGET: hold the end position at least ${num(r.hold_s!)} seconds each repetition`;
    else rule = `ASK (not visible on camera): ${r.text}`;
    lines.push(`- [${r.id}] ${rule}`);
  }
  return lines.join('\n');
}

function numberToWords(n: number): string {
  const ones = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
  const tens = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
  if (!Number.isInteger(n) || n < 0 || n >= 1000) return String(n);
  if (n < 20) return ones[n];
  if (n < 100) return tens[Math.floor(n / 10)] + (n % 10 ? '-' + ones[n % 10] : '');
  return ones[Math.floor(n / 100)] + ' hundred' + (n % 100 ? ' and ' + numberToWords(n % 100) : '');
}

/**
 * Full card as a clinician would hand it over: patient fields plus EVERY template rule with
 * its week/approach/exercise conditions. Used for VLM baselines (V1/V2) so the model itself
 * must work out which rules apply — that is what ProtocolFlip probes.
 */
export function renderFullCardText(card: Card, template: Template, opts: { paraphrase?: boolean; reverse?: boolean } = {}): string {
  const num = (n: number) => (opts.paraphrase ? numberToWordsSigned(n) : String(n));
  const overrides = new Map(card.overrides.map((o) => [o.id, o]));
  let rules = [...template.rules, ...card.extra_rules]
    .filter((r) => overrides.get(r.id)?.enabled !== false)
    .map((r) => {
      const o = overrides.get(r.id);
      return { ...r, limit_deg: o?.limit_deg ?? r.limit_deg, target_deg: o?.target_deg ?? r.target_deg, min_reps: o?.min_reps ?? r.min_reps };
    });
  if (opts.reverse) rules = rules.reverse();
  const lines = [
    `SYNTHETIC protocol card ${card.card_id} (patient ${card.patient_id})`,
    `Surgery: ${card.surgery}; approach: ${card.approach}; operated side: ${card.operated_side}; post-op week: ${num(card.post_op_week)}`,
    'Rules (a rule applies only if its conditions match this patient and exercise):',
  ];
  for (const r of rules) {
    const what = r.measure ? `${MEASURES[r.measure].label} of the ${r.side === 'operated' ? 'operated' : r.side} side` : '';
    const cond: string[] = [];
    if (r.when?.weeks) cond.push(`post-op weeks ${num(r.when.weeks[0])} to ${num(r.when.weeks[1])}`);
    if (r.when?.approaches) cond.push(`${r.when.approaches.join(' or ')} approach only`);
    if (r.exercises) cond.push(`exercises: ${r.exercises.map((e) => EXERCISES[e].label).join(', ')}`);
    let rule: string;
    if (r.type === 'precaution_ceiling') rule = `PRECAUTION: ${what} must never exceed ${num(r.limit_deg!)} degrees`;
    else if (r.type === 'precaution_floor') rule = `PRECAUTION: ${what} must never go below ${num(r.limit_deg!)} degrees`;
    else if (r.type === 'form_limit') rule = `FORM: ${what} should stay at or below ${num(r.limit_deg!)} degrees`;
    else if (r.type === 'rom_target') rule = r.stat === 'min' ? `TARGET: ${what} should get down to ${num(r.target_deg!)} degrees or less` : `TARGET: ${what} should reach at least ${num(r.target_deg!)} degrees`;
    else if (r.type === 'count_target') rule = `TARGET: at least ${num(r.min_reps!)} repetitions`;
    else if (r.type === 'hold_target') rule = `TARGET: hold the end position at least ${num(r.hold_s!)} seconds each repetition`;
    else rule = `ASK (not visible on camera): ${r.text}`;
    lines.push(`- [${r.id}] ${rule}${cond.length ? ` (applies: ${cond.join('; ')})` : ''}`);
  }
  return lines.join('\n');
}

function numberToWordsSigned(n: number): string {
  return n < 0 ? `minus ${numberToWords(-n)}` : numberToWords(n);
}
