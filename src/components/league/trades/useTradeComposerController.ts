'use client';

import { useEffect, useReducer, useRef, useState } from 'react';

import type { TradeTeamDto } from '@/server/leagues/trades/tradeContracts';
import type { LeaguePlayerStatDatasetDto } from '@/types/leaguePlayerStats';

import {
  clearTradeComposerDraft,
  createTradeComposerState,
  getSelectedPlayers,
  isTradeSelectionComplete,
  readTradeComposerDraft,
  tradeComposerReducer,
  writeTradeComposerDraft,
} from './tradeComposerState';
import { getSquadLimitProblem } from './tradeSquadLimit';
import { buildTradeVerdict } from './tradeVerdict';

export interface TradeComposerSubmission {
  recipientMemberId: string;
  sendingPlayerIds: string[];
  receivingPlayerIds: string[];
  message?: string;
}

interface UseTradeComposerControllerOptions {
  leagueId?: string;
  teams: TradeTeamDto[];
  playerStats: LeaguePlayerStatDatasetDto;
  rosterCapacity: number;
  initialPartnerMemberId?: string | null;
  initialPlayerId?: string | null;
  counterPartnerMemberId?: string | null;
  counterSendingPlayerIds?: readonly string[];
  counterReceivingPlayerIds?: readonly string[];
  onSubmit: (submission: TradeComposerSubmission) => Promise<boolean>;
}

function arePlayerIdsEqual(left: readonly string[], right: readonly string[]): boolean {
  return left.length === right.length && left.every((playerId, index) => playerId === right[index]);
}

