'use client';

import { ArrowLeft, ArrowRight, X } from 'lucide-react';

import {
  BOT_PERSONALITY_LABELS,
  getTeamIndexForPick,
  getTotalRounds,
  type PracticeDraftPick,
  type PracticeDraftState,
} from '@/lib/draft/practiceDraftEngine';

interface PracticeDraftBoardModalProps {
  state: PracticeDraftState;
  onClose: () => void;
}

function positionTileClasses(position: string): string {
  const primary = position.toUpperCase().split('/')[0];
  switch (primary) {
    case 'DEF':
      return 'border-sky-500/40 bg-sky-500/15 text-foreground';
    case 'MID':
      return 'border-emerald-500/40 bg-emerald-500/15 text-foreground';
    case 'RUC':
      return 'border-amber-500/40 bg-amber-500/15 text-foreground';
    case 'FWD':
      return 'border-rose-500/40 bg-rose-500/15 text-foreground';
    default:
      return 'border-border bg-muted text-foreground';
  }
}

export default function PracticeDraftBoardModal({
  state,
  onClose,
}: PracticeDraftBoardModalProps) {
  const totalRounds = getTotalRounds(state.config.positionLimits);
  const teamCount = state.config.teamCount;

  const pickByCell = new Map<string, PracticeDraftPick>();
  for (const pick of state.picks) {
    pickByCell.set(`${pick.round}:${pick.teamId}`, pick);
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Full draft board"
    >
      <div className="flex max-h-[90vh] w-full max-w-[1400px] flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3.5">
          <div>
            <h2 className="text-lg font-semibold">Full Draft Board</h2>
            <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1">
                <span className="inline-block size-2.5 rounded-sm bg-sky-500/60" /> DEF
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="inline-block size-2.5 rounded-sm bg-emerald-500/60" /> MID
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="inline-block size-2.5 rounded-sm bg-amber-500/60" /> RUC
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="inline-block size-2.5 rounded-sm bg-rose-500/60" /> FWD
              </span>
              <span className="ml-2">
                {state.picks.length}/{state.totalPicks} picks made
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close draft board"
            className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-sm font-medium hover:bg-muted"
          >
            <X className="size-4" aria-hidden="true" />
            Close
          </button>
        </div>

        <div className="overflow-auto p-4">
          <table className="w-full border-separate border-spacing-1.5 text-xs">
            <thead>
              <tr>
                <th className="w-12 px-2 py-1.5 text-left text-muted-foreground">Rd</th>
                {state.teams.map((team) => (
                  <th
                    key={team.id}
                    className={`min-w-[128px] rounded-lg border px-2.5 py-2 text-left ${
                      team.isUser
                        ? 'border-foreground bg-foreground text-background'
                        : 'border-border bg-muted/60 text-foreground'
                    }`}
                  >
                    <div className="truncate font-semibold">
                      #{team.slot} {team.name}
                    </div>
                    <div
                      className={`truncate text-[10px] font-normal ${
                        team.isUser ? 'text-background/80' : 'text-muted-foreground'
                      }`}
                    >
                      {team.personality ? BOT_PERSONALITY_LABELS[team.personality] : 'You'}
                    </div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {Array.from({ length: totalRounds }, (_, roundIdx) => {
                const round = roundIdx + 1;
                const isReverse = state.config.format === 'SNAKE' && roundIdx % 2 === 1;
                return (
                  <tr key={round}>
                    <td className="px-2 py-1 text-center font-semibold text-muted-foreground">
                      <div className="flex items-center justify-center gap-0.5">
                        <span>R{round}</span>
                        {isReverse ? (
                          <ArrowLeft className="size-3" aria-hidden="true" />
                        ) : (
                          <ArrowRight className="size-3" aria-hidden="true" />
                        )}
                      </div>
                    </td>
                    {state.teams.map((team, teamIdx) => {
                      const pick = pickByCell.get(`${round}:${team.id}`);
                      const pickInRound = isReverse ? teamCount - teamIdx : teamIdx + 1;
                      const overallPick = roundIdx * teamCount + pickInRound;
                      const isCurrent =
                        !state.completed &&
                        overallPick === state.currentPickNumber &&
                        getTeamIndexForPick(
                          state.currentPickNumber,
                          teamCount,
                          state.config.format
                        ) === teamIdx;

                      if (pick) {
                        return (
                          <td
                            key={team.id}
                            className={`rounded-lg border p-2 align-top ${positionTileClasses(pick.player.position)}`}
                          >
                            <div className="flex items-center justify-between gap-1 text-[10px] text-muted-foreground">
                              <span>
                                {round}.{pickInRound} (#{pick.pickNumber})
                              </span>
                              <span className="font-bold text-foreground">
                                {pick.player.position}
                              </span>
                            </div>
                            <div className="mt-0.5 truncate font-semibold">{pick.player.name}</div>
                            <div className="truncate text-[10px] text-muted-foreground">
                              {pick.player.club}
                            </div>
                          </td>
                        );
                      }

                      return (
                        <td
                          key={team.id}
                          className={`rounded-lg border p-2 align-top ${
                            isCurrent
                              ? 'border-foreground bg-muted ring-2 ring-foreground'
                              : team.isUser
                                ? 'border-border/80 bg-muted/40'
                                : 'border-border/50 bg-card'
                          }`}
                        >
                          <div className="text-[10px] text-muted-foreground">
                            {round}.{pickInRound} (#{overallPick})
                          </div>
                          {isCurrent && (
                            <div className="mt-1 text-[11px] font-semibold">On the clock</div>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
