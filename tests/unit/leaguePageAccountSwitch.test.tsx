import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import LeaguePageClient from '@/app/(app)/leagues/[id]/LeaguePageClient';
import type { LeagueTradeCentreSnapshot } from '@/server/leagues/trades/tradeContracts';
import type { League } from '@/types/leagues';

const mocks = vi.hoisted(() => ({
  auth: { user: null as { uid: string } | null, loading: true },
  router: { refresh: vi.fn() },
}));

vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => mocks.auth }));
vi.mock('next/navigation', () => ({ useRouter: () => mocks.router }));
vi.mock('@/components/league/LeagueTabs', () => ({
  default: (props: {
    currentUserId?: string;
    initialTradeCentre?: object | null;
    initialTradeCentreError?: string | null;
    initialTradeDigest?: object | null;
  }) => (
    <dl>
      <dd data-testid="viewer">{props.currentUserId ?? 'nobody'}</dd>
      <dd data-testid="trades">{props.initialTradeCentre ? 'trades' : 'none'}</dd>
      <dd data-testid="trades-error">{props.initialTradeCentreError ?? 'none'}</dd>
      <dd data-testid="digest">{props.initialTradeDigest ? 'digest' : 'none'}</dd>
    </dl>
  ),
}));

const league = { id: 'league-1', name: 'Bayside Battlers' } as League;
const tradeCentre = {} as LeagueTradeCentreSnapshot;

function page() {
  return (
    <LeaguePageClient
      league={league}
      members={[]}
      leagueId="league-1"
      initialUserId="coach-a"
      initialTradeCentre={tradeCentre}
      initialTradeCentreError="Coach A cannot trade."
      initialTradeDigest={{ actionRequired: 2, pending: 2, recent: [] }}
    />
  );
}

function shown() {
  return ['viewer', 'trades', 'trades-error', 'digest'].map(
    (id) => screen.getByTestId(id).textContent
  );
}

describe('league page when the signed-in account changes in another tab', () => {
  beforeEach(() => {
    mocks.router.refresh.mockReset();
    mocks.auth = { user: null, loading: true };
  });

  it("shows the server's coach while sign-in loads, and changes nothing when it is them", () => {
    const { rerender } = render(page());
    const asCoachA = ['coach-a', 'trades', 'Coach A cannot trade.', 'digest'];
    expect(shown()).toEqual(asCoachA);

    mocks.auth = { user: { uid: 'coach-a' }, loading: false };
    rerender(page());
    expect(shown()).toEqual(asCoachA);
    expect(mocks.router.refresh).not.toHaveBeenCalled();
  });

  it.each([
    ['signs out', null, 'nobody'],
    ['switches to another account', { uid: 'coach-b' }, 'coach-b'],
  ])("drops the last coach's team and trades when the person %s", (_label, user, viewer) => {
    mocks.auth = { user: { uid: 'coach-a' }, loading: false };
    const { rerender } = render(page());

    mocks.auth = { user, loading: false };
    rerender(page());
    expect(shown()).toEqual([viewer, 'none', 'none', 'none']);
    expect(mocks.router.refresh).toHaveBeenCalledTimes(1);
  });
});
