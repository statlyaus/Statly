import { render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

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
