import { useGame } from './net/socket.js';
import { isTvView } from './net/session.js';
import { Join } from './screens/Join.js';
import { Lobby } from './screens/Lobby.js';
import { Quiz } from './screens/Quiz.js';
import { Ladder } from './screens/Ladder.js';
import { TvView } from './screens/TvView.js';

export function App() {
  const game = useGame();
  const { view, status } = game;
  const tv = isTvView();
  return (
    <div className="app">
      <div className="stitch" aria-hidden="true" />
      {status !== 'online' && <div className="banner" role="status">Свързване…</div>}
      {tv ? (
        <TvView game={game} view={view} />
      ) : !view ? (
        <Join game={game} />
      ) : !view.game ? (
        <Lobby game={game} view={view} />
      ) : view.game.mode === 'ladder' ? (
        <Ladder game={game} view={view} ladder={view.game.ladder} />
      ) : (
        <Quiz game={game} view={view} round={view.game.round} mode={view.game.mode} />
      )}
    </div>
  );
}
