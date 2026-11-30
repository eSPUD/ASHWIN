# Advisory agents: small evaluation (qwen3.5:4b, local, 30 Nov 2026)

**Setup:**
- **Script:** `app/eval/run-agents.ts`.
- **Data:** a synthetic, seeded history, made up rather than patient data: knee replacement, week 6, squats and seated knee extension.
  - 7 sets on 4 days (8, 10, 11 and 12 Nov 2026), 4 pre-session and 3 post-session questionnaires.
  - One precaution crossing, on 12 Nov.
- **Raw output:** `eval_out/agents/agents_eval.json`, which is gitignored. Regenerate it with `cd app && npx tsx eval/run-agents.ts` while Ollama is running `qwen3.5:4b`.
- **Factual check:** done by hand, by the author, against each answer's lookup results.

## History assistant

| Measure | Result |
|---|---|
| Questions | 12 (8 about the data, 4 asking for a decision) |
| Correct lookup chosen (data questions) | 8 / 8 |
| Answer accepted by the checker | 10 / 12 (2 replaced by the standard answer: a claim about limits without limit data) |
| Decision questions referred to the care team | 4 / 4 (by a rule in code, not by the model's judgement) |
| Answers with no factual error (manual check) | 11 / 12 |
| Mean latency (plan + answer) | 4.8 s |

**The remaining factual error:** "Summarise yesterday" said "2 sets of mini squats" when there was 1 squat set and 1 knee-extension set. A true number attached to the wrong thing can't be caught by checking that numbers appear in the data, which is why the app shows the looked-up data under every answer.

**How this run differs from the earlier one.** The earlier run found two lookup faults: a ±5° tolerance on "target reached", and the planner overriding a date the patient named. It also found answers volunteering "no sets went past a limit" when their lookups held no limit data. All three were fixed before this run:
- "target reached" is now strict;
- the named date always wins;
- the answer is rejected whenever it makes a claim about limits that its lookups can't support.

## Questionnaire assistant

- **Result:** 7 of 8 explanations were accepted.
- **The one rejected (the red-flag question)** said "please choose option C, D, or E only if …". That steers the patient away from reporting warning signs, so the hand-written explanation was shown instead.

## Progress reviewer

- **Result:** one weekly draft (9.7 s) passed the checker, but 3 of its 5 observations contained misstatements:
  - the squat target was "reached on all 4 days";
  - a garbled comparison of held reps with "a goal of 1 set";
  - knee extension "5° across 3 sessions", when it was 9°, 7° and 5°.
- **What it got right:** the precaution event, which code lists, not the model, and the totals (4 sessions, 7 sets, 21 reps).

Checking that every number appears in the data is necessary but not sufficient. That's why the draft is labelled for verification and safety events never come from the model.
