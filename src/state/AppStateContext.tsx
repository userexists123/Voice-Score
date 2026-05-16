// src/state/AppStateContext.tsx
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type PropsWithChildren,
} from 'react';
import type {
  AppState,
  EventCard,
  FinalizedUtterance,
  MatchConfig,
  Player,
  PlayerStats,
  ScreenName,
  SetupDraft,
  TeamStats,
} from '../types';
import { createId, extractGoogleSheetId } from '../lib/ids';
import {
  createEmptyPlayerStats,
  createEmptyTeamStats,
  createSeedBundle,
} from '../lib/mockData';
import { loadSetupFromGoogleSheet } from '../lib/googleSheets';
import { applyUtteranceToDraftCards } from '../lib/eventCardParser';

const SESSION_STORAGE_KEY = 'voice-score-current-session-v1';

interface PersistedSessionState extends AppState {
  savedAt: string;
}

interface AppStateContextValue extends AppState {
  setSetupDraft: (draft: Partial<SetupDraft>) => void;
  setRoster: (players: Player[]) => void;
  setCards: (cards: EventCard[]) => void;
  addCard: (card: EventCard) => void;
  updateCard: (eventId: string, patch: Partial<EventCard>) => void;
  confirmCard: (eventId: string) => void;
  rejectCard: (eventId: string) => void;
  undoLastCard: () => void;
  applyFinalizedUtterance: (utterance: FinalizedUtterance) => void;
  setPlayerStats: (stats: PlayerStats[]) => void;
  setTeamStats: (stats: TeamStats[]) => void;
  goToScreen: (screen: ScreenName) => void;
  startMatchFromSetup: () => void;
  finishMatch: () => void;
  resetAll: () => void;
  seedPhaseOneData: () => void;
  loadRosterFromSheet: () => Promise<boolean>;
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

function createEmptySheetLoad(): AppState['sheetLoad'] {
  return {
    status: 'idle',
    sheetId: '',
    error: null,
    rosterSource: null,
    lastLoadedAt: null,
    tabChecks: [],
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
    sheetLoad: createEmptySheetLoad(),
  };
}

function loadPersistedSession(): AppState | null {
  if (typeof window === 'undefined') return null;

  try {
    const raw = window.localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;

    const parsed = JSON.parse(raw) as Partial<PersistedSessionState>;

    if (!parsed.matchConfig || !Array.isArray(parsed.roster) || !Array.isArray(parsed.cards)) {
      return null;
    }

    return {
      activeScreen: parsed.activeScreen ?? 'setup',
      setupDraft: parsed.setupDraft ?? {
        teamRedName: '',
        teamBlueName: '',
        sheetUrl: '',
      },
      matchConfig: parsed.matchConfig,
      roster: parsed.roster,
      cards: parsed.cards,
      playerStats: parsed.playerStats ?? [],
      teamStats: parsed.teamStats ?? [],
      sheetLoad: parsed.sheetLoad ?? createEmptySheetLoad(),
    };
  } catch {
    return null;
  }
}

function clearPersistedSession() {
  if (typeof window === 'undefined') return;
  window.localStorage.removeItem(SESSION_STORAGE_KEY);
}

function persistSession(state: AppState) {
  if (typeof window === 'undefined') return;

  const shouldPersist =
    state.matchConfig.status !== 'setup' ||
    state.roster.length > 0 ||
    state.cards.length > 0 ||
    Boolean(state.setupDraft.teamRedName || state.setupDraft.teamBlueName || state.setupDraft.sheetUrl);

  if (!shouldPersist) {
    clearPersistedSession();
    return;
  }

  const payload: PersistedSessionState = {
    ...state,
    savedAt: new Date().toISOString(),
  };

  window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(payload));
}

function markEdited(patch: Partial<EventCard>) {
  return Object.keys(patch).some((key) => key !== 'updatedAt');
}

