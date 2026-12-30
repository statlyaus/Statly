// cspell:words Bazza Bontempelli NEWCODE
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import LeagueTabs from '@/components/league/LeagueTabs';
import type { League, LeagueMember } from '@/types/leagues';

const navigationMocks = vi.hoisted(() => ({
  push: vi.fn(),
  refresh: vi.fn(),
  tab: 'teams',
}));

const authenticatedFetchMock = vi.hoisted(() => vi.fn());

vi.mock('next/navigation', () => ({
  usePathname: () => '/leagues/league-1',
  useRouter: () => ({
    push: navigationMocks.push,
    refresh: navigationMocks.refresh,
  }),
  useSearchParams: () => ({
    get: (key: string) => (key === 'tab' ? navigationMocks.tab : null),
  }),
}));

vi.mock('@/lib/authenticatedFetch', () => ({
  authenticatedFetch: authenticatedFetchMock,
}));

const league: League = {
  id: 'league-1',
  name: 'Overfilled Fixture League',
  code: 'ABC12345',
  type: 'private',
  ownerId: 'owner-user',
  maxTeams: 12,
  categories: ['goals', 'tackles', 'inside50s'],
  tradeSettings: {
    tradeLimit: 10,
    tradeReview: 'none',
  },
  waiverWire: {
    waiverOrder: [],
    waiverPeriodHours: 24,
  },
  createdAt: '2026-06-01T00:00:00.000Z',
  status: 'preseason',
  joinStatus: 'open',
  memberRemovalOpen: true,
};

const ownerMember: LeagueMember = {
  id: 'owner-member',
  leagueId: 'league-1',
  userId: 'owner-user',
  role: 'owner',
  teamName: 'Owner Team',
  joinedAt: '2026-06-01T00:00:00.000Z',
  isActive: true,
};

const removableMember: LeagueMember = {
  id: 'removable-member',
  leagueId: 'league-1',
  userId: 'removable-user',
  role: 'member',
  teamName: 'Fixture Bot 11',
  joinedAt: '2026-06-02T00:00:00.000Z',
  isActive: true,
};

type LeagueTabsWithMemberChange = React.ComponentProps<typeof LeagueTabs> & {
  onMembersChange: (members: LeagueMember[]) => void;
};

describe('LeagueTabs manage teams tab', () => {
  // jsdom ignores the classes that show one of these at a time: the table from md up, the list below.
  it.each([
    ['table', 'region', 'League teams'],
    ['phone list', 'list', 'League Teams'],
  ] as const)(
    'lets a league owner remove a non-owner team from the teams %s',
    async (_, role, name) => {
      authenticatedFetchMock.mockReset();
      navigationMocks.refresh.mockReset();
      const onMembersChange = vi.fn();
      authenticatedFetchMock.mockResolvedValue({
        ok: true,
        json: async () => ({
          success: true,
          data: {
            removedUserId: removableMember.userId,
            memberCount: 1,
            inviteCode: 'NEWCODE2',
          },
        }),
      });

      render(
        <LeagueTabs
          {...({
            league,
            members: [ownerMember, removableMember],
            currentUserId: ownerMember.userId,
            onMembersChange,
          } satisfies LeagueTabsWithMemberChange)}
        />
      );

      expect(screen.getByRole('heading', { name: 'League Teams' })).toBeInTheDocument();

      const teams = within(screen.getByRole(role, { name }));
      expect(teams.getByRole('link', { name: /Owner Team/ })).toBeInTheDocument();
      expect(teams.queryByRole('button', { name: 'Remove Owner Team' })).not.toBeInTheDocument();
      fireEvent.click(teams.getByRole('button', { name: 'Remove Fixture Bot 11' }));
      fireEvent.click(await screen.findByRole('button', { name: 'Remove manager' }));

      await waitFor(() => {
        expect(authenticatedFetchMock).toHaveBeenCalledWith(
          '/api/leagues/league-1/members',
          expect.objectContaining({
            method: 'POST',
            body: JSON.stringify({
              action: 'removeMember',
              targetUserId: removableMember.userId,
            }),
          }),
          ownerMember.userId
        );
      });

      await waitFor(() => {
        expect(onMembersChange).toHaveBeenCalledWith([ownerMember]);
      });
      expect(
        screen.getByText(
          'Fixture Bot 11 removed. The new invite code is NEWCODE2. The old code and link no longer work.'
        )
      ).toBeInTheDocument();
      // The league, with its new invite code, is read again.
      expect(navigationMocks.refresh).toHaveBeenCalled();
    }
  );

  it('copies a direct per-team claim URL for an unclaimed Ghost Team slot', async () => {
    authenticatedFetchMock.mockReset();
    authenticatedFetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({
        success: true,
        data: {
          slots: [
            {
              id: 'slot-bont',
              teamName: 'Bontempelli FC',
              placeholderCoach: 'Bazza',
              prevFinishRank: 2,
              legacyBadge: null,
              status: 'UNCLAIMED',
            },
          ],
        },
      }),
    });

    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    render(
      <LeagueTabs league={league} members={[ownerMember]} currentUserId={ownerMember.userId} />
    );

    const copyBtn = await screen.findByRole('button', {
      name: 'Copy claim link for Bontempelli FC',
    });
    fireEvent.click(copyBtn);

    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith(
        'https://fantasy.statly.com.au/leagues/join?code=ABC12345&slot=slot-bont&team=Bontempelli%20FC'
      );
    });
    expect(
      await screen.findByRole('button', { name: 'Claim link copied for Bontempelli FC' })
    ).toBeInTheDocument();
  });

  it('offers no Remove once the server would refuse it, and names the co-commissioner', () => {
    authenticatedFetchMock.mockResolvedValue({ ok: false });
    render(
      <LeagueTabs
        league={{ ...league, memberRemovalOpen: false }}
        members={[ownerMember, { ...removableMember, isCoCommissioner: true }]}
        currentUserId={ownerMember.userId}
      />
    );

    expect(screen.queryByRole('button', { name: /^Remove/ })).not.toBeInTheDocument();
    const table = screen.getByRole('region', { name: 'League teams' });
    expect(within(table).getByText('Co-commissioner')).toBeInTheDocument();
  });
});
