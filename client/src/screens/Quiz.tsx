import { useEffect, useState } from 'react';
import type { ClientAction, PublicQuizRound, PublicView } from '@glitchquiz/shared';
import type { Game } from '../net/socket.js';
import { AnswerButtons, answerText } from '../ui/AnswerButtons.js';
import { CATEGORY_LABEL } from '../ui/labels.js';
import { NumberInput } from '../ui/NumberInput.js';

interface Props { game: Game; view: PublicView; round: PublicQuizRound; mode: 'all' | 'teams' }

export function Quiz({ game, view, round, mode }: Props) {
  const [error, setError] = useState('');
  const { question } = round;
  const me = view.players.find((p) => p.id === view.me?.id);
  const isHost = view.me?.isHost ?? false;
  const myTeam = view.teams.find((t) => t.id === view.me?.teamId);
  const locked = myTeam ? round.locked.includes(myTeam.id) : false;
  const revealed = round.phase === 'reveal';
  // A stale error (e.g. a tap that raced the reveal) shouldn't follow players to the next step.
  useEffect(() => setError(''), [question.id, round.phase]);
  const canAnswer = !revealed && !!me && !me.waiting && (mode === 'all' || (!!myTeam && !locked));

  const run = async (action: ClientAction) => {
    const result = await game.act(action);
    setError(result.ok ? '' : result.error);
  };
  const answer = (value: number) => run({ type: 'answer', value });
  const nameOf = (key: string) => (mode === 'teams' ? view.teams.find((t) => t.id === key)?.name : view.players.find((p) => p.id === key)?.name) ?? '?';
  const competitors = mode === 'teams'
    ? view.teams.filter((t) => t.playerIds.some((id) => view.players.find((p) => p.id === id)?.connected))
    : view.players.filter((p) => p.connected && !p.waiting);
  const ranking = Object.entries(round.scores).sort(([, a], [, b]) => b - a);

  return (
    <main className="page">
      <div className="row small muted">
        <span>{CATEGORY_LABEL[question.category]}</span>
        <span className="spacer" />
        <span>Въпрос {round.number} от {round.total}</span>
      </div>
      <p className="question-text">{question.text}</p>
      {me?.waiting && <p className="muted">Ще играеш от следващата игра.</p>}

      {mode === 'teams' && !revealed && myTeam && (
        <ul className="people small">
          {Object.entries(round.teamSuggestions ?? {}).filter(([id]) => id !== view.me?.id).map(([id, value]) => (
            <li key={id}>{view.players.find((p) => p.id === id)?.name} предлага: <strong>{answerText(question, value)}</strong></li>
          ))}
        </ul>
      )}

      {question.type === 'number' ? (
        revealed ? (
          <p className="display">Отговор: {answerText(question, question.answer!)}</p>
        ) : (
          <NumberInput key={round.number} unit={question.unit} current={round.myAnswer} disabled={!canAnswer} onSubmit={answer} />
        )
      ) : (
        <AnswerButtons question={question} picked={round.myAnswer} disabled={!canAnswer} onPick={answer} />
      )}

      {!revealed && (
        <>
          {mode === 'teams' && myTeam && (locked
            ? <p className="display" role="status">Заключено ✓</p>
            : <button className="btn primary" disabled={round.myAnswer === undefined} onClick={() => run({ type: 'lock' })}>Заключи</button>)}
          <p className="muted small" role="status">
            {mode === 'teams' ? 'Заключиха' : 'Отговориха'} {round.answeredIds.length} от {competitors.length}
            {round.answeredIds.length > 0 && `: ${round.answeredIds.map(nameOf).join(', ')}`}
          </p>
          {isHost && <button className="btn quiet" onClick={() => run({ type: 'reveal' })}>Покажи отговора</button>}
        </>
      )}

      {revealed && (
        <>
          {question.explanation && <p className="muted">{question.explanation}</p>}
          <table className="table">
            <tbody>
              {ranking.map(([key, score]) => (
                <tr key={key}>
                  <td>
                    {nameOf(key)}
                    <div className="muted small">{round.answers?.[key] !== undefined ? answerText(question, round.answers[key]!) : 'без отговор'}</div>
                  </td>
                  <td>
                    {score}
                    {(round.lastPoints[key] ?? 0) > 0 && <div className="small points">+{round.lastPoints[key]}</div>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {isHost && <button className="btn primary" onClick={() => run({ type: 'next' })}>{round.number === round.total ? 'Резултати' : 'Напред'}</button>}
        </>
      )}

      {error && <p className="error" role="alert">{error}</p>}
      {isHost && (
        <button className="btn quiet small" onClick={() => confirm('Да прекратим ли играта?') && run({ type: 'backToLobby' })}>Прекрати играта</button>
      )}
    </main>
  );
}
