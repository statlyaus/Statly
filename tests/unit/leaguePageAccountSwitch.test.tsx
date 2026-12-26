import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import LeaguePageClient from '@/app/(app)/leagues/[id]/LeaguePageClient';
import type { League } from '@/types/leagues';

const refresh = vi.fn();
const router = { refresh };
const auth: { user: { uid: string } | null; loading: boolean } = { user: null, loading: true };

vi.mock('next/navigation', () => ({ useRouter: () => router }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => auth }));
vi.mock('@/components/league/LeagueTabs', () => ({
  default: ({ currentUserId }: { currentUserId?: string }) => <p>Team of {currentUserId}</p>,
}));

const league = { id: 'league-1', name: 'Test league' } as League;

function page(initialUserId: string | null, errorMsg?: string) {
  return (
    <LeaguePageClient
      league={league}
      members={[]}
      leagueId="league-1"
      initialUserId={initialUserId}
      errorMsg={errorMsg}
    />
  );
}

describe('league page when the signed-in account changes', () => {
  beforeEach(() => {
    refresh.mockClear();
    auth.user = null;
    auth.loading = true;
  });

  it("shows the server's viewer while sign-in loads", () => {
    render(page('coach-a'));
    expect(screen.getByText('Team of coach-a')).toBeInTheDocument();
    expect(refresh).not.toHaveBeenCalled();
  });

  it('hides the last coach and asks the server again after a sign-out', () => {
    auth.user = { uid: 'coach-a' };
    auth.loading = false;
    const { rerender } = render(page('coach-a'));

    auth.user = null;
    rerender(page('coach-a'));

    expect(screen.queryByText(/Team of/)).not.toBeInTheDocument();
    expect(screen.getByText('Sign in to view this league.')).toBeInTheDocument();
    expect(refresh).toHaveBeenCalledTimes(1);

    // The refreshed page has no viewer and carries the server's refusal: the message stays the same.
    rerender(page(null, 'Sign in to view this league.'));
    expect(screen.getByText('You are signed out')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
  });

  it("shows the new coach only once the server has sent that coach's page", () => {
    auth.user = { uid: 'coach-b' };
    auth.loading = false;
    const { rerender } = render(page('coach-a'));
    expect(screen.queryByText(/Team of/)).not.toBeInTheDocument();

    rerender(page('coach-b'));
    expect(screen.getByText('Team of coach-b')).toBeInTheDocument();
    expect(refresh).toHaveBeenCalledTimes(1);
  });
});
