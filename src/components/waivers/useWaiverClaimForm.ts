import { useEffect, useMemo, useRef, useState } from 'react';

import { useConfirmDialog } from '@/components/ui/ConfirmDialog';
import { formatLeagueTime } from '@/lib/leagueTime';
import {
  compareFreeAgents,
  listFreeAgentPositions,
  matchesFreeAgentFilters,
} from '@/lib/waivers/freeAgentOrder';
import {
  normalizeCategories,
  readPlayerTeam,
  waiverPlayersQuery,
  type PlayerOption,
  type WaiverBudgetState,
  type WaiverClaimActions,
  type WaiverClaimSubmitResult,
  type WaiverFAABSystemProps,
  type WaiverPlayerPool,
  type WaiverSortKey,
} from './waiverHelpers';

type UseWaiverClaimFormOptions = Required<Pick<WaiverFAABSystemProps, 'userClaims'>> &
  Required<
    Pick<WaiverPlayerPool, 'availablePlayers' | 'rosterDropOptions' | 'selectedCategories'>
  > &
  Required<Pick<WaiverBudgetState, 'minimumBid' | 'pendingBids'>> &
  Pick<
    WaiverBudgetState,
    'currentBalance' | 'totalBudget' | 'waiverSystem' | 'waiverPriority' | 'balanceStatus'
  > &
  Pick<WaiverPlayerPool, 'initialPlayerId' | 'positions' | 'onSearchPlayers'> &
  Pick<WaiverFAABSystemProps, 'timeZone'> &
  Pick<WaiverClaimActions, 'onSubmitClaim' | 'onAddFreeAgent' | 'onCancelClaim'>;

/**
 * Waiver wire state: search, position filter and sort over the pool, the FAAB balance shown and
 * whether it blocks bidding, and the confirm-then-submit claim flow.
 */
