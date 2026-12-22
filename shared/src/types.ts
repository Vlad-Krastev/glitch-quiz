// Shared contract between the game server and the client.

export type Category = 'general' | 'history' | 'movies' | 'music' | 'geography' | 'literature' | 'party' | 'it';
// Quiz lengths the host can pick in the lobby (the ladder always has 15)
export const QUESTION_COUNTS = [10, 15, 20, 30, 50] as const;
export type QuestionCount = (typeof QUESTION_COUNTS)[number];

export const CATEGORIES: Category[] = ['party', 'general', 'history', 'movies', 'music', 'geography', 'literature', 'it'];
export type QuestionType = 'choice' | 'number' | 'truefalse';

export interface Question {
  id: string;
  category: Category;
  difficulty: 1 | 2 | 3;
  type: QuestionType;
  text: string;
  options?: string[]; // choice: exactly 4
  answer: number; // choice: option index 0-3; truefalse: 1 = вярно, 0 = невярно; number: value
  unit?: string; // number only, e.g. "км"
  explanation?: string;
}

export type Mode = 'all' | 'teams' | 'ladder';

export interface Player {
  id: string;
  token: string;
  name: string;
  connected: boolean;
  lastSeen: number;
  waiting: boolean; // joined mid-game, plays from the next game
}

export interface Team {
  id: string;
  name: string;
  playerIds: string[];
}

export interface GameSettings {
  mode: Mode;
  questionCount: QuestionCount;
  categories: Category[];
}

/** Modes 'all' and 'teams'. Keys are playerIds ('all') or teamIds ('teams'). */
export interface QuizRound {
  questions: Question[];
  index: number;
  phase: 'question' | 'reveal';
  answers: Record<string, number>;
  suggestions: Record<string, Record<string, number>>; // teams: teamId → playerId → value
  locked: string[];
  scores: Record<string, number>;
  lastPoints: Record<string, number>;
}

export type Lifeline = 'fifty' | 'audience' | 'friend';

export interface LadderRun {
  playerId: string;
  questions: Question[];
  index: number;
  lifelinesUsed: Lifeline[];
  removedOptions: number[];
  audienceVotes: Record<string, number>;
  friendId?: string;
  audienceOpen?: boolean; // while open, watchers' answers are audience votes
  status: 'playing' | 'won' | 'lost' | 'walked';
  winnings: number;
}

export interface LadderGame {
  queue: string[]; // playerIds, current first
  runs: Record<string, LadderRun>;
  phase: 'question' | 'reveal';
  lastAnswer?: number;
  sideAnswers: Record<string, number>;
  sideScores: Record<string, number>;
}

export interface GameResult {
  mode: Mode;
  winners: string[]; // playerIds
  summary: string;
}

export type RoomGame =
  | { mode: 'all' | 'teams'; round: QuizRound }
  | { mode: 'ladder'; ladder: LadderGame };

export interface Room {
  code: string;
  createdAt: number;
  lastActivity: number;
  hostId: string;
  players: Player[];
  teams: Team[];
  settings: GameSettings;
  usedQuestionIds: string[];
  game: null | RoomGame;
  results: GameResult[]; // evening history
}

export type ClientAction =
  | { type: 'updateSettings'; settings: Partial<GameSettings> }
  | { type: 'setTeams'; teams: { name: string; playerIds: string[] }[] }
  | { type: 'startGame' }
  | { type: 'answer'; value: number }
  | { type: 'lock' }
  | { type: 'reveal' }
  | { type: 'next' }
  | { type: 'lifeline'; kind: Lifeline; friendId?: string }
  | { type: 'walkAway' }
  | { type: 'skipTurn' }
  | { type: 'backToLobby' }
  | { type: 'removePlayer'; playerId: string } // host, lobby only, offline players only
  | { type: 'leave' }; // lobby: removes you; mid-game: you stay listed (offline) for a comeback

export interface JoinRequest {
  code?: string;
  name: string;
  token?: string;
  passcode?: string;
  tv?: boolean;
}
export type JoinResult =
  | { ok: true; token: string; playerId: string | null; code: string }
  | { ok: false; error: string };
export type ActionResult = { ok: true } | { ok: false; error: string };

// ---- What each client receives (server/src/view.ts). Never contains tokens or unrevealed answers.

/** Question as shown to players: `answer`/`explanation` only after reveal; ladder 50/50 blanks options to null. */
export interface PublicQuestion {
  id: string;
  category: Category;
  difficulty: 1 | 2 | 3;
  type: QuestionType;
  text: string;
  options?: (string | null)[];
  unit?: string;
  answer?: number;
  explanation?: string;
}

export interface PublicPlayer {
  id: string;
  name: string;
  connected: boolean;
  waiting: boolean;
  wins: number; // games won this evening
}

export interface PublicQuizRound {
  number: number; // 1-based question number
  total: number;
  phase: 'question' | 'reveal';
  question: PublicQuestion;
  answeredIds: string[]; // playerIds ('all') or teamIds ('teams') that answered
  myAnswer?: number; // mine ('all') or my team's ('teams')
  teamSuggestions?: Record<string, number>; // my team only: playerId → value
  locked: string[];
  answers?: Record<string, number>; // everyone's, after reveal only
  scores: Record<string, number>;
  lastPoints: Record<string, number>;
}

export interface PublicLadderRun {
  playerId: string;
  index: number;
  status: LadderRun['status'];
  winnings: number;
}

export interface PublicLadder {
  activePlayerId: string;
  queue: string[];
  phase: 'question' | 'reveal';
  question: PublicQuestion;
  index: number;
  lifelinesUsed: Lifeline[];
  friendId?: string;
  audienceOpen: boolean;
  audienceTally: number[]; // votes per option index 0-3
  myAnswer?: number; // my side answer / vote (watchers)
  lastAnswer?: number; // the active player's final answer, after reveal
  sideAnswers?: Record<string, number>; // after reveal only
  sideScores: Record<string, number>;
  runs: PublicLadderRun[];
}

export interface PublicView {
  code: string;
  hostId: string;
  me: { id: string; name: string; isHost: boolean; teamId?: string } | null; // null = TV view
  players: PublicPlayer[];
  teams: Team[];
  settings: GameSettings;
  results: GameResult[];
  game: null | { mode: 'all' | 'teams'; round: PublicQuizRound } | { mode: 'ladder'; ladder: PublicLadder };
}

// Стани богат prize ladder (euros); safe points at question 5 and 10.
export const LADDER_AMOUNTS = [100, 200, 300, 500, 1000, 2000, 4000, 8000, 16000, 32000, 64000, 125000, 250000, 500000, 1000000];
export const SAFE_INDEXES = [4, 9];

export function formatEuro(amount: number): string {
  return `€${String(amount).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')}`;
}
