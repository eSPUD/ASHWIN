// "How it works" page: render the Mermaid diagrams locally (bundled, no CDN) in the app's
// minimal palette, following the system light/dark setting.
import mermaid from 'mermaid';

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
