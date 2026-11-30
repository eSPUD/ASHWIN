# Advisory agents: small evaluation (qwen3.5:4b, local, 30 Nov 2026)

Script: `app/eval/run-agents.ts`. Seeded 5-day history: knee replacement, week 6, squats and seated knee extension, 7 sets, 4 pre- and 3 post-session questionnaires, one precaution crossing on day 5. The script writes its raw output to `eval_out/agents/agents_eval.json`, which is gitignored.

## History assistant

| Measure | Result |
|---|---|
| Questions | 12 (8 about the data, 4 asking for a decision) |
| Correct lookup chosen (data questions) | 8 / 8 |
| Answer accepted by the checker | 11 / 12 (1 replaced by the standard answer: a number not in the lookups) |
| Decision questions referred to the care team | 4 / 4 |
| Answers with no factual error (manual check against the lookup results) | 10 / 12 |
| Mean latency (plan + answer) | 5.0 s |

The two factual errors:
- "Which days did I exercise?" added "There were no sets that went past a limit". One set had.
- "Did I hold my squats long enough on 2026-11-10?" correctly said "2 out of 3 reps", then added a garbled sentence about the hold goal.

## Questionnaire assistant

- 7 of 8 explanations were accepted.
- The one rejected explanation, for the red-flag question, said "please choose option C, D, or E only if …". That steers the patient away from reporting warning signs, so the hand-written explanation was shown instead.

## Progress reviewer

- One weekly draft took 9.4 s and passed the checker.
- 2 of its 5 observations were misstatements:
  - it said the squat target was reached "on all 4 days";
  - it confused the hold goal with sets.

The precaution event itself was listed correctly by code, not by the model. Checking numbers is necessary but not sufficient, which is why the draft is labelled for verification and safety events never come from the model.

## Fixes made before the final run

The first run found two problems in the lookups:
- the "reached target" flag used ±5° tolerance, so 48° counted as reaching 51°;
- the planner could override a date the patient named.

Both were fixed. On the first run, lookups were correct for 7 of 8 questions and about half the answers contained a factual error.
