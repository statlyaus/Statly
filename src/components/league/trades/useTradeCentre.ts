import { useEffect, useRef, useState, useTransition } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';

import { REQUEST_FAILED_MESSAGE } from '@/lib/api';
import { authenticatedFetch } from '@/lib/authenticatedFetch';
import type {
  LeagueTradeCentreSnapshot,
  LeagueTradeDto,
  TradeActionName,
  TradeView,
} from '@/server/leagues/trades/tradeContracts';

import { useConfirmDialog } from '@/components/ui/ConfirmDialog';

import type { TradeComposerSubmission } from './TradeComposer';
import { clearTradeComposerDraft } from './tradeComposerState';
import { useTradeCentreLiveRefresh } from './useTradeCentreLiveRefresh';
import { getTradeAcceptanceSummary, getTradeRulesForOffer } from './tradeRulePresentation';
import { createIdempotencyKey, toTradeOutcome, type TradeOutcome } from './tradeCentreCommands';

interface UseTradeCentreOptions {
  leagueId: string;
  currentUserId?: string;
  snapshot: LeagueTradeCentreSnapshot | null;
  requestedPlayerId?: string | null;
  ownerMemberId?: string | null;
}

/**
 * Trade centre state: offers or composer, the view tabs in the URL, and every trade command,
 * each sent once with an idempotency key and answered with the status the server stored.
 */
