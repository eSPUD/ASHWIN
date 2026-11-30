// Theme: dark by default; the left-menu toggle switches to light and remembers the choice.
// (The first paint is set by a tiny inline script in each page's <head> to avoid a flash.)
const KEY = 'ashwin:theme';
const root = document.documentElement;
export const currentTheme = (): 'dark' | 'light' => (root.dataset.theme === 'light' ? 'light' : 'dark');

const SUN = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
const MOON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>';

function paint(btn: HTMLButtonElement) {
  const dark = currentTheme() === 'dark';
  btn.innerHTML = `${dark ? SUN : MOON}<span>${dark ? 'Light mode' : 'Dark mode'}</span>`;
  btn.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode');
  btn.title = btn.getAttribute('aria-label')!;
}

const btn = document.getElementById('theme-toggle') as HTMLButtonElement | null;
if (btn) {
  paint(btn);
  btn.onclick = () => {
    const next = currentTheme() === 'dark' ? 'light' : 'dark';
    root.dataset.theme = next;
    localStorage.setItem(KEY, next);
    paint(btn);
    // Mermaid bakes colours into its SVG at render time: re-render the diagrams.
    if (document.querySelector('pre.mermaid')) location.reload();
  };
}
