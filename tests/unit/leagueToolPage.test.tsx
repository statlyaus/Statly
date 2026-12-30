import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  lastLeagueId: undefined as string | undefined,
}));

vi.mock('next/navigation', () => ({
  redirect: vi.fn(),
  useRouter: () => ({ push: mocks.push }),
}));
vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: () => (mocks.lastLeagueId ? { value: mocks.lastLeagueId } : undefined),
  }),
}));
vi.mock('@/lib/serverAuth', () => ({
  getAuthenticatedUserIdFromServerContext: async () => 'user-1',
}));
vi.mock('@/server/leagues/memberLeagueOptions', () => ({
  loadMemberLeagueOptions: async () => [
    { id: 'league-undrafted', name: 'Undrafted' },
    { id: 'league-playing', name: 'Playing', inSeason: true },
    { id: 'league-third', name: 'Third' },
  ],
}));

import { LeagueToolPage } from '@/components/league/tools/LeagueToolPage';

async function open(requestedLeagueId?: string) {
  render(
    await LeagueToolPage({
      path: '/live-scoring',
      title: 'Live Scoring',
      description: 'Matchups',
      requestedLeagueId,
      children: ({ league }) => <p>Showing {league.id}</p>,
    })
  );
}

describe('LeagueToolPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.lastLeagueId = undefined;
  });

  it('opens on a league being played, not a newer one with nothing to show', async () => {
    await open();
    expect(screen.getByText('Showing league-playing')).toBeVisible();
  });

  it('opens on the league the viewer was last in', async () => {
    mocks.lastLeagueId = 'league-third';
    await open();
    expect(screen.getByText('Showing league-third')).toBeVisible();
  });

  it('remembers a league picked here, so the other pages open on it too', async () => {
    await open('league-undrafted');
    fireEvent.change(screen.getByRole('combobox', { name: 'League' }), {
      target: { value: 'league-third' },
    });

    expect(mocks.push).toHaveBeenCalledWith('/live-scoring?league=league-third');
    expect(document.cookie).toContain('statly_last_league_id=league-third');
  });
});
