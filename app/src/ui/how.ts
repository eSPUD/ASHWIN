// "How it works" page: render the Mermaid diagrams locally (bundled, no CDN) in the app's
// minimal palette, following the system light/dark setting.
import mermaid from 'mermaid';
import { AGENTS } from '../core/agents/registry';

const dark = document.documentElement.dataset.theme !== 'light'; // dark by default
const fg = dark ? '#f5f5f4' : '#1c1917';
const line = dark ? '#57534e' : '#a8a29e';
const fill = dark ? '#1c1917' : '#ffffff';

mermaid.initialize({
  startOnLoad: false,
  theme: 'base',
  securityLevel: 'strict',
  fontFamily: 'ui-sans-serif, -apple-system, system-ui, sans-serif',
  themeVariables: {
    fontSize: '13px',
    background: 'transparent',
    primaryColor: fill,
    primaryTextColor: fg,
    primaryBorderColor: line,
    lineColor: line,
    secondaryColor: fill,
    tertiaryColor: fill,
    textColor: fg,
    actorBkg: fill,
    actorBorder: line,
    actorTextColor: fg,
    signalColor: fg,
    signalTextColor: fg,
    noteBkgColor: fill,
    noteBorderColor: line,
    labelBoxBkgColor: fill,
    labelBoxBorderColor: line,
    loopTextColor: fg,
    activationBkgColor: fill,
    sequenceNumberColor: fill,
  },
  flowchart: { curve: 'basis', padding: 12, htmlLabels: true },
  sequence: { mirrorActors: false, showSequenceNumbers: true },
});

await mermaid.run({ querySelector: 'pre.mermaid' });

// The agents table comes from the same registry the app uses.
const esc = (x: string) => x.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const ROLE = { decides: 'Decides', measures: 'Measures', routes: 'Routes', advises: 'Advises' } as const;
const body = document.getElementById('agents-body');
if (body) body.innerHTML = AGENTS.map((a) => `<tr class="role-${a.authority}"><td><b>${esc(a.name)}</b></td><td>${esc(a.kind)}</td><td><span class="role">${ROLE[a.authority]}</span></td><td>${esc(a.job)}</td><td>${esc(a.guardrails)}</td></tr>`).join('');
