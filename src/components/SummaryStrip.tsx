import type { TeamStats } from '../types';

interface SummaryStripProps {
  teamStats: TeamStats[];
}

export function SummaryStrip({ teamStats }: SummaryStripProps) {
  const red = teamStats.find((item) => item.teamCode === 'red');
  const blue = teamStats.find((item) => item.teamCode === 'blue');

  return (
    <div className="vs-card mb-4 grid grid-cols-2 gap-3 p-4">
      <div>
        <p className="text-xs uppercase tracking-wider text-red-300">Red</p>
        <p className="mt-1 text-2xl font-semibold text-white">{red?.goals ?? 0}</p>
        <p className="mt-1 text-xs text-slate-400">
          Shots {red?.shots ?? 0} · On target {red?.shotsOnTarget ?? 0}
        </p>
      </div>

      <div>
        <p className="text-xs uppercase tracking-wider text-sky-300">Blue</p>
        <p className="mt-1 text-2xl font-semibold text-white">{blue?.goals ?? 0}</p>
        <p className="mt-1 text-xs text-slate-400">
          Shots {blue?.shots ?? 0} · On target {blue?.shotsOnTarget ?? 0}
        </p>
      </div>
    </div>
  );
}