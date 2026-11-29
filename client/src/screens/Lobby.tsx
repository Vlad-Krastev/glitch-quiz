import { useState } from 'react';
import { CATEGORIES, QUESTION_COUNTS, type Mode, type PublicView } from '@glitchquiz/shared';
import type { Game } from '../net/socket.js';
import { CATEGORY_LABEL, MODE_LABEL } from '../ui/labels.js';
import { Standings } from '../ui/Standings.js';
import { TeamEditor } from '../ui/TeamEditor.js';

export function Lobby({ game, view }: { game: Game; view: PublicView }) {
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const isHost = view.me?.isHost ?? false;
  const { settings } = view;
  const last = view.results[view.results.length - 1];

  const run = async (action: Parameters<Game['act']>[0]) => {
    const result = await game.act(action);
    setError(result.ok ? '' : result.error);
  };
  const link = `${location.origin}${location.pathname}?room=${view.code}`;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  const toggleCategory = (c: (typeof CATEGORIES)[number]) => {
    const next = settings.categories.includes(c) ? settings.categories.filter((x) => x !== c) : [...settings.categories, c];
    if (next.length) void run({ type: 'updateSettings', settings: { categories: next } });
  };

  return (
    <main className="page">
      {last && (
        <section aria-label="Последна игра">
          <h2>{last.summary}</h2>
        </section>
      )}
      <section>
        <p className="muted small">Код на стаята</p>
        <div className="row">
          <span className="room-code">{view.code}</span>
          <span className="spacer" />
          <button className="chip" onClick={copy}>{copied ? 'Копирано' : 'Копирай линк'}</button>
        </div>
      </section>

      <section>
        <h2>Играчи</h2>
        <Standings view={view} onRemove={isHost ? (playerId) => run({ type: 'removePlayer', playerId }) : undefined} />
      </section>

      <section className="modes" aria-label="Режим">
        {(Object.keys(MODE_LABEL) as Mode[]).map((mode) => {
          const label = MODE_LABEL[mode];
          return (
            <button key={mode} className={`btn ${settings.mode === mode ? 'picked' : ''}`} disabled={!isHost} aria-pressed={settings.mode === mode}
              onClick={() => run({ type: 'updateSettings', settings: { mode } })}>
              {label.emoji} <strong>{label.title}</strong>
              <div className="muted small">{label.hint}</div>
            </button>
          );
        })}
      </section>

      {settings.mode === 'teams' && <TeamEditor view={view} disabled={!isHost} onChange={(teams) => run({ type: 'setTeams', teams })} />}

      {settings.mode !== 'ladder' && (
        <section className="chips" aria-label="Брой въпроси">
          {QUESTION_COUNTS.map((n) => (
            <button key={n} className={`chip ${settings.questionCount === n ? 'on' : ''}`} disabled={!isHost} onClick={() => run({ type: 'updateSettings', settings: { questionCount: n } })}>
              {n} въпроса
            </button>
          ))}
        </section>
      )}

      <section className="chips" aria-label="Категории">
        {CATEGORIES.map((c) => (
          <button key={c} className={`chip ${settings.categories.includes(c) ? 'on' : ''}`} disabled={!isHost} aria-pressed={settings.categories.includes(c)} onClick={() => toggleCategory(c)}>
            {CATEGORY_LABEL[c]}
          </button>
        ))}
      </section>

      {error && <p className="error" role="alert">{error}</p>}
      <div className="spacer" />
      {isHost ? (
        <button className="btn primary" onClick={() => run({ type: 'startGame' })}>Започни</button>
      ) : (
        <p className="muted">Домакинът избира режима и започва играта.</p>
      )}
      <button className="btn quiet small" onClick={() => confirm('Да напуснеш ли стаята?') && game.leave()}>Напусни стаята</button>
    </main>
  );
}
