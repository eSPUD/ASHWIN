// The patient's current plan as plain facts, for the history and review agents (read-only).
import { EXERCISES } from '../core/exercises';
import { TEMPLATES } from '../core/library';
import { cardFromPlan, currentPlan, doseFor, therapyOf } from '../core/plan';
import { holdFor, phaseFor } from '../core/progression';
import { compile } from '../core/protocol';
import { PlanInfo } from '../core/agents/tools';
import { planTitle } from '../core/plain';

export function planInfo(): PlanInfo | null {
  const plan = currentPlan();
  if (!plan) return null;
  const t = therapyOf(plan);
  const card = cardFromPlan(plan, TEMPLATES);
  const precautions = new Set<string>();
  for (const e of card.exercises) for (const r of compile(card, TEMPLATES.get(card.template)!, e).rules) if (r.severity === 'safety') precautions.add(r.text);
  return {
    title: planTitle(card).title, week: plan.week, phase: phaseFor(plan.week).name,
    exercises: card.exercises.map((e) => { const d = doseFor(t.id, e, plan.week); return { label: EXERCISES[e].label, dose: `${d.sets} sets of ${d.reps}${d.note ? ` (${d.note})` : ''}`, hold: holdFor(t.id, e, plan.week) }; }),
    precautions: [...precautions],
  };
}