export function AppStateProvider({ children }: PropsWithChildren) {
  const initialState = useMemo(() => loadPersistedSession() ?? createInitialState(), []);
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
  const [sheetLoad, setSheetLoad] = useState(initialState.sheetLoad);

  useEffect(() => {
    persistSession({
      activeScreen,
      setupDraft,
      matchConfig,
      roster,
      cards,
      playerStats,
      teamStats,
      sheetLoad,
    });
  }, [activeScreen, cards, matchConfig, playerStats, roster, setupDraft, sheetLoad, teamStats]);

  const setSetupDraft = (draft: Partial<SetupDraft>) => {
    setSetupDraftState((prev) => {
      const next = { ...prev, ...draft };

      if (
        draft.sheetUrl !== undefined &&
        draft.sheetUrl.trim() !== prev.sheetUrl.trim()
      ) {
        setRoster([]);
        setCards([]);
        setPlayerStats([]);
        setTeamStats([]);
        setSheetLoad(createEmptySheetLoad());
      }

      return next;
    });
  };

  const goToScreen = (screen: ScreenName) => {
    setActiveScreen(screen);
  };

  const addCard = (card: EventCard) => {
    setCards((prev) => [card, ...prev]);
  };

  const updateCard = (eventId: string, patch: Partial<EventCard>) => {
    setCards((prev) =>
      prev.map((card) =>
        card.eventId === eventId
          ? {
              ...card,
              ...patch,
              edited: card.edited || markEdited(patch),
              updatedAt: new Date().toISOString(),
            }
          : card,
      ),
    );
  };

  const confirmCard = (eventId: string) => {
    updateCard(eventId, { status: 'confirmed' });
  };

  const rejectCard = (eventId: string) => {
    updateCard(eventId, { status: 'rejected' });
  };

  const undoLastCard = () => {
    setCards((prev) => prev.slice(1));
  };

  const applyFinalizedUtterance = useCallback(
    (utterance: FinalizedUtterance) => {
      setCards((prev) =>
        applyUtteranceToDraftCards({
          cards: prev,
          roster,
          matchStartedAt: matchConfig.startedAt,
          utterance,
        }),
      );
    },
    [matchConfig.startedAt, roster],
  );

  const seedPhaseOneData = () => {
    const seeded = createSeedBundle({
      redTeamName: setupDraft.teamRedName.trim() || 'Red Team',
      blueTeamName: setupDraft.teamBlueName.trim() || 'Blue Team',
    });

    setRoster(seeded.roster);
    setCards(seeded.cards);
    setPlayerStats(seeded.playerStats);
    setTeamStats(seeded.teamStats);
    setSheetLoad({
      status: 'ready',
      sheetId: '',
      error: null,
      rosterSource: 'mock',
      lastLoadedAt: new Date().toISOString(),
      tabChecks: [],
    });
  };

  const loadRosterFromSheet = async () => {
    setSheetLoad((prev) => ({
      ...prev,
      status: 'loading',
      error: null,
      sheetId: extractGoogleSheetId(setupDraft.sheetUrl),
    }));

    try {
      const loaded = await loadSetupFromGoogleSheet(setupDraft.sheetUrl.trim());
      setRoster(loaded.roster);
      setCards([]);
      setPlayerStats(createEmptyPlayerStats(loaded.roster));
      setTeamStats(createEmptyTeamStats());
      setSheetLoad({
        status: 'ready',
        sheetId: loaded.sheetId,
        error: null,
        rosterSource: 'sheet',
        lastLoadedAt: new Date().toISOString(),
        tabChecks: loaded.tabChecks,
      });
      return true;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not load roster from the sheet.';
      setRoster([]);
      setCards([]);
      setPlayerStats([]);
      setTeamStats([]);
      setSheetLoad({
        status: 'error',
        sheetId: extractGoogleSheetId(setupDraft.sheetUrl),
        error: message,
        rosterSource: null,
        lastLoadedAt: null,
        tabChecks: [],
      });
      return false;
    }
  };

  const startMatchFromSetup = () => {
    if (!roster.length) {
      return;
    }

    const now = new Date().toISOString();

    setMatchConfig({
      matchId: createId('match'),
      sheetUrl: setupDraft.sheetUrl.trim(),
      sheetId: sheetLoad.sheetId || extractGoogleSheetId(setupDraft.sheetUrl),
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
    clearPersistedSession();
    setActiveScreen(next.activeScreen);
    setSetupDraftState(next.setupDraft);
    setMatchConfig(next.matchConfig);
    setRoster(next.roster);
    setCards(next.cards);
    setPlayerStats(next.playerStats);
    setTeamStats(next.teamStats);
    setSheetLoad(next.sheetLoad);
  };

  const value: AppStateContextValue = {
    activeScreen,
    setupDraft,
    matchConfig,
    roster,
    cards,
    playerStats,
    teamStats,
    sheetLoad,
    setSetupDraft,
    setRoster,
    setCards,
    addCard,
    updateCard,
    confirmCard,
    rejectCard,
    undoLastCard,
    applyFinalizedUtterance,
    setPlayerStats,
    setTeamStats,
    goToScreen,
    startMatchFromSetup,
    finishMatch,
    resetAll,
    seedPhaseOneData,
    loadRosterFromSheet,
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