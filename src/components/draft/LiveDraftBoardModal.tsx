'use client';

import { useEffect, useId, useMemo, type ReactElement } from 'react';
import { X } from 'lucide-react';

import { badgeStyles, buttonStyles, floatingStyles } from '@/components/ui/controlStyles';
import { useEscapeKey, useFocusTrap } from '@/hooks/useAccessibility';
import { assignRosterSpots } from '@/lib/draft/autoPickRosterFit';
import { resolvePickOwnerMemberId } from '@/lib/draftPickOwnership';
import type { DraftPositionLimits } from '@/lib/draftSettings';
import { parseAflPositions } from '@/lib/players/positionChange';
import { cn } from '@/lib/utils';
import type { DraftParticipant, DraftPick, DraftState } from '@/types/draft';

export interface LiveDraftBoardModalProps {
  draft: DraftState;
  participants: DraftParticipant[];
  picks: DraftPick[];
  positionLimits?: DraftPositionLimits | null;
  viewerUserId: string;
  onClose: () => void;
}

interface TeamFillSummary {
  compact: string;
  ariaLabel: string;
}

function getTeamLabel(
  team: { teamName?: string; displayName?: string } | undefined,
  fallback: string
): string {
  return team?.teamName?.trim() || team?.displayName?.trim() || fallback;
}

function summarizeTeamPositions(
  positions: readonly string[],
  limits: DraftPositionLimits | null | undefined
): TeamFillSummary {
  if (limits) {
    const { counts } = assignRosterSpots(limits, positions);
    return {
      compact: `D${counts.DEF}/${limits.DEF} M${counts.MID}/${limits.MID} R${counts.RUC}/${limits.RUC} F${counts.FWD}/${limits.FWD}`,
      ariaLabel: `Defenders ${counts.DEF} of ${limits.DEF}, Midfielders ${counts.MID} of ${limits.MID}, Rucks ${counts.RUC} of ${limits.RUC}, Forwards ${counts.FWD} of ${limits.FWD}`,
    };
  }

  const counts = { DEF: 0, MID: 0, RUC: 0, FWD: 0 };
  for (const position of positions) {
    const primary = parseAflPositions(position)[0];
    if (primary) counts[primary] += 1;
  }
  return {
    compact: `D${counts.DEF} M${counts.MID} R${counts.RUC} F${counts.FWD}`,
    ariaLabel: `Defenders ${counts.DEF}, Midfielders ${counts.MID}, Rucks ${counts.RUC}, Forwards ${counts.FWD}`,
  };
}

