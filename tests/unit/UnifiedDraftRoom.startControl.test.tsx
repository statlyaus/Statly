import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import UnifiedDraftRoom from '@/components/draft/UnifiedDraftRoom';

const room = vi.hoisted(() => ({
  viewerCanManage: false,
  viewerInOrder: true,
  scheduledStartAt: undefined as string | undefined,
  status: 'SCHEDULED',
}));
const startDraftSpy = vi.hoisted(() => vi.fn());

vi.mock('next/link', () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));
vi.mock('@/components/league/social/LeagueSocialWidgetProvider', () => ({
  useLeagueSocialWidget: () => ({ open: vi.fn(), setLeagueContext: vi.fn() }),
}));
vi.mock('@/components/ui/ErrorBoundary', () => ({
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock('@/components/draft/LivePickHeader', () => ({ default: () => null }));
vi.mock('@/components/draft/PickFeed', () => ({ default: () => null }));
vi.mock('@/components/draft/DraftLeftRail', () => ({ default: () => null }));
vi.mock('@/components/draft/DraftWatchlist', () => ({ default: () => null }));
vi.mock('@/components/draft/ConnectionStatus', () => ({ default: () => null }));
vi.mock('@/components/draft/DraftControls', () => ({ default: () => null }));
vi.mock('@/components/draft/DraftQueue', () => ({ default: () => null }));
vi.mock('@/components/draft/PlayerGrid', () => ({ default: () => null }));

vi.mock('@/contexts/DraftContext', () => ({
  useDraft: () => ({
    availablePlayers: [],
    canMakePick: false,
    isYourTurn: false,
    pickFeedback: null,
    dismissPickFeedback: vi.fn(),
    startFeedback: null,
    dismissStartFeedback: vi.fn(),
    startDraft: startDraftSpy,
    connection: { status: 'connected', needsResync: false },
    draft: {
      id: 'draft-1',
      name: 'Friendly League',
      leagueId: 'league-1',
      status: room.status,
      currentPick: 1,
      totalPicks: 88,
      round: 1,
      managerUserIds: room.viewerCanManage ? ['viewer'] : [],
      settings: { timePerPick: 60 },
    },
    draftReadiness: { blockers: [], scheduledStartAt: room.scheduledStartAt },
    error: null,
    forceRefresh: vi.fn(),
    isLoading: false,
    isSaving: false,
    liveState: { isYourTurn: false },
    makePick: vi.fn(),
    participants: [
      ...(room.viewerInOrder
        ? [{ id: 'member-1', userId: 'viewer', draftOrder: 1, queue: [] }]
        : []),
      { id: 'member-2', userId: 'user-2', draftOrder: 2, queue: [] },
    ],
    picks: [],
    removeFromWatchlist: vi.fn(),
    selectedCategories: [],
    toggleWatchlist: vi.fn(),
    updateQueue: vi.fn(),
    watchlistItems: [],
  }),
}));

describe('UnifiedDraftRoom start control', () => {
  beforeEach(() => {
    room.viewerCanManage = false;
    room.viewerInOrder = true;
    room.scheduledStartAt = undefined;
    room.status = 'SCHEDULED';
    startDraftSpy.mockReset();
  });

  // The live server says COUNTDOWN for a scheduled draft whose room is open, as every new one is.
  it.each(['SCHEDULED', 'COUNTDOWN', 'LOBBY'])('offers the early start while %s', (status) => {
    room.status = status;
    room.viewerCanManage = true;
    render(<UnifiedDraftRoom draftId="draft-1" userId="viewer" />);

    expect(screen.getByRole('button', { name: 'Start draft now' })).toBeInTheDocument();
    expect(screen.getByText('SCHEDULED')).toBeInTheDocument();
  });

  it('does not offer an ordinary manager a start the server would refuse', () => {
    render(<UnifiedDraftRoom draftId="draft-1" userId="viewer" />);

    expect(screen.queryByRole('button', { name: 'Start draft now' })).toBeNull();
    expect(
      screen.getByText(/The commissioner can start early, or it starts at the scheduled time\./)
    ).toBeInTheDocument();
  });

  it('names the start time that came with the player pool', () => {
    room.scheduledStartAt = '2099-03-06T08:30:00.000Z';
    render(<UnifiedDraftRoom draftId="draft-1" userId="viewer" />);

    expect(screen.getByText(/it starts on Friday 6 March at/)).toBeInTheDocument();
  });

  it('links to the league while the draft is still to come', () => {
    render(<UnifiedDraftRoom draftId="draft-1" userId="viewer" />);

    expect(screen.getByRole('link', { name: 'Friendly League' })).toHaveAttribute(
      'href',
      '/leagues/league-1'
    );
  });

  it('offers the start to a commissioner who is not in the draft order (the Bloodsucker)', () => {
    room.viewerCanManage = true;
    room.viewerInOrder = false;
    render(<UnifiedDraftRoom draftId="draft-1" userId="viewer" />);

    expect(screen.getByRole('button', { name: 'Start draft now' })).toBeInTheDocument();
  });
});
