import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const authenticatedFetchMock = vi.hoisted(() => vi.fn());
vi.mock('@/lib/authenticatedFetch', () => ({ authenticatedFetch: authenticatedFetchMock }));

import { buildStandingsHistory } from '@/server/leagues/standingsHistory';

import { StandingsResults } from './StandingsResults';
import type { StandingsData } from './standingsFormat';

const team = (memberId: string, teamName: string) => ({
  memberId,
  teamName,
  teamLogoUrl: null,
  wins: 1,
  losses: 0,
  draws: 0,
  categoryWins: 0,
  categoryLosses: 0,
  categoryDraws: 0,
  draftSlot: null,
});
type Status = 'FINAL' | 'LIVE' | 'SCHEDULED';
const game = (round: number, home: string, away: string, status: Status) => ({
  id: `${round}-${home}-${away}`,
  round,
  phase: 'REGULAR' as const,
  status,
  homeMemberId: home,
  awayMemberId: away,
  byeMemberId: null,
  homeCategoryWins: status === 'SCHEDULED' ? 0 : 6,
  awayCategoryWins: status === 'SCHEDULED' ? 0 : 3,
  drawnCategories: 0,
  winnerMemberId: status === 'FINAL' ? home : null,
});
const bye = (round: number, memberId: string) => ({
  ...game(round, memberId, memberId, 'SCHEDULED'),
  homeMemberId: null,
  awayMemberId: null,
  byeMemberId: memberId,
});

function league(matchups: Parameters<typeof buildStandingsHistory>[0]['matchups']): StandingsData {
  return {
    ...buildStandingsHistory({
      ladder: [team('a', 'Alpha'), team('b', 'Bravo'), team('you', 'Your team'), team('c', 'Cats')],
      matchups,
      finalsTeams: 0,
      scoringMode: 'H2H_MOST_CATEGORIES',
      categoryCount: 9,
    }),
    regularSeasonRounds: 3,
    viewerMemberId: 'you',
  };
}

/** The viewer is the away team in round 1. */
const finished = league([
  game(1, 'a', 'b', 'FINAL'),
  game(1, 'c', 'you', 'FINAL'),
  game(2, 'a', 'you', 'SCHEDULED'),
  game(2, 'b', 'c', 'SCHEDULED'),
]);

function answer(homeId: string, awayId: string, matchupId: string, tackles = 75) {
  return {
    ok: true,
    json: async () => ({
      data: {
        matchups: [
          {
            id: matchupId,
            homeMember: { id: homeId },
            awayMember: { id: awayId },
            categoryRows: [
              {
                category: 'G',
                label: 'Goals',
                shortLabel: 'G',
                homeValue: 15,
                awayValue: 10,
                direction: 'HIGH_WINS',
                winner: 'home',
              },
              {
                category: 'T',
                label: 'Tackles',
                shortLabel: 'T',
                homeValue: 64,
                awayValue: tackles,
                direction: 'HIGH_WINS',
                winner: 'away',
              },
              {
                category: 'I50',
                label: 'Inside 50s',
                shortLabel: 'I50',
                homeValue: 40,
                awayValue: 40,
                direction: 'HIGH_WINS',
                winner: 'draw',
              },
            ],
          },
        ],
      },
    }),
  };
}

const view = (data: StandingsData) => (
  <StandingsResults data={data} leagueId="league-1" currentUserId="user-1" />
);
/** The computer's table; a phone has its own. */
const wideTable = () => screen.findByRole('region', { name: /^Categories, / });