export function useTradeComposerController({
  leagueId,
  teams,
  playerStats,
  rosterCapacity,
  initialPartnerMemberId,
  initialPlayerId,
  counterPartnerMemberId,
  counterSendingPlayerIds,
  counterReceivingPlayerIds,
  onSubmit,
}: UseTradeComposerControllerOptions) {
  const viewerTeam = teams.find((team) => team.isViewer) ?? null;
  const partners = teams.filter((team) => !team.isViewer);
  const isCounter = Boolean(counterPartnerMemberId);
  const requestedPlayerOwner = initialPlayerId
    ? teams.find((team) => team.players.some((player) => player.id === initialPlayerId))
    : null;
  const counterPartner = counterPartnerMemberId
    ? partners.find((team) => team.memberId === counterPartnerMemberId)
    : null;
  const requestedPlayerPartner =
    requestedPlayerOwner && !requestedPlayerOwner.isViewer ? requestedPlayerOwner : null;
  const hintedPartner = initialPartnerMemberId
    ? partners.find((team) => team.memberId === initialPartnerMemberId)
    : null;
  const preferredPartnerId =
    (isCounter
      ? counterPartner?.memberId
      : (requestedPlayerPartner?.memberId ?? hintedPartner?.memberId ?? partners[0]?.memberId)) ??
    '';
  const initialSendingPlayerId =
    !isCounter && initialPlayerId && requestedPlayerOwner?.isViewer ? initialPlayerId : null;
  const initialReceivingPlayerId =
    !isCounter && initialPlayerId && requestedPlayerPartner?.memberId === preferredPartnerId
      ? initialPlayerId
      : null;
  const savedDraft =
    !isCounter && !initialPlayerId && !initialPartnerMemberId
      ? readTradeComposerDraft(leagueId)
      : null;
  const savedPartnerValid = Boolean(
    savedDraft?.partnerId && partners.some((team) => team.memberId === savedDraft.partnerId)
  );
  const deepLinkInitialization = {
    partnerId: savedPartnerValid ? savedDraft!.partnerId : preferredPartnerId,
    sendingPlayerIds: isCounter
      ? [...(counterSendingPlayerIds ?? [])]
      : savedDraft
        ? savedDraft.sendingPlayerIds
        : initialSendingPlayerId
          ? [initialSendingPlayerId]
          : [],
    receivingPlayerIds: isCounter
      ? [...(counterReceivingPlayerIds ?? [])]
      : savedDraft && savedPartnerValid
        ? savedDraft.receivingPlayerIds
        : initialReceivingPlayerId
          ? [initialReceivingPlayerId]
          : [],
    message: savedDraft?.message ?? '',
  };

  const [state, dispatch] = useReducer(
    tradeComposerReducer,
    deepLinkInitialization,
    createTradeComposerState
  );
  const [validationError, setValidationError] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const reviewHeadingRef = useRef<HTMLHeadingElement>(null);
  const reviewButtonRef = useRef<HTMLButtonElement>(null);
  const pendingFocusRef = useRef<'review-heading' | 'review-button' | null>(null);
  const lastInitializationRef = useRef({
    counterPartnerMemberId,
    playerId: initialPlayerId,
    ownerMemberId: initialPartnerMemberId,
  });

  const initializationChanged = isCounter
    ? counterPartnerMemberId !== lastInitializationRef.current.counterPartnerMemberId
    : Boolean(lastInitializationRef.current.counterPartnerMemberId) ||
      initialPlayerId !== lastInitializationRef.current.playerId ||
      initialPartnerMemberId !== lastInitializationRef.current.ownerMemberId;
  const statePartnerIsValid = partners.some((team) => team.memberId === state.partnerId);
  const needsPartnerReconciliation =
    !isCounter &&
    !initializationChanged &&
    Boolean(preferredPartnerId) &&
    state.partnerId !== preferredPartnerId &&
    !statePartnerIsValid;
  const composerState = initializationChanged
    ? createTradeComposerState(deepLinkInitialization)
    : needsPartnerReconciliation
      ? tradeComposerReducer(state, { type: 'selectPartner', partnerId: preferredPartnerId })
      : state;
  const partner = partners.find((team) => team.memberId === composerState.partnerId) ?? null;
  const viewerPlayerIds = new Set(viewerTeam?.players.map((player) => player.id) ?? []);
  const partnerPlayerIds = new Set(partner?.players.map((player) => player.id) ?? []);
  const validSendingPlayerIds = composerState.sendingPlayerIds.filter((playerId) =>
    viewerPlayerIds.has(playerId)
  );
  const validReceivingPlayerIds = composerState.receivingPlayerIds.filter((playerId) =>
    partnerPlayerIds.has(playerId)
  );
  const selectionComplete = isTradeSelectionComplete({
    ...composerState,
    sendingPlayerIds: validSendingPlayerIds,
    receivingPlayerIds: validReceivingPlayerIds,
  });
  const sendingPlayers = getSelectedPlayers(viewerTeam?.players ?? [], validSendingPlayerIds);
  const receivingPlayers = getSelectedPlayers(partner?.players ?? [], validReceivingPlayerIds);
  const verdict = buildTradeVerdict(validSendingPlayerIds, validReceivingPlayerIds, playerStats);
  const squadLimitProblem =
    selectionComplete && viewerTeam && partner
      ? getSquadLimitProblem({
          viewerTeam,
          partnerTeam: partner,
          sendingCount: validSendingPlayerIds.length,
          receivingCount: validReceivingPlayerIds.length,
          capacity: rosterCapacity,
        })
      : null;

  useEffect(() => {
    if (initializationChanged) {
      lastInitializationRef.current = {
        counterPartnerMemberId,
        playerId: initialPlayerId,
        ownerMemberId: initialPartnerMemberId,
      };
      dispatch({
        type: 'initializeDeepLink',
        partnerId: preferredPartnerId,
        sendingPlayerIds: isCounter
          ? [...(counterSendingPlayerIds ?? [])]
          : initialSendingPlayerId
            ? [initialSendingPlayerId]
            : [],
        receivingPlayerIds: isCounter
          ? [...(counterReceivingPlayerIds ?? [])]
          : initialReceivingPlayerId
            ? [initialReceivingPlayerId]
            : [],
      });
      return;
    }

    if (needsPartnerReconciliation) {
      dispatch({ type: 'selectPartner', partnerId: preferredPartnerId });
    }
  }, [
    counterPartnerMemberId,
    counterReceivingPlayerIds,
    counterSendingPlayerIds,
    initialPartnerMemberId,
    initialPlayerId,
    initialReceivingPlayerId,
    initialSendingPlayerId,
    initializationChanged,
    isCounter,
    needsPartnerReconciliation,
    preferredPartnerId,
  ]);

  useEffect(() => {
    if (
      initializationChanged ||
      needsPartnerReconciliation ||
      (arePlayerIdsEqual(state.sendingPlayerIds, validSendingPlayerIds) &&
        arePlayerIdsEqual(state.receivingPlayerIds, validReceivingPlayerIds))
    ) {
      return;
    }
    dispatch({
      type: 'syncSelections',
      sendingPlayerIds: validSendingPlayerIds,
      receivingPlayerIds: validReceivingPlayerIds,
    });
  }, [
    initializationChanged,
    needsPartnerReconciliation,
    state.receivingPlayerIds,
    state.sendingPlayerIds,
    validReceivingPlayerIds,
    validSendingPlayerIds,
  ]);

  const hasUnsavedDraft =
    validSendingPlayerIds.length > 0 ||
    validReceivingPlayerIds.length > 0 ||
    composerState.message.trim().length > 0;

  useEffect(() => {
    if (!leagueId || isCounter) return;
    writeTradeComposerDraft(leagueId, {
      partnerId: composerState.partnerId,
      sendingPlayerIds: validSendingPlayerIds,
      receivingPlayerIds: validReceivingPlayerIds,
      message: composerState.message,
    });
  }, [
    composerState.message,
    composerState.partnerId,
    isCounter,
    leagueId,
    validReceivingPlayerIds,
    validSendingPlayerIds,
  ]);

  useEffect(() => {
    if (!hasUnsavedDraft) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [hasUnsavedDraft]);

  useEffect(() => {
    if (pendingFocusRef.current === 'review-heading' && composerState.step === 'review') {
      reviewHeadingRef.current?.focus();
      pendingFocusRef.current = null;
      return;
    }
    if (pendingFocusRef.current === 'review-button' && composerState.step === 'edit') {
      reviewButtonRef.current?.focus();
      pendingFocusRef.current = null;
    }
  }, [composerState.step]);

  function showReview(): void {
    setValidationError(null);
    if (!composerState.partnerId) {
      setValidationError('Pick a team to trade with.');
      return;
    }
    if (!selectionComplete) {
      setValidationError('Pick at least one player from each side.');
      return;
    }
    pendingFocusRef.current = 'review-heading';
    dispatch({ type: 'review' });
  }

  function returnToEdit(): void {
    pendingFocusRef.current = 'review-button';
    dispatch({ type: 'edit' });
  }

  async function submitReview(): Promise<void> {
    setValidationError(null);
    if (!composerState.partnerId || !selectionComplete) {
      setValidationError('A player in this trade has changed. Edit it and check again.');
      return;
    }
    // A squad can fill while the offer is being reviewed.
    if (squadLimitProblem) {
      setValidationError(squadLimitProblem);
      return;
    }

    const saved = await onSubmit({
      recipientMemberId: composerState.partnerId,
      sendingPlayerIds: validSendingPlayerIds,
      receivingPlayerIds: validReceivingPlayerIds,
      message: composerState.message.trim() || undefined,
    });
    if (saved) {
      clearTradeComposerDraft(leagueId);
      dispatch({ type: 'reset' });
    }
  }

  return {
    viewerTeam,
    partners,
    isCounter,
    counterPartner,
    partner,
    composerState,
    dispatch,
    validSendingPlayerIds,
    validReceivingPlayerIds,
    selectionComplete,
    sendingPlayers,
    receivingPlayers,
    verdict,
    squadLimitProblem,
    validationError,
    setValidationError,
    sheetOpen,
    setSheetOpen,
    reviewHeadingRef,
    reviewButtonRef,
    showReview,
    returnToEdit,
    submitReview,
  };
}
