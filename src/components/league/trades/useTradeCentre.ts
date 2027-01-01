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
import { getTradeAcceptanceSummary } from './tradeRulePresentation';
import { createIdempotencyKey, describeTradeOutcome } from './tradeCentreCommands';

interface UseTradeCentreOptions {
  leagueId: string;
  currentUserId?: string;
  snapshot: LeagueTradeCentreSnapshot | null;
  requestedPlayerId?: string | null;
  ownerMemberId?: string | null;
}

/**
 * Trade centre state: offers or composer, the view tabs in the URL, and every trade command,
 * each sent once with an idempotency key and announced by the status the server stored.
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
  const [announcement, setAnnouncement] = useState('');
  const [cursorHistory, setCursorHistory] = useState<Array<string | undefined>>([]);
  // The panel stays mounted when a notice opens another trade, so what was said about the last one
  // goes, and an open composer gives way. Its draft is kept.
  const focusedTradeId = snapshot?.focusedTradeId;
  const [lastFocusedTradeId, setLastFocusedTradeId] = useState(focusedTradeId);
  if (focusedTradeId !== lastFocusedTradeId) {
    setLastFocusedTradeId(focusedTradeId);
    if (focusedTradeId) {
      setAnnouncement('');
      setMutationError(null);
      setCursorHistory([]);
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
  const hasPreviousPage = Boolean(currentCursor) || cursorHistory.length > 0;

  function navigateToView(
    view: TradeView,
    cursor?: string,
    options?: { direction?: 'next' | 'previous' }
  ): void {
    const next = new URLSearchParams(searchParams?.toString());
    next.set('tab', 'trades');
    next.set('tradeView', view);
    next.delete('tradeId');
    if (cursor) next.set('tradeCursor', cursor);
    else next.delete('tradeCursor');
    if (options?.direction === 'next') {
      setCursorHistory((history) => [...history, currentCursor]);
    } else if (options?.direction === 'previous') {
      setCursorHistory((history) => history.slice(0, -1));
    } else {
      setCursorHistory([]);
    }
    setComposerError(null);
    setMutationError(null);
    startNavigation(() => router.replace(`${pathname}?${next.toString()}`, { scroll: false }));
  }

  function navigateToPreviousPage(view: TradeView): void {
    const previousCursor = cursorHistory.at(-1);
    navigateToView(view, previousCursor, { direction: 'previous' });
  }

  async function postCommand(
    path: string,
    body: Record<string, unknown>,
    action: TradeActionName | 'propose',
    setRequestError: (message: string | null) => void = setMutationError
  ): Promise<boolean> {
    setRequestError(null);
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
      setAnnouncement(describeTradeOutcome(action, payload?.status));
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
        // The new offer is not the one trade that a link opened.
        if (focusedTradeId) navigateToView('sent');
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
              description: snapshot ? getTradeAcceptanceSummary(snapshot.rules) : undefined,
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
      if (saved) commandKeysRef.current.delete(commandSignature);
    } finally {
      setPendingTradeId(null);
    }
  }

  function startCounter(trade: LeagueTradeDto): void {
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
    setComposerError(null);
    setMutationError(null);
    setCounterTrade(null);
    setWorkspaceMode('compose');
    requestWorkspaceHeadingFocus();
  }

  function showOffers(): void {
    clearTradeComposerDraft(leagueId);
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
    announcement,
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

export type TradeCentreState = ReturnType<typeof useTradeCentre>;
