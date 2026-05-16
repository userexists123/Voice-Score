import type {
  CommandResolution,
  EventOutcome,
  EventType,
  Player,
  RecognitionCertainty,
  TeamCode,
} from '../types';

const NUMBER_ALIASES: Record<string, string> = {
  zero: '0',
  one: '1',
  won: '1',
  two: '2',
  too: '2',
  to: '2',
  three: '3',
  tree: '3',
  four: '4',
  for: '4',
  fore: '4',
  five: '5',
  six: '6',
  seven: '7',
  eight: '8',
  ate: '8',
  nine: '9',
  now: '9',
  ten: '10',
  eleven: '11',
};

const TOKEN_ALIASES: Record<string, string> = {
  right: 'red',
  read: 'red',
  rad: 'red',
  blew: 'blue',
  blu: 'blue',
  past: 'pass',
  passed: 'pass',
  goat: 'goal',
  goals: 'goal',
  goalie: 'keeper',
  goalkeeper: 'keeper',
  keepers: 'keeper',
  successfuly: 'successful',
  successfully: 'successful',
};

const KNOWN_COMMAND_PREFIXES = [
  'pass received',
  'pass failed',
  'red card',
  'pass',
  'shot',
  'goal',
  'assist',
  'save',
  'dribble',
  'recovery',
  'yellow',
  'on target',
] as const;

