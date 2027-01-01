import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import UnifiedDraftRoom from '@/components/draft/UnifiedDraftRoom';
import { normalizeDraftCore } from '@/contexts/draft/draftNormalize';
import { getDraftRoomTimerState } from '@/lib/draftRoomSequencing';
import type { DraftPositionLimits } from '@/lib/draftSettings';

type DraftRoomPlayerFixture = {
  id: string;
  name: string;
  position: string;
  club: string;
  adp: number;
  statlyZScore?: number;
  statlyZBreakdown?: Array<{ category: string; value: number; zScore: number }>;
};

const playerGridSpy = vi.hoisted(() => vi.fn());
const draftLeftRailSpy = vi.hoisted(() => vi.fn());
const pickFeedSpy = vi.hoisted(() => vi.fn());
const draftWatchlistSpy = vi.hoisted(() => vi.fn());
const livePickHeaderSpy = vi.hoisted(() => vi.fn());
const openLeagueSocialSpy = vi.hoisted(() => vi.fn());
const setLeagueContextSpy = vi.hoisted(() => vi.fn());
const updateQueueSpy = vi.hoisted(() => vi.fn());
const toggleWatchlistSpy = vi.hoisted(() => vi.fn());
const makePickSpy = vi.hoisted(() => vi.fn());
const dismissPickFeedbackSpy = vi.hoisted(() => vi.fn());
const forceRefreshSpy = vi.hoisted(() => vi.fn());
const startDraftSpy = vi.hoisted(() => vi.fn());
const forceAutoPickSpy = vi.hoisted(() => vi.fn());
const dismissStartFeedbackSpy = vi.hoisted(() => vi.fn());

const draftContext = vi.hoisted<{
  status: 'SCHEDULED' | 'LIVE' | 'PAUSED' | 'COMPLETED';
  connectionStatus: 'connected' | 'reconnecting' | 'disconnected';
  needsResync: boolean;
  lastPersistedSyncAt?: number;
  availablePlayers: DraftRoomPlayerFixture[];
  playerDirectory: Record<string, DraftRoomPlayerFixture>;
  selectedCategories: string[];
  categoryDirections: Record<string, 'HIGH_WINS' | 'LOW_WINS'>;
  picksOverride: Array<Record<string, unknown>> | null;
  watchlistItems: Array<{ playerId: string; notes?: string; player?: { name: string } }>;
  isSaving: boolean;
  canMakePick: boolean;
  isYourTurn: boolean;
  startFeedback: { message: string } | null;
  firstSlotCanManage: boolean;
  positionLimits: DraftPositionLimits | null;
  pickFeedback: {
    status: 'submitting' | 'failed';
    playerId: string;
    playerName?: string;
    message?: string;
    recovery?: 'retry' | 'refresh' | 'choose-another';
  } | null;
}>(() => ({
  status: 'LIVE',
  connectionStatus: 'connected',
  needsResync: false,
  isSaving: false,
  canMakePick: false,
  isYourTurn: false,
  startFeedback: null,
  firstSlotCanManage: true,
  positionLimits: null,
  pickFeedback: null,
  watchlistItems: [],
  playerDirectory: {},
  selectedCategories: [],
  categoryDirections: {},
  picksOverride: null,
  availablePlayers: [
    {
      id: 'player-1',
      name: 'Caleb Daniel',
      position: 'DEF',
      club: 'North Melbourne',
      adp: 1,
      statlyZScore: 1.2,
    },
  ],
}));

vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    className,
    ...props
  }: {
    href: string;
    children: React.ReactNode;
    className?: string;
  } & React.AnchorHTMLAttributes<HTMLAnchorElement>) => (
    <a href={href} className={className} {...props}>
      {children}
    </a>
  ),
}));

vi.mock('@/components/league/social/LeagueSocialWidgetProvider', () => ({
  useLeagueSocialWidget: () => ({
    open: openLeagueSocialSpy,
    setLeagueContext: setLeagueContextSpy,
  }),
}));

