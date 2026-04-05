import type { EventCard, Player } from '../types';

interface EventCardListProps {
  cards: EventCard[];
  roster: Player[];
  emptyText?: string;
}

function resolvePlayerName(playerId: string | null, roster: Player[]) {
  if (!playerId) return '—';
  return roster.find((player) => player.id === playerId)?.playerName ?? 'Unknown';
}

function statusTone(status: EventCard['status']) {
  if (status === 'confirmed') return 'border-emerald-400/30 text-emerald-200';
  if (status === 'rejected') return 'border-rose-400/30 text-rose-200';
  return 'border-amber-400/30 text-amber-200';
}

export function EventCardList({
  cards,
  roster,
  emptyText = 'No cards yet.',
}: EventCardListProps) {
  if (!cards.length) {
    return (
      <div className="rounded-xl border border-dashed border-white/15 p-4 text-sm text-slate-400">
        {emptyText}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {cards.map((card) => (
        <article
          key={card.eventId}
          className="rounded-2xl border border-white/10 bg-black/10 p-4"
        >
          <div className="mb-3 flex items-start justify-between gap-3">
            <div>
              <p className="text-sm font-semibold uppercase tracking-wide text-white">
                {card.eventType.replace('_', ' ')}
              </p>
              <p className="mt-1 text-xs text-slate-400">
                {card.clock ?? '—'} · seq {card.seqNo}
              </p>
            </div>
            <span className={`vs-badge ${statusTone(card.status)}`}>{card.status}</span>
          </div>

          <div className="space-y-1 text-sm text-slate-300">
            <p>
              <span className="text-slate-400">Team:</span> {card.team ?? '—'}
            </p>
            <p>
              <span className="text-slate-400">Player 1:</span>{' '}
              {resolvePlayerName(card.player1Id, roster)}
            </p>
            <p>
              <span className="text-slate-400">Player 2:</span>{' '}
              {resolvePlayerName(card.player2Id, roster)}
            </p>
            <p>
              <span className="text-slate-400">Outcome:</span> {card.outcome}
            </p>
            <p className="break-words">
              <span className="text-slate-400">Transcript:</span> {card.rawTranscript}
            </p>
          </div>
        </article>
      ))}
    </div>
  );
}