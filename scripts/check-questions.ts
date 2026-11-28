// Validates the question bank and prints counts; exit 1 on any error.
import { resolve } from 'node:path';
import { loadBank } from '../server/src/questions/bank.js';

const dir = resolve(import.meta.dirname, '..', 'questions');
try {
  const bank = loadBank(dir);
  const counts: Record<string, number> = {};
  for (const q of bank) {
    for (const key of [`category:${q.category}`, `type:${q.type}`, `difficulty:${q.difficulty}`]) counts[key] = (counts[key] ?? 0) + 1;
  }
  console.log(`${bank.length} questions`);
  for (const [key, n] of Object.entries(counts).sort()) console.log(`  ${key} ${n}`);
} catch (error) {
  console.error((error as Error).message);
  process.exit(1);
}
