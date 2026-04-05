import {
  createContext,
  useContext,
  useMemo,
  useState,
  type PropsWithChildren,
} from 'react';
import type {
  AppState,
  EventCard,
  MatchConfig,
  Player,
  PlayerStats,
  ScreenName,
  SetupDraft,
  TeamStats,
} from '../types';
import { createId, extractGoogleSheetId } from '../lib/ids';
import { createSeedBundle } from '../lib/mockData';

interface AppStateContextValue extends AppState {
  setSetupDraft: (draft: Partial<SetupDraft>) => void;
  setRoster: (players: Player[]) => void;
  setCards: (cards: EventCard[]) => void;
  addCard: (card: EventCard) => void;
  setPlayerStats: (stats: PlayerStats[]) => void;
  setTeamStats: (stats: TeamStats[]) => void;
  goToScreen: (screen: ScreenName) => void;
  startMatchFromSetup: () => void;
  finishMatch: () => void;
  resetAll: () => void;
  seedPhaseOneData: () => void;
}

const AppStateContext = createContext<AppStateContextValue | null>(null);

function createEmptyMatchConfig(): MatchConfig {
  return {
    matchId: createId('match'),
    sheetUrl: '',
    sheetId: '',
    teamRedName: '',
    teamBlueName: '',
    status: 'setup',
    startedAt: null,
    finishedAt: null,
  };
}

function createInitialState(): AppState {
  return {
    activeScreen: 'setup',
    setupDraft: {
      teamRedName: '',
      teamBlueName: '',
      sheetUrl: '',
    },
    matchConfig: createEmptyMatchConfig(),
    roster: [],
    cards: [],
    playerStats: [],
    teamStats: [],
  };
}

export function AppStateProvider({ children }: PropsWithChildren) {
  const initialState = useMemo(() => createInitialState(), []);
  const [activeScreen, setActiveScreen] = useState<AppState['activeScreen']>(
    initialState.activeScreen,
  );
  const [setupDraft, setSetupDraftState] = useState(initialState.setupDraft);
  const [matchConfig, setMatchConfig] = useState(initialState.matchConfig);
  const [roster, setRoster] = useState<Player[]>(initialState.roster);
  const [cards, setCards] = useState<EventCard[]>(initialState.cards);
  const [playerStats, setPlayerStats] = useState<PlayerStats[]>(
    initialState.playerStats,
  );
  const [teamStats, setTeamStats] = useState<TeamStats[]>(initialState.teamStats);

  const setSetupDraft = (draft: Partial<SetupDraft>) => {
    setSetupDraftState((prev) => ({ ...prev, ...draft }));
  };

  const goToScreen = (screen: ScreenName) => {
    setActiveScreen(screen);
  };

  const addCard = (card: EventCard) => {
    setCards((prev) => [card, ...prev]);
  };

  const seedPhaseOneData = () => {
    const seeded = createSeedBundle({
      redTeamName: setupDraft.teamRedName.trim() || 'Red Team',
      blueTeamName: setupDraft.teamBlueName.trim() || 'Blue Team',
    });

    setRoster(seeded.roster);
    setCards(seeded.cards);
    setPlayerStats(seeded.playerStats);
    setTeamStats(seeded.teamStats);
  };

  const startMatchFromSetup = () => {
    const now = new Date().toISOString();

    if (!roster.length) {
      const seeded = createSeedBundle({
        redTeamName: setupDraft.teamRedName.trim(),
        blueTeamName: setupDraft.teamBlueName.trim(),
      });

      setRoster(seeded.roster);
      setCards(seeded.cards);
      setPlayerStats(seeded.playerStats);
      setTeamStats(seeded.teamStats);
    }

    setMatchConfig({
      matchId: createId('match'),
      sheetUrl: setupDraft.sheetUrl.trim(),
      sheetId: extractGoogleSheetId(setupDraft.sheetUrl),
      teamRedName: setupDraft.teamRedName.trim(),
      teamBlueName: setupDraft.teamBlueName.trim(),
      status: 'live',
      startedAt: now,
      finishedAt: null,
    });

    setActiveScreen('live');
  };

  const finishMatch = () => {
    setMatchConfig((prev) => ({
      ...prev,
      status: 'finished',
      finishedAt: new Date().toISOString(),
    }));
    setActiveScreen('report');
  };

  const resetAll = () => {
    const next = createInitialState();
    setActiveScreen(next.activeScreen);
    setSetupDraftState(next.setupDraft);
    setMatchConfig(next.matchConfig);
    setRoster(next.roster);
    setCards(next.cards);
    setPlayerStats(next.playerStats);
    setTeamStats(next.teamStats);
  };

  const value: AppStateContextValue = {
    activeScreen,
    setupDraft,
    matchConfig,
    roster,
    cards,
    playerStats,
    teamStats,
    setSetupDraft,
    setRoster,
    setCards,
    addCard,
    setPlayerStats,
    setTeamStats,
    goToScreen,
    startMatchFromSetup,
    finishMatch,
    resetAll,
    seedPhaseOneData,
  };

  return (
    <AppStateContext.Provider value={value}>
      {children}
    </AppStateContext.Provider>
  );
}

export function useAppState(): AppStateContextValue {
  const context = useContext(AppStateContext);

  if (!context) {
    throw new Error('useAppState must be used within AppStateProvider');
  }

  return context;
}