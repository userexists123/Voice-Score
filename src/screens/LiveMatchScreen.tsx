import { motion } from 'framer-motion';
import { useEffect, useMemo, useState, type PointerEvent } from 'react';
import { EventCardStack } from '../components/EventCardStack';
import { ScreenContainer } from '../components/ScreenContainer';
import { SummaryStrip } from '../components/SummaryStrip';
import { useHoldToTalk } from '../hooks/useHoldToTalk';
import { buildLiveTeamStats } from '../lib/liveSummary';
import { useAppState } from '../state/AppStateContext';
import type { FinalizedUtterance, RecognitionCertainty } from '../types';

function getMicButtonTone(
  status: 'idle' | 'connecting' | 'listening' | 'processing' | 'error',
  sessionReady: boolean,
) {
  if (status === 'error') {
    return 'border-rose-400/40 bg-rose-500/15 text-rose-100';
  }

  if (status === 'listening') {
    return 'border-emerald-400/40 bg-emerald-500/15 text-emerald-100 shadow-lg shadow-emerald-950/40';
  }

  if (!sessionReady || status === 'connecting') {
    return 'border-violet-400/40 bg-violet-500/15 text-violet-100';
  }

  return 'border-sky-400/30 bg-sky-500/10 text-sky-200';
}

function getMicButtonLabel(
  status: 'idle' | 'connecting' | 'listening' | 'processing' | 'error',
  sessionReady: boolean,
) {
  if (status === 'error') return 'Tap again after fixing the error';
  if (!sessionReady || status === 'connecting') return 'Hold to warm mic';
  if (status === 'listening') return 'Recording... speak now';
  return 'Hold to talk • mic ready';
}

function certaintyTone(certainty: RecognitionCertainty) {
  if (certainty === 'high') return 'border-emerald-400/30 text-emerald-200';
  if (certainty === 'medium') return 'border-amber-400/30 text-amber-200';
  return 'border-rose-400/30 text-rose-200';
}

function getRecentEntryLabel(utterance: FinalizedUtterance) {
  return (
    utterance.resolution?.canonicalTranscript ||
    utterance.resolution?.normalizedTranscript ||
    utterance.finalTranscript ||
    utterance.liveTranscript ||
    '—'
  );
}

