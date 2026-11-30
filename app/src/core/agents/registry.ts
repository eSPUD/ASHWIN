// The agents in ASHWIN and what each is allowed to do. Exactly one component decides (the
// deterministic safety engine); model-driven agents only handle soft judgement: wording,
// summarising and explaining. Rendered on the "How it works" page.

export type Authority = 'decides' | 'measures' | 'advises' | 'routes';

export interface AgentSpec {
  id: string;
  name: string;
  kind: 'deterministic' | 'vision model' | 'local language model' | 'local vision-language model';
  authority: Authority;
  job: string;
  reads: string;
  guardrails: string;
}

export const AGENTS: AgentSpec[] = [
  {
    id: 'perception', name: 'Perception', kind: 'vision model', authority: 'measures',
    job: 'Tracks the body (MediaPipe Pose) and measures joint angles, each with an error band.',
    reads: 'Webcam frames, in the browser.',
    guardrails: 'Faces pixelated first; abstains when the view or visibility is poor.',
  },
  {
    id: 'safety', name: 'Safety engine', kind: 'deterministic', authority: 'decides',
    job: 'Checks every rep against this week\'s protocol and triages the pre-session questionnaire. The only component that decides.',
    reads: 'Measured angles ± error band, the protocol card, questionnaire answers.',
    guardrails: 'Passes a precaution only if the whole error band is inside the limit; otherwise "uncertain".',
  },
  {
    id: 'coordinator', name: 'Coordinator', kind: 'deterministic', authority: 'routes',
    job: 'Runs the session, picks the coaching action (clear, flag, re-measure, escalate) and calls the narrator after each set. The other advisory agents are opened by the patient from their pages.',
    reads: 'The safety engine\'s verdict and its main cause of uncertainty.',
    guardrails: 'Speaks the safety message before any agent replies; an agent that fails or times out is replaced by a standard sentence.',
  },
  {
    id: 'narrator', name: 'Narrator', kind: 'local vision-language model', authority: 'advises',
    job: 'Writes the after-set feedback in plain words from the evidence table. It also looks at three keyframes for optional visual flags (e.g. loss of balance), shown only to the physiotherapist; their accuracy has not been evaluated.',
    reads: 'The verdict, the evidence table and three pixelated keyframes.',
    guardrails: 'Must echo the verdict; every number must be in the evidence; never says "safe" when the verdict is not; visual flags never change the verdict.',
  },
  {
    id: 'reviewer', name: 'Progress reviewer', kind: 'local language model', authority: 'advises',
    job: 'Reads a week of session reports and drafts notes for the physiotherapist.',
    reads: 'Weekly facts computed from the saved sets and questionnaires.',
    guardrails: 'Every number must be in the weekly facts; safety events are listed by code, not by the model; marked as a draft.',
  },
  {
    id: 'explainer', name: 'Questionnaire assistant', kind: 'local language model', authority: 'advises',  // text-only call; uses whichever local model is loaded
    job: 'Explains a questionnaire question and its options in plain words, on request.',
    reads: 'The question and its options only.',
    guardrails: 'Never suggests an answer or a diagnosis; the triage rules read only the patient\'s own choice.',
  },
  {
    id: 'history', name: 'History assistant', kind: 'local language model', authority: 'advises',
    job: 'Answers the patient\'s questions about their own session history in a chat.',
    reads: 'Results of read-only lookups over this device\'s saved sessions, chosen by the agent.',
    guardrails: 'Answers only from lookup results; numbers must match them; questions about what to do next are referred to the plan and the care team.',
  },
];
