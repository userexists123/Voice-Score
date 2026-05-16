export type TeamCode = 'red' | 'blue';
export type MatchStatus = 'setup' | 'live' | 'finished';
export type EventCardStatus = 'draft' | 'confirmed' | 'rejected';
export type EventType =
  | 'pass'
  | 'pass_received'
  | 'shot'
  | 'goal'
  | 'assist'
  | 'save'
  | 'dribble'
  | 'recovery'
  | 'yellow_card'
  | 'red_card'
  | 'unknown';
export type EventOutcome = 'none' | 'failed' | 'on_target' | 'successful';
export type SheetLoadStatus = 'idle' | 'loading' | 'ready' | 'error';
export type SheetTabStatus = 'ready' | 'missing';
export type RecognitionCertainty = 'high' | 'medium' | 'low';

export interface MatchConfig {
  matchId: string;
  sheetUrl: string;
  sheetId: string;
  teamRedName: string;
  teamBlueName: string;
  status: MatchStatus;
  startedAt: string | null;
  finishedAt: string | null;
}

export interface Player {
  id: string;
  teamCode: TeamCode;
  jerseyNo: string;
  playerName: string;
  position: string;
  aliases: string[];
}

export interface EventCard {
  eventId: string;
  eventGroupId: string;
  seqNo: number;
  clock: string | null;
  rawTranscript: string;
  eventType: EventType;
  team: TeamCode | null;
  player1Id: string | null;
  player2Id: string | null;
  jerseyNo?: string | null;
  player2JerseyNo?: string | null;
  outcome: EventOutcome;
  status: EventCardStatus;
  confidence: number | null;
  edited: boolean;
  updatedAt: string;
  sheetRowIndex?: number | null;
  sourceUtteranceId?: string | null;
}

export interface PlayerStats {
  playerId: string;
  teamCode: TeamCode;
  jerseyNo: string;
  playerName: string;
  position: string;
  passesAttempted: number;
  passesCompleted: number;
  failedPasses: number;
  shots: number;
  shotsOnTarget: number;
  goals: number;
  assists: number;
  saves: number;
  dribblesSuccessful: number;
  recoveries: number;
  yellowCards: number;
  redCards: number;
}

export interface TeamStats {
  teamCode: TeamCode;
  goals: number;
  shots: number;
  shotsOnTarget: number;
  saves: number;
  passesAttempted: number;
  passesCompleted: number;
  failedPasses: number;
  dribblesSuccessful: number;
  recoveries: number;
  yellowCards: number;
  redCards: number;
}

export interface SheetTabCheck {
  name: string;
  status: SheetTabStatus;
  note: string;
}

export interface SheetLoadState {
  status: SheetLoadStatus;
  sheetId: string;
  error: string | null;
  rosterSource: 'sheet' | 'mock' | null;
  lastLoadedAt: string | null;
  tabChecks: SheetTabCheck[];
}

export interface CommandResolution {
  rawTranscript: string;
  normalizedTranscript: string;
  canonicalTranscript: string;
  confidence: number;
  certainty: RecognitionCertainty;
  notes: string[];
  eventType: EventType | null;
  team: TeamCode | null;
  player1Id: string | null;
  player2Id: string | null;
  jerseyNo: string | null;
  player2JerseyNo: string | null;
  outcome: EventOutcome;
}

export interface FinalizedUtterance {
  utteranceId: string;
  liveTranscript: string;
  finalTranscript: string;
  resolution: CommandResolution | null;
  audioDurationMs: number | null;
  finalizedAt: string;
  isRefined: boolean;
}

export type ScreenName = 'setup' | 'live' | 'report';

export interface SetupDraft {
  teamRedName: string;
  teamBlueName: string;
  sheetUrl: string;
}

export interface AppState {
  activeScreen: ScreenName;
  setupDraft: SetupDraft;
  matchConfig: MatchConfig;
  roster: Player[];
  cards: EventCard[];
  playerStats: PlayerStats[];
  teamStats: TeamStats[];
  sheetLoad: SheetLoadState;
}

export interface SeedOptions {
  redTeamName: string;
  blueTeamName: string;
}