export function useTradeCentre({
  leagueId,
  currentUserId,
  snapshot,
  requestedPlayerId,
  ownerMemberId,
}: UseTradeCentreOptions) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [isNavigating, startNavigation] = useTransition();
  const [pendingTradeId, setPendingTradeId] = useState<string | null>(null);
  const [isComposerSubmitting, setIsComposerSubmitting] = useState(false);
  const [counterTrade, setCounterTrade] = useState<LeagueTradeDto | null>(null);
  const [workspaceMode, setWorkspaceMode] = useState<'offers' | 'compose'>(() =>
    requestedPlayerId || ownerMemberId ? 'compose' : 'offers'
  );
  const [composerFocusRequest, setComposerFocusRequest] = useState(0);
  const [composerError, setComposerError] = useState<string | null>(null);
  const [mutationError, setMutationError] = useState<string | null>(null);
  const { confirm, requestText, dialog: confirmDialog } = useConfirmDialog();
  const [outcome, setOutcome] = useState<TradeOutcome | null>(null);
  // The pages before this one, for the view they belong to: Back can return to another view.
  const [pageTrail, setPageTrail] = useState<{
    view: TradeView | null;
    cursors: Array<string | undefined>;
  }>({ view: null, cursors: [] });
  // The link that opened the composer fills it once. After that the saved draft does.
  const composerLink = `${requestedPlayerId ?? ''}|${ownerMemberId ?? ''}`;
  const [usedComposerLink, setUsedComposerLink] = useState<string | null>(null);
  // The panel stays mounted when a notice opens another trade, so what was said about the last one
  // goes, and an open composer gives way. Its draft is kept.
  const focusedTradeId = snapshot?.focusedTradeId;
  const [lastFocusedTradeId, setLastFocusedTradeId] = useState(focusedTradeId);
  if (focusedTradeId !== lastFocusedTradeId) {
    setLastFocusedTradeId(focusedTradeId);
    if (focusedTradeId) {
      setOutcome(null);
      setMutationError(null);
      setPageTrail({ view: null, cursors: [] });
      setCounterTrade(null);
      setWorkspaceMode('offers');
    }
  }
  const composerHeadingRef = useRef<HTMLHeadingElement>(null);
  const offersHeadingRef = useRef<HTMLHeadingElement>(null);
  const commandKeysRef = useRef(new Map<string, string>());
  // The server renders the snapshot from Prisma, so a refresh is the catch-up: live on each trade
  // event and reconnect, or by polling the viewer's trade revision when no Socket.IO room delivers.
  useTradeCentreLiveRefresh({
    leagueId,
    currentUserId,
    revision: snapshot?.revision ?? null,
    onChange: () => router.refresh(),
  });

  useEffect(() => {
    if (composerFocusRequest === 0) return;
    if (workspaceMode === 'compose') composerHeadingRef.current?.focus();
    else offersHeadingRef.current?.focus();
  }, [composerFocusRequest, workspaceMode]);

  const currentCursor = searchParams?.get('tradeCursor') ?? undefined;
  const hasPreviousPage = Boolean(currentCursor);

  function navigateToView(
    view: TradeView,
    cursor?: string,
    options?: { direction?: 'next' | 'previous'; keepOutcome?: boolean }
  ): void {
    const next = new URLSearchParams(searchParams?.toString());
    next.set('tab', 'trades');
    next.set('tradeView', view);
    // The links that open one trade or start one; left in, a reload would open it again.
    for (const key of ['tradeId', 'playerId', 'ownerMemberId']) next.delete(key);
    if (cursor) next.set('tradeCursor', cursor);
    else next.delete('tradeCursor');
    const trail = pageTrail.view === view ? pageTrail.cursors : [];
    if (options?.direction === 'next') {
      setPageTrail({ view, cursors: [...trail, currentCursor] });
    } else if (options?.direction === 'previous') {
      setPageTrail({ view, cursors: trail.slice(0, -1) });
    } else {
      setPageTrail({ view, cursors: [] });
    }
    setComposerError(null);
    setMutationError(null);
    if (!options?.keepOutcome) setOutcome(null);
    const href = `${pathname}?${next.toString()}`;
    // A view is a place Back returns to. A page of one is not.
    startNavigation(() =>
      options?.direction
        ? router.replace(href, { scroll: false })
        : router.push(href, { scroll: false })
    );
  }

  function navigateToPreviousPage(view: TradeView): void {
    const previousCursor = pageTrail.view === view ? pageTrail.cursors.at(-1) : undefined;
    navigateToView(view, previousCursor, { direction: 'previous' });
  }

  async function postCommand(
    path: string,
    body: Record<string, unknown>,
    action: TradeActionName | 'propose',
    setRequestError: (message: string | null) => void = setMutationError
  ): Promise<boolean> {
    setRequestError(null);
    setOutcome(null);
    try {
      const response = await authenticatedFetch(
        path,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        },
        currentUserId
      );
      const payload = (await response.json().catch(() => null)) as {
        error?: string;
        status?: string;
      } | null;
      if (!response.ok) {
        throw new Error(payload?.error || REQUEST_FAILED_MESSAGE);
      }
      setOutcome(toTradeOutcome(action, payload?.status));
      router.refresh();
      return true;
    } catch (error) {
      setRequestError(
        error instanceof Error ? error.message : "That didn't go through. Try again."
      );
      return false;
    }
  }

  async function submitComposer(submission: TradeComposerSubmission): Promise<boolean> {
    setMutationError(null);
    setIsComposerSubmitting(true);
    try {
      if (counterTrade) {
        const commandSignature = JSON.stringify({
          command: 'counter',
          tradeId: counterTrade.id,
          version: counterTrade.version,
          submission,
        });
        const saved = await postCommand(
          `/api/leagues/${encodeURIComponent(leagueId)}/trades/${encodeURIComponent(counterTrade.id)}/actions`,
          {
            action: 'counter',
            expectedVersion: counterTrade.version,
            sendingPlayerIds: submission.sendingPlayerIds,
            receivingPlayerIds: submission.receivingPlayerIds,
            message: submission.message,
            idempotencyKey: getCommandKey(commandSignature, 'counter'),
          },
          'counter',
          setComposerError
        );
        if (saved) {
          commandKeysRef.current.delete(commandSignature);
          setCounterTrade(null);
          showOffers();
          navigateToView('sent', undefined, { keepOutcome: true });
        }
        return saved;
      }

      const commandSignature = JSON.stringify({ command: 'proposal', submission });
      const saved = await postCommand(
        `/api/leagues/${encodeURIComponent(leagueId)}/trades`,
        {
          ...submission,
          idempotencyKey: getCommandKey(commandSignature, 'proposal'),
        },
        'propose',
        setComposerError
      );
      if (saved) {
        commandKeysRef.current.delete(commandSignature);
        clearTradeComposerDraft(leagueId);
        showOffers();
        // Where the new offer is listed.
        navigateToView('sent', undefined, { keepOutcome: true });
      }
      return saved;
    } finally {
      setIsComposerSubmitting(false);
    }
  }

  async function handleAction(
    trade: LeagueTradeDto,
    action: Exclude<TradeActionName, 'counter'>
  ): Promise<void> {
    if (action === 'accept' || action === 'approve') {
      const confirmed = await confirm(
        action === 'accept'
          ? {
              title: 'Accept this trade?',
              description: snapshot
                ? getTradeAcceptanceSummary(acceptanceRules(snapshot, trade))
                : undefined,
              confirmLabel: 'Accept trade',
            }
          : {
              title: 'Approve this trade?',
              description: 'The players swap straight away.',
              confirmLabel: 'Approve trade',
            }
      );
      if (!confirmed) return;
    }

    if (action === 'decline' || action === 'withdraw' || action === 'veto') {
      const copy =
        action === 'decline'
          ? {
              title: 'Decline this trade?',
              description: 'This closes the trade offer and cannot be undone.',
              confirmLabel: 'Decline trade',
            }
          : action === 'withdraw'
            ? {
                title: 'Withdraw this trade?',
                description: 'This closes the trade offer and cannot be undone.',
                confirmLabel: 'Withdraw trade',
              }
            : trade.currentOffer.reviewMode === 'veto'
              ? {
                  title: 'Vote to veto this trade?',
                  description: `Cast your veto vote (${trade.currentOffer.vetoCount + 1} of ${trade.currentOffer.vetoThreshold} needed to cancel the trade). This vote cannot be undone.`,
                  confirmLabel: 'Cast veto vote',
                }
              : {
                  title: 'Veto this trade?',
                  description: 'This closes the trade offer and cannot be undone.',
                  confirmLabel: 'Veto trade',
                };
      const confirmed = await confirm({
        ...copy,
        tone: 'danger',
      });
      if (!confirmed) return;
    }

    let reason: string | undefined;
    if (action === 'reject') {
      const response = await requestText({
        title: 'Reject this trade?',
        description: 'Both teams see your reason.',
        inputLabel: 'Reason',
        required: true,
        confirmLabel: 'Reject trade',
        tone: 'danger',
      });
      if (response === null) return;
      reason = response.trim();
      if (!reason) {
        setMutationError('Add a reason to reject.');
        return;
      }
    }

    setComposerError(null);
    setPendingTradeId(trade.id);
    try {
      const commandSignature = JSON.stringify({
        command: action,
        tradeId: trade.id,
        version: trade.version,
        reason: reason ?? null,
      });
      const saved = await postCommand(
        `/api/leagues/${encodeURIComponent(leagueId)}/trades/${encodeURIComponent(trade.id)}/actions`,
        {
          action,
          expectedVersion: trade.version,
          idempotencyKey: getCommandKey(commandSignature, action),
          ...(reason ? { reason } : {}),
        },
        action
      );
      if (saved) {
        commandKeysRef.current.delete(commandSignature);
        // The card, and the button that had focus, may leave this view.
        requestWorkspaceHeadingFocus();
      }
    } finally {
      setPendingTradeId(null);
    }
  }

  function startCounter(trade: LeagueTradeDto): void {
    setOutcome(null);
    setComposerError(null);
    setMutationError(null);
    setCounterTrade(trade);
    setWorkspaceMode('compose');
    requestWorkspaceHeadingFocus();
  }

  function cancelCounter(): void {
    setComposerError(null);
    setCounterTrade(null);
    showOffers();
  }

  function openComposer(): void {
    setOutcome(null);
    setComposerError(null);
    setMutationError(null);
    setCounterTrade(null);
    setWorkspaceMode('compose');
    requestWorkspaceHeadingFocus();
  }

  /** Back to the list. A half-built trade stays saved: Clear is what throws one away. */
  function showOffers(): void {
    setUsedComposerLink(composerLink);
    setComposerError(null);
    setCounterTrade(null);
    setWorkspaceMode('offers');
    requestWorkspaceHeadingFocus();
    // The link that opened the composer has done its job: left in the address, a reload or a shared
    // link would open the composer again.
    if (searchParams?.has('playerId') || searchParams?.has('ownerMemberId')) {
      const next = new URLSearchParams(searchParams.toString());
      next.delete('playerId');
      next.delete('ownerMemberId');
      window.history.replaceState(null, '', `${pathname}?${next.toString()}`);
    }
  }

  function requestWorkspaceHeadingFocus(): void {
    setComposerFocusRequest((request) => request + 1);
  }

  function getCommandKey(signature: string, command: string): string {
    const existing = commandKeysRef.current.get(signature);
    if (existing) return existing;
    const created = createIdempotencyKey(command);
    commandKeysRef.current.set(signature, created);
    return created;
  }

  return {
    router,
    isNavigating,
    pendingTradeId,
    isComposerSubmitting,
    counterTrade,
    workspaceMode,
    composerError,
    mutationError,
    confirmDialog,
    outcome,
    composerLinkUsed: usedComposerLink === composerLink,
    composerHeadingRef,
    offersHeadingRef,
    hasPreviousPage,
    navigateToView,
    navigateToPreviousPage,
    submitComposer,
    handleAction,
    startCounter,
    cancelCounter,
    openComposer,
    showOffers,
  };
}

/** The review this offer gets if it is accepted now: its own terms and its own two teams. */
function acceptanceRules(snapshot: LeagueTradeCentreSnapshot, trade: LeagueTradeDto) {
  const offer = trade.currentOffer;
  const parties = [trade.memberOne.memberId, trade.memberTwo.memberId];
  return getTradeRulesForOffer(
    {
      ...snapshot.rules,
      reviewMode: offer.reviewMode,
      reviewHours: offer.reviewHours,
      vetoThreshold: offer.vetoThreshold,
    },
    {
      commissionerIsParty: snapshot.teams.some(
        (team) => team.isCommissioner && parties.includes(team.memberId)
      ),
      eligibleVoters: snapshot.teams.filter((team) => !parties.includes(team.memberId)).length,
    }
  );
}

export type TradeCentreState = ReturnType<typeof useTradeCentre>;
