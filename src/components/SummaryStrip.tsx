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
          Shots {red?.shots ?? 0} · SOT {red?.shotsOnTarget ?? 0} · Cards{' '}
          {(red?.yellowCards ?? 0) + (red?.redCards ?? 0)}
        </p>
        <p className="mt-1 text-xs text-slate-500">
          Pass {red?.passesCompleted ?? 0}/{red?.passesAttempted ?? 0} · Saves {red?.saves ?? 0}
        </p>
      </div>

      <div>
        <p className="text-xs uppercase tracking-wider text-sky-300">Blue</p>
        <p className="mt-1 text-2xl font-semibold text-white">{blue?.goals ?? 0}</p>
        <p className="mt-1 text-xs text-slate-400">
          Shots {blue?.shots ?? 0} · SOT {blue?.shotsOnTarget ?? 0} · Cards{' '}
          {(blue?.yellowCards ?? 0) + (blue?.redCards ?? 0)}
        </p>
        <p className="mt-1 text-xs text-slate-500">
          Pass {blue?.passesCompleted ?? 0}/{blue?.passesAttempted ?? 0} · Saves {blue?.saves ?? 0}
        </p>
      </div>
    </div>
  );
}