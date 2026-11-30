// Local text-to-speech. Prefers on-device voices (localService) so no audio leaves the Mac.
let voice: SpeechSynthesisVoice | null = null;
function pickVoice() {
  const vs = speechSynthesis.getVoices();
  voice = vs.find((v) => v.localService && v.lang.startsWith('en') && /Samantha|Daniel|Karen|Moira/.test(v.name))
    ?? vs.find((v) => v.localService && v.lang.startsWith('en')) ?? null;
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
  u.rate = 1.0;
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
