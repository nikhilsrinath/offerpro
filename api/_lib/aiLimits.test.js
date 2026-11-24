import { describe, it, expect } from 'vitest';
import { aiLimitFor } from './aiLimits.js';

describe('aiLimitFor', () => {
  it('gives the same allowances the three endpoints hard-coded before', () => {
    expect(aiLimitFor('free')).toBe(10);
    expect(aiLimitFor('pro')).toBe(50);
    expect(aiLimitFor('max')).toBe(Infinity);
  });

  it('treats an unknown or missing plan as free', () => {
    expect(aiLimitFor('enterprise-legacy')).toBe(10);
    expect(aiLimitFor(undefined)).toBe(10);
  });
});
