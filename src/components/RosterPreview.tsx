// src/components/RosterPreview.tsx
import type { Player, TeamCode } from '../types';

interface RosterPreviewProps {
  roster: Player[];
  redTeamName: string;
  blueTeamName: string;
  sourceLabel?: string;
}

function TeamColumn({
  title,
  players,
  tone,
}: {
  title: string;
  players: Player[];
  tone: TeamCode;
}) {
  return (
    <div className="rounded-2xl border border-white/10 bg-black/10 p-3">
      <div className="mb-3 flex items-center justify-between">
        <p
          className={
            tone === 'red'
              ? 'text-sm font-semibold text-red-300'
              : 'text-sm font-semibold text-sky-300'
          }
        >
          {title}
        </p>
        <span className="text-xs text-slate-400">{players.length} players</span>
      </div>

      <div className="space-y-2">
        {players.map((player) => (
          <div
            key={player.id}
            className="flex items-center justify-between rounded-xl border border-white/10 px-3 py-2"
          >
            <div>
              <p className="text-sm font-medium text-slate-100">{player.playerName}</p>
              <p className="text-xs text-slate-400">
                {player.position || '—'}
                {player.aliases.length ? ` · ${player.aliases.join(', ')}` : ''}
              </p>
            </div>
            <span className="vs-badge">#{player.jerseyNo}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function RosterPreview({
  roster,
  redTeamName,
  blueTeamName,
  sourceLabel,
}: RosterPreviewProps) {
  const redPlayers = roster.filter((player) => player.teamCode === 'red');
  const bluePlayers = roster.filter((player) => player.teamCode === 'blue');

  return (
    <section className="vs-card p-4">
      <div className="mb-4 flex items-center justify-between">
        <h2 className="text-sm font-semibold text-white">Roster preview</h2>
        <span className="text-xs text-slate-400">{sourceLabel ?? 'Loaded roster'}</span>
      </div>

      <div className="grid gap-3">
        <TeamColumn
          title={redTeamName || 'Red Team'}
          players={redPlayers}
          tone="red"
        />
        <TeamColumn
          title={blueTeamName || 'Blue Team'}
          players={bluePlayers}
          tone="blue"
        />
      </div>
    </section>
  );
}