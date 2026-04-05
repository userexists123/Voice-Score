// src/screens/SetupScreen.tsx
import { motion } from 'framer-motion';
import { ScreenContainer } from '../components/ScreenContainer';
import { RosterPreview } from '../components/RosterPreview';
import { useAppState } from '../state/AppStateContext';
import { getRosterColumnHints } from '../lib/googleSheets';

function statusTone(status: 'ready' | 'missing') {
  return status === 'ready'
    ? 'border-emerald-400/30 text-emerald-200'
    : 'border-amber-400/30 text-amber-200';
}

export function SetupScreen() {
  const {
    setupDraft,
    setSetupDraft,
    startMatchFromSetup,
    roster,
    seedPhaseOneData,
    loadRosterFromSheet,
    sheetLoad,
  } = useAppState();

  const canStart =
    Boolean(setupDraft.teamRedName.trim()) &&
    Boolean(setupDraft.teamBlueName.trim()) &&
    Boolean(setupDraft.sheetUrl.trim()) &&
    roster.length > 0 &&
    sheetLoad.status === 'ready';

  const handleLoadRoster = async () => {
    await loadRosterFromSheet();
  };

  return (
    <ScreenContainer
      title="Match Day Setup"
      subtitle="Phase 2 setup flow: validate the sheet link, load the Roster tab, and check the required tabs before live mode."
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
              <p className="mt-2 text-xs text-slate-400">
                Expected Roster columns: {getRosterColumnHints().join(', ')}
              </p>
            </div>
          </div>
        </section>

        <section className="vs-card p-4">
          <div className="flex flex-col gap-3">
            <button
              type="button"
              className="vs-button-primary w-full disabled:cursor-wait disabled:opacity-60"
              onClick={handleLoadRoster}
              disabled={!setupDraft.sheetUrl.trim() || sheetLoad.status === 'loading'}
            >
              {sheetLoad.status === 'loading' ? 'Loading Roster...' : 'Load Roster from Sheet'}
            </button>

            <button
              type="button"
              className="vs-button-secondary w-full"
              onClick={seedPhaseOneData}
            >
              Load Mock Roster
            </button>
          </div>

          <div className="mt-4 space-y-2 text-sm text-slate-300">
            <p>
              <span className="font-medium text-slate-100">Parsed sheet ID:</span>{' '}
              {sheetLoad.sheetId || '—'}
            </p>
            <p>
              <span className="font-medium text-slate-100">Roster source:</span>{' '}
              {sheetLoad.rosterSource ?? '—'}
            </p>
            <p>
              <span className="font-medium text-slate-100">Load status:</span>{' '}
              {sheetLoad.status}
            </p>
            {sheetLoad.lastLoadedAt ? (
              <p>
                <span className="font-medium text-slate-100">Last loaded:</span>{' '}
                {sheetLoad.lastLoadedAt}
              </p>
            ) : null}
          </div>

          {sheetLoad.error ? (
            <div className="mt-4 rounded-xl border border-rose-400/30 bg-rose-500/10 p-3 text-sm text-rose-100">
              {sheetLoad.error}
            </div>
          ) : null}
        </section>

        {sheetLoad.tabChecks.length ? (
          <section className="vs-card p-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-white">Sheet validation</h2>
              <span className="text-xs text-slate-400">Required tabs</span>
            </div>

            <div className="space-y-3">
              {sheetLoad.tabChecks.map((check) => (
                <div
                  key={check.name}
                  className="rounded-xl border border-white/10 bg-black/10 p-3"
                >
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-sm font-medium text-slate-100">{check.name}</p>
                    <span className={`vs-badge ${statusTone(check.status)}`}>
                      {check.status}
                    </span>
                  </div>
                  <p className="mt-2 text-xs text-slate-400">{check.note}</p>
                </div>
              ))}
            </div>
          </section>
        ) : null}

        {roster.length ? (
          <RosterPreview
            roster={roster}
            redTeamName={setupDraft.teamRedName}
            blueTeamName={setupDraft.teamBlueName}
            sourceLabel={sheetLoad.rosterSource === 'mock' ? 'Mock data' : 'Google Sheet'}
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