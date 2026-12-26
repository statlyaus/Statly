'use client';

import { useEffect, useId, useMemo, useState } from 'react';
import { ArrowLeftRight, RotateCcw } from 'lucide-react';

import { badgeStyles, buttonStyles, focusOutline } from '@/components/ui/controlStyles';
import { fetchApi } from '@/lib/api';
import {
  buildAllDraftPicksWithOwnership,
  type DraftPickCoordinateKey,
  type DraftPickOwnershipEntry,
} from '@/lib/draftPickOwnership';
import {
  getBenchSizeFromPositionLimits,
  getRosterSizeFromPositionLimits,
} from '@/lib/draftSettings';
import type { SavedDraftPickTrades } from '@/server/draft/draftPickTradeCommands';

import type { ExistingDraft } from '../draftManagerHelpers';
import type { DraftManagerState } from './useDraftManager';

function coordinateKey(pick: DraftPickCoordinateKey): string {
  return `${pick.round}:${pick.originalSlot}`;
}

function parseCoordinateKey(key: string): DraftPickCoordinateKey {
  const [roundStr, slotStr] = key.split(':');
  return { round: Number(roundStr), originalSlot: Number(slotStr) };
}

/**
 * Displays active pre-draft pick swaps for all members and lets commissioners swap equal round
 * picks between two teams (or reset swaps) before the draft begins.
 */
