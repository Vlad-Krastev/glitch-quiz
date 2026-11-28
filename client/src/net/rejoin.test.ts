import { describe, it, expect } from 'vitest';
import { isDefinitiveJoinError } from './rejoin.js';

describe('isDefinitiveJoinError (review I3)', () => {
  it('forgets the session only when the room or player is really gone', () => {
    expect(isDefinitiveJoinError('Няма такава стая')).toBe(true);
    expect(isDefinitiveJoinError('Стаята е пълна')).toBe(true);
    expect(isDefinitiveJoinError('Няма връзка със сървъра')).toBe(false);
    expect(isDefinitiveJoinError('Грешка на сървъра')).toBe(false);
  });
});
