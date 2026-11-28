// Remembers who you are on this device so a refresh or dropped connection rejoins silently.
const KEY = 'glitchquiz.session';

export interface Session {
  code: string;
  token: string;
  name: string;
}

export function saveSession(code: string, token: string, name: string): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ code, token, name }));
  } catch {
    // Private mode or blocked storage: the game still works, reconnect falls back to name matching.
  }
}

export function loadSession(): Session | null {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Session) : null;
  } catch {
    return null;
  }
}

export function clearSession(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}

export function codeFromUrl(href: string = location.href): string | null {
  const code = new URL(href).searchParams.get('room');
  return code ? code.replace(/\s+/g, '').toUpperCase() : null;
}

export const isTvView = (href: string = location.href) => new URL(href).searchParams.get('view') === 'tv';
