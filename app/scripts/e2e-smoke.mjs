// End-to-end smoke test: real Chrome, a video file injected as the *webcam*, the real
// MediaPipe model and the real local Ollama VLM. Screenshots go to ../.context/.
//   node scripts/e2e-smoke.mjs --y4m /path/clip.y4m --card tha_posterior_wk3_right --exercise squat --seconds 12
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i >= 0 ? process.argv[i + 1] : d; };
const y4m = arg('y4m');
const card = arg('card', 'tha_posterior_wk3_right');
const exercise = arg('exercise', 'squat');
const seconds = Number(arg('seconds', '12'));
const url = arg('url', 'http://localhost:5173/coach.html');
const shots = join(dirname(fileURLToPath(import.meta.url)), '../../.context');
mkdirSync(shots, { recursive: true });

const browser = await chromium.launch({
  channel: 'chrome',
  headless: arg('headless', 'true') === 'true',
  args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', ...(y4m ? [`--use-file-for-fake-video-capture=${y4m}`] : []), '--enable-gpu', '--ignore-gpu-blocklist', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'],
});
const page = await browser.newPage({ viewport: { width: 1500, height: 950 } });
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log(`[browser ${m.type()}]`, m.text()); });
// Record every utterance the coach speaks (live cues + end-of-set messages).
await page.addInitScript(() => {
  window.__spoken = [];
  const orig = window.speechSynthesis.speak.bind(window.speechSynthesis);
  window.speechSynthesis.speak = (u) => { window.__spoken.push(`${(performance.now() / 1000).toFixed(1)}s ${u.text}`); orig(u); };
});
// --plan therapy:side:week uses the patient's own plan (My Therapy) instead of an example card.
const plan = arg('plan', '');
if (plan) {
  const [therapy, side, week] = plan.split(':');
  await page.addInitScript((p) => localStorage.setItem('ashwin:plan', JSON.stringify(p)), { therapy, side, week: Number(week) });
}
await page.goto(url);
await page.waitForFunction(() => /pose: (lite|full|heavy) ·/.test(document.getElementById('chip-pose')?.textContent ?? ''), null, { timeout: 60000 });
await page.click('.change-plan summary');
await page.selectOption('#card', card);
await page.click(`#exercise-list button[data-ex="${exercise}"]`);
await page.waitForFunction(() => /AI: .*\(local\)|offline/.test(document.getElementById('chip-vlm')?.textContent ?? ''), null, { timeout: 90000 });
console.log('chips:', await page.$$eval('.chip', (els) => els.map((e) => e.textContent).join(' | ')));
/** Answer the on-screen questionnaire, one question at a time (option A, the all-clear answer). */
async function answerQuestionnaire(name) {
  await page.waitForSelector('#qn:not([hidden]) .qn-opt', { timeout: 10000 });
  await page.screenshot({ path: join(shots, `ashwin-${name}-q1.png`) });
  for (let i = 0; i < 8; i++) {
    if (await page.$('#qn-done, #qn-redo')) break;
    await page.click('#qn .qn-opt[data-id="A"]');
    const next = await page.$('#qn-next');
    if (next) await next.click();
    await page.waitForTimeout(450);
  }
  await page.screenshot({ path: join(shots, `ashwin-${name}-outcome.png`) });
  console.log(`${name} questionnaire:`, (await page.textContent('#qn .qn-outcome'))?.replace(/\s+/g, ' ').trim());
}
await answerQuestionnaire('pre');
await page.click('#qn-done'); // "Start exercises": explains the exercise, waits until in position, then counts down
await page.waitForFunction(() => document.querySelector('#btn-start')?.textContent?.includes('Stop'), null, { timeout: 120000 });
// --burst N [--every ms]: also save N screenshots, one every 1.5 s by default, during the set (for picking a figure frame).
const burst = Number(arg('burst', '0'));
const name = arg('name', 'ashwin');
const every = Number(arg('every', '1500')); // ms between burst screenshots
for (let i = 0; i < burst; i++) { await page.waitForTimeout(every); await page.screenshot({ path: join(shots, `${name}-burst-${i}.png`) }); }
await page.waitForTimeout(Math.max(0, seconds * 1000 - burst * every));
await page.screenshot({ path: join(shots, `${name}-live.png`) });
if ((await page.textContent('#btn-start'))?.includes('Stop')) await page.click('#btn-start');
await page.waitForFunction(() => !document.querySelector('.coach-words')?.textContent?.includes('writing feedback'), null, { timeout: 60000 }).catch(() => {});
await page.waitForTimeout(500);
await page.screenshot({ path: join(shots, 'ashwin-result.png'), fullPage: true });
console.log('reps:', await page.textContent('#stat-reps'), '| coach said:', await page.textContent('#stat-cue'));
console.log('result:', (await page.textContent('#result'))?.replace(/\s+/g, ' ').slice(0, 900));
console.log('flip:', (await page.textContent('#flip'))?.replace(/\s+/g, ' '));
console.log('spoken:\n  ' + (await page.evaluate(() => window.__spoken)).join('\n  '));
// Finish the session: post-session questionnaire, then the report for the care team.
if (await page.isVisible('#btn-finish')) {
  await page.click('#btn-finish');
  await answerQuestionnaire('post');
  console.log('spoken (post):', (await page.evaluate(() => window.__spoken.filter((x) => /finish|highest pain/i.test(x)))).join(' | '));
  await page.click('#qn-done');
  await page.goto(url.replace(/coach\.html.*/, 'report.html'));
  await page.waitForSelector('.rep-q-card');
  await page.screenshot({ path: join(shots, 'ashwin-report.png'), fullPage: true });
  console.log('report questionnaire:', (await page.textContent('.rep-q'))?.replace(/\s+/g, ' ').slice(0, 400));
  console.log('report sets:', (await page.textContent('.rep-table tbody'))?.replace(/\s+/g, ' ').slice(0, 300));
}
await browser.close();
