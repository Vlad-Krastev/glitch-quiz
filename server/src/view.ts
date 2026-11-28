// Room → what one player (or the TV view, playerId null) is allowed to see.
import type { LadderGame, PublicLadder, PublicQuestion, PublicQuizRound, PublicView, Question, QuizRound, Room } from '@glitchquiz/shared';

function publicQuestion(question: Question, revealed: boolean, removed: number[] = []): PublicQuestion {
  const { answer, explanation, options, ...rest } = question;
  const view: PublicQuestion = { ...rest };
  if (options) view.options = options.map((o, i) => (removed.includes(i) ? null : o));
  if (revealed) {
    view.answer = answer;
    if (explanation) view.explanation = explanation;
  }
  return view;
}

function quizView(room: Room, round: QuizRound, mode: 'all' | 'teams', playerId: string | null): PublicQuizRound {
  const revealed = round.phase === 'reveal';
  const myKey = mode === 'teams' ? room.teams.find((t) => playerId && t.playerIds.includes(playerId))?.id : playerId ?? undefined;
  const view: PublicQuizRound = {
    number: round.index + 1,
    total: round.questions.length,
    phase: round.phase,
    question: publicQuestion(round.questions[round.index]!, revealed),
    answeredIds: mode === 'teams' ? [...round.locked] : Object.keys(round.answers),
    locked: [...round.locked],
    scores: { ...round.scores },
    lastPoints: { ...round.lastPoints },
  };
  if (myKey && round.answers[myKey] !== undefined) view.myAnswer = round.answers[myKey];
  if (mode === 'teams') view.teamSuggestions = myKey ? { ...round.suggestions[myKey] } : {};
  if (revealed) view.answers = { ...round.answers };
  return view;
}

function ladderView(ladder: LadderGame, playerId: string | null): PublicLadder {
  const run = ladder.runs[ladder.queue[0]!]!;
  const revealed = ladder.phase === 'reveal';
  const tally = [0, 0, 0, 0];
  for (const vote of Object.values(run.audienceVotes)) tally[vote] = (tally[vote] ?? 0) + 1;
  const view: PublicLadder = {
    activePlayerId: run.playerId,
    queue: [...ladder.queue],
    phase: ladder.phase,
    question: publicQuestion(run.questions[run.index]!, revealed, run.removedOptions),
    index: run.index,
    lifelinesUsed: [...run.lifelinesUsed],
    audienceOpen: run.audienceOpen ?? false,
    audienceTally: tally,
    sideScores: { ...ladder.sideScores },
    runs: Object.values(ladder.runs).map(({ playerId: id, index, status, winnings }) => ({ playerId: id, index, status, winnings })),
  };
  if (run.friendId) view.friendId = run.friendId;
  if (playerId) {
    const mine = run.audienceOpen ? run.audienceVotes[playerId] : ladder.sideAnswers[playerId];
    if (mine !== undefined) view.myAnswer = mine;
  }
  if (revealed) {
    if (ladder.lastAnswer !== undefined) view.lastAnswer = ladder.lastAnswer;
    view.sideAnswers = { ...ladder.sideAnswers };
  }
  return view;
}

export function toView(room: Room, playerId: string | null): PublicView {
  const me = playerId ? room.players.find((p) => p.id === playerId) : undefined;
  const teamId = me ? room.teams.find((t) => t.playerIds.includes(me.id))?.id : undefined;
  const game = room.game;
  return {
    code: room.code,
    hostId: room.hostId,
    me: me ? { id: me.id, name: me.name, isHost: me.id === room.hostId, ...(teamId ? { teamId } : {}) } : null,
    players: room.players.map((p) => ({
      id: p.id, name: p.name, connected: p.connected, waiting: p.waiting,
      wins: room.results.filter((r) => r.winners.includes(p.id)).length,
    })),
    teams: room.teams.map((t) => ({ ...t, playerIds: [...t.playerIds] })),
    settings: { ...room.settings, categories: [...room.settings.categories] },
    results: room.results.map((r) => ({ ...r, winners: [...r.winners] })),
    game: !game
      ? null
      : game.mode === 'ladder'
        ? { mode: 'ladder', ladder: ladderView(game.ladder, me?.id ?? null) }
        : { mode: game.mode, round: quizView(room, game.round, game.mode, me?.id ?? null) },
  };
}
