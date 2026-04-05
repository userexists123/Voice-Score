import { createId, extractGoogleSheetId } from './ids';
import type { Player, SheetTabCheck, TeamCode } from '../types';

const REQUIRED_TABS = ['Roster', 'MatchMeta', 'Events', 'PlayerStats', 'TeamStats'] as const;
const REQUIRED_ROSTER_COLUMNS = ['team_code', 'jersey_no', 'player_name'] as const;
const OPTIONAL_ROSTER_COLUMNS = ['position', 'aliases'] as const;

function buildCsvUrl(sheetId: string, tabName: string): string {
  const params = new URLSearchParams({
    format: 'csv',
    sheet: tabName,
  });

  return `https://docs.google.com/spreadsheets/d/${sheetId}/export?${params.toString()}`;
}

function normalizeHeader(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, '_');
}

function normalizeTeamCode(value: string): TeamCode | null {
  const normalized = value.trim().toLowerCase();
  return normalized === 'red' || normalized === 'blue' ? normalized : null;
}

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    const next = line[index + 1];

    if (char === '"') {
      if (inQuotes && next === '"') {
        current += '"';
        index += 1;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }

    if (char === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
      continue;
    }

    current += char;
  }

  result.push(current.trim());
  return result;
}

function parseCsv(text: string): string[][] {
  return text
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map(parseCsvLine);
}

async function fetchTabMatrix(sheetId: string, tabName: string): Promise<string[][]> {
  const response = await fetch(buildCsvUrl(sheetId, tabName));

  if (!response.ok) {
    throw new Error(`Could not read the ${tabName} tab.`);
  }

  const text = await response.text();
  const matrix = parseCsv(text);

  if (!matrix.length) {
    return [];
  }

  return matrix;
}

function buildHeaderMap(headerRow: string[]): Record<string, number> {
  return headerRow.reduce<Record<string, number>>((acc, value, index) => {
    const normalized = normalizeHeader(value);
    if (normalized) {
      acc[normalized] = index;
    }
    return acc;
  }, {});
}

function getCell(row: string[], headerMap: Record<string, number>, key: string): string {
  const index = headerMap[key];
  if (index === undefined) return '';
  return row[index]?.trim() ?? '';
}

function compareJersey(left: Player, right: Player): number {
  const leftNum = Number(left.jerseyNo);
  const rightNum = Number(right.jerseyNo);

  if (Number.isNaN(leftNum) || Number.isNaN(rightNum)) {
    return left.jerseyNo.localeCompare(right.jerseyNo);
  }

  return leftNum - rightNum;
}

function mapRosterRows(rows: string[][]): Player[] {
  if (!rows.length) {
    throw new Error('Roster tab is empty. Add a header row and player rows first.');
  }

  const headerMap = buildHeaderMap(rows[0]);
  const missingColumns = REQUIRED_ROSTER_COLUMNS.filter((column) => headerMap[column] === undefined);

  if (missingColumns.length) {
    throw new Error(`Roster is missing required columns: ${missingColumns.join(', ')}.`);
  }

  const players = rows.slice(1).flatMap((row) => {
    const teamCode = normalizeTeamCode(getCell(row, headerMap, 'team_code'));
    const jerseyNo = getCell(row, headerMap, 'jersey_no');
    const playerName = getCell(row, headerMap, 'player_name');
    const position = getCell(row, headerMap, 'position');
    const aliasesRaw = getCell(row, headerMap, 'aliases');

    if (!teamCode || !jerseyNo || !playerName) {
      return [];
    }

    return [
      {
        id: createId(`player_${teamCode}_${jerseyNo}`),
        teamCode,
        jerseyNo,
        playerName,
        position,
        aliases: aliasesRaw
          .split(',')
          .map((alias) => alias.trim())
          .filter(Boolean),
      },
    ];
  });

  if (!players.length) {
    throw new Error('Roster tab has no valid player rows for red or blue teams.');
  }

  return players.sort((left, right) => {
    if (left.teamCode !== right.teamCode) {
      return left.teamCode.localeCompare(right.teamCode);
    }

    return compareJersey(left, right);
  });
}

async function checkTab(sheetId: string, tabName: string): Promise<SheetTabCheck> {
  try {
    const rows = await fetchTabMatrix(sheetId, tabName);

    if (tabName === 'Roster') {
      if (!rows.length) {
        return {
          name: tabName,
          status: 'missing',
          note: 'Tab exists but is empty.',
        };
      }

      const headerMap = buildHeaderMap(rows[0]);
      const missingColumns = REQUIRED_ROSTER_COLUMNS.filter((column) => headerMap[column] === undefined);

      if (missingColumns.length) {
        return {
          name: tabName,
          status: 'missing',
          note: `Missing required columns: ${missingColumns.join(', ')}.`,
        };
      }

      return {
        name: tabName,
        status: 'ready',
        note: 'Roster tab is readable and has the required columns.',
      };
    }

    return {
      name: tabName,
      status: 'ready',
      note: rows.length ? 'Tab already exists.' : 'Tab exists and is currently empty.',
    };
  } catch {
    return {
      name: tabName,
      status: 'missing',
      note:
        tabName === 'Roster'
          ? 'Missing, private, or unreadable.'
          : 'Missing now. Can be initialized during later sheet-write phases.',
    };
  }
}

export async function loadSetupFromGoogleSheet(sheetUrl: string): Promise<{
  sheetId: string;
  roster: Player[];
  tabChecks: SheetTabCheck[];
}> {
  const sheetId = extractGoogleSheetId(sheetUrl);

  if (!sheetId) {
    throw new Error('Paste a valid Google Sheets link first.');
  }

  const tabChecks = await Promise.all(REQUIRED_TABS.map((tabName) => checkTab(sheetId, tabName)));
  const rosterTab = tabChecks.find((tab) => tab.name === 'Roster');

  if (!rosterTab || rosterTab.status !== 'ready') {
    throw new Error('Roster tab is missing, private, empty, or has invalid headers.');
  }

  const rosterRows = await fetchTabMatrix(sheetId, 'Roster');
  const roster = mapRosterRows(rosterRows);

  return {
    sheetId,
    roster,
    tabChecks,
  };
}

export function getRosterColumnHints(): string[] {
  return [...REQUIRED_ROSTER_COLUMNS, ...OPTIONAL_ROSTER_COLUMNS];
}