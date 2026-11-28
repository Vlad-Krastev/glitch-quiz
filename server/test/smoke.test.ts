import { describe, it, expect } from 'vitest';
import { CATEGORIES } from '@glitchquiz/shared';

describe('workspace', () => {
  it('resolves the shared package', () => {
    expect(CATEGORIES).toHaveLength(6);
  });
});
