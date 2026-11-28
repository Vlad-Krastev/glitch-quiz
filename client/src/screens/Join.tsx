import { useState, type FormEvent } from 'react';
import type { Game } from '../net/socket.js';
import { codeFromUrl, loadSession } from '../net/session.js';

export function Join({ game }: { game: Game }) {
  const session = loadSession();
  const urlCode = codeFromUrl();
  const [tab, setTab] = useState<'join' | 'create'>(urlCode || session ? 'join' : 'create');
  const [code, setCode] = useState(urlCode ?? session?.code ?? '');
  const [name, setName] = useState(session?.name ?? '');
  const [passcode, setPasscode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    const result = await game.join(tab === 'join' ? { code, name } : { name, passcode });
    setBusy(false);
    if (!result.ok) setError(result.error);
    else history.replaceState(null, '', `?room=${result.code}`);
  }

  return (
    <form className="page" onSubmit={submit}>
      <h1>Кой знае повече?</h1>
      <p className="muted">Семейна викторина. Влез с кода на стаята или създай нова.</p>
      <div className="tabs" role="tablist">
        <button type="button" role="tab" aria-selected={tab === 'join'} className={`btn ${tab === 'join' ? 'picked' : ''}`} onClick={() => setTab('join')}>Влез в стая</button>
        <button type="button" role="tab" aria-selected={tab === 'create'} className={`btn ${tab === 'create' ? 'picked' : ''}`} onClick={() => setTab('create')}>Нова стая</button>
      </div>
      {tab === 'join' && (
        <label className="field">
          Код на стаята
          <input className="code" value={code} onChange={(e) => setCode(e.target.value)} maxLength={7} autoCapitalize="characters" autoComplete="off" required />
        </label>
      )}
      <label className="field">
        Името ти
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={20} autoComplete="nickname" required />
      </label>
      {tab === 'create' && (
        <label className="field">
          Семейна парола
          <input type="password" value={passcode} onChange={(e) => setPasscode(e.target.value)} required />
        </label>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="spacer" />
      <button className="btn primary" disabled={busy || game.status !== 'online'}>{tab === 'join' ? 'Влез' : 'Създай стая'}</button>
    </form>
  );
}