describe('StandingsResults', () => {
  beforeEach(() => {
    authenticatedFetchMock.mockReset();
    authenticatedFetchMock.mockImplementation(async (url: string) => {
      const matchupId = new URL(url, 'http://localhost').searchParams.get('matchup')!;
      const [, home, away] = matchupId.split('-');
      return answer(home!, away!, matchupId);
    });
  });

  it('opens on the last finished round with the viewer’s matchup first and open', async () => {
    render(view(finished));

    expect(screen.getByRole('heading', { name: 'Round 1' })).toBeInTheDocument();
    const [yours, other] = screen.getAllByRole('button', { expanded: undefined }).slice(2);
    expect(yours).toHaveAttribute('aria-expanded', 'true');
    expect(yours).toHaveTextContent(/^Your team.*3v6Cats/);
    expect(other).toHaveAttribute('aria-expanded', 'false');

    // The viewer was the away team, so their numbers are the away ones.
    const rows = within(await wideTable())
      .getAllByRole('row')
      .slice(1);
    expect(rows[0]).toHaveTextContent('Your team1075 (won)40 (drawn)3');
    expect(rows[1]).toHaveTextContent('Cats15 (won)6440 (drawn)6');
    expect(authenticatedFetchMock).toHaveBeenCalledTimes(1);
    expect(authenticatedFetchMock.mock.calls[0]![0]).toBe(
      '/api/leagues/league-1/matchups?round=1&matchup=1-c-you'
    );
  });

  it('asks for another matchup’s categories once, when it is opened', async () => {
    render(view(finished));
    const other = screen.getByRole('button', { name: /^Alpha/ });
    fireEvent.click(other);
    expect(await screen.findByRole('region', { name: 'Categories, Alpha v Bravo' })).toBeVisible();

    fireEvent.click(other);
    expect(screen.queryByRole('region', { name: 'Categories, Alpha v Bravo' })).toBeNull();
    fireEvent.click(other);
    expect(screen.getByRole('region', { name: 'Categories, Alpha v Bravo' })).toBeVisible();
    expect(authenticatedFetchMock).toHaveBeenCalledTimes(2);
  });

  it('steps to a round not played yet, which has no scores to open', async () => {
    render(view(finished));
    await wideTable();
    expect(screen.getByRole('button', { name: 'Previous round' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Next round' }));

    expect(screen.getByRole('heading', { name: 'Round 2' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Next round' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: /Alpha|Bravo/ })).toBeNull();
    expect(screen.getAllByRole('listitem')[0]).toHaveTextContent(/^Your team.*vAlpha/);
  });

  it('gives neither team a category when both forfeited', () => {
    const forfeited = {
      ...game(1, 'a', 'b', 'FINAL'),
      homeCategoryWins: 0,
      awayCategoryWins: 0,
      winnerMemberId: null,
    };
    render(view(league([forfeited, game(1, 'c', 'you', 'FINAL')])));

    expect(screen.getByRole('button', { name: /^Alpha/ })).toHaveTextContent(/0v0Bravo/);
  });

  it('lists a team with a bye after the matchups', () => {
    render(view(league([game(1, 'a', 'b', 'FINAL'), bye(1, 'you')])));

    expect(screen.getAllByRole('listitem').at(-1)).toHaveTextContent(/^Your team.*Bye$/);
    expect(authenticatedFetchMock).not.toHaveBeenCalled();
  });

  it('reads a live matchup again with each new set of scores and keeps the last ones if it fails', async () => {
    const live = () => league([game(1, 'you', 'a', 'LIVE'), game(1, 'b', 'c', 'LIVE')]);
    const { rerender } = render(view(live()));
    expect(within(await wideTable()).getByText('75')).toBeInTheDocument();

    authenticatedFetchMock.mockResolvedValueOnce(answer('you', 'a', '1-you-a', 81));
    rerender(view(live()));
    await waitFor(() => expect(screen.getAllByText('81')).toHaveLength(2));

    authenticatedFetchMock.mockRejectedValueOnce(new Error('offline'));
    rerender(view(live()));
    await waitFor(() => expect(authenticatedFetchMock).toHaveBeenCalledTimes(3));
    expect(screen.getAllByText('81')).toHaveLength(2);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('says when categories did not load and tries again', async () => {
    authenticatedFetchMock.mockResolvedValueOnce({ ok: false, json: async () => ({}) });
    render(view(finished));

    expect(await screen.findByRole('alert')).toHaveTextContent('Categories did not load.');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await wideTable()).toBeVisible();
  });
});
