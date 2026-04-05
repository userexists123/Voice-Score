import { motion } from 'framer-motion';
import { EventCardList } from '../components/EventCardList';
import { ScreenContainer } from '../components/ScreenContainer';
import { useAppState } from '../state/AppStateContext';

export function ReportScreen() {
  const { matchConfig, roster, cards, resetAll, goToScreen, playerStats, teamStats } =
    useAppState();

  return (
    <ScreenContainer
      title="Match Report"
      subtitle="Phase 1 finish/report shell."
      actions={
        <button
          type="button"
          className="vs-button-secondary text-sm"
          onClick={() => goToScreen('live')}
        >
          Live
        </button>
      }
    >
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        className="space-y-4"
      >
        <section className="vs-card p-4">
          <h2 className="text-sm font-semibold text-white">Session overview</h2>
          <div className="mt-3 space-y-2 text-sm text-slate-300">
            <p>
              <span className="font-medium text-slate-100">Match ID:</span>{' '}
              {matchConfig.matchId}
            </p>
            <p>
              <span className="font-medium text-slate-100">Status:</span>{' '}
              {matchConfig.status}
            </p>
            <p>
              <span className="font-medium text-slate-100">Started:</span>{' '}
              {matchConfig.startedAt ?? '—'}
            </p>
            <p>
              <span className="font-medium text-slate-100">Finished:</span>{' '}
              {matchConfig.finishedAt ?? '—'}
            </p>
          </div>
        </section>

        <section className="vs-card p-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl border border-white/10 p-3">
              <p className="text-xs uppercase tracking-wide text-slate-400">Roster</p>
              <p className="mt-1 text-2xl font-semibold text-white">{roster.length}</p>
            </div>

            <div className="rounded-xl border border-white/10 p-3">
              <p className="text-xs uppercase tracking-wide text-slate-400">Cards</p>
              <p className="mt-1 text-2xl font-semibold text-white">{cards.length}</p>
            </div>

            <div className="rounded-xl border border-white/10 p-3">
              <p className="text-xs uppercase tracking-wide text-slate-400">
                Player stats
              </p>
              <p className="mt-1 text-2xl font-semibold text-white">
                {playerStats.length}
              </p>
            </div>

            <div className="rounded-xl border border-white/10 p-3">
              <p className="text-xs uppercase tracking-wide text-slate-400">
                Team stats
              </p>
              <p className="mt-1 text-2xl font-semibold text-white">
                {teamStats.length}
              </p>
            </div>
          </div>
        </section>

        <section className="vs-card p-4">
          <h2 className="mb-3 text-sm font-semibold text-white">Cards snapshot</h2>
          <EventCardList cards={cards.slice(0, 3)} roster={roster} />
        </section>

        <button type="button" className="vs-button-primary w-full" onClick={resetAll}>
          New Match Session
        </button>
      </motion.div>
    </ScreenContainer>
  );
}