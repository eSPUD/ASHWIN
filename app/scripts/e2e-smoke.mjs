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
await page.goto(url);
await page.waitForFunction(() => /pose: (lite|full|heavy) ·/.test(document.getElementById('chip-pose')?.textContent ?? ''), null, { timeout: 60000 });
await page.click('.change-plan summary');
await page.selectOption('#card', card);
await page.click(`#exercise-list button[data-ex="${exercise}"]`);
await page.waitForFunction(() => /AI: .*\(local\)|offline/.test(document.getElementById('chip-vlm')?.textContent ?? ''), null, { timeout: 90000 });
console.log('chips:', await page.$$eval('.chip', (els) => els.map((e) => e.textContent).join(' | ')));
await page.click('#btn-start'); // explains the exercise, waits until in position, then counts down
await page.waitForFunction(() => document.querySelector('#btn-start')?.textContent?.includes('Stop'), null, { timeout: 120000 });
await page.waitForTimeout(seconds * 1000);
await page.screenshot({ path: join(shots, 'ashwin-live.png') });
if ((await page.textContent('#btn-start'))?.includes('Stop')) await page.click('#btn-start');
await page.waitForFunction(() => !document.querySelector('.coach-words')?.textContent?.includes('writing feedback'), null, { timeout: 60000 }).catch(() => {});
await page.waitForTimeout(500);
await page.screenshot({ path: join(shots, 'ashwin-result.png'), fullPage: true });
console.log('reps:', await page.textContent('#stat-reps'), '| coach said:', await page.textContent('#stat-cue'));
console.log('result:', (await page.textContent('#result'))?.replace(/\s+/g, ' ').slice(0, 900));
console.log('flip:', (await page.textContent('#flip'))?.replace(/\s+/g, ' '));
console.log('spoken:\n  ' + (await page.evaluate(() => window.__spoken)).join('\n  '));
await browser.close();
