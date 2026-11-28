import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { CATEGORIES, type Category, type Question, type QuestionType } from '@glitchquiz/shared';

const TYPES: QuestionType[] = ['choice', 'number', 'truefalse'];

function problemsOf(item: unknown): string[] {
  if (typeof item !== 'object' || item === null) return ['not an object'];
  const q = item as Partial<Question>;
  const problems: string[] = [];
  if (!q.category || !CATEGORIES.includes(q.category)) problems.push(`unknown category "${String(q.category)}"`);
  if (![1, 2, 3].includes(q.difficulty as number)) problems.push('difficulty must be 1-3');
  if (!q.type || !TYPES.includes(q.type)) problems.push(`unknown type "${String(q.type)}"`);
  if (typeof q.text !== 'string' || q.text.trim() === '') problems.push('empty text');
  if (typeof q.answer !== 'number' || !Number.isFinite(q.answer)) problems.push('answer must be a finite number');
  if (q.type === 'choice') {
    if (!Array.isArray(q.options) || q.options.length !== 4 || q.options.some((o) => typeof o !== 'string' || !o.trim())) {
      problems.push('choice needs exactly 4 non-empty options');
    }
    if (!Number.isInteger(q.answer) || (q.answer as number) < 0 || (q.answer as number) > 3) problems.push('choice answer must be 0-3');
  }
  if (q.type === 'truefalse' && q.answer !== 0 && q.answer !== 1) problems.push('truefalse answer must be 0 or 1');
  return problems;
}

export function validateQuestions(items: unknown[]): { valid: Question[]; errors: string[] } {
  const valid: Question[] = [];
  const errors: string[] = [];
  const seen = new Set<string>();
  items.forEach((item, position) => {
    const id = (item as { id?: unknown })?.id;
    const label = typeof id === 'string' && id ? id : `#${position}`;
    const problems = problemsOf(item);
    if (typeof id !== 'string' || !id) problems.push('missing id');
    else if (seen.has(id)) problems.push('duplicate id');
    else seen.add(id);
    if (problems.length) errors.push(`${label}: ${problems.join('; ')}`);
    else valid.push(item as Question);
  });
  return { valid, errors };
}

export function loadBank(dir: string): Question[] {
  const items = readdirSync(dir)
    .filter((file) => file.endsWith('.json'))
    .flatMap((file) => JSON.parse(readFileSync(join(dir, file), 'utf8')) as unknown[]);
  const { valid, errors } = validateQuestions(items);
  if (errors.length) throw new Error(`Invalid questions:\n${errors.join('\n')}`);
  return valid;
}

export interface DrawOptions {
  count: number;
  categories: Category[];
  types: QuestionType[];
  exclude: Set<string>;
  difficulty?: 1 | 2 | 3;
}

export function drawQuestions(bank: Question[], opts: DrawOptions, random: () => number = Math.random): Question[] {
  const pool = bank.filter(
    (q) =>
      opts.categories.includes(q.category) &&
      opts.types.includes(q.type) &&
      !opts.exclude.has(q.id) &&
      (opts.difficulty === undefined || q.difficulty === opts.difficulty),
  );
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [pool[i], pool[j]] = [pool[j]!, pool[i]!];
  }
  return pool.slice(0, opts.count);
}
