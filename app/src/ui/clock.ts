// Header clock showing the simulated date and time (1–25 Nov 2026). Click to choose a moment.
import { SIM_MAX, SIM_MIN, setSim, simNow } from '../core/clock';

const btn = document.getElementById('sim-clock') as HTMLButtonElement | null;
const input = document.getElementById('sim-input') as HTMLInputElement | null;
const fmtDate = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
const fmtTime = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
const local = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);

function paint() {
  if (!btn) return;
  const d = simNow();
  btn.querySelector('.sim-date')!.textContent = fmtDate.format(d);
  btn.querySelector('.sim-time')!.textContent = fmtTime.format(d);
  btn.title = 'Simulated date and time (1–25 Nov 2026). Click to change.';
}

if (btn && input) {
  input.min = local(SIM_MIN);
  input.max = local(SIM_MAX);
  paint();
  setInterval(paint, 1000); // camera-style timestamp, ticking every second
  btn.onclick = () => {
    input.value = local(simNow());
    input.hidden = false;
    input.focus();
    input.showPicker?.();
  };
  input.onchange = () => {
    if (!input.value) return;
    setSim(new Date(input.value).getTime());
    input.hidden = true;
    paint();
    window.dispatchEvent(new CustomEvent('ashwin:simclock'));
  };
  input.onblur = () => { input.hidden = true; };
}
