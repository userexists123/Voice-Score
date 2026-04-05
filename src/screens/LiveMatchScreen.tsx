import { motion } from 'framer-motion';
import { ScreenContainer } from '../components/ScreenContainer';
import { SummaryStrip } from '../components/SummaryStrip';
import { useAppState } from '../state/AppStateContext';

export function LiveMatchScreen() {
  const { matchConfig, cards, finishMatch, goToScreen, teamStats } = useAppState();

  return (
    <ScreenContainer
      title="Live Match"
      subtitle="Scaffolded live console shell. Voice capture and parser come in later phases."
      actions={
        <button
          type="button"
          className="vs-button-secondary text-sm"
          onClick={() => goToScreen('setup')}
        >
          Setup
        </button>
      }
    >
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        className="space-y-4"
      >
        <SummaryStrip teamStats={teamStats} />

        <section className="vs-card p-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-slate-400">Match status</p>
              <p className="mt-1 text-lg font-semibold text-white">
                {matchConfig.status.toUpperCase()}
              </p>
            </div>
            <span className="vs-badge">
              {matchConfig.teamRedName || 'Red'} vs {matchConfig.teamBlueName || 'Blue'}
            </span>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3 text-sm text-slate-300">
            <div className="rounded-xl border border-white/10 bg-black/10 p-3">
              <p className="text-slate-400">Started at</p>
              <p className="mt-1 break-words text-slate-100">
                {matchConfig.startedAt ?? '—'}
              </p>
            </div>

            <div className="rounded-xl border border-white/10 bg-black/10 p-3">
              <p className="text-slate-400">Cards in session</p>
              <p className="mt-1 text-slate-100">{cards.length}</p>
            </div>
          </div>
        </section>

        <section className="vs-card p-4">
          <h2 className="text-sm font-semibold text-white">Voice control placeholder</h2>
          <p className="mt-2 text-sm text-slate-300">
            Hold-to-talk, transcript, parser, and draft-card creation will be added in
            later phases.
          </p>

          <button
            type="button"
            className="mt-4 flex h-28 w-full items-center justify-center rounded-2xl border border-sky-400/30 bg-sky-500/10 text-lg font-semibold text-sky-200"
          >
            Press and Hold
          </button>
        </section>

        <section className="vs-card p-4">
          <h2 className="text-sm font-semibold text-white">Card stack placeholder</h2>
          <div className="mt-3 rounded-xl border border-dashed border-white/15 p-4 text-sm text-slate-400">
            No event cards yet. Phase 1 only establishes screen structure and state
            shape.
          </div>
        </section>

        <button
          type="button"
          className="vs-button-primary w-full"
          onClick={finishMatch}
        >
          Match Finished
        </button>
      </motion.div>
    </ScreenContainer>
  );
}