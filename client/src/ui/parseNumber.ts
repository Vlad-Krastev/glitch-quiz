/** Accepts "1,5", "1 200", "1 200,5" (Bulgarian decimal comma, space thousands); null if not a number. */
export function parseNumber(input: string): number | null {
  const compact = input.replace(/[\s ]/g, '').replace(',', '.');
  if (!/^-?\d+(\.\d+)?$/.test(compact)) return null;
  return Number(compact);
}
