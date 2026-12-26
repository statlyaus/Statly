'use client';

import { useEffect, type ReactElement } from 'react';
import { ArrowLeft, ArrowRight, X } from 'lucide-react';

import { buttonStyles } from '@/components/ui/controlStyles';
import { useEscapeKey, useFocusTrap } from '@/hooks/useAccessibility';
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
      return 'border-brand-bar bg-secondary text-foreground';
    case 'MID':
      return 'border-success bg-success-soft text-foreground';
    case 'RUC':
      return 'border-warning bg-warning-soft text-foreground';
    case 'FWD':
      return 'border-foreground bg-muted text-foreground';
    default:
      return 'border-border bg-muted text-foreground';
  }
}

export default function PracticeDraftBoardModal({
  state,
  onClose,
}: PracticeDraftBoardModalProps): ReactElement {
  const dialogRef = useFocusTrap<HTMLDivElement>(true);
  useEscapeKey(onClose, true);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  const totalRounds = getTotalRounds(state.config.positionLimits);
  const teamCount = state.config.teamCount;

  const pickByCell = new Map<string, PracticeDraftPick>();
  for (const pick of state.picks) {
    pickByCell.set(`${pick.round}:${pick.teamId}`, pick);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6">
      <button
        type="button"
        tabIndex={-1}
        aria-label="Close draft board"
        onClick={onClose}
        className="fixed inset-0 bg-foreground/60"
      />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Full draft board"
        className="relative z-10 flex max-h-[90vh] w-full max-w-[1400px] flex-col overflow-hidden rounded-cut-float border border-border bg-card shadow-hard"
      >
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3.5">
          <div>
            <h2 className="heading-card">Full Draft Board</h2>
            <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block size-2.5 rounded-sm border border-brand-bar bg-secondary" />
                DEF
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block size-2.5 rounded-sm border border-success bg-success-soft" />
                MID
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block size-2.5 rounded-sm border border-warning bg-warning-soft" />
                RUC
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="inline-block size-2.5 rounded-sm border border-foreground bg-muted" />
                FWD
              </span>
              <span>
                {state.picks.length}/{state.totalPicks} picks made
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close draft board"
            className={buttonStyles()}
          >
            <X className="size-4" aria-hidden="true" />
            Close
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-auto p-4 [scrollbar-gutter:stable]">
          <table className="w-full border-separate border-spacing-1.5 text-xs">
            <thead className="sticky top-0 z-10 bg-card">
              <tr>
                <th className="sticky left-0 z-20 w-12 bg-card px-2 py-1.5 text-center text-muted-foreground">
                  Rd
                </th>
                {state.teams.map((team) => (
                  <th
                    key={team.id}
                    className={`min-w-[132px] rounded-lg border px-2.5 py-2 text-left ${
                      team.isUser
                        ? 'ground-sun border-foreground'
                        : 'border-border bg-muted text-foreground'
                    }`}
                  >
                    <div className="truncate font-semibold">
                      #{team.slot} {team.name}
                    </div>
                    <div className="truncate text-xs font-normal text-muted-foreground">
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
                    <td className="sticky left-0 z-[1] bg-card px-2 py-1 text-center font-semibold text-muted-foreground">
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
                            <div className="flex items-center justify-between gap-1 text-xs text-muted-foreground">
                              <span>
                                {round}.{pickInRound}
                              </span>
                              <span className="font-bold text-foreground">
                                {pick.player.position}
                              </span>
                            </div>
                            <div className="mt-0.5 truncate font-semibold">{pick.player.name}</div>
                            <div className="truncate text-xs text-muted-foreground">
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
                                ? 'border-border bg-muted'
                                : 'border-border bg-card'
                          }`}
                        >
                          <div className="text-xs text-muted-foreground">
                            {round}.{pickInRound} (#{overallPick})
                          </div>
                          {isCurrent && (
                            <div className="mt-1 text-xs font-semibold">On the clock</div>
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
