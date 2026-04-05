import { motion } from 'framer-motion';
import { ScreenContainer } from '../components/ScreenContainer';
import { RosterPreview } from '../components/RosterPreview';
import { useAppState } from '../state/AppStateContext';

export function SetupScreen() {
  const { setupDraft, setSetupDraft, startMatchFromSetup, roster, seedPhaseOneData } =
    useAppState();

  const canStart =
    setupDraft.teamRedName.trim() &&
    setupDraft.teamBlueName.trim() &&
    setupDraft.sheetUrl.trim();

  return (
    <ScreenContainer
      title="Match Day Setup"
      subtitle="Phase 1 scaffold for team names, sheet link, and match boot."
    >
      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        className="space-y-4"
      >
        <section className="vs-card p-4">
          <div className="space-y-4">
            <div>
              <label className="mb-2 block text-sm font-medium text-slate-200">
                Red team name
              </label>
              <input
                className="vs-input"
                value={setupDraft.teamRedName}
                onChange={(event) =>
                  setSetupDraft({ teamRedName: event.target.value })
                }
                placeholder="Enter red team name"
              />
            </div>

            <div>
              <label className="mb-2 block text-sm font-medium text-slate-200">
                Blue team name
              </label>
              <input
                className="vs-input"
                value={setupDraft.teamBlueName}
                onChange={(event) =>
                  setSetupDraft({ teamBlueName: event.target.value })
                }
                placeholder="Enter blue team name"
              />
            </div>

            <div>
              <label className="mb-2 block text-sm font-medium text-slate-200">
                Google Sheet URL
              </label>
              <input
                className="vs-input"
                value={setupDraft.sheetUrl}
                onChange={(event) =>
                  setSetupDraft({ sheetUrl: event.target.value })
                }
                placeholder="Paste spreadsheet link"
              />
            </div>
          </div>
        </section>

        <section className="vs-card p-4">
          <h2 className="text-sm font-semibold text-white">Phase 1 state preview</h2>
          <div className="mt-3 space-y-2 text-sm text-slate-300">
            <p>
              <span className="font-medium text-slate-100">Red:</span>{' '}
              {setupDraft.teamRedName || '—'}
            </p>
            <p>
              <span className="font-medium text-slate-100">Blue:</span>{' '}
              {setupDraft.teamBlueName || '—'}
            </p>
            <p className="break-all">
              <span className="font-medium text-slate-100">Sheet URL:</span>{' '}
              {setupDraft.sheetUrl || '—'}
            </p>
          </div>

          <button
            type="button"
            className="vs-button-secondary mt-4 w-full"
            onClick={seedPhaseOneData}
          >
            Load Mock Roster
          </button>
        </section>

        {roster.length ? (
          <RosterPreview
            roster={roster}
            redTeamName={setupDraft.teamRedName}
            blueTeamName={setupDraft.teamBlueName}
          />
        ) : null}

        <button
          type="button"
          className="vs-button-primary w-full disabled:cursor-not-allowed disabled:opacity-50"
          disabled={!canStart}
          onClick={startMatchFromSetup}
        >
          Start Match
        </button>
      </motion.div>
    </ScreenContainer>
  );
}