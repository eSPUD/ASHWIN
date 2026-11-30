// Local text-to-speech with a female coach voice. Only on-device voices (localService), so no
// audio leaves the Mac. Prefers high-quality (Premium/Enhanced) female English voices.
const FEMALE = ['Zoe (Premium)', 'Ava (Premium)', 'Zoe (Enhanced)', 'Ava (Enhanced)', 'Samantha (Enhanced)', 'Allison', 'Susan',
  'Samantha', 'Shelley', 'Sandy', 'Flo', 'Karen', 'Moira', 'Tessa', 'Kathy', 'Serena', 'Fiona', 'Victoria', 'Kate', 'Nicky', 'Zoe', 'Ava'];
const VOICE_KEY = 'ashwin:voice';
let voice: SpeechSynthesisVoice | null = null;

/** On-device female English voices, best first. */
export function femaleVoices(): SpeechSynthesisVoice[] {
  if (typeof speechSynthesis === 'undefined') return [];
  const rank = (v: SpeechSynthesisVoice) => {
    const i = FEMALE.findIndex((n) => v.name === n || v.name.startsWith(`${n} (`) || v.name.startsWith(`${n} `));
    return i < 0 ? -1 : i * 2 + (v.lang === 'en-US' ? 0 : 1);
  };
  return speechSynthesis.getVoices()
    .filter((v) => v.localService && v.lang.startsWith('en') && rank(v) >= 0)
    .sort((a, b) => rank(a) - rank(b));
}

function pickVoice() {
  const female = femaleVoices();
  const saved = localStorage.getItem(VOICE_KEY);
  voice = female.find((v) => v.name === saved) ?? female[0]
    ?? speechSynthesis.getVoices().find((v) => v.localService && v.lang.startsWith('en')) ?? null;
  onVoicesListener?.();
}
let onVoicesListener: (() => void) | null = null;
export const onVoices = (fn: () => void) => { onVoicesListener = fn; fn(); };
export const currentVoice = () => voice?.name ?? '';
export function setVoice(name: string) {
  localStorage.setItem(VOICE_KEY, name);
  pickVoice();
}
if (typeof speechSynthesis !== 'undefined') {
  pickVoice();
  speechSynthesis.onvoiceschanged = pickVoice;
}
export let speechEnabled = true;
export const setSpeech = (on: boolean) => { speechEnabled = on; if (!on) speechSynthesis.cancel(); };
/** Slow, very clear coaching pace (1.0 is normal speed). */
export const VOICE_RATE = 0.8;

export function say(text: string, interrupt = false) {
  if (!speechEnabled || !text || typeof speechSynthesis === 'undefined') return;
  if (interrupt) speechSynthesis.cancel();
  // One utterance per sentence gives a natural pause between sentences, which is easier to follow.
  const sentences = text.match(/[^.!?]+[.!?]*/g)?.map((x) => x.trim()).filter(Boolean) ?? [text];
  for (const sentence of sentences) {
    const u = new SpeechSynthesisUtterance(sentence);
    if (voice) u.voice = voice;
    u.rate = VOICE_RATE;
    u.pitch = 1.0;
    u.volume = 1.0;
    speechSynthesis.speak(u);
  }
}

/**
 * Speak as soon as the browser allows it. Browsers block speech on a page the user hasn't
 * interacted with yet (e.g. straight after loading), so it is then spoken on the first tap or
 * key press, unless that press was on a button (which speaks for itself) or `still()` is false.
 */
export function sayWhenAllowed(text: string, still: () => boolean = () => true) {
  const ua = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation;
  if (!ua || ua.hasBeenActive) { say(text, true); return; }
  const go = (e: Event) => {
    window.removeEventListener('pointerdown', go, true);
    window.removeEventListener('keydown', go, true);
    if (still() && !(e.target as Element | null)?.closest?.('button, select, input, a')) say(text, true);
  };
  window.addEventListener('pointerdown', go, true);
  window.addEventListener('keydown', go, true);
}

/**
 * Live coaching cue. Safety cues interrupt; other cues are dropped (not queued) if the coach
 * is still talking, so speech never lags behind the movement. Returns whether it was spoken.
 */
export function sayCue(text: string, interrupt: boolean, queueIfBusy = false): boolean {
  if (!speechEnabled || !text || typeof speechSynthesis === 'undefined') return false;
  if (!interrupt && !queueIfBusy && speechSynthesis.speaking) return false;
  say(text, interrupt);
  return true;
}

/** Resolves when the coach has finished speaking (or after `maxMs`, or if speech is off). */
export function speechDone(maxMs = 45000): Promise<void> {
  return new Promise((resolve) => {
    if (!speechEnabled || typeof speechSynthesis === 'undefined') return resolve();
    const t0 = performance.now();
    const tick = () => {
      if (!speechSynthesis.speaking && !speechSynthesis.pending) return resolve();
      if (performance.now() - t0 > maxMs) return resolve();
      setTimeout(tick, 150);
    };
    setTimeout(tick, 300); // let the utterance start
  });
}
