import { AnimatePresence, motion } from 'framer-motion';
import { useMemo, useState } from 'react';
import type { EventCard, EventCardStatus, EventOutcome, EventType, Player, TeamCode } from '../types';

interface EventCardStackProps {
  cards: EventCard[];
  roster: Player[];
  onUpdateCard: (eventId: string, patch: Partial<EventCard>) => void;
  onConfirmCard: (eventId: string) => void;
  onRejectCard: (eventId: string) => void;
  onUndoLast: () => void;
  emptyText?: string;
}

const EVENT_TYPES: EventType[] = [
  'pass',
  'shot',
  'goal',
  'assist',
  'save',
  'dribble',
  'recovery',
  'yellow_card',
  'red_card',
  'unknown',
];

const OUTCOMES: EventOutcome[] = ['none', 'failed', 'on_target', 'successful'];
const STATUSES: EventCardStatus[] = ['draft', 'confirmed', 'rejected'];

function statusTone(status: EventCardStatus) {
  if (status === 'confirmed') return 'border-emerald-400/30 text-emerald-200';
  if (status === 'rejected') return 'border-rose-400/30 text-rose-200';
  return 'border-amber-400/30 text-amber-200';
}

function formatEventType(eventType: EventType) {
  return eventType.replace('_', ' ');
}

function findPlayer(playerId: string | null, roster: Player[]) {
  if (!playerId) return null;
  return roster.find((player) => player.id === playerId) ?? null;
}

function getTeamPlayers(roster: Player[], team: TeamCode | null) {
  if (!team) return roster;
  return roster.filter((player) => player.teamCode === team);
}

function getSelectedIndex(cards: EventCard[], selectedId: string | null) {
  if (!cards.length) return 0;
  const index = cards.findIndex((card) => card.eventId === selectedId);
  return index === -1 ? 0 : index;
}