export function useWaiverClaimForm({
  userClaims,
  availablePlayers,
  rosterDropOptions,
  selectedCategories,
  minimumBid,
  pendingBids,
  onSubmitClaim,
  onAddFreeAgent,
  onCancelClaim,
  currentBalance,
  totalBudget,
  waiverSystem,
  waiverPriority,
  balanceStatus = 'loaded',
  initialPlayerId,
  positions,
  onSearchPlayers,
  timeZone,
}: UseWaiverClaimFormOptions) {
  const [searchTerm, setSearchTerm] = useState('');
  const [positionFilter, setPositionFilter] = useState('ALL');
  const [sortBy, setSortBy] = useState<WaiverSortKey>('statlyZ');
  useEffect(() => {
    onSearchPlayers?.(waiverPlayersQuery({ search: searchTerm, position: positionFilter, sortBy }));
  }, [onSearchPlayers, positionFilter, searchTerm, sortBy]);
  const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(null);
  const { confirm, dialog: confirmDialog } = useConfirmDialog();
  const [dropPlayerId, setDropPlayerId] = useState('');
  const [bidAmount, setBidAmount] = useState(minimumBid);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<string | null>(null);
  const visibleCategories = useMemo(
    () => normalizeCategories(selectedCategories),
    [selectedCategories]
  );
  // The server applies the same filters and order to the whole pool; this keeps the loaded rows in
  // step while it answers.
  const loadedPlayers = useMemo(
    () => availablePlayers.map((player) => ({ ...player, club: readPlayerTeam(player) })),
    [availablePlayers]
  );
  const availablePositions = useMemo(
    () => ['ALL', ...(positions ?? listFreeAgentPositions(loadedPlayers))],
    [loadedPlayers, positions]
  );
  const filteredPlayers = useMemo(
    () =>
      loadedPlayers
        .filter((player) =>
          matchesFreeAgentFilters(player, { search: searchTerm, position: positionFilter })
        )
        .sort(compareFreeAgents(sortBy)),
    [loadedPlayers, positionFilter, searchTerm, sortBy]
  );
  const selectedPlayer = useMemo(
    () => availablePlayers.find((player) => player.id === selectedPlayerId) ?? null,
    [availablePlayers, selectedPlayerId]
  );
  const isFaab =
    waiverSystem === 'FAAB' ||
    (waiverSystem === undefined &&
      ((typeof totalBudget === 'number' && totalBudget > 0) || typeof currentBalance === 'number'));
  // Never stand the league budget in for a balance that did not load.
  // A league with no budget uses rolling priority; one whose settings never loaded is unknown.
  const hasBalance = typeof currentBalance === 'number';
  const balanceUnavailable =
    !hasBalance && balanceStatus !== 'loading' && (isFaab || balanceStatus === 'failed');
  const balanceLabel =
    balanceStatus === 'loading' && !hasBalance
      ? 'Loading…'
      : hasBalance
        ? `$${currentBalance}`
        : balanceUnavailable
          ? 'Unavailable'
          : 'Not used';
  const bidBlockedReason =
    balanceStatus === 'loading' && !hasBalance
      ? isFaab
        ? 'Loading your FAAB balance…'
        : 'Loading waiver settings…'
      : balanceStatus === 'failed'
        ? 'Waiver data is unavailable. Reload before claiming.'
        : isFaab && !hasBalance
          ? 'Your FAAB balance is unavailable. Reload before bidding.'
          : null;

  const handleBidChange = (value: number) => {
    setBidAmount(value);
    setSubmitError(null);
  };

  // The player page's link fills the form once. After that, or once the coach has chosen for
  // themselves, the link is spent: it never overrides a choice, Cancel or a finished claim.
  const spentLink = useRef<string | null>(null);

  const handleSelectPlayer = (playerId: string | null) => {
    spentLink.current = initialPlayerId ?? null;
    setSelectedPlayerId(playerId);
    setDropPlayerId('');
    setBidAmount(minimumBid);
    setSubmitError(null);
  };

  useEffect(() => {
    if (!initialPlayerId || spentLink.current === initialPlayerId) return;
    const player = availablePlayers.find((candidate) => candidate.id === initialPlayerId);
    if (!player) return;

    spentLink.current = initialPlayerId;
    setSelectedPlayerId(initialPlayerId);
    setSearchTerm(player.name);
    setDropPlayerId('');
    setBidAmount(minimumBid);
  }, [availablePlayers, initialPlayerId, minimumBid]);

  const handleSubmitClaim = async (player: PlayerOption) => {
    const dropPlayerName = rosterDropOptions.find((option) => option.id === dropPlayerId)?.name;
    const balanceAfterBid =
      isFaab && typeof currentBalance === 'number'
        ? currentBalance - pendingBids - bidAmount
        : null;
    // The server holds every pending bid against the balance, so it would refuse this one.
    if (balanceAfterBid !== null && balanceAfterBid < 0) {
      const canBid = balanceAfterBid + bidAmount;
      const held = pendingBids > 0;
      setSubmitError(
        canBid > 0
          ? `You can bid up to $${canBid}.${held ? ` Your pending bids hold the other $${pendingBids}.` : ''}`
          : `You have no FAAB left to bid.${held ? ` Your pending bids hold $${pendingBids}.` : ''}`
      );
      return;
    }
    const confirmed = await confirm({
      title: isFaab ? `Bid $${bidAmount} on ${player.name}?` : `Claim ${player.name}?`,
      description: [
        dropPlayerName
          ? `${dropPlayerName} will be dropped if the claim succeeds.`
          : 'No player will be dropped.',
        balanceAfterBid === null
          ? null
          : pendingBids > 0
            ? `FAAB left if this and your pending bids all win: $${balanceAfterBid}.`
            : `FAAB left after this bid: $${balanceAfterBid}.`,
        !isFaab && typeof waiverPriority === 'number'
          ? `Uses your #${waiverPriority} waiver priority.`
          : null,
        'Claims are decided at 6 am Melbourne time, usually within two days.',
      ]
        .filter(Boolean)
        .join(' '),
      confirmLabel: isFaab ? 'Place bid' : 'Submit claim',
    });
    if (!confirmed || !onSubmitClaim) return;

    setSubmitting(true);
    setSubmitError(null);
    setConfirmation(null);
    let result: WaiverClaimSubmitResult;
    try {
      result = await onSubmitClaim({
        playerId: player.id,
        playerName: player.name,
        playerPosition: player.position || '',
        playerTeam: readPlayerTeam(player),
        action: 'add',
        dropPlayerId: dropPlayerId || undefined,
        dropPlayerName,
        ...(isFaab ? { bidAmount } : {}),
        priority: userClaims.length + 1,
        status: 'pending',
        submittedAt: new Date(),
        userId: '',
        userName: 'You',
      });
    } catch {
      result = { ok: false, error: 'Failed to submit waiver claim' };
    } finally {
      setSubmitting(false);
    }

    if (!result.ok) {
      setSubmitError(result.error);
      return;
    }
    const stored = result.claim;
    setConfirmation(
      [
        `Claim stored: ${stored.playerName}`,
        typeof stored.bidAmount === 'number' ? `, bid $${stored.bidAmount}` : '',
        stored.dropPlayerName ? `, drop ${stored.dropPlayerName}` : '',
        '.',
        stored.settlesAt ? ` Decision due ${formatLeagueTime(stored.settlesAt, timeZone)}.` : '',
      ].join('')
    );
    handleSelectPlayer(null);
  };

  const handleAddFreeAgent = async (player: PlayerOption) => {
    if (!onAddFreeAgent) return;
    const dropPlayerName = rosterDropOptions.find((option) => option.id === dropPlayerId)?.name;
    const confirmed = await confirm({
      title: `Add ${player.name} as a free agent?`,
      description: dropPlayerName
        ? `${player.name} will be added immediately and ${dropPlayerName} will be dropped.`
        : `${player.name} will be added to your roster immediately.`,
      confirmLabel: 'Add player',
    });
    if (!confirmed) return;

    setSubmitting(true);
    setSubmitError(null);
    setConfirmation(null);
    let result: WaiverClaimSubmitResult;
    try {
      result = await onAddFreeAgent({
        playerId: player.id,
        playerName: player.name,
        dropPlayerId: dropPlayerId || undefined,
        dropPlayerName,
      });
    } catch {
      result = { ok: false, error: 'Failed to add free agent' };
    } finally {
      setSubmitting(false);
    }

    if (!result.ok) {
      setSubmitError(result.error);
      return;
    }
    setConfirmation(
      dropPlayerName
        ? `Added ${player.name} and dropped ${dropPlayerName}.`
        : `Added ${player.name} to your roster.`
    );
    handleSelectPlayer(null);
  };

  const handleCancelClaim = async (claimId: string) => {
    if (!onCancelClaim) return;
    const claim = userClaims.find((candidate) => candidate.id === claimId);
    const bidText =
      claim && typeof claim.bidAmount === 'number'
        ? ` ($${claim.bidAmount.toLocaleString('en-AU')} bid)`
        : '';
    const confirmed = await confirm({
      title: claim ? `Cancel waiver claim for ${claim.playerName}?` : 'Cancel this waiver claim?',
      description: claim
        ? `Your pending claim for ${claim.playerName}${bidText} will be removed and cannot be undone.`
        : 'This pending waiver claim will be removed and cannot be undone.',
      confirmLabel: 'Cancel claim',
      cancelLabel: 'Keep claim',
      tone: 'danger',
    });
    if (!confirmed) return;
    setConfirmation(null);
    await onCancelClaim(claimId);
  };

  return {
    handleCancelClaim,
    confirmDialog,
    searchTerm,
    setSearchTerm,
    positionFilter,
    setPositionFilter,
    sortBy,
    setSortBy,
    visibleCategories,
    availablePositions,
    filteredPlayers,
    selectedPlayer,
    dropPlayerId,
    setDropPlayerId,
    bidAmount,
    handleBidChange,
    submitting,
    submitError,
    confirmation,
    isFaab,
    balanceLabel,
    bidBlockedReason,
    handleSelectPlayer,
    handleSubmitClaim,
    handleAddFreeAgent,
  };
}
