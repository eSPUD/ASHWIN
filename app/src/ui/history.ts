// "Ask my history" page: a chat with the history assistant agent over this device's saved
// sessions. Each answer shows which read-only lookups it used and whether the local model or the
// standard wording produced it.
import { simDayKey } from '../core/clock';
import { loadRecords } from '../core/report';
import { loadResponses } from '../core/questionnaire';
import { ChatTurn, askHistory } from '../core/agents/history';
import { pickModel } from '../core/agents/llm';
import { ToolCall, ToolContext } from '../core/agents/tools';
import { EXERCISES } from '../core/exercises';
import { planInfo } from './planinfo';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

let model: string | undefined;
const turns: ChatTurn[] = [];
const ctx = (): ToolContext => ({ records: loadRecords(), responses: loadResponses(), today: simDayKey(), plan: planInfo });

const SUGGEST = ['Summarise my last session', 'How did my squats go this week?', 'How has my pain changed this week?', 'What did I answer before today\'s session?', 'What are my precautions this week?', 'Can I squat deeper now?'];

function lookupLabel(c: ToolCall): string {
  const name = { list_days: 'days with data', day_summary: 'day summary', exercise_trend: 'exercise trend', pain_history: 'pain history', questionnaire: 'questionnaire answers', my_plan: 'my plan' }[c.tool];
  const arg = [c.day, c.exercise && EXERCISES[c.exercise]?.label.replace(/ \(.*\)$/, ''), c.last_n_days && `last ${c.last_n_days} days`].filter(Boolean).join(', ');
  return arg ? `${name} (${arg})` : name;
}

function add(role: 'user' | 'assistant', html: string): HTMLElement {
  const el = document.createElement('div');
  el.className = `msg ${role}`;
  el.innerHTML = html;
  $('chat').appendChild(el);
  el.scrollIntoView({ block: 'end', behavior: 'smooth' });
  return el;
}

async function ask(q: string) {
  q = q.trim();
  if (!q) return;
  add('user', esc(q));
  const pending = add('assistant', '<span class="typing">Looking at your sessions…</span>');
  $<HTMLInputElement>('chat-input').value = '';
  const a = await askHistory(model ? { model } : null, q, ctx(), turns);
  turns.push({ role: 'user', text: q }, { role: 'assistant', text: a.text });
  pending.innerHTML = `<p>${esc(a.text)}</p>
    ${a.data ? `<p class="msg-data"><b>From your data:</b> ${esc(a.data)}</p>` : ''}
    <p class="msg-meta">${a.source === 'model' ? `Answered by the history assistant (${esc(model ?? '')}, ${((a.ms ?? 0) / 1000).toFixed(1)} s)` : 'Standard answer (no AI wording)'} · looked up: ${a.calls.map((c) => esc(lookupLabel(c))).join('; ')}${a.deferred ? ' · referred to your care team' : ''}</p>`;
  pending.scrollIntoView({ block: 'end', behavior: 'smooth' });
}

async function init() {
  $('chat-suggest').innerHTML = SUGGEST.map((s) => `<button type="button" class="chip-btn">${esc(s)}</button>`).join('');
  $('chat-suggest').querySelectorAll<HTMLButtonElement>('button').forEach((b) => (b.onclick = () => ask(b.textContent ?? '')));
  $<HTMLFormElement>('chat-form').onsubmit = (e) => { e.preventDefault(); void ask($<HTMLInputElement>('chat-input').value); };
  const n = ctx();
  const days = new Set([...n.records.map((r) => r.day), ...n.responses.map((q) => q.day)]).size;
  add('assistant', `<p>Hi! I can look up your saved sessions: ${days ? `you have data on ${days} day(s)` : 'there is nothing saved yet, so do a set first'}. Ask me about your exercises, angles, holds, pain or questionnaire answers.</p>`);
  model = await pickModel();
  const chip = $('hist-model');
  chip.textContent = model ? `AI: ${model} (local)` : 'AI: offline (standard answers)';
  chip.className = `chip ${model ? 'ok' : 'warn'}`;
}

void init();
