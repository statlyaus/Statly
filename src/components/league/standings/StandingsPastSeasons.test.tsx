import { render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const authenticatedFetchMock = vi.hoisted(() => vi.fn());
vi.mock('@/lib/authenticatedFetch', () => ({ authenticatedFetch: authenticatedFetchMock }));

import type { PastSeason, PastSeasons } from '@/server/leagues/pastSeasons';

import { StandingsPastSeasons } from './StandingsPastSeasons';

type Result = NonNullable<PastSeason['result']>;

const row = (memberId: string, wins: number, losses: number): Result['ladder'][number] => ({
  memberId,
  wins,
  losses,
  draws: 1,
  categoryWins: wins * 5,
  categoryLosses: losses * 5,
  categoryDraws: 2,
  pointsFor: 0,
  pointsAgainst: 0,
  tieBreakCategoryTotal: null,
});
const final = (
  bracketKey: string,
  score: [number, number],
  winnerMemberId: string | null,
  status: 'FINAL' | 'SCHEDULED' = 'FINAL'
): Result['finals'][number] => ({
  round: bracketKey === 'GF' ? 13 : 12,
  bracketKey,
  status,
  homeMemberId: 'alpha',
  awayMemberId: 'gone',
  homeCategoryWins: score[0],
  awayCategoryWins: score[1],
  drawnCategories: 0,
  winnerMemberId,
});

const teams: PastSeasons['teams'] = {
  alpha: { teamName: 'Alpha FC', teamLogoUrl: null },
  gone: { teamName: 'Deleted team', teamLogoUrl: null },
};
const result = (overrides: Partial<Result> = {}): Result => ({
  ladder: [row('gone', 9, 1), row('alpha', 7, 3)],
  finals: [],
  champion: { outcome: 'LADDER_LEADER', memberId: 'gone' },
  ...overrides,
});
const season = (year: number, seasonResult: PastSeason['result']): PastSeason => ({
  seasonId: `s-${year}`,
  label: `${year} season`,
  result: seasonResult,
});

async function renderSeasons(...seasons: PastSeason[]) {
  authenticatedFetchMock.mockResolvedValue({
    ok: true,
    json: async () => ({ success: true, data: { seasons, teams, viewerMemberId: 'alpha' } }),
  });
  const view = render(<StandingsPastSeasons leagueId="league-1" currentUserId="user-1" />);
  await screen.findAllByRole('heading', { level: 3 });
  return view;
}

describe('StandingsPastSeasons', () => {
  beforeEach(() => authenticatedFetchMock.mockReset());

  it('shows each season in the order given, with its premier and final ladder, and no links', async () => {
    const { container } = await renderSeasons(
      season(2027, result({ champion: { outcome: 'GRAND_FINAL_WINNER', memberId: 'alpha' } })),
      season(2026, result())
    );

    expect(
      screen.getAllByRole('heading', { level: 3 }).map((heading) => heading.textContent)
    ).toEqual(['2027 season', '2026 season']);
    const latest = within(screen.getByRole('region', { name: '2027 season' }));
    expect(latest.getByText('League Premier').parentElement).toHaveTextContent(
      'League PremierAlpha FCWon the Grand Final'
    );
    const table = latest.getByRole('table', { name: '2027 season, final ladder' });
    // The premier finished second: the ladder keeps its own order.
    expect(
      within(table)
        .getAllByRole('row')
        .slice(1)
        .map((tableRow) => tableRow.textContent)
    ).toEqual([
      expect.stringMatching(/^1.*Deleted team9–1–145–5–2$/),
      expect.stringMatching(/^2.*Alpha FC \(your team\)7–3–135–15–2$/),
    ]);
    expect(within(table).getAllByRole('rowheader')).toHaveLength(2);
    expect(
      within(screen.getByRole('region', { name: '2026 season' })).getByText(
        'Finished first on the ladder, with no finals series'
      )
    ).toBeInTheDocument();
    expect(container.querySelector('a')).toBeNull();
  });

  it('shows the finals by name, with a drawn Grand Final won as the higher seed', async () => {
    await renderSeasons(
      season(
        2026,
        result({
          finals: [final('SF_1_V_4', [5, 4], 'alpha'), final('GF', [4, 4], null)],
          champion: { outcome: 'HIGHER_SEED', memberId: 'gone' },
        })
      )
    );

    expect(screen.getByText('League Premier').parentElement).toHaveTextContent(
      'Deleted teamGrand Final drawn, won as the higher seed'
    );
    const finals = within(screen.getByRole('list', { name: 'Finals' }));
    expect(finals.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'Semi FinalAlpha FC 5–4 Deleted team',
      'Grand FinalAlpha FC 4–4 Deleted team, drawn',
    ]);
  });

  it('says when a final was won or lost by forfeit', async () => {
    await renderSeasons(
      season(
        2026,
        result({
          finals: [
            { ...final('SF_1_V_4', [9, 0], 'alpha'), forfeit: 'away' },
            { ...final('SF_2_V_3', [0, 0], null), forfeit: 'both' },
          ],
        })
      )
    );

    const finals = within(screen.getByRole('list', { name: 'Finals' }));
    expect(finals.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'Semi FinalAlpha FC 9–0 Deleted team, won by forfeit',
      'Semi FinalAlpha FC 0–0 Deleted team, both teams lost by forfeit',
    ]);
  });

  it.each([
    ['GRAND_FINAL_DRAWN', 'FINAL', /^The Grand Final was drawn\. No premier is named/],
    ['GRAND_FINAL_NOT_PLAYED', 'SCHEDULED', /^The Grand Final was not played, so there is no/],
  ] as const)('names no premier for %s', async (outcome, status, message) => {
    await renderSeasons(
      season(
        2026,
        result({
          finals: [final('GF', [0, 0], null, status)],
          champion: { outcome, memberId: null },
        })
      )
    );

    expect(screen.getByText(message)).toBeInTheDocument();
    expect(screen.queryByText('League Premier')).not.toBeInTheDocument();
    expect(screen.queryAllByText('Not played')).toHaveLength(status === 'SCHEDULED' ? 1 : 0);
  });

  it('says when a season was not recorded', async () => {
    await renderSeasons(season(2026, null));

    expect(screen.getByText('Final standings were not recorded.')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('says so when there are none', async () => {
    authenticatedFetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ success: true, data: { seasons: [], teams: {}, viewerMemberId: null } }),
    });
    render(<StandingsPastSeasons leagueId="league-1" />);

    expect(await screen.findByText('No past seasons yet.')).toBeInTheDocument();
  });

  it('says when it could not load', async () => {
    authenticatedFetchMock.mockResolvedValue({
      ok: false,
      json: async () => ({ success: false }),
    });
    render(<StandingsPastSeasons leagueId="league-1" />);

    expect(await screen.findByRole('alert')).toHaveTextContent('Past seasons did not load.');
  });
});
