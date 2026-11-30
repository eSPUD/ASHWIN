// Node-side loaders shared by the evaluation scripts.
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Card, Template, parseCard, parseTemplate } from '../src/core/protocol';

const src = join(dirname(fileURLToPath(import.meta.url)), '../src');
const yamls = (d: string) => readdirSync(join(src, d)).filter((f) => f.endsWith('.yaml')).map((f) => readFileSync(join(src, d, f), 'utf8'));

export function loadLibrary(): { templates: Map<string, Template>; cards: Card[] } {
  const templates = new Map<string, Template>(yamls('protocols').map((y) => { const t = parseTemplate(y); return [t.template_id, t]; }));
  const cards = yamls('cards').map(parseCard).sort((a, b) => a.card_id.localeCompare(b.card_id));
  return { templates, cards };
}

export function arg(name: string, def?: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : def;
}
