// src/lib/mockData.ts
import { createId } from './ids';
import type {
  EventCard,
  Player,
  PlayerStats,
  SeedOptions,
  TeamStats,
} from '../types';

function nowIso(): string {
  return new Date().toISOString();
}

export function createEmptyPlayerStats(roster: Player[]): PlayerStats[] {
  return roster.map((player) => ({
    playerId: player.id,
    teamCode: player.teamCode,
    jerseyNo: player.jerseyNo,
    playerName: player.playerName,
    position: player.position,
    passesAttempted: 0,
    passesCompleted: 0,
    failedPasses: 0,
    shots: 0,
    shotsOnTarget: 0,
    goals: 0,
    assists: 0,
    saves: 0,
    dribblesSuccessful: 0,
    recoveries: 0,
    yellowCards: 0,
    redCards: 0,
  }));
}

export function createEmptyTeamStats(): TeamStats[] {
  return [
    {
      teamCode: 'red',
      goals: 0,
      shots: 0,
      shotsOnTarget: 0,
      saves: 0,
      passesAttempted: 0,
      passesCompleted: 0,
      failedPasses: 0,
      dribblesSuccessful: 0,
      recoveries: 0,
      yellowCards: 0,
      redCards: 0,
    },
    {
      teamCode: 'blue',
      goals: 0,
      shots: 0,
      shotsOnTarget: 0,
      saves: 0,
      passesAttempted: 0,
      passesCompleted: 0,
      failedPasses: 0,
      dribblesSuccessful: 0,
      recoveries: 0,
      yellowCards: 0,
      redCards: 0,
    },
  ];
}

export function createMockRoster(): Player[] {
  return [
    {
      id: createId('player'),
      teamCode: 'red',
      jerseyNo: '1',
      playerName: 'Red Keeper',
      position: 'GK',
      aliases: ['keeper'],
    },
    {
      id: createId('player'),
      teamCode: 'red',
      jerseyNo: '4',
      playerName: 'Red Four',
      position: 'DF',
      aliases: [],
    },
    {
      id: createId('player'),
      teamCode: 'red',
      jerseyNo: '7',
      playerName: 'Red Seven',
      position: 'MF',
      aliases: [],
    },
    {
      id: createId('player'),
      teamCode: 'red',
      jerseyNo: '9',
      playerName: 'Red Nine',
      position: 'FW',
      aliases: [],
    },
    {
      id: createId('player'),
      teamCode: 'red',
      jerseyNo: '11',
      playerName: 'Red Eleven',
      position: 'MF',
      aliases: [],
    },
    {
      id: createId('player'),
      teamCode: 'blue',
      jerseyNo: '1',
      playerName: 'Blue Keeper',
      position: 'GK',
      aliases: ['keeper'],
    },
    {
      id: createId('player'),
      teamCode: 'blue',
      jerseyNo: '5',
      playerName: 'Blue Five',
      position: 'DF',
      aliases: [],
    },
    {
      id: createId('player'),
      teamCode: 'blue',
      jerseyNo: '6',
      playerName: 'Blue Six',
      position: 'MF',
      aliases: [],
    },
    {
      id: createId('player'),
      teamCode: 'blue',
      jerseyNo: '8',
      playerName: 'Blue Eight',
      position: 'MF',
      aliases: [],
    },
    {
      id: createId('player'),
      teamCode: 'blue',
      jerseyNo: '10',
      playerName: 'Blue Ten',
      position: 'FW',
      aliases: [],
    },
  ];
}

export function createMockCards(roster: Player[]): EventCard[] {
  const red11 = roster.find((player) => player.teamCode === 'red' && player.jerseyNo === '11');
  const red9 = roster.find((player) => player.teamCode === 'red' && player.jerseyNo === '9');
  const red7 = roster.find((player) => player.teamCode === 'red' && player.jerseyNo === '7');
  const blue1 = roster.find((player) => player.teamCode === 'blue' && player.jerseyNo === '1');
  const blue6 = roster.find((player) => player.teamCode === 'blue' && player.jerseyNo === '6');

  const groupPass = createId('group');
  const groupShot = createId('group');
  const groupGoal = createId('group');

  return [
    {
      eventId: createId('event'),
      eventGroupId: groupGoal,
      seqNo: 5,
      clock: '12:10',
      rawTranscript: 'assist red 7',
      eventType: 'assist',
      team: 'red',
      player1Id: red7?.id ?? null,
      player2Id: null,
      outcome: 'none',
      status: 'confirmed',
      confidence: 0.95,
      edited: false,
      updatedAt: nowIso(),
      sheetRowIndex: null,
    },
    {
      eventId: createId('event'),
      eventGroupId: groupGoal,
      seqNo: 4,
      clock: '12:08',
      rawTranscript: 'goal red 9',
      eventType: 'goal',
      team: 'red',
      player1Id: red9?.id ?? null,
      player2Id: null,
      outcome: 'none',
      status: 'confirmed',
      confidence: 0.97,
      edited: false,
      updatedAt: nowIso(),
      sheetRowIndex: null,
    },
    {
      eventId: createId('event'),
      eventGroupId: groupShot,
      seqNo: 3,
      clock: '12:04',
      rawTranscript: 'save blue keeper',
      eventType: 'save',
      team: 'blue',
      player1Id: blue1?.id ?? null,
      player2Id: null,
      outcome: 'none',
      status: 'draft',
      confidence: 0.86,
      edited: false,
      updatedAt: nowIso(),
      sheetRowIndex: null,
    },
    {
      eventId: createId('event'),
      eventGroupId: groupShot,
      seqNo: 2,
      clock: '12:03',
      rawTranscript: 'shot red 9 on target',
      eventType: 'shot',
      team: 'red',
      player1Id: red9?.id ?? null,
      player2Id: null,
      outcome: 'on_target',
      status: 'confirmed',
      confidence: 0.92,
      edited: false,
      updatedAt: nowIso(),
      sheetRowIndex: null,
    },
    {
      eventId: createId('event'),
      eventGroupId: groupPass,
      seqNo: 1,
      clock: '11:42',
      rawTranscript: 'pass failed blue 6',
      eventType: 'pass',
      team: 'blue',
      player1Id: blue6?.id ?? null,
      player2Id: null,
      outcome: 'failed',
      status: 'confirmed',
      confidence: 0.9,
      edited: false,
      updatedAt: nowIso(),
      sheetRowIndex: null,
    },
    {
      eventId: createId('event'),
      eventGroupId: groupPass,
      seqNo: 0,
      clock: '11:20',
      rawTranscript: 'pass received red 9',
      eventType: 'pass_received',
      team: 'red',
      player1Id: red9?.id ?? null,
      player2Id: red11?.id ?? null,
      outcome: 'none',
      status: 'draft',
      confidence: 0.74,
      edited: false,
      updatedAt: nowIso(),
      sheetRowIndex: null,
    },
  ];
}

