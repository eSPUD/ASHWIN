// Browser-side loader for the bundled synthetic templates and cards (Vite raw imports).
import { Card, Template, parseCard, parseTemplate } from './protocol';

const tplRaw = import.meta.glob('../protocols/*.yaml', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;
const cardRaw = import.meta.glob('../cards/*.yaml', { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

export const TEMPLATES = new Map<string, Template>(Object.values(tplRaw).map((t) => { const x = parseTemplate(t); return [x.template_id, x]; }));
export const CARDS: Card[] = Object.values(cardRaw).map(parseCard).sort((a, b) => a.card_id.localeCompare(b.card_id));
export const CARD_YAML = new Map<string, string>(Object.values(cardRaw).map((y) => [parseCard(y).card_id, y]));
