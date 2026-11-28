import { describe, it, expect } from 'vitest';
import { scoreChoice, scoreNumber } from '../src/game/scoring.js';

describe('scoreNumber', () => {
  it('gives closest 1000, next distance 500, exact +500', () => {
    expect(scoreNumber({ a: 100, b: 120, c: 90, d: 300 }, 100)).toEqual({ a: 1500, b: 0, c: 500, d: 0 });
  });
  it('shares the top score on ties', () => {
    expect(scoreNumber({ a: 95, b: 105 }, 100)).toEqual({ a: 1000, b: 1000 });
  });
  it('gives a lone answer 1000', () => {
    expect(scoreNumber({ a: 7 }, 100)).toEqual({ a: 1000 });
  });
});

describe('scoreChoice', () => {
  it('gives 1000 for correct only', () => {
    expect(scoreChoice({ a: 2, b: 1 }, 2)).toEqual({ a: 1000, b: 0 });
  });
});