export function EventCardStack({
  cards,
  roster,
  onUpdateCard,
  onConfirmCard,
  onRejectCard,
  onUndoLast,
  emptyText = 'No cards yet.',
}: EventCardStackProps) {
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const selectedIndex = getSelectedIndex(cards, selectedCardId);
  const selectedCard = cards[selectedIndex] ?? null;

  const teamPlayers = useMemo(
    () => getTeamPlayers(roster, selectedCard?.team ?? null),
    [roster, selectedCard?.team],
  );

  const selectedPlayer1 = findPlayer(selectedCard?.player1Id ?? null, roster);
  const selectedPlayer2 = findPlayer(selectedCard?.player2Id ?? null, roster);

  const goPrevious = () => {
    if (!cards.length) return;
    const nextIndex = Math.min(selectedIndex + 1, cards.length - 1);
    setSelectedCardId(cards[nextIndex]?.eventId ?? null);
  };

  const goNext = () => {
    if (!cards.length) return;
    const nextIndex = Math.max(selectedIndex - 1, 0);
    setSelectedCardId(cards[nextIndex]?.eventId ?? null);
  };

  const updateTeam = (teamValue: string) => {
    if (!selectedCard) return;
    const team = teamValue ? (teamValue as TeamCode) : null;
    onUpdateCard(selectedCard.eventId, {
      team,
      player1Id: null,
      player2Id: null,
      jerseyNo: null,
      player2JerseyNo: null,
    });
  };

  const updatePlayer = (field: 'player1Id' | 'player2Id', playerId: string) => {
    if (!selectedCard) return;
    const player = roster.find((item) => item.id === playerId) ?? null;

    onUpdateCard(selectedCard.eventId, {
      [field]: playerId || null,
      team: player?.teamCode ?? selectedCard.team,
      ...(field === 'player1Id'
        ? { jerseyNo: player?.jerseyNo ?? null }
        : { player2JerseyNo: player?.jerseyNo ?? null }),
    });
  };

  if (!cards.length || !selectedCard) {
    return (
      <div className="rounded-xl border border-dashed border-white/15 p-4 text-sm text-slate-400">
        {emptyText}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          className="vs-button-secondary px-3 py-2 text-sm disabled:opacity-40"
          onClick={goPrevious}
          disabled={selectedIndex >= cards.length - 1}
        >
          Older
        </button>
        <div className="text-center">
          <p className="text-xs uppercase tracking-wide text-slate-400">Card stack</p>
          <p className="text-sm font-medium text-slate-100">
            {selectedIndex + 1} of {cards.length}
          </p>
        </div>
        <button
          type="button"
          className="vs-button-secondary px-3 py-2 text-sm disabled:opacity-40"
          onClick={goNext}
          disabled={selectedIndex <= 0}
        >
          Newer
        </button>
      </div>

      <div className="relative min-h-[360px] overflow-hidden rounded-3xl border border-white/10 bg-black/10 p-3">
        <AnimatePresence mode="wait">
          <motion.article
            key={selectedCard.eventId}
            drag="x"
            dragConstraints={{ left: 0, right: 0 }}
            dragElastic={0.2}
            onDragEnd={(_, info) => {
              if (info.offset.x < -70) goPrevious();
              if (info.offset.x > 70) goNext();
            }}
            initial={{ opacity: 0, x: 36, scale: 0.98 }}
            animate={{ opacity: 1, x: 0, scale: 1 }}
            exit={{ opacity: 0, x: -36, scale: 0.98 }}
            transition={{ duration: 0.18 }}
            className="rounded-3xl border border-white/10 bg-slate-950/80 p-4 shadow-xl shadow-black/30"
          >
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <p className="text-xs uppercase tracking-wide text-slate-400">
                  seq {selectedCard.seqNo} · {selectedCard.clock ?? 'clock pending'}
                </p>
                <h3 className="mt-1 text-lg font-semibold capitalize text-white">
                  {formatEventType(selectedCard.eventType)}
                </h3>
              </div>
              <span className={`vs-badge ${statusTone(selectedCard.status)}`}>
                {selectedCard.status}
              </span>
            </div>

            <div className="space-y-3">
              <label className="block text-sm">
                <span className="mb-1 block text-slate-400">Event type</span>
                <select
                  className="vs-input"
                  value={selectedCard.eventType}
                  onChange={(event) =>
                    onUpdateCard(selectedCard.eventId, {
                      eventType: event.target.value as EventType,
                    })
                  }
                >
                  {EVENT_TYPES.map((eventType) => (
                    <option key={eventType} value={eventType}>
                      {formatEventType(eventType)}
                    </option>
                  ))}
                </select>
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="block text-sm">
                  <span className="mb-1 block text-slate-400">Team</span>
                  <select
                    className="vs-input"
                    value={selectedCard.team ?? ''}
                    onChange={(event) => updateTeam(event.target.value)}
                  >
                    <option value="">Unknown</option>
                    <option value="red">Red</option>
                    <option value="blue">Blue</option>
                  </select>
                </label>

                <label className="block text-sm">
                  <span className="mb-1 block text-slate-400">Outcome</span>
                  <select
                    className="vs-input"
                    value={selectedCard.outcome}
                    onChange={(event) =>
                      onUpdateCard(selectedCard.eventId, {
                        outcome: event.target.value as EventOutcome,
                      })
                    }
                  >
                    {OUTCOMES.map((outcome) => (
                      <option key={outcome} value={outcome}>
                        {outcome.replace('_', ' ')}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="block text-sm">
                <span className="mb-1 block text-slate-400">Primary player</span>
                <select
                  className="vs-input"
                  value={selectedCard.player1Id ?? ''}
                  onChange={(event) => updatePlayer('player1Id', event.target.value)}
                >
                  <option value="">Unknown player</option>
                  {teamPlayers.map((player) => (
                    <option key={player.id} value={player.id}>
                      {player.teamCode.toUpperCase()} {player.jerseyNo} - {player.playerName}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block text-sm">
                <span className="mb-1 block text-slate-400">Secondary player</span>
                <select
                  className="vs-input"
                  value={selectedCard.player2Id ?? ''}
                  onChange={(event) => updatePlayer('player2Id', event.target.value)}
                >
                  <option value="">No secondary player</option>
                  {teamPlayers.map((player) => (
                    <option key={player.id} value={player.id}>
                      {player.teamCode.toUpperCase()} {player.jerseyNo} - {player.playerName}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block text-sm">
                <span className="mb-1 block text-slate-400">Card status</span>
                <select
                  className="vs-input"
                  value={selectedCard.status}
                  onChange={(event) =>
                    onUpdateCard(selectedCard.eventId, {
                      status: event.target.value as EventCardStatus,
                    })
                  }
                >
                  {STATUSES.map((status) => (
                    <option key={status} value={status}>
                      {status}
                    </option>
                  ))}
                </select>
              </label>

              <div className="rounded-2xl border border-white/10 bg-black/20 p-3 text-sm text-slate-300">
                <p>
                  <span className="text-slate-400">Primary:</span>{' '}
                  {selectedPlayer1
                    ? `${selectedPlayer1.teamCode.toUpperCase()} ${selectedPlayer1.jerseyNo} - ${selectedPlayer1.playerName}`
                    : '—'}
                </p>
                <p className="mt-1">
                  <span className="text-slate-400">Secondary:</span>{' '}
                  {selectedPlayer2
                    ? `${selectedPlayer2.teamCode.toUpperCase()} ${selectedPlayer2.jerseyNo} - ${selectedPlayer2.playerName}`
                    : '—'}
                </p>
                <p className="mt-2 break-words">
                  <span className="text-slate-400">Transcript:</span> {selectedCard.rawTranscript}
                </p>
              </div>
            </div>
          </motion.article>
        </AnimatePresence>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          className="vs-button-primary"
          onClick={() => onConfirmCard(selectedCard.eventId)}
        >
          Confirm
        </button>
        <button
          type="button"
          className="vs-button-secondary border-rose-400/20 text-rose-100"
          onClick={() => onRejectCard(selectedCard.eventId)}
        >
          Reject
        </button>
        <button
          type="button"
          className="vs-button-secondary col-span-2"
          onClick={onUndoLast}
        >
          Undo Last Card
        </button>
      </div>
    </div>
  );
}