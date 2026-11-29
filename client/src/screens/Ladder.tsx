import { useEffect, useState } from 'react';
import { LADDER_AMOUNTS, formatEuro, type ClientAction, type PublicLadder, type PublicView } from '@glitchquiz/shared';
import type { Game } from '../net/socket.js';
import { AnswerButtons } from '../ui/AnswerButtons.js';
import { CATEGORY_LABEL, LETTERS } from '../ui/labels.js';
import { LadderSteps } from '../ui/LadderSteps.js';

interface Props { game: Game; view: PublicView; ladder: PublicLadder }

export function Ladder({ game, view, ladder }: Props) {
  const [error, setError] = useState('');
  const [pending, setPending] = useState<number | undefined>();
  const [pickingFriend, setPickingFriend] = useState(false);
  const { question } = ladder;
  const nameOf = (id?: string) => view.players.find((p) => p.id === id)?.name ?? '?';
  const active = view.players.find((p) => p.id === ladder.activePlayerId);
  const meId = view.me?.id;
  const isActive = !!meId && meId === ladder.activePlayerId;
  const isHost = view.me?.isHost ?? false;
  const revealed = ladder.phase === 'reveal';
  const run = ladder.runs.find((r) => r.playerId === ladder.activePlayerId)!;
  const banked = ladder.index > 0 ? LADDER_AMOUNTS[ladder.index - 1]! : 0;
  const me = view.players.find((p) => p.id === meId);

  // A new question (or a new player) clears the unconfirmed pick; any step clears a stale error.
  useEffect(() => setPending(undefined), [ladder.index, ladder.activePlayerId, question.id]);
  useEffect(() => setError(''), [ladder.index, ladder.activePlayerId, question.id, ladder.phase]);

  const act = async (action: ClientAction) => {
    const result = await game.act(action);
    setError(result.ok ? '' : result.error);
    return result.ok;
  };
  const used = (kind: PublicLadder['lifelinesUsed'][number]) => ladder.lifelinesUsed.includes(kind);

  const outcome = !revealed ? null
    : run.status === 'won' ? `Милионер! ${nameOf(run.playerId)} печели ${formatEuro(run.winnings)}`
    : run.status === 'lost' ? `Грешен отговор. ${nameOf(run.playerId)} печели ${formatEuro(run.winnings)}`
    : run.status === 'walked' ? `${nameOf(run.playerId)} се отказва с ${formatEuro(run.winnings)}`
    : `Вярно! ${formatEuro(run.winnings)}`;

  return (
    <main className="page">
      <div className="row small muted">
        <span>{CATEGORY_LABEL[question.category]}</span>
        <span className="spacer" />
        <span>Въпрос {ladder.index + 1} за {formatEuro(LADDER_AMOUNTS[ladder.index]!)}</span>
      </div>
      <h2>{isActive ? 'Твой ред' : `Играе ${active?.name ?? '?'}`}{active && !active.connected ? ' (няма връзка)' : ''}</h2>
      {ladder.friendId && !revealed && <p className="banner">{nameOf(ladder.activePlayerId)} пита {nameOf(ladder.friendId)}</p>}
      <p className="question-text">{question.text}</p>

      {isActive && !revealed ? (
        <>
          <AnswerButtons question={question} picked={pending} onPick={setPending} />
          <button className="btn primary" disabled={pending === undefined} onClick={() => pending !== undefined && act({ type: 'answer', value: pending })}>
            Окончателен отговор{pending !== undefined ? `: ${LETTERS[pending]}` : ''}
          </button>
          <div className="chips">
            <button className="chip" disabled={used('fifty')} onClick={() => act({ type: 'lifeline', kind: 'fifty' })}>50/50</button>
            <button className="chip" disabled={used('audience')} onClick={() => act({ type: 'lifeline', kind: 'audience' })}>Публиката</button>
            <button className="chip" disabled={used('friend')} onClick={() => setPickingFriend(!pickingFriend)}>Приятел</button>
          </div>
          {pickingFriend && !used('friend') && (
            <div className="chips" aria-label="Кого питаш?">
              {view.players.filter((p) => p.id !== meId).map((p) => (
                <button key={p.id} className="chip on" onClick={async () => (await act({ type: 'lifeline', kind: 'friend', friendId: p.id })) && setPickingFriend(false)}>{p.name}</button>
              ))}
            </div>
          )}
          <button className="btn quiet" onClick={() => confirm(`Да се откажеш с ${formatEuro(banked)}?`) && act({ type: 'walkAway' })}>
            Отказвам се с {formatEuro(banked)}
          </button>
        </>
      ) : (
        <>
          {!revealed && meId && !me?.waiting && (
            <p className="muted small">{ladder.audienceOpen ? 'Публиката гласува: какво би отговорил?' : 'Познай и ти за +100 точки'}</p>
          )}
          <AnswerButtons
            question={question}
            picked={revealed ? ladder.lastAnswer : ladder.myAnswer}
            disabled={!meId || me?.waiting || revealed}
            onPick={(value) => act({ type: 'answer', value })}
          />
        </>
      )}

      {ladder.audienceOpen && (
        <div aria-label="Гласовете на публиката">
          <div className="bars">
            {ladder.audienceTally.map((votes, i) => (
              <div key={i} style={{ height: `${(votes / Math.max(1, ...ladder.audienceTally)) * 100}%` }} title={`${LETTERS[i]}: ${votes}`} />
            ))}
          </div>
          <div className="bars small" style={{ height: 'auto' }}>{LETTERS.map((l, i) => <span key={l}>{l} {ladder.audienceTally[i]}</span>)}</div>
        </div>
      )}

      {revealed && (
        <>
          <h2 className="points">{outcome}</h2>
          {(isActive || isHost) && (
            <button className="btn primary" onClick={() => act({ type: 'next' })}>{run.status === 'playing' ? 'Следващ въпрос' : 'Следващ играч'}</button>
          )}
        </>
      )}

      {isHost && !revealed && active && !active.connected && ladder.queue.length > 1 && (
        <button className="btn quiet" onClick={() => act({ type: 'skipTurn' })}>Пропусни {active.name}</button>
      )}
      {error && <p className="error" role="alert">{error}</p>}

      <LadderSteps index={ladder.index} />
      <table className="table small">
        <tbody>
          {ladder.runs.map((r) => (
            <tr key={r.playerId}>
              <td>{nameOf(r.playerId)}{r.playerId === ladder.activePlayerId ? ' ◂' : ''}{ladder.sideScores[r.playerId] ? ` · ${ladder.sideScores[r.playerId]} т.` : ''}</td>
              <td>{formatEuro(r.winnings)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {isHost && <button className="btn quiet small" onClick={() => confirm('Да прекратим ли играта?') && act({ type: 'backToLobby' })}>Прекрати играта</button>}
    </main>
  );
}
