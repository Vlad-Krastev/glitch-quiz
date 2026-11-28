import { describe, it, expect } from 'vitest';
import { parseNumber } from './parseNumber.js';

describe('parseNumber (Review Focus 5)', () => {
  it('reads Bulgarian-style numbers', () => {
    expect(parseNumber('1,5')).toBe(1.5);
    expect(parseNumber(' 1 200 ')).toBe(1200);
    expect(parseNumber('1 200,5')).toBe(1200.5);
    expect(parseNumber('1 200')).toBe(1200);
    expect(parseNumber('-3')).toBe(-3);
  });
  it('rejects junk', () => {
    for (const bad of ['', '   ', 'abc', '1,2,3', '1.2.3', '12abc']) expect(parseNumber(bad)).toBeNull();
  });
});
