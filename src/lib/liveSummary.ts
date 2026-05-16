import type { EventCard, TeamCode, TeamStats } from '../types';
import { createEmptyTeamStats } from './mockData';

function getTeam(stats: TeamStats[], teamCode: TeamCode) {
  return stats.find((item) => item.teamCode === teamCode);
}

function shouldCountCard(card: EventCard) {
  return card.status !== 'rejected' && card.team !== null;
}

function addOne(value: number | undefined) {
  return (value ?? 0) + 1;
}

export function buildLiveTeamStats(cards: EventCard[]): TeamStats[] {
  const stats = createEmptyTeamStats();

  for (const card of cards) {
    if (!shouldCountCard(card) || !card.team) continue;

    const team = getTeam(stats, card.team);
    if (!team) continue;

    if (card.eventType === 'goal') {
      team.goals = addOne(team.goals);
      continue;
    }

    if (card.eventType === 'shot') {
      team.shots = addOne(team.shots);
      if (card.outcome === 'on_target') {
        team.shotsOnTarget = addOne(team.shotsOnTarget);
      }
      continue;
    }

    if (card.eventType === 'save') {
      team.saves = addOne(team.saves);
      continue;
    }

    if (card.eventType === 'pass') {
      team.passesAttempted = addOne(team.passesAttempted);
      if (card.outcome === 'successful' || card.player2Id) {
        team.passesCompleted = addOne(team.passesCompleted);
      } else if (card.outcome === 'failed') {
        team.failedPasses = addOne(team.failedPasses);
      }
      continue;
    }

    if (card.eventType === 'dribble' && card.outcome === 'successful') {
      team.dribblesSuccessful = addOne(team.dribblesSuccessful);
      continue;
    }

    if (card.eventType === 'recovery') {
      team.recoveries = addOne(team.recoveries);
      continue;
    }

    if (card.eventType === 'yellow_card') {
      team.yellowCards = addOne(team.yellowCards);
      continue;
    }

    if (card.eventType === 'red_card') {
      team.redCards = addOne(team.redCards);
    }
  }

  return stats;
}