import { describe, expect, it } from 'vitest';
import { pickNearest, Pt } from '../src/core/select';

/** A standing person centred at cx with body height h (normalised image units). */
function person(cx: number, h: number, top = 0.1): Pt[] {
  const lms: Pt[] = Array.from({ length: 33 }, () => ({ x: cx, y: top, visibility: 0.9 }));
  const y = (f: number) => top + f * h;
  lms[11] = { x: cx - 0.1 * h, y: y(0.2), visibility: 0.9 }; lms[12] = { x: cx + 0.1 * h, y: y(0.2), visibility: 0.9 };
  lms[23] = { x: cx - 0.07 * h, y: y(0.5), visibility: 0.9 }; lms[24] = { x: cx + 0.07 * h, y: y(0.5), visibility: 0.9 };
  lms[25] = { x: cx - 0.07 * h, y: y(0.75), visibility: 0.9 }; lms[26] = { x: cx + 0.07 * h, y: y(0.75), visibility: 0.9 };
  lms[27] = { x: cx - 0.07 * h, y: y(1), visibility: 0.9 }; lms[28] = { x: cx + 0.07 * h, y: y(1), visibility: 0.9 };
  return lms;
}

describe('multiple people: follow the nearest', () => {
  it('picks the largest (closest) body and counts the others', () => {
    const patient = person(0.45, 0.8), passerBy = person(0.8, 0.35);
    expect(pickNearest([passerBy, patient], null)).toMatchObject({ index: 1, others: 1 });
  });
  it('one person: tracked, nobody ignored', () => {
    expect(pickNearest([person(0.5, 0.7)], null)).toMatchObject({ index: 0, others: 0 });
  });
  it('nobody in view', () => {
    expect(pickNearest([], null)).toEqual({ index: -1, others: 0, center: null });
  });
  it('sticks with the tracked person when a similar-sized person appears', () => {
    const patient = person(0.4, 0.7), other = person(0.75, 0.75); // other is slightly bigger
    const first = pickNearest([patient], null);
    expect(pickNearest([other, patient], first.center)).toMatchObject({ index: 1, others: 1 });
  });
  it('switches when someone much closer steps in front', () => {
    const patient = person(0.4, 0.5), closer = person(0.6, 0.95);
    const first = pickNearest([patient], null);
    expect(pickNearest([patient, closer], first.center).index).toBe(1);
  });
});
