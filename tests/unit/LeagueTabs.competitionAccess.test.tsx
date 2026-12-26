import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import LeagueTabs from '@/components/league/LeagueTabs';
import type { League, LeagueMember } from '@/types/leagues';

const mocks = vi.hoisted(() => ({
  authenticatedFetch: vi.fn(),
  push: vi.fn(),
  tab: 'league-settings',
}));

vi.mock('next/navigation', () => ({
  usePathname: () => '/leagues/league-1',
  useRouter: () => ({ push: mocks.push, refresh: vi.fn() }),
  useSearchParams: () => ({
    get: (key: string) => (key === 'tab' ? mocks.tab : null),
  }),
}));

vi.mock('@/lib/authenticatedFetch', () => ({
  authenticatedFetch: mocks.authenticatedFetch,
}));

vi.mock('@/components/league/settings/CompetitionSettingsPanel', () => ({
  CompetitionSettingsPanel: () => (
    <section data-testid="competition-settings-panel">Competition panel only</section>
  ),
}));

const league: League = {
  id: 'league-1',
  name: 'Access League',
  code: 'ACCESS01',
  type: 'private',
  ownerId: 'owner-user',
  maxTeams: 10,
  categories: ['goals'],
  tradeSettings: { tradeLimit: 10, tradeReview: 'none' },
  waiverWire: { waiverOrder: [], waiverPeriodHours: 24 },
  createdAt: '2026-07-01T00:00:00.000Z',
  status: 'preseason',
};

const coCommissioner: LeagueMember = {
  id: 'member-1',
  leagueId: 'league-1',
  userId: 'co-user',
  role: 'member',
  isCoCommissioner: true,
  teamName: 'Co Team',
  joinedAt: '2026-07-01T00:00:00.000Z',
  isActive: true,
};

const ordinaryMember: LeagueMember = {
  ...coCommissioner,
  id: 'member-2',
  userId: 'member-user',
  isCoCommissioner: false,
  teamName: 'Member Team',
};

describe('LeagueTabs co-commissioner competition access', () => {
  beforeAll(async () => {
    if (typeof globalThis.ResizeObserver === 'undefined') {
      globalThis.ResizeObserver = class ResizeObserver {
        observe() {}
        unobserve() {}
        disconnect() {}
      };
    }
    // The settings tab is a next/dynamic panel. Load its module graph once up front, so the first
    // test does not race a cold import against findBy's one-second wait on a slow CI runner.
    await import('@/components/league/LeagueSettingsPanels');
  }, 30_000);

  beforeEach(() => {
    mocks.authenticatedFetch.mockReset();
    mocks.push.mockReset();
    mocks.tab = 'league-settings';
    // The settings form only renders once its own GET succeeds, so answer it with a settings payload.
    mocks.authenticatedFetch.mockImplementation(async (url: string) => ({
      ok: true,
      status: 200,
      json: async () => (url.endsWith('/settings') ? { success: true, data: {} } : { trades: [] }),
    }));
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ claims: [], playersIndex: {} }),
      })
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows Competition Rules without loading or exposing unrelated admin settings', async () => {
    render(<LeagueTabs league={league} members={[coCommissioner]} currentUserId="co-user" />);

    expect(await screen.findByTestId('competition-settings-panel')).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'More: Competition rules' })).toHaveAttribute(
      'aria-current',
      'page'
    );
    expect(screen.queryByText('Basic information')).not.toBeInTheDocument();
    expect(screen.queryByText('Scoring settings')).not.toBeInTheDocument();
    expect(screen.queryByText('Draft settings')).not.toBeInTheDocument();

    await waitFor(() => {
      expect(mocks.authenticatedFetch).not.toHaveBeenCalledWith(
        '/api/leagues/league-1/settings',
        expect.anything(),
        expect.anything()
      );
    });
  });

  it('keeps the league owner authorized when no membership row is loaded', async () => {
    render(<LeagueTabs league={league} members={[]} currentUserId="owner-user" />);

    expect(await screen.findByTestId('competition-settings-panel')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'More: League settings' })).toHaveAttribute(
      'aria-current',
      'page'
    );
  });

  it('maps a direct protected league-settings URL to team settings for ordinary members', async () => {
    const user = userEvent.setup();
    render(<LeagueTabs league={league} members={[ordinaryMember]} currentUserId="member-user" />);

    const moreButton = await screen.findByRole('button', { name: 'More: Team settings' });
    expect(moreButton).toHaveAttribute('aria-current', 'page');
    await user.click(moreButton);
    expect(screen.getByRole('menuitem', { name: 'Team settings' })).toHaveAttribute(
      'aria-current',
      'page'
    );
    expect(screen.queryByRole('menuitem', { name: 'League settings' })).not.toBeInTheDocument();
    expect(screen.queryByTestId('competition-settings-panel')).not.toBeInTheDocument();
  });

  it('uses the server-observed tab for the initial render before client URL reconciliation', async () => {
    mocks.tab = null as unknown as string;

    render(
      <LeagueTabs
        league={league}
        members={[coCommissioner]}
        currentUserId="co-user"
        initialTab="league-settings"
      />
    );

    expect(await screen.findByTestId('competition-settings-panel')).toBeInTheDocument();
  });

  it('returns to overview when browser history removes or invalidates the tab query', async () => {
    const view = render(
      <LeagueTabs
        league={league}
        members={[coCommissioner]}
        currentUserId="co-user"
        initialTab="league-settings"
      />
    );

    expect(await screen.findByTestId('competition-settings-panel')).toBeInTheDocument();

    mocks.tab = null as unknown as string;
    view.rerender(
      <LeagueTabs
        league={league}
        members={[coCommissioner]}
        currentUserId="co-user"
        initialTab="league-settings"
      />
    );

    expect(await screen.findByRole('heading', { name: league.name })).toBeInTheDocument();
    expect(
      within(screen.getByRole('navigation', { name: 'League sections' })).getByRole('button', {
        name: 'Overview',
      })
    ).toHaveAttribute('aria-current', 'page');

    mocks.tab = 'not-a-league-tab';
    view.rerender(
      <LeagueTabs
        league={league}
        members={[coCommissioner]}
        currentUserId="co-user"
        initialTab="league-settings"
      />
    );

    expect(
      within(screen.getByRole('navigation', { name: 'League sections' })).getByRole('button', {
        name: 'Overview',
      })
    ).toHaveAttribute('aria-current', 'page');
  });
});