function sanitizeTranscript(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function collapsePhraseAliases(value: string, notes: string[]): string {
  let result = ` ${value} `;

  const replacements: Array<[RegExp, string, string]> = [
    [/\bgoal\s+keeper\s+save\b/g, ' save keeper ', 'phrase corrected: goal keeper save -> save keeper'],
    [/\bcall\s+keeper\s+save\b/g, ' save keeper ', 'phrase corrected: call keeper save -> save keeper'],
    [/\bgoal\s+keeper\b/g, ' keeper ', 'phrase corrected: goal keeper -> keeper'],
    [/\bcall\s+keeper\b/g, ' keeper ', 'phrase corrected: call keeper -> keeper'],
    [/\bgoalie\b/g, ' keeper ', 'phrase corrected: goalie -> keeper'],
    [/\bpass\s+to\b/g, ' pass ', 'phrase corrected: pass to -> pass'],
  ];

  for (const [pattern, replacement, note] of replacements) {
    if (pattern.test(result)) {
      result = result.replace(pattern, replacement);
      notes.push(note);
    }
  }

  return result.replace(/\s+/g, ' ').trim();
}

function normalizeWords(value: string): { normalized: string; notes: string[] } {
  const notes: string[] = [];
  const collapsed = collapsePhraseAliases(sanitizeTranscript(value), notes);

  const words = collapsed
    .split(' ')
    .filter(Boolean)
    .map((word) => {
      const numeric = NUMBER_ALIASES[word];
      if (numeric) {
        if (numeric !== word) {
          notes.push(`number corrected: ${word} -> ${numeric}`);
        }
        return numeric;
      }

      const alias = TOKEN_ALIASES[word];
      if (alias) {
        notes.push(`word corrected: ${word} -> ${alias}`);
        return alias;
      }

      return word;
    });

  return {
    normalized: words.join(' ').trim(),
    notes,
  };
}

function maybeReorder(value: string, notes: string[]): string {
  const tokens = value.split(' ').filter(Boolean);
  if (tokens.length < 3) return value;

  if ((tokens[0] === 'red' || tokens[0] === 'blue') && KNOWN_COMMAND_PREFIXES.includes(tokens[1] as never)) {
    const reordered = [tokens[1], tokens[0], ...tokens.slice(2)].join(' ');
    notes.push(`command reordered: ${value} -> ${reordered}`);
    return reordered;
  }

  return value;
}

function findPlayerByTeamAndJersey(roster: Player[], team: TeamCode | null, jerseyNo: string | null) {
  if (!team || !jerseyNo) return null;
  return roster.find((player) => player.teamCode === team && player.jerseyNo === jerseyNo) ?? null;
}

function findKeeperForTeam(roster: Player[], team: TeamCode | null) {
  if (!team) return null;

  return (
    roster.find(
      (player) =>
        player.teamCode === team &&
        (player.aliases.some((alias) => alias.toLowerCase() === 'keeper') ||
          player.position.toLowerCase() === 'gk'),
    ) ??
    roster.find((player) => player.teamCode === team && player.jerseyNo === '1') ??
    null
  );
}

function readTeam(token: string | undefined): TeamCode | null {
  if (token === 'red' || token === 'blue') return token;
  return null;
}

function readJersey(token: string | undefined): string | null {
  if (!token) return null;
  if (/^\d+$/.test(token)) return token;
  return NUMBER_ALIASES[token] ?? null;
}

function getCertainty(confidence: number): RecognitionCertainty {
  if (confidence >= 0.8) return 'high';
  if (confidence >= 0.58) return 'medium';
  return 'low';
}

function buildCanonicalTranscript(
  eventType: EventType | null,
  team: TeamCode | null,
  player1: Player | null,
  outcome: EventOutcome,
): string {
  if (!eventType) return '';

  if (eventType === 'shot' && !team && outcome === 'on_target') {
    return 'on target';
  }

  if (!team) return eventType.replace('_', ' ');

  if (eventType === 'save' && player1?.aliases.some((alias) => alias.toLowerCase() === 'keeper')) {
    return `save ${team} keeper`;
  }

  if (eventType === 'pass' && outcome === 'failed') {
    return `pass failed ${team} ${player1?.jerseyNo ?? ''}`.trim();
  }

  if (eventType === 'dribble' && outcome === 'successful') {
    return `dribble ${team} ${player1?.jerseyNo ?? ''} successful`.trim();
  }

  return `${eventType.replace('_', ' ')} ${team} ${player1?.jerseyNo ?? ''}`.trim();
}

function scoreResolution(
  eventType: EventType | null,
  team: TeamCode | null,
  player1: Player | null,
  jerseyNo: string | null,
  outcome: EventOutcome,
  notes: string[],
): number {
  let confidence = 0.18;

  if (eventType) confidence += 0.3;
  if (team) confidence += 0.2;
  if (player1) confidence += 0.26;
  else if (jerseyNo) confidence += 0.16;
  if (outcome !== 'none') confidence += 0.08;

  if (!notes.length) confidence += 0.1;
  else confidence += 0.03;

  if (
    team &&
    !player1 &&
    !jerseyNo &&
    ['pass', 'pass_received', 'shot', 'goal', 'assist', 'dribble', 'recovery', 'yellow_card', 'red_card'].includes(
      String(eventType),
    )
  ) {
    confidence -= 0.18;
  }

  return Math.max(0, Math.min(confidence, 0.98));
}

export function resolveCommandTranscript(rawTranscript: string, roster: Player[]): CommandResolution {
  const { normalized: normalizedBase, notes } = normalizeWords(rawTranscript);
  const normalizedTranscript = maybeReorder(normalizedBase, notes);
  const tokens = normalizedTranscript.split(' ').filter(Boolean);

  let eventType: EventType | null = null;
  let team: TeamCode | null = null;
  let jerseyNo: string | null = null;
  let player2JerseyNo: string | null = null;
  let outcome: EventOutcome = 'none';

  if (normalizedTranscript === 'on target') {
    eventType = 'shot';
    outcome = 'on_target';
  } else if (tokens[0] === 'pass' && tokens[1] === 'received') {
    eventType = 'pass_received';
    team = readTeam(tokens[2]);
    jerseyNo = readJersey(tokens[3]);
  } else if (tokens[0] === 'pass' && tokens[1] === 'failed') {
    eventType = 'pass';
    outcome = 'failed';
    team = readTeam(tokens[2]);
    jerseyNo = readJersey(tokens[3]);
  } else if (tokens[0] === 'pass') {
    eventType = 'pass';
    team = readTeam(tokens[1]);
    jerseyNo = readJersey(tokens[2]);
    player2JerseyNo = readJersey(tokens[3]);
  } else if (tokens[0] === 'shot') {
    eventType = 'shot';
    team = readTeam(tokens[1]);
    jerseyNo = readJersey(tokens[2]);
    if (tokens.includes('on') && tokens.includes('target')) {
      outcome = 'on_target';
    }
  } else if (tokens[0] === 'goal') {
    eventType = 'goal';
    team = readTeam(tokens[1]);
    jerseyNo = readJersey(tokens[2]);
  } else if (tokens[0] === 'assist') {
    eventType = 'assist';
    team = readTeam(tokens[1]);
    jerseyNo = team ? readJersey(tokens[2]) : readJersey(tokens[1]);
  } else if (tokens[0] === 'save') {
    eventType = 'save';
    team = readTeam(tokens[1]);
    if (tokens[2] !== 'keeper') {
      jerseyNo = readJersey(tokens[2]);
    }
  } else if (tokens[0] === 'dribble') {
    eventType = 'dribble';
    team = readTeam(tokens[1]);
    jerseyNo = readJersey(tokens[2]);
    if (tokens.includes('successful')) {
      outcome = 'successful';
    }
  } else if (tokens[0] === 'recovery') {
    eventType = 'recovery';
    team = readTeam(tokens[1]);
    jerseyNo = readJersey(tokens[2]);
  } else if (tokens[0] === 'yellow') {
    eventType = 'yellow_card';
    if (tokens[1] === 'card') {
      team = readTeam(tokens[2]);
      jerseyNo = readJersey(tokens[3]);
    } else {
      team = readTeam(tokens[1]);
      jerseyNo = readJersey(tokens[2]);
    }
  } else if (tokens[0] === 'red' && tokens[1] === 'card') {
    eventType = 'red_card';
    team = readTeam(tokens[2]);
    jerseyNo = readJersey(tokens[3]);
  }

  let player1 = findPlayerByTeamAndJersey(roster, team, jerseyNo);
  let player2 = findPlayerByTeamAndJersey(roster, team, player2JerseyNo);

  if (!player1 && eventType === 'save' && team) {
    player1 = findKeeperForTeam(roster, team);
    if (player1) {
      notes.push(`keeper resolved to ${player1.playerName}`);
    }
  }

  if (!player1 && eventType === 'save' && !team && tokens.includes('keeper')) {
    const keepers = roster.filter(
      (player) =>
        player.aliases.some((alias) => alias.toLowerCase() === 'keeper') ||
        player.position.toLowerCase() === 'gk',
    );

    if (keepers.length === 1) {
      player1 = keepers[0];
      team = keepers[0].teamCode;
      notes.push(`single keeper resolved to ${player1.playerName}`);
    }
  }

  if (eventType === 'pass' && player2JerseyNo && !player2) {
    notes.push(`no roster match found for ${team ?? 'unknown team'} ${player2JerseyNo}`);
  }

  const confidence = scoreResolution(eventType, team, player1, jerseyNo, outcome, notes);

  if (eventType && team && !player1 && jerseyNo) {
    notes.push(`no roster match found for ${team} ${jerseyNo}`);
  }

  if (!eventType) {
    notes.push('command did not match the frozen football grammar');
  }

  const canonicalTranscript = buildCanonicalTranscript(eventType, team, player1, outcome);

  return {
    rawTranscript,
    normalizedTranscript,
    canonicalTranscript,
    confidence,
    certainty: getCertainty(confidence),
    notes,
    eventType,
    team,
    player1Id: player1?.id ?? null,
    player2Id: player2?.id ?? null,
    jerseyNo,
    player2JerseyNo,
    outcome,
  };
}