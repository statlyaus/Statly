import { useEffect, useMemo, useState } from 'react';

import { useConfirmDialog } from '@/components/ui/ConfirmDialog';
import {
  getSortValue,
  normalizeCategories,
  readPlayerTeam,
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
  Required<Pick<WaiverBudgetState, 'minimumBid'>> &
  Pick<
    WaiverBudgetState,
    'currentBalance' | 'totalBudget' | 'waiverSystem' | 'waiverPriority' | 'balanceStatus'
  > &
  Pick<WaiverPlayerPool, 'initialPlayerId' | 'onSearchPlayers'> &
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
  onSubmitClaim,
  onAddFreeAgent,
  onCancelClaim,
  currentBalance,
  totalBudget,
  waiverSystem,
  waiverPriority,
  balanceStatus = 'loaded',
  initialPlayerId,
  onSearchPlayers,
}: UseWaiverClaimFormOptions) {
  const [searchTerm, setSearchTerm] = useState('');
  useEffect(() => {
    onSearchPlayers?.(searchTerm.trim());
  }, [onSearchPlayers, searchTerm]);
  const [positionFilter, setPositionFilter] = useState('ALL');
  const [sortBy, setSortBy] = useState<WaiverSortKey>('statlyZ');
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
  const availablePositions = useMemo(() => {
    const positions = new Set(
      availablePlayers
        .map((player) => player.position)
        .filter((position): position is string => Boolean(position))
    );
    return ['ALL', ...Array.from(positions).sort()];
  }, [availablePlayers]);
  const filteredPlayers = useMemo(() => {
    const normalizedSearch = searchTerm.trim().toLowerCase();
    const filtered = availablePlayers.filter((player) => {
      const team = readPlayerTeam(player);
      const matchesSearch =
        normalizedSearch.length === 0 ||
        player.name.toLowerCase().includes(normalizedSearch) ||
        team.toLowerCase().includes(normalizedSearch) ||
        (player.position || '').toLowerCase().includes(normalizedSearch);
      const matchesPosition = positionFilter === 'ALL' || player.position === positionFilter;

      return matchesSearch && matchesPosition;
    });

    return filtered.sort((a, b) => {
      const aValue = getSortValue(a, sortBy);
      const bValue = getSortValue(b, sortBy);
      if (aValue < bValue) return sortBy === 'statlyZ' ? 1 : -1;
      if (aValue > bValue) return sortBy === 'statlyZ' ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
  }, [availablePlayers, positionFilter, searchTerm, sortBy]);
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

  const handleSelectPlayer = (playerId: string | null) => {
    setSelectedPlayerId(playerId);
    setDropPlayerId('');
    setBidAmount(minimumBid);
    setSubmitError(null);
  };

  useEffect(() => {
    if (!initialPlayerId || selectedPlayerId === initialPlayerId) return;
    const player = availablePlayers.find((candidate) => candidate.id === initialPlayerId);
    if (!player) return;

    setSelectedPlayerId(initialPlayerId);
    setSearchTerm(player.name);
    setDropPlayerId('');
    setBidAmount(minimumBid);
  }, [availablePlayers, initialPlayerId, minimumBid, selectedPlayerId]);

  const handleSubmitClaim = async (player: PlayerOption) => {
    const dropPlayerName = rosterDropOptions.find((option) => option.id === dropPlayerId)?.name;
    const balanceAfterBid =
      isFaab && typeof currentBalance === 'number' ? currentBalance - bidAmount : null;
    const confirmed = await confirm({
      title: isFaab ? `Bid $${bidAmount} on ${player.name}?` : `Claim ${player.name}?`,
      description: [
        dropPlayerName
          ? `${dropPlayerName} will be dropped if the claim succeeds.`
          : 'No player will be dropped.',
        balanceAfterBid === null ? null : `FAAB left after this bid: $${balanceAfterBid}.`,
        !isFaab && typeof waiverPriority === 'number'
          ? `Uses your #${waiverPriority} waiver priority.`
          : null,
        'Claims are processed automatically at 6 am Melbourne time.',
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
    setBidAmount,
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
