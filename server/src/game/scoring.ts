export function scoreChoice(answers: Record<string, number>, correct: number): Record<string, number> {
  return Object.fromEntries(Object.entries(answers).map(([key, value]) => [key, value === correct ? 1000 : 0]));
}

/** Closest wins: smallest distance 1000, next distinct distance 500, exact answer +500 on top. */
export function scoreNumber(answers: Record<string, number>, correct: number): Record<string, number> {
  const distances = [...new Set(Object.values(answers).map((v) => Math.abs(v - correct)))].sort((a, b) => a - b);
  return Object.fromEntries(
    Object.entries(answers).map(([key, value]) => {
      const distance = Math.abs(value - correct);
      const base = distance === distances[0] ? 1000 : distance === distances[1] ? 500 : 0;
      return [key, base + (distance === 0 ? 500 : 0)];
    }),
  );
}
