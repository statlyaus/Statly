import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import DraftManager from '@/components/league/DraftManager';
import type { LeagueSettingsResponseData } from '@/server/leagues/leagueSettingsService';
import type { League, LeagueMember } from '@/types/leagues';

const apiMocks = vi.hoisted(() => ({ fetchApi: vi.fn() }));

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/lib/api', () => ({ fetchApi: apiMocks.fetchApi }));

const league: League = {
  id: 'league-1',
  name: 'Friendly League',
  code: 'LEAGUE12',
  type: 'private',
  ownerId: 'user-1',
  maxTeams: 8,
  categories: ['goals', 'tackles', 'inside50s'],
  tradeSettings: { tradeLimit: 10, tradeReview: 'none' },
  waiverWire: { waiverOrder: [], waiverPeriodHours: 24 },
  createdAt: '2026-06-01T00:00:00.000Z',
  status: 'preseason',
};

const members: LeagueMember[] = Array.from({ length: 4 }, (_, index) => ({
  id: `member-${index + 1}`,
  leagueId: league.id,
  userId: `user-${index + 1}`,
  role: index === 0 ? 'owner' : 'member',
  teamName: `Team ${index + 1}`,
  joinedAt: '2026-06-01T00:00:00.000Z',
  isActive: true,
}));

// Typed by the server's own response, so a change to its shape fails here.
const saved: Pick<LeagueSettingsResponseData, 'draft' | 'roster'> = {
  draft: {
    draftDate: null,
    draftType: 'linear',
    timePerPick: 30,
    overnightPauseStartHour: null,
    overnightPauseEndHour: null,
    keeperCount: 0,
    keeperLockAt: null,
    pickOrder: 'random',
    timeZone: 'Australia/Melbourne',
  },
  roster: {
    rosterSize: 5,
    benchSize: 1,
    positionLimits: { DEF: 1, MID: 2, RUC: 1, FWD: 1, BENCH: 1 },
  },
};

function renderWithSettings(settings: () => Promise<unknown>) {
  apiMocks.fetchApi.mockImplementation((path: string) =>
    path.endsWith('/settings') ? settings() : Promise.resolve({ success: true, data: {} })
  );
  render(<DraftManager league={league} members={members} currentUserId={league.ownerId} />);
}

describe('DraftManager saved settings', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("starts from the league's saved clock, format and roster shape", async () => {
    renderWithSettings(() => Promise.resolve({ success: true, data: saved }));

    expect(await screen.findByText('30 seconds per pick')).toBeInTheDocument();
    expect(screen.getByText('Linear draft')).toBeInTheDocument();
    expect(screen.getByText('5 roster spots per team, 1 bench')).toBeInTheDocument();
  });

  it('counts the bench in the rounds and picks, as the server does', async () => {
    renderWithSettings(() => Promise.resolve({ success: true, data: saved }));

    expect(await screen.findByText('5 roster spots per team, 1 bench')).toBeInTheDocument();
    expect(screen.getByText('Rounds').parentElement).toHaveTextContent('Rounds6');
    expect(screen.getByText('Picks').parentElement).toHaveTextContent(`Picks${members.length * 6}`);
  });

  it('tells the commissioner when it is showing defaults instead', async () => {
    renderWithSettings(() => Promise.reject(new Error('offline')));

    expect(await screen.findByText(/saved draft settings did not load/)).toBeInTheDocument();
  });

  it('holds the draft back until the saved settings arrive, and says why', async () => {
    let answer: (value: unknown) => void = () => {};
    renderWithSettings(() => new Promise((resolve) => (answer = resolve)));

    const prepare = await screen.findByRole('button', { name: 'Prepare draft settings' });
    expect(prepare).toBeDisabled();
    expect(screen.getByText(/Loading your saved draft settings/)).toBeInTheDocument();

    answer({ success: true, data: saved });
    await waitFor(() => expect(prepare).toBeEnabled());
    expect(screen.queryByText(/Loading your saved draft settings/)).not.toBeInTheDocument();
    fireEvent.click(prepare);
    expect(screen.getByRole('button', { name: 'Create Draft' })).toBeEnabled();
  });

  it('offers a retry instead of the draft when the saved settings fail', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const settings = vi
      .fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue({ success: true, data: saved });
    renderWithSettings(settings);

    const retry = await screen.findByRole('button', { name: 'Try again' });
    expect(screen.queryByRole('button', { name: 'Prepare draft settings' })).toBeNull();

    fireEvent.click(retry);
    expect(await screen.findByText('30 seconds per pick')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Prepare draft settings' })).toBeEnabled();
    expect(screen.queryByText(/did not load/)).not.toBeInTheDocument();
  });
});
