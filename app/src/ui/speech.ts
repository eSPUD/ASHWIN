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
export function say(text: string, interrupt = false) {
  if (!speechEnabled || !text || typeof speechSynthesis === 'undefined') return;
  if (interrupt) speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  if (voice) u.voice = voice;
  u.rate = 0.95; // calm, clear coaching pace
  u.pitch = 1.0;
  speechSynthesis.speak(u);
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
