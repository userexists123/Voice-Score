import { createId } from './ids';
import type { EventCard, FinalizedUtterance, Player, TeamCode } from '../types';

interface ApplyUtteranceOptions {
  cards: EventCard[];
  roster: Player[];
  matchStartedAt: string | null;
  utterance: FinalizedUtterance;
}

function nowIso() {
  return new Date().toISOString();
}

function getNextSeqNo(cards: EventCard[]) {
  return cards.reduce((max, card) => Math.max(max, card.seqNo), 0) + 1;
}

function getMatchClock(matchStartedAt: string | null) {
  if (!matchStartedAt) return null;

  const startedAtMs = new Date(matchStartedAt).getTime();
  if (Number.isNaN(startedAtMs)) return null;

  const elapsedSeconds = Math.max(0, Math.floor((Date.now() - startedAtMs) / 1000));
  const minutes = Math.floor(elapsedSeconds / 60);
  const seconds = elapsedSeconds % 60;
  return `${minutes}:${seconds.toString().padStart(2, '0')}`;
}

function findPlayerByTeamAndJersey(roster: Player[], team: TeamCode | null, jerseyNo: string | null) {
  if (!team || !jerseyNo) return null;
  return roster.find((player) => player.teamCode === team && player.jerseyNo === jerseyNo) ?? null;
}

function isOpenCard(card: EventCard) {
  return card.status !== 'rejected';
}

function sameTeamOrUnknown(cardTeam: TeamCode | null, nextTeam: TeamCode | null) {
  return !nextTeam || !cardTeam || cardTeam === nextTeam;
}

function mergeTranscript(current: string, next: string) {
  const cleanNext = next.trim();
  if (!cleanNext) return current;
  if (!current.trim()) return cleanNext;
  if (current.toLowerCase().includes(cleanNext.toLowerCase())) return current;
  return `${current} / ${cleanNext}`;
}

function findLatestCompatiblePass(cards: EventCard[], team: TeamCode | null) {
  return cards.findIndex(
    (card) =>
      isOpenCard(card) &&
      card.eventType === 'pass' &&
      card.outcome === 'none' &&
      sameTeamOrUnknown(card.team, team),
  );
}

function findLatestCompatibleShot(cards: EventCard[], team: TeamCode | null) {
  return cards.findIndex(
    (card) =>
      isOpenCard(card) &&
      card.eventType === 'shot' &&
      card.outcome !== 'on_target' &&
      sameTeamOrUnknown(card.team, team),
  );
}

function findLatestShotForFollowUp(cards: EventCard[], followUpTeam: TeamCode | null) {
  return cards.find(
    (card) =>
      isOpenCard(card) &&
      card.eventType === 'shot' &&
      (!followUpTeam || !card.team || card.team !== followUpTeam),
  );
}

function findLatestGoalForAssist(cards: EventCard[], team: TeamCode | null) {
  return cards.find(
    (card) => isOpenCard(card) && card.eventType === 'goal' && sameTeamOrUnknown(card.team, team),
  );
}

function findLatestShotForGoal(cards: EventCard[], team: TeamCode | null, playerId: string | null) {
  return cards.find(
    (card) =>
      isOpenCard(card) &&
      card.eventType === 'shot' &&
      sameTeamOrUnknown(card.team, team) &&
      (!playerId || !card.player1Id || card.player1Id === playerId),
  );
}

function updateExistingUtteranceCard(cards: EventCard[], utterance: FinalizedUtterance) {
  const index = cards.findIndex((card) => card.sourceUtteranceId === utterance.utteranceId);
  if (index === -1) return null;

  return index;
}

export function applyUtteranceToDraftCards({
  cards,
  roster,
  matchStartedAt,
  utterance,
}: ApplyUtteranceOptions): EventCard[] {
  const resolution = utterance.resolution;
  const transcript = utterance.finalTranscript || utterance.liveTranscript;
  const existingIndex = updateExistingUtteranceCard(cards, utterance);
  const updatedAt = nowIso();

  if (!resolution) {
    return cards;
  }

  if (existingIndex !== null) {
    return cards.map((card, index) =>
      index === existingIndex
        ? {
            ...card,
            rawTranscript: transcript,
            eventType: resolution.eventType ?? 'unknown',
            team: resolution.team,
            player1Id: resolution.player1Id,
            player2Id: resolution.player2Id,
            outcome: resolution.outcome,
            confidence: resolution.confidence,
            updatedAt,
          }
        : card,
    );
  }

  if (resolution.eventType === 'pass_received') {
    const passIndex = findLatestCompatiblePass(cards, resolution.team);

    if (passIndex !== -1) {
      return cards.map((card, index) =>
        index === passIndex
          ? {
              ...card,
              player2Id: resolution.player1Id ?? card.player2Id,
              player2JerseyNo: resolution.jerseyNo ?? card.player2JerseyNo,
              outcome: 'successful',
              rawTranscript: mergeTranscript(card.rawTranscript, transcript),
              confidence: Math.max(card.confidence ?? 0, resolution.confidence),
              updatedAt,
            }
          : card,
      );
    }
  }

  if (resolution.eventType === 'shot' && resolution.outcome === 'on_target' && !resolution.player1Id) {
    const shotIndex = findLatestCompatibleShot(cards, resolution.team);

    if (shotIndex !== -1) {
      return cards.map((card, index) =>
        index === shotIndex
          ? {
              ...card,
              outcome: 'on_target',
              rawTranscript: mergeTranscript(card.rawTranscript, transcript),
              confidence: Math.max(card.confidence ?? 0, resolution.confidence),
              updatedAt,
            }
          : card,
      );
    }
  }

  let team = resolution.team;
  let player1Id = resolution.player1Id;
  let player2Id = resolution.player2Id;
  let eventGroupId = createId('group');

  if (resolution.eventType === 'assist') {
    const latestGoal = findLatestGoalForAssist(cards, team);
    if (latestGoal) {
      team = team ?? latestGoal.team;
      eventGroupId = latestGoal.eventGroupId;
      player1Id = player1Id ?? findPlayerByTeamAndJersey(roster, team, resolution.jerseyNo)?.id ?? null;
    }
  }

  if (resolution.eventType === 'goal') {
    const latestShot = findLatestShotForGoal(cards, team, player1Id);
    if (latestShot) {
      eventGroupId = latestShot.eventGroupId;
    }
  }

  if (resolution.eventType === 'save') {
    const latestShot = findLatestShotForFollowUp(cards, team);
    if (latestShot) {
      eventGroupId = latestShot.eventGroupId;
    }
  }

  const card: EventCard = {
    eventId: createId('event'),
    eventGroupId,
    seqNo: getNextSeqNo(cards),
    clock: getMatchClock(matchStartedAt),
    rawTranscript: transcript,
    eventType: resolution.eventType ?? 'unknown',
    team,
    player1Id,
    player2Id,
    jerseyNo: resolution.jerseyNo,
    player2JerseyNo: resolution.player2JerseyNo,
    outcome: resolution.outcome,
    status: 'draft',
    confidence: resolution.confidence,
    edited: false,
    updatedAt,
    sheetRowIndex: null,
    sourceUtteranceId: utterance.utteranceId,
  };

  return [card, ...cards];
}