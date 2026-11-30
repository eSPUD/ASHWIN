import { describe, expect, it } from 'vitest';
import { compile } from '../src/core/protocol';
import { targetAngles } from '../src/core/target';
import { card, tpl } from './helpers';

const t = (c: string, ex: Parameters<typeof compile>[2], m: string) =>
  targetAngles(compile(card(c), tpl(card(c).template), ex)).find((x) => x.measure === m)!;

describe('protocol-aware target posture', () => {
  it('posterior THA week 3: hip-flexion target stays δ inside the 90° precaution', () => {
    const x = t('tha_posterior_wk3_right', 'squat', 'hip_flexion');
    expect(x.value).toBe(79); // 90 − 11 (seed δ)
    expect(x.reason).toMatch(/inside your 90° limit/);
  });
  it('week 8: precaution expired, default depth returns', () => {
    expect(t('tha_posterior_wk8_right', 'squat', 'hip_flexion').value).toBe(85);
  });
  it('TKA: knee depth capped under the 90° no-deep-squat rule', () => {
    expect(t('tka_wk2_left', 'squat', 'knee_flexion').value).toBe(81);
  });
  it('hip abduction follows the week-dependent ROM target', () => {
    expect(t('tha_posterior_wk3_right', 'standing_hip_abduction', 'hip_abduction').value).toBe(20);
    expect(t('tha_posterior_wk8_right', 'standing_hip_abduction', 'hip_abduction').value).toBe(25);
  });
  it('rotator cuff week 4: arm target held under shoulder height', () => {
    expect(t('rcr_wk4_right', 'arm_abduction', 'shoulder_abduction').value).toBe(78); // 90 − 12
  });
  it('seated knee extension: straighten to the card target', () => {
    const x = t('tka_wk2_left', 'seated_knee_extension', 'knee_flexion');
    expect(x).toMatchObject({ stat: 'min', value: 5 });
  });
});