export function DraftPickTradesSection({
  manager,
  existingDraft,
}: {
  manager: DraftManagerState;
  existingDraft: ExistingDraft;
}) {
  const titleId = useId();
  const teamASelectId = useId();
  const teamBSelectId = useId();
  const { league, draftSettings, isCommissioner, setExistingDraft, refreshDraftState } = manager;

  const canManageSwaps =
    isCommissioner && existingDraft.status === 'SCHEDULED' && existingDraft.order.length >= 2;
  const draftType = draftSettings.draftType === 'linear' ? 'LINEAR' : 'SNAKE';
  const fallbackRounds =
    getRosterSizeFromPositionLimits(draftSettings.positionLimits) +
    getBenchSizeFromPositionLimits(draftSettings.positionLimits);
  const totalRounds = existingDraft.totalRounds > 0 ? existingDraft.totalRounds : fallbackRounds;

  const orderWithSlots = useMemo(
    () =>
      existingDraft.order.map((team, index) => ({
        slot: index + 1,
        memberId: team.id,
        teamName: team.teamName,
      })),
    [existingDraft.order]
  );

  const teamNameById = useMemo(
    () => new Map(orderWithSlots.map((team) => [team.memberId, team.teamName])),
    [orderWithSlots]
  );

  const [fromMemberId, setFromMemberId] = useState<string>(() => orderWithSlots[0]?.memberId ?? '');
  const [toMemberId, setToMemberId] = useState<string>(() => orderWithSlots[1]?.memberId ?? '');
  const [fromSelected, setFromSelected] = useState<string[]>([]);
  const [toSelected, setToSelected] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const orderSignature = useMemo(
    () => orderWithSlots.map((team) => `${team.slot}:${team.memberId}`).join(','),
    [orderWithSlots]
  );
  const ownershipSignature = useMemo(
    () =>
      existingDraft.pickOwnerships
        .map((entry) => `${entry.round}:${entry.originalSlot}:${entry.ownerMemberId}`)
        .join(','),
    [existingDraft.pickOwnerships]
  );

  // Clear pending pick selections whenever the draft order or saved swaps change so stale
  // `round:originalSlot` coordinates cannot remain selected.
  useEffect(() => {
    setFromSelected([]);
    setToSelected([]);
  }, [orderSignature, ownershipSignature]);

  // Keep selected teams valid when draft order changes.
  useEffect(() => {
    if (orderWithSlots.length < 2) return;
    const validIds = new Set(orderWithSlots.map((team) => team.memberId));
    const nextFrom = validIds.has(fromMemberId) ? fromMemberId : orderWithSlots[0].memberId;
    const nextTo =
      validIds.has(toMemberId) && toMemberId !== nextFrom
        ? toMemberId
        : (orderWithSlots.find((team) => team.memberId !== nextFrom)?.memberId ?? '');
    if (nextFrom !== fromMemberId) {
      setFromMemberId(nextFrom);
      setFromSelected([]);
    }
    if (nextTo !== toMemberId) {
      setToMemberId(nextTo);
      setToSelected([]);
    }
  }, [orderWithSlots, fromMemberId, toMemberId]);

  const allPicks = useMemo(
    () =>
      buildAllDraftPicksWithOwnership({
        draftType,
        totalRounds,
        order: orderWithSlots,
        ownerships: existingDraft.pickOwnerships,
      }),
    [draftType, totalRounds, orderWithSlots, existingDraft.pickOwnerships]
  );

  const tradedPicks = useMemo(() => allPicks.filter((pick) => pick.isTraded), [allPicks]);
  const fromTeamPicks = useMemo(
    () => allPicks.filter((pick) => pick.ownerMemberId === fromMemberId),
    [allPicks, fromMemberId]
  );
  const toTeamPicks = useMemo(
    () => allPicks.filter((pick) => pick.ownerMemberId === toMemberId),
    [allPicks, toMemberId]
  );

  if (!canManageSwaps && tradedPicks.length === 0) {
    return null;
  }

  const toggleSelection = (key: string, setter: React.Dispatch<React.SetStateAction<string[]>>) => {
    setErrorMessage(null);
    setStatusMessage(null);
    setter((prev) => (prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key]));
  };

  const canSubmitSwap =
    !busy &&
    Boolean(fromMemberId) &&
    Boolean(toMemberId) &&
    fromMemberId !== toMemberId &&
    fromSelected.length > 0 &&
    fromSelected.length === toSelected.length;

  const handleSwap = async () => {
    if (!canSubmitSwap) return;
    setBusy(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const response = await fetchApi(`leagues/${league.id}/draft/pick-trades`, {
        method: 'POST',
        body: JSON.stringify({
          draftId: existingDraft.id,
          fromMemberId,
          toMemberId,
          fromPicks: fromSelected.map(parseCoordinateKey),
          toPicks: toSelected.map(parseCoordinateKey),
        }),
      });
      const saved = response.data as SavedDraftPickTrades | undefined;
      if (saved) {
        setExistingDraft({
          ...existingDraft,
          pickOwnerships: saved.pickOwnerships as DraftPickOwnershipEntry[],
          totalRounds: saved.totalRounds > 0 ? saved.totalRounds : existingDraft.totalRounds,
        });
      } else {
        await refreshDraftState();
      }
      const swappedCount = fromSelected.length;
      setFromSelected([]);
      setToSelected([]);
      setStatusMessage(
        `Swapped ${swappedCount} ${swappedCount === 1 ? 'pick' : 'picks'} between ${teamNameById.get(fromMemberId) ?? 'Team A'} and ${teamNameById.get(toMemberId) ?? 'Team B'}.`
      );
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "The pick swap wasn't saved. Try again."
      );
      await refreshDraftState();
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async () => {
    if (busy || existingDraft.pickOwnerships.length === 0) return;
    setBusy(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const response = await fetchApi(
        `leagues/${league.id}/draft/pick-trades?draftId=${encodeURIComponent(existingDraft.id)}`,
        { method: 'DELETE' }
      );
      const saved = response.data as SavedDraftPickTrades | undefined;
      setExistingDraft({
        ...existingDraft,
        pickOwnerships: saved?.pickOwnerships ?? [],
      });
      setFromSelected([]);
      setToSelected([]);
      setStatusMessage('Reset all pre-draft pick swaps to original draft slots.');
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "The pick swaps weren't reset. Try again."
      );
      await refreshDraftState();
    } finally {
      setBusy(false);
    }
  };

  const handleTeamAChange = (nextFromId: string) => {
    setFromMemberId(nextFromId);
    setFromSelected([]);
    setErrorMessage(null);
    setStatusMessage(null);
    if (nextFromId === toMemberId) {
      const fallback = orderWithSlots.find((team) => team.memberId !== nextFromId)?.memberId ?? '';
      setToMemberId(fallback);
      setToSelected([]);
    }
  };

  const handleTeamBChange = (nextToId: string) => {
    setToMemberId(nextToId);
    setToSelected([]);
    setErrorMessage(null);
    setStatusMessage(null);
    if (nextToId === fromMemberId) {
      const fallback = orderWithSlots.find((team) => team.memberId !== nextToId)?.memberId ?? '';
      setFromMemberId(fallback);
      setFromSelected([]);
    }
  };

  return (
    <section
      className="mt-6 border border-border bg-background p-5 max-md:border-x-0 max-md:border-b-0 max-md:bg-transparent max-md:px-0 max-md:pb-0"
      aria-labelledby={titleId}
    >
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h4 id={titleId} className="heading-card text-foreground">
              Pre-draft pick swaps
            </h4>
            {tradedPicks.length > 0 && (
              <span className={badgeStyles({ tone: 'neutral', size: 'xs', caps: false })}>
                {tradedPicks.length} traded {tradedPicks.length === 1 ? 'pick' : 'picks'}
              </span>
            )}
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            {canManageSwaps
              ? 'Swap equal numbers of round picks between two teams before the draft starts. Changing the draft order resets pre-draft pick swaps.'
              : 'Draft picks swapped before the draft began.'}
          </p>
        </div>
        {canManageSwaps && tradedPicks.length > 0 && (
          <button
            type="button"
            onClick={() => void handleReset()}
            disabled={busy}
            className={buttonStyles({ variant: 'outline', size: 'sm' })}
          >
            <RotateCcw aria-hidden="true" className="size-4" />
            <span>Reset swaps</span>
          </button>
        )}
      </div>

      {tradedPicks.length > 0 && (
        <ul
          aria-label="Traded draft picks"
          className="mb-4 divide-y divide-border border border-border bg-card"
        >
          {tradedPicks.map((pick) => {
            const ownerName = teamNameById.get(pick.ownerMemberId) ?? 'Unknown team';
            const originalName =
              teamNameById.get(pick.originalOwnerMemberId) ?? `Slot ${pick.originalSlot}`;
            return (
              <li
                key={coordinateKey(pick)}
                className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm"
              >
                <span className="font-medium tabular-nums text-foreground">
                  Round {pick.round} · Pick #{pick.overall}
                </span>
                <span className="text-muted-foreground">
                  <strong className="font-semibold text-foreground">{ownerName}</strong> (via{' '}
                  {originalName})
                </span>
              </li>
            );
          })}
        </ul>
      )}

      {canManageSwaps && totalRounds > 0 && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="border border-border bg-card p-3">
              <label
                htmlFor={teamASelectId}
                className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-muted-foreground"
              >
                Team A
              </label>
              <select
                id={teamASelectId}
                value={fromMemberId}
                onChange={(event) => handleTeamAChange(event.target.value)}
                disabled={busy}
                className={`h-11 w-full rounded-cut border border-input bg-background px-3 text-sm text-foreground ${focusOutline}`}
              >
                {orderWithSlots.map((team) => (
                  <option key={team.memberId} value={team.memberId}>
                    Slot {team.slot} · {team.teamName}
                  </option>
                ))}
              </select>
              <div
                role="group"
                aria-label={`Picks owned by ${teamNameById.get(fromMemberId) ?? 'Team A'}`}
                className="mt-3 grid max-h-48 grid-cols-2 gap-1.5 overflow-y-auto pr-1"
              >
                {fromTeamPicks.map((pick) => {
                  const key = coordinateKey(pick);
                  const checked = fromSelected.includes(key);
                  const originalName = pick.isTraded
                    ? teamNameById.get(pick.originalOwnerMemberId)
                    : null;
                  return (
                    <label
                      key={key}
                      className={`flex min-h-10 cursor-pointer items-center gap-2 rounded-cut border px-2.5 py-1.5 text-xs ${
                        checked
                          ? 'border-product-accent bg-accent text-foreground'
                          : 'border-border bg-background text-foreground hover:bg-muted'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={busy}
                        onChange={() => toggleSelection(key, setFromSelected)}
                        className="size-4 accent-primary"
                      />
                      <span className="min-w-0 truncate tabular-nums">
                        R{pick.round} (#{pick.overall})
                        {originalName ? ` · via ${originalName}` : ''}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="border border-border bg-card p-3">
              <label
                htmlFor={teamBSelectId}
                className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-muted-foreground"
              >
                Team B
              </label>
              <select
                id={teamBSelectId}
                value={toMemberId}
                onChange={(event) => handleTeamBChange(event.target.value)}
                disabled={busy}
                className={`h-11 w-full rounded-cut border border-input bg-background px-3 text-sm text-foreground ${focusOutline}`}
              >
                {orderWithSlots.map((team) => (
                  <option
                    key={team.memberId}
                    value={team.memberId}
                    disabled={team.memberId === fromMemberId}
                  >
                    Slot {team.slot} · {team.teamName}
                  </option>
                ))}
              </select>
              <div
                role="group"
                aria-label={`Picks owned by ${teamNameById.get(toMemberId) ?? 'Team B'}`}
                className="mt-3 grid max-h-48 grid-cols-2 gap-1.5 overflow-y-auto pr-1"
              >
                {toTeamPicks.map((pick) => {
                  const key = coordinateKey(pick);
                  const checked = toSelected.includes(key);
                  const originalName = pick.isTraded
                    ? teamNameById.get(pick.originalOwnerMemberId)
                    : null;
                  return (
                    <label
                      key={key}
                      className={`flex min-h-10 cursor-pointer items-center gap-2 rounded-cut border px-2.5 py-1.5 text-xs ${
                        checked
                          ? 'border-product-accent bg-accent text-foreground'
                          : 'border-border bg-background text-foreground hover:bg-muted'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={busy}
                        onChange={() => toggleSelection(key, setToSelected)}
                        className="size-4 accent-primary"
                      />
                      <span className="min-w-0 truncate tabular-nums">
                        R{pick.round} (#{pick.overall})
                        {originalName ? ` · via ${originalName}` : ''}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-muted-foreground">
              {fromSelected.length === 0 && toSelected.length === 0
                ? 'Select an equal number of picks from each team to swap.'
                : fromSelected.length === toSelected.length
                  ? `Ready to swap ${fromSelected.length} ${fromSelected.length === 1 ? 'pick' : 'picks'} each.`
                  : `Selected ${fromSelected.length} from Team A and ${toSelected.length} from Team B — counts must match.`}
            </p>
            <button
              type="button"
              onClick={() => void handleSwap()}
              disabled={!canSubmitSwap}
              className={buttonStyles({ variant: 'primary', size: 'sm' })}
            >
              <ArrowLeftRight aria-hidden="true" className="size-4" />
              <span>{busy ? 'Saving…' : 'Swap selected picks'}</span>
            </button>
          </div>
        </div>
      )}

      {statusMessage && (
        <p role="status" className="mt-3 text-xs font-medium text-primary">
          {statusMessage}
        </p>
      )}
      {errorMessage && (
        <p role="alert" className="mt-3 text-xs font-medium text-destructive-text">
          {errorMessage}
        </p>
      )}
    </section>
  );
}
