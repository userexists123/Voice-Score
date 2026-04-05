// src/lib/googleSheets.ts
import { createId, extractGoogleSheetId } from './ids';
import type { Player, SheetTabCheck, TeamCode } from '../types';

const REQUIRED_TABS = ['Roster', 'MatchMeta', 'Events', 'PlayerStats', 'TeamStats'] as const;
const REQUIRED_ROSTER_COLUMNS = ['team_code', 'jersey_no', 'player_name'] as const;
const OPTIONAL_ROSTER_COLUMNS = ['position', 'aliases'] as const;

type GvizCell = {
  v?: string | number | boolean | null;
  f?: string | null;
};

type GvizResponse = {
  status: 'ok' | 'error';
  table?: {
    cols?: Array<{ label?: string; id?: string }>;
    rows?: Array<{ c?: Array<GvizCell | null> }>;
  };
  errors?: Array<{ detailed_message?: string; message?: string }>;
};

function buildGvizUrl(sheetId: string, tabName: string): string {
  const params = new URLSearchParams({
    sheet: tabName,
    tqx: 'out:json',
  });

  return `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?${params.toString()}`;
}

function parseGvizResponse(raw: string): GvizResponse {
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');

  if (start === -1 || end === -1) {
    throw new Error('Google Sheets returned an unreadable response.');
  }

  return JSON.parse(raw.slice(start, end + 1)) as GvizResponse;
}

function normalizeHeader(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, '_');
}

function normalizeTeamCode(value: string): TeamCode | null {
  const normalized = value.trim().toLowerCase();
  return normalized === 'red' || normalized === 'blue' ? normalized : null;
}

function coerceCell(cell: GvizCell | null | undefined): string {
  if (!cell) return '';
  if (typeof cell.f === 'string' && cell.f.trim()) return cell.f.trim();
  if (cell.v === null || cell.v === undefined) return '';
  return String(cell.v).trim();
}

async function fetchTabMatrix(sheetId: string, tabName: string): Promise<string[][]> {
  const response = await fetch(buildGvizUrl(sheetId, tabName));

  if (!response.ok) {
    throw new Error(`Could not reach the ${tabName} tab.`);
  }

  const raw = await response.text();
  const parsed = parseGvizResponse(raw);

  if (parsed.status !== 'ok') {
    const detail = parsed.errors?.[0]?.detailed_message ?? parsed.errors?.[0]?.message;
    throw new Error(detail || `${tabName} could not be read.`);
  }

  const rows = parsed.table?.rows ?? [];
  const matrix = rows.map((row) => (row.c ?? []).map((cell) => coerceCell(cell)));

  return matrix.filter((row) => row.some((value) => value !== ''));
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
    await fetchTabMatrix(sheetId, tabName);
    return {
      name: tabName,
      status: 'ready',
      note: tabName === 'Roster' ? 'Readable now.' : 'Tab already exists.',
    };
  } catch {
    return {
      name: tabName,
      status: 'missing',
      note:
        tabName === 'Roster'
          ? 'Missing or unreadable.'
          : 'Missing now. Can be initialized during sheet-write phases.',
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
    throw new Error('Roster tab was not found. Expected a public tab named Roster.');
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