export function createMockPlayerStats(roster: Player[]): PlayerStats[] {
  return roster.map((player) => {
    if (player.teamCode === 'red' && player.jerseyNo === '9') {
      return {
        playerId: player.id,
        teamCode: player.teamCode,
        jerseyNo: player.jerseyNo,
        playerName: player.playerName,
        position: player.position,
        passesAttempted: 0,
        passesCompleted: 0,
        failedPasses: 0,
        shots: 1,
        shotsOnTarget: 1,
        goals: 1,
        assists: 0,
        saves: 0,
        dribblesSuccessful: 0,
        recoveries: 0,
        yellowCards: 0,
        redCards: 0,
      };
    }

    if (player.teamCode === 'red' && player.jerseyNo === '7') {
      return {
        playerId: player.id,
        teamCode: player.teamCode,
        jerseyNo: player.jerseyNo,
        playerName: player.playerName,
        position: player.position,
        passesAttempted: 1,
        passesCompleted: 1,
        failedPasses: 0,
        shots: 0,
        shotsOnTarget: 0,
        goals: 0,
        assists: 1,
        saves: 0,
        dribblesSuccessful: 0,
        recoveries: 0,
        yellowCards: 0,
        redCards: 0,
      };
    }

    if (player.teamCode === 'blue' && player.jerseyNo === '1') {
      return {
        playerId: player.id,
        teamCode: player.teamCode,
        jerseyNo: player.jerseyNo,
        playerName: player.playerName,
        position: player.position,
        passesAttempted: 0,
        passesCompleted: 0,
        failedPasses: 0,
        shots: 0,
        shotsOnTarget: 0,
        goals: 0,
        assists: 0,
        saves: 1,
        dribblesSuccessful: 0,
        recoveries: 0,
        yellowCards: 0,
        redCards: 0,
      };
    }

    if (player.teamCode === 'blue' && player.jerseyNo === '6') {
      return {
        playerId: player.id,
        teamCode: player.teamCode,
        jerseyNo: player.jerseyNo,
        playerName: player.playerName,
        position: player.position,
        passesAttempted: 1,
        passesCompleted: 0,
        failedPasses: 1,
        shots: 0,
        shotsOnTarget: 0,
        goals: 0,
        assists: 0,
        saves: 0,
        dribblesSuccessful: 0,
        recoveries: 0,
        yellowCards: 0,
        redCards: 0,
      };
    }

    return {
      playerId: player.id,
      teamCode: player.teamCode,
      jerseyNo: player.jerseyNo,
      playerName: player.playerName,
      position: player.position,
      passesAttempted: 0,
      passesCompleted: 0,
      failedPasses: 0,
      shots: 0,
      shotsOnTarget: 0,
      goals: 0,
      assists: 0,
      saves: 0,
      dribblesSuccessful: 0,
      recoveries: 0,
      yellowCards: 0,
      redCards: 0,
    };
  });
}

export function createMockTeamStats(): TeamStats[] {
  return [
    {
      teamCode: 'red',
      goals: 1,
      shots: 1,
      shotsOnTarget: 1,
      saves: 0,
      passesAttempted: 1,
      passesCompleted: 1,
      failedPasses: 0,
      dribblesSuccessful: 0,
      recoveries: 0,
      yellowCards: 0,
      redCards: 0,
    },
    {
      teamCode: 'blue',
      goals: 0,
      shots: 0,
      shotsOnTarget: 0,
      saves: 1,
      passesAttempted: 1,
      passesCompleted: 0,
      failedPasses: 1,
      dribblesSuccessful: 0,
      recoveries: 0,
      yellowCards: 0,
      redCards: 0,
    },
  ];
}

export function createSeedBundle(options: SeedOptions) {
  const roster = createMockRoster();
  const cards = createMockCards(roster);
  const playerStats = createMockPlayerStats(roster);
  const teamStats = createMockTeamStats();

  return {
    roster,
    cards,
    playerStats,
    teamStats,
    setupDraft: {
      teamRedName: options.redTeamName || 'Red Team',
      teamBlueName: options.blueTeamName || 'Blue Team',
      sheetUrl: '',
    },
  };
}