// Landing page: recovery-plan cards generated from the therapy catalogue, so the page always
// matches what My Therapy offers. Each card opens My Therapy with that surgery pre-selected.
import { THERAPIES } from '../core/plan';
import { EXERCISES } from '../core/exercises';

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
const JOINT: Record<string, string> = { hip: 'Hip', knee: 'Knee', shoulder: 'Shoulder', back: 'Spine' };

const el = document.getElementById('plan-cards');
if (el) {
  el.innerHTML = THERAPIES.map((t) => `
    <a class="plan-card" href="/settings.html?therapy=${t.id}">
      <span class="plan-joint j-${t.joint}">${JOINT[t.joint] ?? t.joint}</span>
      <b>${esc(t.title)}</b>
      <span class="plan-ex">${t.exercises.map((e) => esc(EXERCISES[e].label.replace(/ \(.*\)$/, ''))).join(' · ')}</span>
      <span class="plan-go">12-week plan →</span>
    </a>`).join('');
}
