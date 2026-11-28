import { describe, it, expect, beforeEach } from 'vitest';
import { saveSession, loadSession, codeFromUrl } from './session.js';

function fakeStorage(): Storage {
  const data = new Map<string, string>();
  return {
    getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v), removeItem: (k) => void data.delete(k),
    clear: () => data.clear(), key: () => null, get length() { return data.size; },
  };
}

beforeEach(() => {
  Object.defineProperty(globalThis, 'localStorage', { value: fakeStorage(), configurable: true });
});

describe('session', () => {
  it('round-trips the session', () => {
    saveSession('KOTE4', 'tok', 'Влад');
    expect(loadSession()).toEqual({ code: 'KOTE4', token: 'tok', name: 'Влад' });
  });
  it('returns null when storage throws', () => {
    Object.defineProperty(globalThis, 'localStorage', { get() { throw new Error('blocked'); }, configurable: true });
    expect(loadSession()).toBeNull();
    expect(() => saveSession('A', 'b', 'c')).not.toThrow();
  });
  it('reads ?room= from a URL', () => {
    expect(codeFromUrl('https://quiz.example/?room=kote4')).toBe('KOTE4');
    expect(codeFromUrl('https://quiz.example/')).toBeNull();
  });
});
