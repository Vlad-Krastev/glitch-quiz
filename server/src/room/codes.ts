// No 0/O, 1/I/L so codes read cleanly when said aloud on a call.
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const LENGTH = 5;

export function normalizeCode(input: string): string {
  return input.replace(/\s+/g, '').toUpperCase();
}

export function generateCode(taken: Set<string>, random: () => number = Math.random): string {
  for (;;) {
    let code = '';
    for (let i = 0; i < LENGTH; i++) code += ALPHABET[Math.floor(random() * ALPHABET.length)];
    if (!taken.has(code)) return code;
  }
}
