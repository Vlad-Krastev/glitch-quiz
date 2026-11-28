import type { PublicView } from '@glitchquiz/shared';
import type { Game } from '../net/socket.js';
import { Ladder } from './Ladder.js';
import { Quiz } from './Quiz.js';
import { Standings } from '../ui/Standings.js';

/** Read-only big screen for screen-sharing in Discord: ?view=tv&room=CODE. */
export function TvView({ game, view }: { game: Game; view: PublicView | null }) {
  if (!view) {
    return (
      <main className="page tv">
        <h1>Голям екран</h1>
        <p className="muted">Отвори този адрес с кода на стаята: ?view=tv&amp;room=КОД</p>
      </main>
    );
  }
  if (view.game?.mode === 'ladder') return <div className="tv"><Ladder game={game} view={view} ladder={view.game.ladder} /></div>;
  if (view.game) return <div className="tv"><Quiz game={game} view={view} round={view.game.round} mode={view.game.mode} /></div>;
  const last = view.results[view.results.length - 1];
  return (
    <main className="page tv">
      <span className="room-code">{view.code}</span>
      {last && <h2>{last.summary}</h2>}
      <Standings view={view} />
    </main>
  );
}