export default function LiveDraftBoardModal({
  draft,
  participants,
  picks,
  positionLimits,
  viewerUserId,
  onClose,
}: LiveDraftBoardModalProps): ReactElement {
  const titleId = useId();
  const dialogRef = useFocusTrap<HTMLDivElement>(true);
  useEscapeKey(onClose, true);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  const sortedTeams = useMemo(
    () => [...participants].sort((a, b) => a.draftOrder - b.draftOrder),
    [participants]
  );

  const teamCount = sortedTeams.length;
  const totalRounds = useMemo(() => {
    if (teamCount === 0) return 0;
    const fromTotalPicks = draft.totalPicks > 0 ? Math.ceil(draft.totalPicks / teamCount) : 0;
    const maxPickRound = picks.reduce((max, pick) => Math.max(max, pick.round), 0);
    return Math.max(fromTotalPicks, maxPickRound);
  }, [draft.totalPicks, picks, teamCount]);

  const { pickByOverall, pickByRoundSlot, slotToMemberId, memberNameById, teamFillByMemberId } =
    useMemo(() => {
      const byOverall = new Map<number, DraftPick>();
      const byRoundSlot = new Map<string, DraftPick>();
      const positionsByMember = new Map<string, string[]>();

      for (const pick of picks) {
        byOverall.set(pick.overall, pick);
        byRoundSlot.set(`${pick.round}:${pick.slot}`, pick);
        const ownerId = pick.member?.id;
        if (ownerId) {
          const list = positionsByMember.get(ownerId) ?? [];
          list.push(pick.player.position);
          positionsByMember.set(ownerId, list);
        }
      }

      const slotMap = new Map<number, string>();
      const nameMap = new Map<string, string>();
      const fillMap = new Map<string, TeamFillSummary>();
      for (const team of sortedTeams) {
        slotMap.set(team.draftOrder, team.id);
        nameMap.set(team.id, getTeamLabel(team, `Team ${team.draftOrder}`));
        fillMap.set(
          team.id,
          summarizeTeamPositions(positionsByMember.get(team.id) ?? [], positionLimits)
        );
      }

      return {
        pickByOverall: byOverall,
        pickByRoundSlot: byRoundSlot,
        slotToMemberId: slotMap,
        memberNameById: nameMap,
        teamFillByMemberId: fillMap,
      };
    }, [picks, positionLimits, sortedTeams]);

  const normalizedStatus = String(draft.status).toUpperCase();
  const canHighlightOnClock = normalizedStatus === 'LIVE' || normalizedStatus === 'PAUSED';
  const isSnake = draft.settings.draftType === 'SNAKE';

  return (
    <div
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-overlay p-3 sm:p-6"
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={cn(
          floatingStyles({ tone: 'light' }),
          'relative z-10 flex max-h-[90vh] w-full max-w-[1400px] flex-col overflow-hidden text-foreground'
        )}
      >
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3 sm:px-5">
          <div className="min-w-0">
            <h2 id={titleId} className="heading-card text-foreground">
              Draft board
            </h2>
            <p className="mt-1 text-xs text-muted-foreground tabular-nums">
              {picks.length} of {draft.totalPicks} picks made. {isSnake ? 'Snake' : 'Linear'} order.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close draft board"
            className={buttonStyles({ variant: 'outline', size: 'sm' })}
          >
            <X className="size-4" aria-hidden="true" />
            Close
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-auto p-3 [scrollbar-gutter:stable] sm:p-4">
          {teamCount === 0 || totalRounds === 0 ? (
            <p className="py-6 text-sm text-muted-foreground">No draft order is available yet.</p>
          ) : (
            <table className="w-full border-separate border-spacing-1.5 text-left text-xs">
              <thead className="sticky top-0 z-10 bg-card">
                <tr>
                  <th
                    scope="col"
                    className="sticky left-0 z-20 w-14 border-b border-border bg-card px-2 py-2 text-xs font-semibold text-muted-foreground"
                  >
                    Rd
                  </th>
                  {sortedTeams.map((team) => {
                    const isViewer = team.userId === viewerUserId;
                    const fill = teamFillByMemberId.get(team.id);
                    const teamLabel = getTeamLabel(team, `Team ${team.draftOrder}`);
                    return (
                      <th
                        key={team.id}
                        scope="col"
                        className={cn(
                          'min-w-[9.5rem] rounded-cut border px-2.5 py-2 align-top font-normal',
                          isViewer
                            ? 'ground-tint border-border'
                            : 'border-border bg-muted text-foreground'
                        )}
                      >
                        <div className="flex items-start justify-between gap-1.5">
                          <span className="break-words font-semibold text-foreground">
                            #{team.draftOrder} {teamLabel}
                          </span>
                          {isViewer ? (
                            <span className={badgeStyles({ tone: 'accent', size: 'xs' })}>You</span>
                          ) : null}
                        </div>
                        {fill ? (
                          <div
                            aria-label={fill.ariaLabel}
                            className="mt-1 text-[0.6875rem] font-medium text-muted-foreground tabular-nums"
                          >
                            {fill.compact}
                          </div>
                        ) : null}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {Array.from({ length: totalRounds }, (_, roundIndex) => {
                  const round = roundIndex + 1;
                  const isReverse = isSnake && round % 2 === 0;
                  return (
                    <tr key={round}>
                      <th
                        scope="row"
                        className="sticky left-0 z-[1] bg-card px-2 py-2 align-top font-semibold text-muted-foreground tabular-nums"
                      >
                        <div className="flex items-center gap-1">
                          <span>R{round}</span>
                          <span aria-hidden="true">{isReverse ? '←' : '→'}</span>
                          <span className="sr-only">
                            {isReverse ? 'right to left' : 'left to right'}
                          </span>
                        </div>
                      </th>
                      {sortedTeams.map((team, colIndex) => {
                        const pickInRound = isReverse ? teamCount - colIndex : colIndex + 1;
                        const overallPick = roundIndex * teamCount + pickInRound;
                        const pick =
                          pickByOverall.get(overallPick) ??
                          pickByRoundSlot.get(`${round}:${team.draftOrder}`);
                        const isViewerColumn = team.userId === viewerUserId;
                        const isOnClock =
                          canHighlightOnClock && !pick && overallPick === draft.currentPick;

                        if (pick) {
                          const isTraded = pick.member.id !== team.id;
                          const ownerName = getTeamLabel(
                            pick.member,
                            memberNameById.get(pick.member.id) ?? 'Other team'
                          );
                          return (
                            <td
                              key={team.id}
                              className={cn(
                                'rounded-cut border p-2 align-top',
                                isViewerColumn
                                  ? 'ground-tint border-border'
                                  : 'border-border bg-card text-foreground'
                              )}
                            >
                              <div className="flex flex-wrap items-center justify-between gap-1">
                                <span className="text-[0.6875rem] text-muted-foreground tabular-nums">
                                  {round}.{pickInRound}
                                </span>
                                <div className="flex flex-wrap items-center gap-1">
                                  {pick.isKeeper ? (
                                    <span className={badgeStyles({ tone: 'accent', size: 'xs' })}>
                                      Keeper
                                    </span>
                                  ) : null}
                                  <span className={badgeStyles({ tone: 'neutral', size: 'xs' })}>
                                    {pick.player.position}
                                  </span>
                                </div>
                              </div>
                              <div className="mt-1 break-words font-semibold text-foreground">
                                {pick.player.name}
                              </div>
                              <div className="mt-0.5 break-words text-[0.6875rem] text-muted-foreground">
                                {pick.player.club}
                              </div>
                              {isTraded ? (
                                <div className="mt-1 break-words text-[0.6875rem] font-semibold text-foreground">
                                  Owned by {ownerName}
                                </div>
                              ) : null}
                            </td>
                          );
                        }

                        const scheduledOwnerId =
                          resolvePickOwnerMemberId(
                            round,
                            team.draftOrder,
                            slotToMemberId,
                            draft.pickOwnerships
                          ) ?? team.id;
                        const isTradedFuture = scheduledOwnerId !== team.id;
                        const futureOwnerName =
                          memberNameById.get(scheduledOwnerId) ?? 'Other team';

                        return (
                          <td
                            key={team.id}
                            data-on-the-clock={isOnClock ? 'true' : undefined}
                            className={cn(
                              'rounded-cut border p-2 align-top',
                              isOnClock
                                ? 'ground-sun border-foreground'
                                : isViewerColumn
                                  ? 'ground-tint border-border'
                                  : 'border-border bg-card text-foreground'
                            )}
                          >
                            <div className="flex items-center justify-between gap-1 text-[0.6875rem] tabular-nums">
                              <span
                                className={
                                  isOnClock
                                    ? 'font-semibold text-foreground'
                                    : 'text-muted-foreground'
                                }
                              >
                                {round}.{pickInRound}
                              </span>
                              <span
                                className={
                                  isOnClock
                                    ? 'font-semibold text-foreground'
                                    : 'text-muted-foreground'
                                }
                              >
                                #{overallPick}
                              </span>
                            </div>
                            {isOnClock ? (
                              <div className="mt-1 text-xs font-bold text-foreground">
                                On the clock
                              </div>
                            ) : null}
                            {isTradedFuture ? (
                              <div className="mt-1 break-words text-[0.6875rem] font-semibold text-foreground">
                                Owned by {futureOwnerName}
                              </div>
                            ) : null}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