vi.mock('@/components/ui/ErrorBoundary', () => ({
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

vi.mock('@/components/draft/LivePickHeader', () => ({
  default: (props: { isYourTurn: boolean; draftData: unknown }) => {
    livePickHeaderSpy(props);
    return (
      <section
        role="banner"
        aria-label="Live draft status"
        data-your-turn={String(props.isYourTurn)}
      >
        Live pick header
      </section>
    );
  },
}));

vi.mock('@/components/draft/PickFeed', () => ({
  default: ({ className, contentId }: { className?: string; contentId?: string }) => {
    pickFeedSpy({ className, contentId });

    return (
      <aside aria-label="Pick feed">
        <div id={contentId ?? 'pick-feed-content'}>
          Pick Feed
          <button type="button">Feed filter</button>
        </div>
      </aside>
    );
  },
}));

vi.mock('@/components/draft/DraftLeftRail', () => ({
  default: (props: {
    rosterSlots: Array<{ id: string; label: string; position?: string; player?: { name: string } }>;
    queuePanel: React.ReactNode;
    watchlistPanel: React.ReactNode;
  }) => {
    draftLeftRailSpy(props);

    return (
      <aside aria-label="Draft side panel">
        Draft left rail
        <ol aria-label="Roster slots">
          {props.rosterSlots.map((slot) => (
            <li key={slot.id}>
              {slot.label}
              {slot.player ? `: ${slot.player.name}` : null}
            </li>
          ))}
        </ol>
        <div>{props.queuePanel}</div>
        <div>{props.watchlistPanel}</div>
      </aside>
    );
  },
}));

vi.mock('@/components/draft/DraftWatchlist', () => ({
  default: (props: { isLoading: boolean }) => {
    draftWatchlistSpy(props);
    return <div>Watchlist panel</div>;
  },
}));

vi.mock('@/components/draft/ConnectionStatus', () => ({
  default: () => <div>Connection status</div>,
}));

vi.mock('@/components/draft/DraftControls', () => ({
  default: ({ isLeagueOwner }: { isLeagueOwner: boolean }) => (
    <div>{isLeagueOwner ? 'Draft controls' : null}</div>
  ),
}));

vi.mock('@/components/draft/DraftQueue', () => ({
  default: ({ onQueueUpdate }: { onQueueUpdate: (queue: string[]) => Promise<void> }) => (
    <div>
      Draft queue panel
      <button type="button" onClick={() => void onQueueUpdate(['player-1'])}>
        Trigger queue update
      </button>
    </div>
  ),
}));

vi.mock('@/components/draft/DraftStatusBanner', () => ({
  default: () => <div>Draft status banner</div>,
}));

vi.mock('@/components/draft/PlayerGrid', () => ({
  default: (props: {
    players: Array<{ id: string; name: string }>;
    sortBy: string;
    isLoading: boolean;
    onInspectedPlayerIdChange?: (playerId: string | null) => void;
  }) => {
    playerGridSpy(props);

    return (
      <div>
        Available player grid
        <ol aria-label="Rendered player order">
          {props.players.map((player) => (
            <li key={player.name}>
              <button type="button" onClick={() => props.onInspectedPlayerIdChange?.(player.id)}>
                {player.name}
              </button>
            </li>
          ))}
        </ol>
      </div>
    );
  },
}));

vi.mock('@/contexts/DraftContext', () => ({
  useDraft: () => ({
    availablePlayers: draftContext.availablePlayers,
    canMakePick: draftContext.canMakePick,
    isYourTurn: draftContext.isYourTurn,
    pickFeedback: draftContext.pickFeedback,
    dismissPickFeedback: dismissPickFeedbackSpy,
    startFeedback: draftContext.startFeedback,
    dismissStartFeedback: dismissStartFeedbackSpy,
    startDraft: startDraftSpy,
    forceAutoPick: forceAutoPickSpy,
    connection: {
      status: draftContext.connectionStatus,
      needsResync: draftContext.needsResync,
      lastPersistedSyncAt: draftContext.lastPersistedSyncAt,
    },
    // The fields GET /api/drafts/[id] sends, through the room's own normaliser.
    draft: normalizeDraftCore({
      id: 'draft-1',
      leagueId: 'league-1',
      name: 'Test AFL Champions League',
      leagueSize: 2,
      draftType: 'SNAKE',
      timePerPick: 60,
      timeZone: 'Australia/Melbourne',
      status: draftContext.status,
      currentPick: 1,
      totalPicks: 44,
      round: 1,
      direction: 'FORWARD',
      pickDeadlineAt: new Date(Date.now() + 60_000).toISOString(),
      managerUserIds: draftContext.firstSlotCanManage ? ['statly-dev-tester'] : [],
    }),
    positionLimits: draftContext.positionLimits,
    draftReadiness: { blockers: [] },
    error: null,
    forceRefresh: forceRefreshSpy,
    isLoading: false,
    isSaving: draftContext.isSaving,
    liveState: { isYourTurn: false },
    makePick: makePickSpy,
    participants: [
      {
        id: 'member-1',
        userId: 'statly-dev-tester',
        draftOrder: 1,
        role: 'OWNER',
        queue: [],
      },
      {
        id: 'member-2',
        userId: 'user-2',
        draftOrder: 2,
        queue: [],
      },
    ],
    picks: draftContext.picksOverride ?? [
      {
        id: 'pick-1',
        overall: 1,
        round: 1,
        slot: 1,
        player: {
          id: 'roster-player-1',
          name: 'Nick Daicos',
          position: 'DEF',
          club: 'Collingwood',
          isAvailable: false,
        },
        member: {
          id: 'member-1',
          userId: 'statly-dev-tester',
          displayName: 'Tester',
          teamName: 'Tester FC',
        },
        auto: false,
        madeAt: new Date('2026-06-01T10:00:00.000Z'),
      },
    ],
    playerDirectory: draftContext.playerDirectory,
    categoryDirections: draftContext.categoryDirections,
    removeFromWatchlist: vi.fn(),
    selectedCategories: draftContext.selectedCategories,
    toggleWatchlist: toggleWatchlistSpy,
    updateQueue: updateQueueSpy,
    watchlistItems: draftContext.watchlistItems,
  }),
}));

describe('UnifiedDraftRoom live shell composition', () => {
  beforeEach(() => {
    playerGridSpy.mockClear();
    draftLeftRailSpy.mockClear();
    pickFeedSpy.mockClear();
    draftWatchlistSpy.mockClear();
    livePickHeaderSpy.mockClear();
    openLeagueSocialSpy.mockClear();
    setLeagueContextSpy.mockClear();
    updateQueueSpy.mockReset();
    toggleWatchlistSpy.mockReset();
    updateQueueSpy.mockResolvedValue(undefined);
    draftContext.status = 'LIVE';
    draftContext.connectionStatus = 'connected';
    draftContext.needsResync = false;
    draftContext.lastPersistedSyncAt = undefined;
    draftContext.isSaving = false;
    draftContext.canMakePick = false;
    draftContext.isYourTurn = false;
    draftContext.pickFeedback = null;
    draftContext.startFeedback = null;
    draftContext.firstSlotCanManage = true;
    draftContext.positionLimits = { DEF: 1, MID: 1, RUC: 0, FWD: 0, BENCH: 2 };
    draftContext.watchlistItems = [];
    draftContext.playerDirectory = {};
    draftContext.selectedCategories = [];
    draftContext.categoryDirections = {};
    draftContext.picksOverride = null;
    startDraftSpy.mockReset();
    dismissStartFeedbackSpy.mockReset();
    makePickSpy.mockReset();
    dismissPickFeedbackSpy.mockReset();
    forceRefreshSpy.mockReset();
    draftContext.availablePlayers = [
      {
        id: 'player-1',
        name: 'Caleb Daniel',
        position: 'DEF',
        club: 'North Melbourne',
        adp: 1,
        statlyZScore: 1.2,
      },
    ];
  });

  it('uses the live pick header as the only live status shell', () => {
    render(<UnifiedDraftRoom draftId="draft-1" userId="statly-dev-tester" />);

    expect(screen.getByRole('banner', { name: 'Live draft status' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Test AFL Champions League' })).toHaveAttribute(
      'href',
      '/leagues/league-1'
    );
    // The route's room bar holds the way out (tests/unit/draftRoomWayOut.test.tsx); not twice.
    expect(screen.queryByRole('link', { name: 'Back to drafts' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'History' })).toHaveAttribute(
      'href',
      '/drafts/history?leagueId=league-1'
    );
    expect(screen.getByText('Available player grid')).toBeInTheDocument();
    expect(screen.getByRole('complementary', { name: 'Draft side panel' })).toBeInTheDocument();
    expect(screen.getByRole('complementary', { name: 'Pick feed' })).toBeInTheDocument();
    expect(screen.getByText('Draft queue panel')).toBeInTheDocument();
    expect(screen.getByText('Watchlist panel')).toBeInTheDocument();
    expect(setLeagueContextSpy).toHaveBeenCalledWith('league-1', 'Test AFL Champions League');
    fireEvent.click(screen.getByRole('button', { name: 'League chat' }));
    expect(openLeagueSocialSpy).toHaveBeenCalledWith({ view: 'chat' });
    expect(screen.queryByText('Draft analytics panel')).not.toBeInTheDocument();
    expect(screen.queryByRole('tablist', { name: 'Draft room sections' })).not.toBeInTheDocument();

    expect(playerGridSpy.mock.calls.at(-1)?.[0].className).toContain('h-full');
    expect(playerGridSpy.mock.calls.at(-1)?.[0].className).toContain('min-h-[30rem]');
    expect(playerGridSpy.mock.calls.at(-1)?.[0].className).toContain('bg-card');
    expect(pickFeedSpy.mock.calls.at(0)?.[0].className).toContain('h-full');

    expect(screen.queryByText('Current snake or linear cycle.')).not.toBeInTheDocument();
    expect(screen.queryByText('Live board position.')).not.toBeInTheDocument();
    expect(screen.queryByText('Connection: disconnected')).not.toBeInTheDocument();
  });

  it('hands the player list the same watched ids until the watchlist changes', () => {
    draftContext.watchlistItems = [{ playerId: 'player-1' }];
    const watchedIds = () => playerGridSpy.mock.calls.at(-1)?.[0].selection.watchedPlayerIds;
    const { rerender } = render(<UnifiedDraftRoom draftId="draft-1" userId="statly-dev-tester" />);
    const first = watchedIds();
    expect(first).toEqual(['player-1']);

    const rendersBefore = playerGridSpy.mock.calls.length;
    fireEvent.click(screen.getByRole('button', { name: 'Open pick feed' }));
    expect(playerGridSpy.mock.calls.length).toBeGreaterThan(rendersBefore);
    expect(watchedIds()).toBe(first);

    draftContext.watchlistItems = [{ playerId: 'player-1' }, { playerId: 'player-2' }];
    rerender(<UnifiedDraftRoom draftId="draft-1" userId="statly-dev-tester" />);
    expect(watchedIds()).toEqual(['player-1', 'player-2']);
  });

  it.each(['SCHEDULED', 'PAUSED', 'COMPLETED'] as const)(
    'renders the unified draft status header for %s drafts',
    (status) => {
      draftContext.status = status;

      render(<UnifiedDraftRoom draftId="draft-1" userId="statly-dev-tester" />);

      expect(screen.getByRole('banner', { name: 'Live draft status' })).toBeInTheDocument();
    }
  );

  it('links completed drafts directly to the archived roster review', () => {
    draftContext.status = 'COMPLETED';

    render(<UnifiedDraftRoom draftId="draft-1" userId="statly-dev-tester" />);

    expect(screen.getByRole('link', { name: /^Review completed draft/ })).toHaveAttribute(
      'href',
      '/drafts/history/draft-1?leagueId=league-1'
    );
  });

  it('moves completed drafts into a distinct post-draft action flow', () => {
    draftContext.status = 'COMPLETED';

    render(<UnifiedDraftRoom draftId="draft-1" userId="statly-dev-tester" />);

    const nextSteps = screen.getByRole('region', { name: 'Draft complete next steps' });
    expect(nextSteps).toHaveTextContent('Draft complete');

    expect(screen.getByRole('link', { name: /^Go back to league hub/ })).toHaveAttribute(
      'href',
      '/leagues/league-1'
    );
    expect(screen.getByRole('link', { name: /^Review completed draft/ })).toHaveAttribute(
      'href',
      '/drafts/history/draft-1?leagueId=league-1'
    );
    expect(screen.getByRole('link', { name: /^Review my roster/ })).toHaveAttribute(
      'href',
      '/leagues/league-1?tab=roster'
    );

    const background = screen.getByRole('region', { name: 'Completed draft background' });
    expect(background).toHaveAttribute('inert');
    // Readable, not faded: the finished board must keep text contrast (WCAG 1.4.3).
    expect(background).not.toHaveClass('opacity-45');
  });

  it('names the round from the payload the server sends', () => {
    render(<UnifiedDraftRoom draftId="draft-1" userId="statly-dev-tester" />);

    expect(screen.getByText('Round 1 of 22. Pick 1 of 44.')).toBeInTheDocument();
  });

  it('lists one plain slot per round until the position limits arrive', () => {
    draftContext.positionLimits = null;
    render(<UnifiedDraftRoom draftId="draft-1" userId="statly-dev-tester" />);

    const { rosterSlots } = draftLeftRailSpy.mock.lastCall![0];
    expect(rosterSlots).toHaveLength(22);
    expect(rosterSlots[0]).toMatchObject({ label: 'Roster 1', player: { name: 'Nick Daicos' } });
  });

  it('builds left-rail roster slots from the position limits and current user picks', () => {
    render(<UnifiedDraftRoom draftId="draft-1" userId="statly-dev-tester" />);

    const leftRailProps = draftLeftRailSpy.mock.calls.at(-1)?.[0];
    expect(leftRailProps.rosterSlots.map((slot: { label: string }) => slot.label)).toEqual([
      'DEF 1',
      'MID 1',
      'Bench 1',
      'Bench 2',
    ]);
    expect(leftRailProps.rosterSlots[0]).toEqual(
      expect.objectContaining({
        label: 'DEF 1',
        position: 'DEF',
        player: expect.objectContaining({ name: 'Nick Daicos' }),
      })
    );
    expect(leftRailProps.rosterSlots[1]).not.toHaveProperty('player');
    expect(leftRailProps.rosterSlots[2]).not.toHaveProperty('player');
    expect(leftRailProps.rosterSlots[3]).not.toHaveProperty('player');
  });

  it('defaults the player grid to Statly Z sorting with missing scores last', () => {
    draftContext.availablePlayers = [
      {
        id: 'player-1',
        name: 'Average Scored',
        position: 'MID',
        club: 'Adelaide',
        adp: 1,
        statlyZScore: 1.2,
      },
      {
        id: 'player-2',
        name: 'Pending Score',
        position: 'MID',
        club: 'Brisbane',
        adp: 2,
      },
      {
        id: 'player-3',
        name: 'Elite Scored',
        position: 'MID',
        club: 'Carlton',
        adp: 3,
        statlyZScore: 3.4,
      },
    ];

    render(<UnifiedDraftRoom draftId="draft-1" userId="statly-dev-tester" />);

    const playerGridProps = playerGridSpy.mock.calls.at(-1)?.[0];
    expect(playerGridProps.filters.sortBy).toBe('statlyZ');
    expect(playerGridProps.players.map((player: { name: string }) => player.name)).toEqual([
      'Elite Scored',
      'Average Scored',
      'Pending Score',
    ]);
  });

  it('tells the player lists when a pick is being saved', () => {
    draftContext.isSaving = true;

    render(<UnifiedDraftRoom draftId="draft-1" userId="statly-dev-tester" />);

    expect(playerGridSpy.mock.calls.at(-1)?.[0].selection).toEqual(
      expect.objectContaining({ isLoading: true })
    );
    expect(draftWatchlistSpy.mock.calls.at(-1)?.[0]).toEqual(
      expect.objectContaining({ isLoading: true })
    );
  });

  it('keeps the draft board mounted and offers Retry after a queue update fails', async () => {
    const user = userEvent.setup();
    let resolveRetry: (() => void) | undefined;
    updateQueueSpy.mockRejectedValueOnce(new Error('Queue request failed'));
    updateQueueSpy.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          resolveRetry = resolve;
        })
    );

    render(<UnifiedDraftRoom draftId="draft-1" userId="statly-dev-tester" />);

    await user.click(screen.getByRole('button', { name: 'Trigger queue update' }));

    const feedback = await screen.findByRole('alert');
    expect(feedback).toHaveTextContent(
      'Your queue could not be saved. The draft is still live; review the current queue and retry.'
    );
    expect(screen.getByRole('region', { name: 'Draft board' })).toBeInTheDocument();
    expect(screen.queryByText('Draft Error')).not.toBeInTheDocument();

    const retryButton = screen.getByRole('button', { name: 'Retry queue update' });
    await user.click(retryButton);

    const retryingButton = await screen.findByRole('button', { name: 'Retry queue update' });
    expect(retryingButton).toBe(retryButton);
    expect(retryingButton).toHaveAttribute('aria-disabled', 'true');
    expect(retryingButton).toHaveFocus();
    const queueStatus = screen.getByText('Retrying queue update…');
    expect(queueStatus).toHaveAttribute('role', 'status');
    expect(queueStatus).not.toContainElement(retryingButton);
    expect(playerGridSpy.mock.calls.at(-1)?.[0].selection.isLoading).toBe(false);
    expect(draftWatchlistSpy.mock.calls.at(-1)?.[0].isLoading).toBe(false);
    expect(updateQueueSpy).toHaveBeenNthCalledWith(1, ['player-1'], []);
    expect(updateQueueSpy).toHaveBeenNthCalledWith(2, ['player-1'], []);

    await act(async () => {
      resolveRetry?.();
      await Promise.resolve();
    });

    const dismissButton = await screen.findByRole('button', { name: 'Dismiss' });
    expect(dismissButton).toBe(retryButton);
    expect(dismissButton).toHaveFocus();
    expect(screen.getByText('Queue saved.')).toHaveAttribute('role', 'status');
  });

  it('says when a watchlist change did not save, and tries the same change again', async () => {
    const user = userEvent.setup();
    toggleWatchlistSpy.mockRejectedValueOnce(new Error('Offline'));
    render(<UnifiedDraftRoom draftId="draft-1" userId="statly-dev-tester" />);

    act(() => {
      playerGridSpy.mock.calls
        .at(-1)?.[0]
        .actions.onToggleWatchlist({ id: 'player-1', name: 'Caleb Daniel' });
    });
    expect(await screen.findByRole('alert', { name: 'Watchlist status' })).toHaveTextContent(
      'Watchlist not updated. Check your connection and try again.'
    );

    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(toggleWatchlistSpy.mock.calls).toEqual([['player-1'], ['player-1']]);
    expect(screen.queryByRole('alert', { name: 'Watchlist status' })).not.toBeInTheDocument();
  });

  it('asks before taking off a watched player who has a note', async () => {
    const user = userEvent.setup();
    draftContext.watchlistItems = [
      { playerId: 'player-1', notes: 'Kick-outs', player: { name: 'Caleb Daniel' } },
    ];
    render(<UnifiedDraftRoom draftId="draft-1" userId="statly-dev-tester" />);
    const remove = () =>
      act(() => void draftWatchlistSpy.mock.calls.at(-1)?.[0].onRemoveFromWatchlist('player-1'));

    remove();
    expect(
      screen.getByRole('alertdialog', { name: 'Take Caleb Daniel off your watchlist?' })
    ).toHaveTextContent('This also deletes your note.');
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(toggleWatchlistSpy).not.toHaveBeenCalled();

    remove();
    await user.click(screen.getByRole('button', { name: 'Take off watchlist' }));
    expect(toggleWatchlistSpy).toHaveBeenCalledWith('player-1');
  });

  it('keeps desktop and mobile pick feed content ids unique when the mobile feed is open', () => {
    render(<UnifiedDraftRoom draftId="draft-1" userId="statly-dev-tester" />);

    fireEvent.click(screen.getByRole('button', { name: 'Open pick feed' }));

    expect(screen.getByRole('dialog', { name: 'Pick feed' })).toBeInTheDocument();

    const feedContentIds = Array.from(
      document.querySelectorAll('[id^="pick-feed-content:draft-1"]')
    ).map((element) => element.id);

    expect(feedContentIds).toEqual([
      'pick-feed-content:draft-1:desktop',
      'pick-feed-content:draft-1:mobile',
    ]);
  });

  it('does not close the mobile pick feed when keyboard actions bubble from feed controls', () => {
    render(<UnifiedDraftRoom draftId="draft-1" userId="statly-dev-tester" />);

    fireEvent.click(screen.getByRole('button', { name: 'Open pick feed' }));

    const dialog = screen.getByRole('dialog', { name: 'Pick feed' });
    const mobileFeedButton = screen.getAllByRole('button', { name: 'Feed filter' }).at(-1);

    expect(mobileFeedButton).toBeDefined();
    fireEvent.keyDown(mobileFeedButton as HTMLElement, { key: 'Enter' });

    expect(dialog).toBeInTheDocument();
  });

  it('closes the mobile pick feed when Escape bubbles from focused feed controls', () => {
    render(<UnifiedDraftRoom draftId="draft-1" userId="statly-dev-tester" />);

    fireEvent.click(screen.getByRole('button', { name: 'Open pick feed' }));

    const mobileFeedButton = screen.getAllByRole('button', { name: 'Feed filter' }).at(-1);

    expect(mobileFeedButton).toBeDefined();
    fireEvent.keyDown(mobileFeedButton as HTMLElement, { key: 'Escape' });

    expect(screen.queryByRole('dialog', { name: 'Pick feed' })).not.toBeInTheDocument();
  });

  it('announces a pick while the server confirms it', () => {
    draftContext.pickFeedback = {
      status: 'submitting',
      playerId: 'player-1',
      playerName: 'Caleb Daniel',
    };
    render(<UnifiedDraftRoom draftId="draft-1" userId="statly-dev-tester" />);

    expect(screen.getByRole('status', { name: 'Pick status' })).toHaveTextContent(
      'Submitting your pick: Caleb Daniel'
    );
    expect(screen.getByRole('region', { name: 'Draft board' })).toBeInTheDocument();
  });

  it('keeps the board open and offers Retry and Dismiss after a rejected pick', () => {
    draftContext.canMakePick = true;
    draftContext.pickFeedback = {
      status: 'failed',
      playerId: 'player-1',
      playerName: 'Caleb Daniel',
      message: 'Failed to make pick',
      recovery: 'retry',
    };
    render(<UnifiedDraftRoom draftId="draft-1" userId="statly-dev-tester" />);

    const alert = screen.getByRole('alert', { name: 'Pick status' });
    expect(alert).toHaveTextContent('Pick not made: Caleb Daniel. Failed to make pick');
    expect(screen.getByRole('region', { name: 'Draft board' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Retry pick' }));
    expect(makePickSpy).toHaveBeenCalledWith('player-1');

    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(dismissPickFeedbackSpy).toHaveBeenCalled();
  });

  it('asks for a refresh instead of a retry when the pick may already be saved', () => {
    draftContext.canMakePick = true;
    draftContext.pickFeedback = {
      status: 'failed',
      playerId: 'player-1',
      message: 'The pick was sent but the room did not receive confirmation. Refresh the room.',
      recovery: 'refresh',
    };
    render(<UnifiedDraftRoom draftId="draft-1" userId="statly-dev-tester" />);

    expect(screen.queryByRole('button', { name: 'Retry pick' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Refresh room' }));
    expect(forceRefreshSpy).toHaveBeenCalled();
  });

  it("offers only Dismiss when the player was taken or it is not the manager's turn", () => {
    draftContext.canMakePick = true;
    draftContext.pickFeedback = {
      status: 'failed',
      playerId: 'player-1',
      playerName: 'Caleb Daniel',
      message: 'That player was just drafted by someone else.',
      recovery: 'choose-another',
    };
    render(<UnifiedDraftRoom draftId="draft-1" userId="statly-dev-tester" />);

    expect(screen.getByRole('alert', { name: 'Pick status' })).toHaveTextContent(
      'That player was just drafted by someone else.'
    );
    expect(screen.queryByRole('button', { name: 'Retry pick' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Refresh room' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Dismiss' })).toBeInTheDocument();
  });

  it('keeps the room open and offers Try again after the draft fails to start', () => {
    draftContext.status = 'SCHEDULED';
    draftContext.startFeedback = { message: 'Failed to start draft' };
    render(<UnifiedDraftRoom draftId="draft-1" userId="statly-dev-tester" />);

    expect(screen.getByRole('alert', { name: 'Draft start status' })).toHaveTextContent(
      'The draft did not start. Failed to start draft'
    );
    expect(screen.getByRole('region', { name: 'Draft board' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Start draft again' }));
    expect(startDraftSpy).toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Dismiss draft start message' }));
    expect(dismissStartFeedbackSpy).toHaveBeenCalled();
  });

  it('drops a stale start-failure alert once the draft is live', () => {
    draftContext.status = 'LIVE';
    draftContext.startFeedback = { message: 'Failed to start draft' };
    render(<UnifiedDraftRoom draftId="draft-1" userId="statly-dev-tester" />);

    expect(screen.queryByRole('alert', { name: 'Draft start status' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Start draft again' })).not.toBeInTheDocument();
  });

  it("tells the pick header it is the manager's turn from the room's on-clock state", () => {
    // liveState.isYourTurn is never set by the server, so the header must not rely on it.
    draftContext.isYourTurn = true;
    render(<UnifiedDraftRoom draftId="draft-1" userId="statly-dev-tester" />);

    expect(screen.getByRole('banner', { name: 'Live draft status' })).toHaveAttribute(
      'data-your-turn',
      'true'
    );
  });

  it('shows draft controls to the league owner only, not to whoever drafts first', () => {
    const { unmount } = render(<UnifiedDraftRoom draftId="draft-1" userId="statly-dev-tester" />);
    expect(screen.getByText('Draft controls')).toBeInTheDocument();
    unmount();

    draftContext.firstSlotCanManage = false;
    render(<UnifiedDraftRoom draftId="draft-1" userId="statly-dev-tester" />);
    expect(screen.queryByText('Draft controls')).not.toBeInTheDocument();
  });
  function renderedClockPhase(): string {
    const { draftData } = livePickHeaderSpy.mock.calls.at(-1)?.[0] as {
      draftData: Parameters<typeof getDraftRoomTimerState>[0] & { status: string };
    };
    return getDraftRoomTimerState({ ...draftData, timePerPick: 60 }).phase;
  }

  it.each([
    ['reconnecting', false],
    ['disconnected', false],
    ['connected', true],
  ] as const)(
    'pauses picks and shows a syncing clock while the board may be out of date (%s, resync pending: %s)',
    (connectionStatus, needsResync) => {
      draftContext.canMakePick = true;
      draftContext.isYourTurn = true;
      draftContext.connectionStatus = connectionStatus;
      draftContext.needsResync = needsResync;
      render(<UnifiedDraftRoom draftId="draft-1" userId="statly-dev-tester" />);

      expect(screen.getByRole('status', { name: 'Pick availability' })).toHaveTextContent(
        'Reconnecting. Picks are paused until the board is up to date.'
      );
      expect(playerGridSpy.mock.calls.at(-1)?.[0].selection.canMakePick).toBe(false);
      expect(draftWatchlistSpy.mock.calls.at(-1)?.[0].canDraft).toBe(false);
      expect(renderedClockPhase()).toBe('SYNCING');
      expect(livePickHeaderSpy.mock.calls.at(-1)?.[0].canMakePick).toBe(false);
    }
  );

  it('offers the overdue pick to commissioners only', () => {
    const { unmount } = render(<UnifiedDraftRoom draftId="draft-1" userId="statly-dev-tester" />);
    expect(livePickHeaderSpy.mock.calls.at(-1)?.[0].onMakeOverduePick).toBe(forceAutoPickSpy);
    unmount();

    draftContext.firstSlotCanManage = false;
    render(<UnifiedDraftRoom draftId="draft-1" userId="statly-dev-tester" />);
    expect(livePickHeaderSpy.mock.calls.at(-1)?.[0].onMakeOverduePick).toBeUndefined();
  });

  it('lets the manager pick without the live socket while database reads keep the board current', () => {
    draftContext.canMakePick = true;
    draftContext.isYourTurn = true;
    draftContext.connectionStatus = 'disconnected';
    draftContext.lastPersistedSyncAt = Date.now();
    render(<UnifiedDraftRoom draftId="draft-1" userId="statly-dev-tester" />);

    expect(screen.queryByRole('status', { name: 'Pick availability' })).not.toBeInTheDocument();
    expect(playerGridSpy.mock.calls.at(-1)?.[0].selection.canMakePick).toBe(true);
    expect(draftWatchlistSpy.mock.calls.at(-1)?.[0].canDraft).toBe(true);
    expect(renderedClockPhase()).toBe('LIVE');
  });

  it('does not offer Retry pick while the board is resyncing', () => {
    draftContext.canMakePick = true;
    draftContext.connectionStatus = 'reconnecting';
    draftContext.pickFeedback = {
      status: 'failed',
      playerId: 'player-1',
      playerName: 'Caleb Daniel',
      message: 'Failed to make pick',
      recovery: 'retry',
    };
    render(<UnifiedDraftRoom draftId="draft-1" userId="statly-dev-tester" />);

    expect(screen.queryByRole('button', { name: 'Retry pick' })).not.toBeInTheDocument();
  });

  it('lets the manager pick and shows the live clock once the board is up to date', () => {
    draftContext.canMakePick = true;
    draftContext.isYourTurn = true;
    render(<UnifiedDraftRoom draftId="draft-1" userId="statly-dev-tester" />);

    expect(screen.queryByRole('status', { name: 'Pick availability' })).not.toBeInTheDocument();
    expect(playerGridSpy.mock.calls.at(-1)?.[0].selection.canMakePick).toBe(true);
    expect(draftWatchlistSpy.mock.calls.at(-1)?.[0].canDraft).toBe(true);
    expect(renderedClockPhase()).toBe('LIVE');
  });

  it('keeps keyboard focus inside the mobile pick feed and returns it to the trigger on close', async () => {
    const user = userEvent.setup();
    render(<UnifiedDraftRoom draftId="draft-1" userId="statly-dev-tester" />);

    const trigger = screen.getByRole('button', { name: 'Open pick feed' });
    await user.click(trigger);

    const dialog = screen.getByRole('dialog', { name: 'Pick feed' });
    const closeButton = screen.getByRole('button', { name: 'Close pick feed' });
    const lastControl = screen.getAllByRole('button', { name: 'Feed filter' }).at(-1);
    expect(closeButton).toHaveFocus();

    await user.tab({ shift: true });
    expect(lastControl).toHaveFocus();
    await user.tab();
    expect(closeButton).toHaveFocus();
    expect(dialog).toContainElement(document.activeElement as HTMLElement);

    await user.click(closeButton);
    expect(screen.queryByRole('dialog', { name: 'Pick feed' })).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it('renders the 9-cat squad build analyser from Pick 0, closed when SCHEDULED and open when LIVE', () => {
    draftContext.selectedCategories = ['goals', 'turnovers', 'disposalEffPct'];
    draftContext.categoryDirections = { turnovers: 'LOW_WINS' };
    draftContext.picksOverride = [];
    draftContext.status = 'SCHEDULED';

    const { rerender } = render(<UnifiedDraftRoom draftId="draft-1" userId="statly-dev-tester" />);

    const analyser = screen.getByRole('region', { name: 'Squad build analyser' });
    expect(analyser).toHaveTextContent('Drafted (0)');
    const details = analyser.querySelector('details');
    expect(details).not.toHaveAttribute('open');

    draftContext.status = 'LIVE';
    rerender(<UnifiedDraftRoom draftId="draft-1" userId="statly-dev-tester" />);
    expect(analyser.querySelector('details')).toHaveAttribute('open');
    expect(analyser).toHaveTextContent('Lower wins');
    expect(analyser).toHaveTextContent('Team ratio');
    expect(analyser.querySelector('.bg-warning')).toBeNull();
  });

  it('shows live candidate Z-score deltas, league-relative category ranks, and stays mounted on COMPLETED drafts', () => {
    draftContext.selectedCategories = ['goals', 'tackles'];
    draftContext.status = 'LIVE';
    draftContext.watchlistItems = [{ playerId: 'player-1' }];
    draftContext.availablePlayers = [
      {
        id: 'player-1',
        name: 'Caleb Daniel',
        position: 'DEF',
        club: 'North Melbourne',
        adp: 1,
        statlyZScore: 1.8,
        statlyZBreakdown: [
          { category: 'goals', value: 1.2, zScore: 1.4 },
          { category: 'tackles', value: 4.1, zScore: 0.4 },
        ],
      },
    ];
    draftContext.playerDirectory = {
      'roster-player-1': {
        id: 'roster-player-1',
        name: 'Nick Daicos',
        position: 'DEF',
        club: 'Collingwood',
        adp: 2,
        statlyZScore: 1.1,
        statlyZBreakdown: [
          { category: 'goals', value: 0.4, zScore: -0.5 },
          { category: 'tackles', value: 5.8, zScore: 1.6 },
        ],
      },
      'roster-player-2': {
        id: 'roster-player-2',
        name: 'Charlie Curnow',
        position: 'FWD',
        club: 'Carlton',
        adp: 3,
        statlyZScore: 1.5,
        statlyZBreakdown: [
          { category: 'goals', value: 3.1, zScore: 2.2 },
          { category: 'tackles', value: 1.9, zScore: -0.7 },
        ],
      },
    };
    draftContext.picksOverride = [
      {
        id: 'pick-1',
        overall: 1,
        round: 1,
        slot: 1,
        player: {
          id: 'roster-player-1',
          name: 'Nick Daicos',
          position: 'DEF',
          club: 'Collingwood',
          isAvailable: false,
        },
        member: {
          id: 'member-1',
          userId: 'statly-dev-tester',
          displayName: 'Tester',
          teamName: 'Tester FC',
        },
        auto: false,
        madeAt: new Date('2026-06-01T10:00:00.000Z'),
      },
      {
        id: 'pick-2',
        overall: 2,
        round: 1,
        slot: 2,
        player: {
          id: 'roster-player-2',
          name: 'Charlie Curnow',
          position: 'FWD',
          club: 'Carlton',
          isAvailable: false,
        },
        member: {
          id: 'member-2',
          userId: 'user-2',
          displayName: 'Rival',
          teamName: 'Rival FC',
        },
        auto: false,
        madeAt: new Date('2026-06-01T10:01:00.000Z'),
      },
    ];

    const { rerender } = render(<UnifiedDraftRoom draftId="draft-1" userId="statly-dev-tester" />);

    const analyser = screen.getByRole('region', { name: 'Squad build analyser' });
    // Viewer leads Tackles (1st of 2) and trails Goals (2nd of 2)
    expect(analyser).toHaveTextContent('1st of 2');
    expect(analyser).toHaveTextContent('2nd of 2');
    // Source chips use tone: 'ink', never bg-warning sun
    const draftedChip = screen.getByRole('button', { name: 'Drafted (1)' });
    expect(draftedChip).toHaveClass('bg-foreground');
    expect(draftedChip).not.toHaveClass('bg-warning');

    // Inspecting Caleb Daniel previews +1.40 Z in Goals
    fireEvent.click(screen.getByRole('button', { name: 'Caleb Daniel' }));
    expect(analyser).toHaveTextContent('Caleb Daniel');
    expect(analyser).toHaveTextContent('+1.40 Z');

    // Remains mounted, open, and outside the inert background on COMPLETED drafts
    draftContext.status = 'COMPLETED';
    rerender(<UnifiedDraftRoom draftId="draft-1" userId="statly-dev-tester" />);
    const completedAnalyser = screen.getByRole('region', { name: 'Squad build analyser' });
    expect(completedAnalyser.querySelector('details')).toHaveAttribute('open');
    expect(completedAnalyser.closest('[inert]')).toBeNull();
  });

  it.each(['SCHEDULED', 'LIVE', 'COMPLETED'] as const)(
    'opens and closes the live snake draft board modal during %s drafts',
    async (status) => {
      const user = userEvent.setup();
      draftContext.status = status;

      render(<UnifiedDraftRoom draftId="draft-1" userId="statly-dev-tester" />);

      const trigger = screen.getByRole('button', { name: 'Draft board' });
      expect(trigger).toBeInTheDocument();
      expect(trigger.closest('[inert]')).toBeNull();

      await user.click(trigger);

      const dialog = screen.getByRole('dialog', { name: 'Draft board' });
      expect(dialog).toHaveAttribute('aria-modal', 'true');
      expect(dialog).toHaveTextContent('Nick Daicos');

      await user.keyboard('{Escape}');
      expect(screen.queryByRole('dialog', { name: 'Draft board' })).not.toBeInTheDocument();
    }
  );
});
