import { render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { TeamCard } from '@/components/dashboard/DashboardCards';
import type { ManagerHomeLeague } from '@/server/dashboard/managerHome';

import DashboardClient from './DashboardClient';

const mocks = vi.hoisted(() => ({
  replace: vi.fn(),
  useAuth: vi.fn(),
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: mocks.useAuth,
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    replace: mocks.replace,
  }),
}));

vi.mock('@/components/navigation/AppLayout', () => ({
  default: ({ children }: { children: ReactNode }) => (
    <div>
      <div>Legacy navigation</div>
      {children}
    </div>
  ),
}));

vi.mock('@/components/dashboard/DashboardLoading', () => ({
  default: () => <div>Restoring dashboard session</div>,
}));

vi.mock('@/components/dashboard/ModularDashboard', () => ({
  default: ({ user }: { user: { email?: string | null } }) => <div>Dashboard for {user.email}</div>,
}));

describe('DashboardClient auth restore behavior', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('redirects unauthenticated users to login once Firebase auth resolves', async () => {
    mocks.useAuth.mockReturnValue({ user: null, loading: false });

    render(<DashboardClient showBasketball={false} />);

    await waitFor(() => {
      expect(mocks.replace).toHaveBeenCalledWith('/login?next=%2Fdashboard');
    });
    expect(screen.getByText('Restoring dashboard session')).toBeInTheDocument();
    expect(screen.queryByText('Legacy navigation')).not.toBeInTheDocument();
  });

  it('keeps the legacy navigation out of the auth-resolution state', () => {
    mocks.useAuth.mockReturnValue({ user: null, loading: true });

    render(<DashboardClient showBasketball={false} />);

    expect(screen.getByText('Restoring dashboard session')).toBeInTheDocument();
    expect(screen.queryByText('Legacy navigation')).not.toBeInTheDocument();
  });

  it('renders the dashboard once Firebase auth is available', () => {
    mocks.useAuth.mockReturnValue({
      user: { email: 'tester@statly.dev' },
      loading: false,
    });

    render(<DashboardClient showBasketball={false} />);

    expect(screen.getByText('Dashboard for tester@statly.dev')).toBeInTheDocument();
    expect(screen.getByText('Legacy navigation')).toBeInTheDocument();
  });
});

describe('Dashboard TeamCard pre-draft links', () => {
  it('links Practice draft to the league preset and exposes Players and Draft shortcuts pre-draft', () => {
    const preDraftLeague: ManagerHomeLeague = {
      leagueId: 'league-9cat',
      leagueName: 'Melbourne 9-Cat',
      teamName: 'Sherrin Sharks',
      role: 'manager',
      memberCount: 8,
      maxTeams: 10,
      logoUrl: null,
      timeZone: 'Australia/Melbourne',
      seasonLabel: '2026 Season',
      status: {
        kind: 'draft_scheduled',
        draftId: 'draft-9cat',
        startsAt: '2026-10-03T10:00:00.000Z',
      },
      record: null,
      matchup: null,
      lineup: null,
      form: [],
      ladder: null,
      tradeOffersAwaitingYou: { count: 0, earliestExpiresAt: null },
      pendingWaiverClaims: 0,
    };

    render(<TeamCard league={preDraftLeague} now={new Date('2026-09-26T10:00:00.000Z')} />);

    expect(screen.getByRole('link', { name: 'Practice draft' })).toHaveAttribute(
      'href',
      '/drafts/practice?leagueId=league-9cat'
    );
    const shortcuts = screen.getByRole('navigation', { name: 'Sherrin Sharks shortcuts' });
    expect(within(shortcuts).getByRole('link', { name: 'League' })).toHaveAttribute(
      'href',
      '/leagues/league-9cat'
    );
    expect(within(shortcuts).getByRole('link', { name: 'Players' })).toHaveAttribute(
      'href',
      '/leagues/league-9cat?tab=players'
    );
    expect(within(shortcuts).getByRole('link', { name: 'Draft' })).toHaveAttribute(
      'href',
      '/leagues/league-9cat?tab=draft'
    );
    expect(within(shortcuts).getByRole('link', { name: 'Teams' })).toHaveAttribute(
      'href',
      '/leagues/league-9cat?tab=teams'
    );
  });
});