export function LiveMatchScreen() {
  const {
    matchConfig,
    cards,
    finishMatch,
    goToScreen,
    roster,
    updateCard,
    confirmCard,
    rejectCard,
    undoLastCard,
    applyFinalizedUtterance,
  } = useAppState();

  const {
    support,
    permission,
    status,
    isRefining,
    sessionReady,
    interimTranscript,
    finalTranscript,
    lastTranscript,
    lastUtterance,
    error,
    engineLabel,
    keytermPreview,
    startListening,
    stopListening,
    clearError,
  } = useHoldToTalk({
    roster,
    teamRedName: matchConfig.teamRedName,
    teamBlueName: matchConfig.teamBlueName,
  });

  const [transcriptHistory, setTranscriptHistory] = useState<FinalizedUtterance[]>([]);

  useEffect(() => {
    if (!lastUtterance) return;

    setTranscriptHistory((current) => {
      const existingIndex = current.findIndex(
        (entry) => entry.utteranceId === lastUtterance.utteranceId,
      );

      if (existingIndex === -1) {
        applyFinalizedUtterance(lastUtterance);
        return [lastUtterance, ...current].slice(0, 8);
      }

      const next = [...current];
      applyFinalizedUtterance(lastUtterance);
      next[existingIndex] = lastUtterance;
      return next;
    });
  }, [applyFinalizedUtterance, lastUtterance]);

  const liveTranscript = useMemo(() => {
    return [finalTranscript, interimTranscript].filter(Boolean).join(' ').trim();
  }, [finalTranscript, interimTranscript]);

  const liveTeamStats = useMemo(() => buildLiveTeamStats(cards), [cards]);

  const micDisabled = support === 'unsupported' || status === 'error';

  const handleHoldStart = (event: PointerEvent<HTMLButtonElement>) => {
    event.preventDefault();

    if (error) {
      clearError();
    }

    void startListening();
  };

  const handleHoldEnd = (event: PointerEvent<HTMLButtonElement>) => {
    event.preventDefault();
    stopListening();
  };

  return (
    <ScreenContainer
      title="Live Match"
      subtitle="The first hold warms the mic/session. After that, each command should be fast and refinement only upgrades the result when it is actually better."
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
        <SummaryStrip teamStats={liveTeamStats} />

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
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-white">Hold-to-talk mic</h2>
              <p className="mt-1 text-sm text-slate-300">
                If the mic is not ready yet, the first hold initializes it. After that, hold and speak immediately.
              </p>
            </div>
            <span className="vs-badge">{support}</span>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3 text-sm text-slate-300">
            <div className="rounded-xl border border-white/10 bg-black/10 p-3">
              <p className="text-slate-400">Mic permission</p>
              <p className="mt-1 font-medium text-slate-100">{permission}</p>
            </div>
            <div className="rounded-xl border border-white/10 bg-black/10 p-3">
              <p className="text-slate-400">Capture state</p>
              <p className="mt-1 font-medium text-slate-100">
                {sessionReady ? status : 'warming'}
              </p>
            </div>
            <div className="col-span-2 rounded-xl border border-white/10 bg-black/10 p-3">
              <p className="text-slate-400">Transcript engine</p>
              <p className="mt-1 font-medium text-slate-100">{engineLabel}</p>
            </div>
          </div>

          <button
            type="button"
            className={`mt-4 flex h-28 w-full items-center justify-center rounded-2xl border text-lg font-semibold transition active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60 ${getMicButtonTone(
              status,
              sessionReady,
            )}`}
            style={{
              touchAction: 'none',
              userSelect: 'none',
              WebkitUserSelect: 'none',
              WebkitTouchCallout: 'none',
              WebkitTapHighlightColor: 'transparent',
            }}
            disabled={micDisabled}
            onPointerDown={handleHoldStart}
            onPointerUp={handleHoldEnd}
            onPointerCancel={handleHoldEnd}
            onPointerLeave={(event) => {
              event.preventDefault();
              if (status === 'listening') {
                stopListening();
              }
            }}
            onContextMenu={(event) => event.preventDefault()}
            onDragStart={(event) => event.preventDefault()}
            onMouseDown={(event) => event.preventDefault()}
          >
            <span className="pointer-events-none select-none">
              {getMicButtonLabel(status, sessionReady)}
            </span>
          </button>

          <div className="mt-3 flex items-center justify-between text-xs text-slate-400">
            <span>
              {sessionReady
                ? 'Mic is warm. Hold and speak immediately.'
                : 'Hold once to warm the mic and open the live session.'}
            </span>
            {isRefining ? <span>Refining previous command...</span> : null}
          </div>

          {error ? (
            <div className="mt-4 rounded-xl border border-rose-400/30 bg-rose-500/10 p-3 text-sm text-rose-100">
              {error}
            </div>
          ) : null}
        </section>

        <section className="vs-card p-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-white">Live transcript</h2>
            <span className="text-xs text-slate-400">Immediate preview</span>
          </div>

          <div className="mt-3 min-h-24 rounded-2xl border border-white/10 bg-black/10 p-4 text-sm text-slate-200">
            {liveTranscript ? (
              <p className="break-words">{liveTranscript}</p>
            ) : (
              <p className="text-slate-400">
                Hold once to warm the mic. When ready, hold and say a short phrase like “pass red 11”.
              </p>
            )}
          </div>

          <div className="mt-3 grid gap-3 text-sm text-slate-300">
            <div className="rounded-xl border border-white/10 bg-black/10 p-3">
              <p className="text-xs uppercase tracking-wide text-slate-400">Live final chunk</p>
              <p className="mt-1 break-words text-slate-100">{finalTranscript || '—'}</p>
            </div>
            <div className="rounded-xl border border-white/10 bg-black/10 p-3">
              <p className="text-xs uppercase tracking-wide text-slate-400">Live interim chunk</p>
              <p className="mt-1 break-words text-slate-100">{interimTranscript || '—'}</p>
            </div>
          </div>
        </section>

        <section className="vs-card p-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-white">Committed command</h2>
            <span className="text-xs text-slate-400">
              {lastUtterance?.isRefined ? 'Refined' : 'Instant provisional'}
            </span>
          </div>

          <div className="mt-3 space-y-3">
            <div className="rounded-xl border border-white/10 bg-black/10 p-3">
              <p className="text-xs uppercase tracking-wide text-slate-400">Committed transcript</p>
              <p className="mt-1 break-words text-base font-medium text-slate-100">
                {lastTranscript || '—'}
              </p>
            </div>

            <div className="rounded-xl border border-white/10 bg-black/10 p-3">
              <p className="text-xs uppercase tracking-wide text-slate-400">Best raw transcript</p>
              <p className="mt-1 break-words text-slate-100">
                {lastUtterance?.finalTranscript || '—'}
              </p>
            </div>

            <div className="rounded-xl border border-white/10 bg-black/10 p-3">
              <div className="flex items-center justify-between gap-3">
                <p className="text-xs uppercase tracking-wide text-slate-400">Command confidence</p>
                {lastUtterance?.resolution ? (
                  <span
                    className={`vs-badge ${certaintyTone(lastUtterance.resolution.certainty)}`}
                  >
                    {lastUtterance.resolution.certainty} · {Math.round(lastUtterance.resolution.confidence * 100)}%
                  </span>
                ) : null}
              </div>
              <p className="mt-2 text-sm text-slate-100">
                {lastUtterance?.resolution?.canonicalTranscript || '—'}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3 text-sm text-slate-300">
              <div className="rounded-xl border border-white/10 bg-black/10 p-3">
                <p className="text-xs uppercase tracking-wide text-slate-400">Resolved event</p>
                <p className="mt-1 text-slate-100">
                  {lastUtterance?.resolution?.eventType?.replace('_', ' ') || '—'}
                </p>
              </div>
              <div className="rounded-xl border border-white/10 bg-black/10 p-3">
                <p className="text-xs uppercase tracking-wide text-slate-400">Resolved team</p>
                <p className="mt-1 text-slate-100">{lastUtterance?.resolution?.team || '—'}</p>
              </div>
            </div>

            <div className="rounded-xl border border-white/10 bg-black/10 p-3">
              <p className="text-xs uppercase tracking-wide text-slate-400">Normalization notes</p>
              {lastUtterance?.resolution?.notes.length ? (
                <div className="mt-2 space-y-1 text-sm text-slate-200">
                  {lastUtterance.resolution.notes.map((note, index) => (
                    <p key={`${note}_${index}`}>{note}</p>
                  ))}
                </div>
              ) : (
                <p className="mt-1 text-sm text-slate-400">No corrections applied.</p>
              )}
            </div>
          </div>
        </section>

        <section className="vs-card p-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-white">Recognition bias terms</h2>
            <span className="text-xs text-slate-400">Roster + football vocabulary</span>
          </div>

          <div className="mt-3 flex flex-wrap gap-2">
            {keytermPreview.length ? (
              keytermPreview.slice(0, 24).map((term) => (
                <span key={term} className="vs-badge text-xs">
                  {term}
                </span>
              ))
            ) : (
              <p className="text-sm text-slate-400">No keyterms loaded yet.</p>
            )}
          </div>
        </section>

        <section className="vs-card p-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-white">Recent utterances</h2>
            <span className="text-xs text-slate-400">Fast commit log</span>
          </div>

          {transcriptHistory.length ? (
            <div className="mt-3 space-y-2">
              {transcriptHistory.map((entry) => (
                <div
                  key={entry.utteranceId}
                  className="rounded-xl border border-white/10 bg-black/10 p-3 text-sm text-slate-200"
                >
                  <div className="flex items-center justify-between gap-3">
                    <p className="font-medium text-slate-100">{getRecentEntryLabel(entry)}</p>
                    <span className="text-xs text-slate-400">
                      {entry.isRefined ? 'refined' : 'provisional'}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-400">
                    {entry.finalTranscript || entry.liveTranscript || '—'}
                  </p>
                </div>
              ))}
            </div>
          ) : (
            <div className="mt-3 rounded-xl border border-dashed border-white/15 p-4 text-sm text-slate-400">
              No finalized utterances yet.
            </div>
          )}
        </section>

        <section className="vs-card p-4">
          <div className="mb-3 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-white">Current card stack</h2>
              <p className="mt-1 text-xs text-slate-400">
                Swipe left for older cards, swipe right for newer cards, or use the buttons.
              </p>
            </div>
            <span className="vs-badge">Local backup on</span>
          </div>
          <EventCardStack
            cards={cards}
            roster={roster}
            onUpdateCard={updateCard}
            onConfirmCard={confirmCard}
            onRejectCard={rejectCard}
            onUndoLast={undoLastCard}
            emptyText="No draft cards yet. Hold the mic and say a supported football phrase."
          />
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