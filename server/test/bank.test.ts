import { describe, it, expect } from 'vitest';
import type { Question } from '@glitchquiz/shared';
import { validateQuestions, drawQuestions } from '../src/questions/bank.js';

const q = (over: Partial<Question> & { id: string }): Question => ({
  category: 'general', difficulty: 1, type: 'choice', text: 'Въпрос?',
  options: ['а', 'б', 'в', 'г'], answer: 0, ...over,
});

describe('validateQuestions', () => {
  const cases: [string, unknown][] = [
    ['choice-3', q({ id: 'choice-3', options: ['а', 'б', 'в'] })],
    ['bad-index', q({ id: 'bad-index', answer: 4 })],
    ['tf', q({ id: 'tf', type: 'truefalse', options: undefined, answer: 2 })],
    ['num', q({ id: 'num', type: 'number', options: undefined, answer: Number.NaN })],
    ['cat', { ...q({ id: 'cat' }), category: 'sports' }],
    ['empty', q({ id: 'empty', text: '  ' })],
  ];
  for (const [id, item] of cases) {
    it(`rejects ${id} and names it`, () => {
      const { valid, errors } = validateQuestions([item]);
      expect(valid).toHaveLength(0);
      expect(errors.join('\n')).toContain(id);
    });
  }
  it('accepts the party category', () => {
    const { valid, errors } = validateQuestions([q({ id: 'party', category: 'party' })]);
    expect(errors).toEqual([]);
    expect(valid).toHaveLength(1);
  });
  it('reports duplicate ids', () => {
    const { errors } = validateQuestions([q({ id: 'dup' }), q({ id: 'dup' })]);
    expect(errors.join('\n')).toContain('dup');
  });
  it('accepts valid questions of every type', () => {
    const { valid, errors } = validateQuestions([
      q({ id: 'a' }),
      q({ id: 'b', type: 'truefalse', options: undefined, answer: 1 }),
      q({ id: 'c', type: 'number', options: undefined, answer: 1396, unit: 'г.' }),
    ]);
    expect(errors).toEqual([]);
    expect(valid).toHaveLength(3);
  });
});

describe('drawQuestions', () => {
  const bank: Question[] = [
    ...Array.from({ length: 6 }, (_, i) => q({ id: `g${i}`, difficulty: ((i % 3) + 1) as 1 | 2 | 3 })),
    ...Array.from({ length: 4 }, (_, i) => q({ id: `h${i}`, category: 'history' })),
    q({ id: 'n1', type: 'number', options: undefined, answer: 5 }),
  ];
  it('filters by category and type, excludes ids, no duplicates', () => {
    const drawn = drawQuestions(bank, { count: 10, categories: ['general'], types: ['choice'], exclude: new Set(['g0']) });
    expect(drawn.map((d) => d.id).sort()).toEqual(['g1', 'g2', 'g3', 'g4', 'g5']);
  });
  it('returns all available when the pool is short', () => {
    expect(drawQuestions(bank, { count: 50, categories: ['history'], types: ['choice'], exclude: new Set() })).toHaveLength(4);
  });
  it('respects count', () => {
    const drawn = drawQuestions(bank, { count: 3, categories: ['general', 'history'], types: ['choice', 'number'], exclude: new Set() });
    expect(new Set(drawn.map((d) => d.id)).size).toBe(3);
  });
  it('filters by difficulty', () => {
    const drawn = drawQuestions(bank, { count: 10, categories: ['general'], types: ['choice'], exclude: new Set(), difficulty: 1 });
    expect(drawn.length).toBeGreaterThan(0);
    expect(drawn.every((d) => d.difficulty === 1)).toBe(true);
  });
});
