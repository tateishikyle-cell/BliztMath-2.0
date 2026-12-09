export type MathOperation =
  | 'add'
  | 'subtract'
  | 'multiply'
  | 'divide'
  | 'square'
  | 'mixed'
  | 'percent'
  | 'algebra'
  | 'word';

export type DifficultyPreset = 'easy' | 'medium' | 'hard' | 'extreme' | 'insane' | 'custom';

export type AnswerMode = 'type' | 'choice';

export type PlayerColor = 'crimson' | 'sky' | 'amber' | 'emerald';

export interface DifficultyConfig {
  preset: DifficultyPreset;
  level: number;
  operations: MathOperation[];
  minNumber: number;
  maxNumber: number;
  allowNegatives: boolean;
}

export interface RoomSettings {
  level: number;
  preset: DifficultyPreset;
  operations: MathOperation[];
  minNumber: number;
  maxNumber: number;
  allowNegatives: boolean;
  durationSec: number;
}

export interface RoomPlayer {
  id: string;
  clientId: string;
  name: string;
  isAuthenticated?: boolean;
  score: number;
  correctCount: number;
  wrongCount: number;
  streak: number;
  isHost: boolean;
  connected: boolean;
}

export interface RoomState {
  roomId: string;
  roundId: number;
  status: 'waiting' | 'playing' | 'gameover';
  players: RoomPlayer[];
  settings: RoomSettings;
  remainingMs: number | null;
}

export interface MathQuestion {
  id: string;
  expression: string;
  answer: number;
  choices: number[];
  operation: MathOperation;
  promptType?: 'equation' | 'word';
  unit?: string;
  shortSummary?: string;
}

export interface QuestionReviewItem {
  id: string;
  questionNumber: number;
  expression: string;
  shortSummary?: string;
  unit?: string;
  operation: MathOperation;
  correctAnswer: number;
  userAnswer: number | null;
  status: 'correct' | 'wrong' | 'skipped';
  timeMs: number;
}

export interface MatchSettings {
  questionTimerSec: number;
  answerTimerSec: number;
  startingScore: number;
  pointCap: number;
  pointsPerCorrect: number;
  speedBonusEnabled: boolean;
  wrongPenalty: number;
  allowRebound: boolean;
  answerMode: AnswerMode;
  difficulty: DifficultyConfig;
}

export interface PlayerConfig {
  id: string;
  name: string;
  keyCode: string;
  keyLabel: string;
  color: PlayerColor;
}

export interface PlayerState extends PlayerConfig {
  score: number;
  correctCount: number;
  wrongCount: number;
  buzzCount: number;
  fastestBuzzMs: number | null;
  totalBuzzMs: number;
  streak: number;
}

export type RoundPhase = 'OPEN' | 'BUZZED' | 'RESULT';

export type GameScreen = 'SETUP' | 'PLAYING' | 'GAME_OVER';

export interface RoundLog {
  roundNumber: number;
  expression: string;
  correctAnswer: number;
  winnerPlayerId: string | null;
  winnerName: string | null;
  pointsAwarded: number;
  outcome: 'correct' | 'timeout' | 'missed';
  reactionMs: number | null;
}

export interface TopicStats {
  correct: number;
  wrong: number;
  skipped: number;
  totalTimeMs: number;
}

export interface MatchSummary {
  id: string;
  mode: 'solo' | 'multiplayer' | 'personal';
  playedAt: number;
  score: number;
  correct: number;
  wrong: number;
  skipped: number;
  level: number;
  durationSec: number;
  operations: MathOperation[];
}

export interface UserStats {
  totalCorrect: number;
  totalWrong: number;
  totalSkipped: number;
  totalTimeMs: number;
  matchesPlayed: number;
  soloMatches: number;
  multiplayerMatches: number;
  bestScore: number;
  bestStreak: number;
  topics: Partial<Record<MathOperation, TopicStats>>;
  recentMatches: MatchSummary[];
}

export type AdminHardQuestionPreset =
  | 'transcendent_percent'
  | 'insane_algebra'
  | 'mega_multiply'
  | 'transcendent_powers'
  | 'custom';

export interface AdminCustomQuestionPayload {
  expression: string;
  answer: number;
  unit?: string;
}

export interface AdminOpponentEffect {
  targetClientId: string;
  lagMs: number;
  frozen: boolean;
  stopped: boolean;
  forcedPreset: AdminHardQuestionPreset | null;
  customQuestion?: AdminCustomQuestionPayload | null;
  seq: number;
}

export interface BannedDeviceRecord {
  deviceId: string;
  bannedAt: number;
  reason?: string;
  bannedBy?: string;
  lastUsername?: string;
}

export interface AccountUser {
  id: string;
  username: string;
  isAdmin?: boolean;
  adminGateEligible?: boolean;
  banned?: boolean;
  bannedAt?: number;
  banReason?: string;
  lastDeviceId?: string;
  knownDevices?: string[];
  createdAt: number;
  stats: UserStats;
}

export type SpecialEventType = 'safe_crack' | 'countdown_numbers';

export type SpecialEventScope = 'global' | 'room';

export type SafeDigitFeedback = 'exact' | 'present' | 'absent';

export interface SafeAttemptRecord {
  guess: string;
  feedback: SafeDigitFeedback[];
  exactCount: number;
  presentCount: number;
  cracked: boolean;
  submittedAt: number;
}

export interface SafeClueLockPublic {
  id: string;
  label: string;
  prompt: string;
  unlocked: boolean;
  clueText: string | null;
}

export interface CountdownTile {
  id: string;
  value: number;
  kind: 'large' | 'small';
}

export interface EventParticipantSummary {
  clientId: string;
  username: string;
  cracked: boolean;
  attemptsCount: number;
  crackedAtMs: number | null;
  bestExactCount: number;
  bestValue: number | null;
  bestDiff: number | null;
  bestExpression: string | null;
  pointsAwarded: number;
  updatedAt: number;
}

export interface PublicSpecialEventState {
  eventId: string;
  type: SpecialEventType;
  scope: SpecialEventScope;
  roomId: string | null;
  title: string;
  status: 'active' | 'ended';
  startedBy: string;
  startedAt: number;
  endsAt: number;
  durationSec: number;
  // Safe Cracker public state
  safeConfig?: {
    codeLength: number;
    myAttempts: SafeAttemptRecord[];
    clueLocks: SafeClueLockPublic[];
    revealedCode: string | null;
  };
  // Countdown Numbers public state
  countdownConfig?: {
    target: number;
    largeCount: number;
    tiles: CountdownTile[];
    myBestValue: number | null;
    myBestDiff: number | null;
    myBestExpression: string | null;
    myPoints: number;
    revealedSolutionExpression: string | null;
    revealedSolutionSteps: string[] | null;
    revealedSolutionValue: number | null;
  };
  leaderboard: EventParticipantSummary[];
}

