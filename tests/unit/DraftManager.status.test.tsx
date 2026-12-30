import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { LeagueDraftTab } from '@/components/league/LeagueDraftTab';
import type { DraftOperationalReadiness, DraftReadinessBlocker } from '@/types/draftReadiness';
import type { League, LeagueMember } from '@/types/leagues';

const mocks = vi.hoisted(() => ({ fetchApi: vi.fn(), push: vi.fn() }));

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: mocks.push }) }));
vi.mock('@/lib/api', () => ({ fetchApi: mocks.fetchApi }));
vi.mock('@/components/league/LeagueKeepersPanel', () => ({ LeagueKeepersPanel: () => null }));
vi.mock('@/components/league/leagueTabPanels', async () => ({
  DraftManager: (await import('@/components/league/DraftManager')).default,
}));

const START = '2026-12-31T08:00:00.000Z';

const readiness = (over: Partial<DraftOperationalReadiness> = {}): DraftOperationalReadiness => ({
  leagueId: 'league-1',
  draftId: null,
  status: 'not_configured',
  scheduledStartAt: null,
  roomOpenedAt: null,
  memberCount: 4,
  rosterSpots: 22,
  totalPicks: 88,
  playerPool: { availableCount: 400, hasPlayers: true },
  lifecycle: {
    shouldBeOpen: false,
    canEnterRoom: false,
    canStartClock: false,
    isRunning: false,
    isComplete: false,
  },
  blockers: [],
  ...over,
});

const league = {
  id: 'league-1',
  name: 'Friendly League',
  ownerId: 'user-1',
  maxTeams: 12,
  categories: ['goals'],
  status: 'preseason',
  timeZone: 'Australia/Melbourne',
  // The league page read this before the draft was made; the tab's own read replaces it.
  draftReadiness: readiness({
    blockers: [{ code: 'draft_room_missing', message: 'The draft room has not been created yet.' }],
  }),
} as unknown as League;

const members = ['Alpha', 'Bravo', 'Charlie', 'Delta'].map((teamName, index) => ({
  id: `m${index + 1}`,
  leagueId: league.id,
  userId: `user-${index + 1}`,
  teamName,
})) as unknown as LeagueMember[];

function serve(status: string | null, over: Partial<DraftOperationalReadiness> = {}) {
  mocks.fetchApi.mockImplementation(async (path: string) =>
    path === 'leagues/league-1/draft'
      ? {
          success: true,
          data: {
            draft: status && { id: 'draft-1', status, createdAt: '2026-12-01T00:00:00.000Z' },
            draftReadiness: readiness({ draftId: status && 'draft-1', ...over }),
          },
        }
      : { success: true, data: {} }
  );
}

const renderTab = (userId = 'user-1') =>
  render(
    <LeagueDraftTab
      league={league}
      members={members}
      currentUserId={userId}
      onOpenPlayersResearch={vi.fn()}
    />
  );
const enterRoom = () => screen.queryByRole('button', { name: 'Enter draft room' });

describe('the Draft tab says where the draft is up to', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-30T00:00:00.000Z') });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
  });

  it('offers setup while there is no draft', async () => {
    serve(null);
    renderTab();

    expect(await screen.findByRole('button', { name: 'Prepare draft settings' })).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Set up the league draft' })).toBeVisible();
    expect(screen.getByText('Not set up')).toBeVisible();
    expect(screen.queryByText('The draft room has not been created yet.')).toBeNull();
    expect(enterRoom()).toBeNull();
  });

  it('says a passed start time needs a new one when no draft was made for it', async () => {
    serve(null, { scheduledStartAt: '2026-12-29T08:00:00.000Z' });
    renderTab('user-2');

    expect(await screen.findByText(/Your commissioner needs to set a new one/)).toBeVisible();
  });

  it('shows the start time, what still blocks the draft and the way in once it is scheduled', async () => {
    const blockers = (['DEF', 'MID'] as const).map<DraftReadinessBlocker>((position) => ({
      id: `position_pool_shortage:${position}`,
      code: 'position_pool_shortage',
      message: `${position} requires more available players.`,
    }));
    serve('SCHEDULED', { status: 'blocked', scheduledStartAt: START, blockers });
    renderTab();

    expect(await screen.findByRole('heading', { name: 'The draft is scheduled' })).toBeVisible();
    expect(screen.getByText(/It starts on Thursday 31 December at 7:00.pm AEDT/)).toBeVisible();
    expect(screen.getByText('DEF requires more available players.')).toBeVisible();
    expect(screen.getByText('MID requires more available players.')).toBeVisible();
    fireEvent.click(enterRoom()!);
    expect(mocks.push).toHaveBeenCalledWith('/drafts/draft-1');
  });

  it('does not pass off the day the draft was made as its start time', async () => {
    serve('SCHEDULED');
    renderTab();

    expect(
      await screen.findByRole('heading', { name: 'The draft has no start time' })
    ).toBeVisible();
    expect(screen.queryByText(/1 December/)).toBeNull();
  });

  it.each([
    ['LIVE', 'live', 'The draft is on', 'Live'],
    ['PAUSED', 'live', 'The draft is paused', 'Paused'],
  ] as const)('sends coaches to the room while it is %s', async (status, state, title, badge) => {
    serve(status, { status: state, scheduledStartAt: START });
    renderTab();

    expect(await screen.findByRole('heading', { name: title })).toBeVisible();
    expect(screen.getByText(badge)).toBeVisible();
    expect(enterRoom()).toBeVisible();
    expect(screen.queryByRole('link', { name: 'Practice mock draft' })).toBeNull();
  });

  it('links to the results and My Team once it is done, with nothing left to prepare', async () => {
    serve('COMPLETED', {
      status: 'completed',
      scheduledStartAt: START,
      blockers: [{ code: 'draft_completed', message: 'This draft has already completed.' }],
    });
    renderTab();

    expect(await screen.findByRole('link', { name: 'See the draft results' })).toHaveAttribute(
      'href',
      '/drafts/history/draft-1'
    );
    expect(screen.getByRole('link', { name: 'Go to My Team' })).toHaveAttribute(
      'href',
      '/leagues/league-1?tab=lineup'
    );
    expect(enterRoom()).toBeNull();
    expect(screen.queryByText(/already completed/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Research players' })).toBeNull();
  });
});
