import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const authenticatedFetchMock = vi.hoisted(() => vi.fn());
vi.mock('@/lib/authenticatedFetch', () => ({ authenticatedFetch: authenticatedFetchMock }));

import { LeagueMatchupsPanel, LIVE_SCORING_REFRESH_MS } from './LeagueMatchupsPanel';

type Status = 'SCHEDULED' | 'LIVE' | 'FINAL';

function respond(status: Status) {
  return () =>
    Promise.resolve({
      ok: true,
      json: async () => ({
        success: true,
        data: {
          round: 3,
          availableRounds: [3],
          matchups: [
            {
              id: 'm1',
              round: 3,
              status,
              homeMember: { id: 'h', teamName: 'Ball Magnets', players: [] },
              awayMember: { id: 'a', teamName: 'Hard Ball Gets', players: [] },
              homeCategoryWins: 1,
              awayCategoryWins: 1,
              drawnCategories: 1,
              categoryRows: [
                row('goals', 'Goals', 'G', 14, 11, 'home'),
                row('tackles', 'Tackles', 'T', 68, 74, 'away'),
                row('intercepts', 'Intercepts', 'ITC', 58, 58, 'draw'),
                row('clangers', 'Clangers', 'CL', 40, 44, 'home', 'LOW_WINS'),
              ],
            },
          ],
        },
      }),
    });
}

function row(
  category: string,
  label: string,
  shortLabel: string,
  homeValue: number,
  awayValue: number,
  winner: 'home' | 'away' | 'draw',
  direction: 'HIGH_WINS' | 'LOW_WINS' = 'HIGH_WINS'
) {
  return { category, label, shortLabel, homeValue, awayValue, direction, winner };
}

async function totalsTable() {
  return within(await screen.findByRole('table', { name: /totals by scoring category/i }));
}

describe('LeagueMatchupsPanel category totals', () => {
  beforeEach(() => {
    authenticatedFetchMock.mockReset();
  });

  it('states each category result in text, not colour alone', async () => {
    authenticatedFetchMock.mockImplementation(respond('LIVE'));
    render(<LeagueMatchupsPanel leagueId="league-1" currentUserId="user-1" />);

    const table = await totalsTable();
    const homeRow = table.getByRole('row', { name: /Ball Magnets/ });
    const awayRow = table.getByRole('row', { name: /Hard Ball Gets/ });

    expect(within(homeRow).getByText('Goals won')).toBeInTheDocument();
    expect(within(homeRow).getByText('Tackles lost')).toBeInTheDocument();
    expect(within(homeRow).getByText('Intercepts drawn')).toBeInTheDocument();
    expect(within(awayRow).getByText('Goals lost')).toBeInTheDocument();
    expect(within(awayRow).getByText('Tackles won')).toBeInTheDocument();
  });

  it('names each abbreviated category header in full', async () => {
    authenticatedFetchMock.mockImplementation(respond('FINAL'));
    render(<LeagueMatchupsPanel leagueId="league-1" currentUserId="user-1" />);

    const table = await totalsTable();
    expect(table.getByTitle('Intercepts')).toHaveTextContent('ITC');
  });

  it('sets the score column as a table number: Saira, right-aligned with its header', async () => {
    authenticatedFetchMock.mockImplementation(respond('FINAL'));
    render(<LeagueMatchupsPanel leagueId="league-1" currentUserId="user-1" />);

    const table = await totalsTable();
    expect(table.getByRole('columnheader', { name: 'Score' })).toHaveClass('text-right');
    const homeRow = table.getByRole('row', { name: /Ball Magnets/ });
    const score = within(homeRow).getAllByRole('cell').at(-1)!;
    expect(score).toHaveClass('text-right', 'font-sans');
    expect(score).not.toHaveClass('font-display');
  });

  it('marks a category the lower total wins, and only that one', async () => {
    authenticatedFetchMock.mockImplementation(respond('LIVE'));
    render(<LeagueMatchupsPanel leagueId="league-1" currentUserId="user-1" />);

    const table = await totalsTable();
    expect(table.getByRole('columnheader', { name: /^CL.*lower wins/i })).toBeInTheDocument();
    expect(table.getByRole('columnheader', { name: /^G$/ })).toBeInTheDocument();
    expect(table.getAllByText(/lower wins/i)).toHaveLength(1);
  });

  it('asks for a lineup before a matchup with no players, and not once it is final', async () => {
    authenticatedFetchMock.mockImplementation(respond('SCHEDULED'));
    const { unmount } = render(<LeagueMatchupsPanel leagueId="l" currentUserId="u" />);
    expect(await screen.findByText('Set your lineup')).toBeInTheDocument();
    unmount();

    authenticatedFetchMock.mockImplementation(respond('FINAL'));
    render(<LeagueMatchupsPanel leagueId="l" currentUserId="u" />);
    expect(
      await screen.findByText('No players were recorded for this matchup.')
    ).toBeInTheDocument();
    expect(screen.queryByText('Set your lineup')).not.toBeInTheDocument();
  });

  it('shows no result before the matchup starts', async () => {
    authenticatedFetchMock.mockImplementation(respond('SCHEDULED'));
    render(<LeagueMatchupsPanel leagueId="league-1" currentUserId="user-1" />);

    const table = await totalsTable();
    expect(table.queryByText(/ (won|lost|drawn)$/)).not.toBeInTheDocument();
  });

  it('labels live totals as provisional until the round is final', async () => {
    const live = respond('LIVE');
    authenticatedFetchMock.mockImplementation(async () => {
      const response = await live();
      const body = await response.json();
      (body.data.matchups[0] as Record<string, unknown>).provisional = true;
      return { ok: true, json: async () => body };
    });
    render(<LeagueMatchupsPanel leagueId="league-1" currentUserId="user-1" />);

    expect(await screen.findByText('Live · provisional')).toBeInTheDocument();
  });

  it('shows the start time in the league timezone, labelled', async () => {
    const scheduled = respond('SCHEDULED');
    authenticatedFetchMock.mockImplementation(async () => {
      const response = await scheduled();
      const body = await response.json();
      (body.data.matchups[0] as Record<string, unknown>).startsAt = '2026-10-03T09:30:00.000Z';
      return { ok: true, json: async () => body };
    });
    render(
      <LeagueMatchupsPanel leagueId="league-1" currentUserId="user-1" timeZone="Australia/Perth" />
    );

    expect(await screen.findByText(/^Starts Sat,? 3 Oct,? 5:30\spm AWST$/)).toBeInTheDocument();
  });
});

function respondEmpty(canManage: boolean) {
  return () =>
    Promise.resolve({
      ok: true,
      json: async () => ({
        success: true,
        data: { round: 1, availableRounds: [], matchups: [], permissions: { canManage } },
      }),
    });
}

describe('LeagueMatchupsPanel before any fixtures exist', () => {
  beforeEach(() => {
    authenticatedFetchMock.mockReset();
  });

  it('shows the nine-category preview and lets a commissioner open league settings', async () => {
    authenticatedFetchMock.mockImplementation(respondEmpty(true));
    const onOpenSettings = vi.fn();
    render(
      <LeagueMatchupsPanel
        leagueId="league-1"
        currentUserId="user-1"
        categories={['goals', 'tackles', 'inside50s']}
        onOpenSettings={onOpenSettings}
      />
    );

    expect(
      await screen.findByRole('table', { name: /preview of your weekly matchup, no fixtures yet/i })
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /open league settings/i }));
    expect(onOpenSettings).toHaveBeenCalledTimes(1);
  });

  it('does not offer league settings to someone who cannot manage the league', async () => {
    authenticatedFetchMock.mockImplementation(respondEmpty(false));
    render(
      <LeagueMatchupsPanel
        leagueId="league-1"
        currentUserId="user-1"
        categories={['goals']}
        onOpenSettings={vi.fn()}
      />
    );

    await screen.findByRole('table', { name: /preview of your weekly matchup/i });
    expect(screen.queryByRole('button', { name: /open league settings/i })).not.toBeInTheDocument();
  });

  it('announces loading as a status while matchups are fetched', () => {
    authenticatedFetchMock.mockImplementation(() => new Promise(() => {}));
    render(<LeagueMatchupsPanel leagueId="league-1" currentUserId="user-1" />);

    expect(screen.getByRole('status')).toHaveTextContent(/loading matchups/i);
  });
});

describe('LeagueMatchupsPanel live refresh', () => {
  let visibility: DocumentVisibilityState = 'visible';

  beforeEach(() => {
    authenticatedFetchMock.mockReset();
    visibility = 'visible';
    vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility);
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  // The table appears at commit, but polling starts in a passive effect that React runs on a later
  // real task (RTL turns the act environment off inside findBy/waitFor). Advancing the fake clock
  // before that effect runs would skip the first tick, so wait until polling is installed.
  async function livePollingStarted(setIntervalSpy: ReturnType<typeof vi.spyOn>) {
    await waitFor(() =>
      expect(setIntervalSpy).toHaveBeenCalledWith(expect.any(Function), LIVE_SCORING_REFRESH_MS)
    );
  }

  it('refreshes the scores while a matchup is live, without blanking the page', async () => {
    const setIntervalSpy = vi.spyOn(window, 'setInterval');
    authenticatedFetchMock.mockImplementation(respond('LIVE'));
    render(<LeagueMatchupsPanel leagueId="league-1" currentUserId="user-1" />);
    await totalsTable();
    await livePollingStarted(setIntervalSpy);
    expect(authenticatedFetchMock).toHaveBeenCalledTimes(1);

    authenticatedFetchMock.mockImplementation(() => new Promise(() => {}));
    await act(async () => {
      vi.advanceTimersByTime(LIVE_SCORING_REFRESH_MS);
    });

    expect(authenticatedFetchMock).toHaveBeenCalledTimes(2);
    expect(screen.queryByText(/loading matchups/i)).not.toBeInTheDocument();
    expect(screen.getByRole('table', { name: /totals by scoring category/i })).toBeInTheDocument();
  });

  it('says how old the scores are when a refresh fails, and clears it once one works', async () => {
    const setIntervalSpy = vi.spyOn(window, 'setInterval');
    authenticatedFetchMock.mockImplementation(respond('LIVE'));
    render(
      <LeagueMatchupsPanel leagueId="league-1" currentUserId="user-1" timeZone="Australia/Perth" />
    );
    await totalsTable();
    await livePollingStarted(setIntervalSpy);
    expect(screen.queryByText(/couldn’t refresh the scores/i)).not.toBeInTheDocument();

    authenticatedFetchMock.mockImplementation(() => Promise.reject(new Error('offline')));
    await act(async () => {
      vi.advanceTimersByTime(LIVE_SCORING_REFRESH_MS);
    });

    const notice = await screen.findByText(/couldn’t refresh the scores/i);
    expect(notice).toHaveAttribute('role', 'status');
    expect(notice).toHaveTextContent(/These are from \d{1,2}:\d{2}\s?[ap]m AWST\. Trying again/i);
    expect(screen.getByRole('table', { name: /totals by scoring category/i })).toBeInTheDocument();

    authenticatedFetchMock.mockImplementation(respond('LIVE'));
    await act(async () => {
      vi.advanceTimersByTime(LIVE_SCORING_REFRESH_MS);
    });
    await waitFor(() =>
      expect(screen.queryByText(/couldn’t refresh the scores/i)).not.toBeInTheDocument()
    );
  });

  it('pauses while the tab is hidden and catches up when it is shown again', async () => {
    const setIntervalSpy = vi.spyOn(window, 'setInterval');
    authenticatedFetchMock.mockImplementation(respond('LIVE'));
    render(<LeagueMatchupsPanel leagueId="league-1" currentUserId="user-1" />);
    await totalsTable();
    await livePollingStarted(setIntervalSpy);

    visibility = 'hidden';
    await act(async () => {
      vi.advanceTimersByTime(LIVE_SCORING_REFRESH_MS * 3);
    });
    expect(authenticatedFetchMock).toHaveBeenCalledTimes(1);

    visibility = 'visible';
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await waitFor(() => expect(authenticatedFetchMock).toHaveBeenCalledTimes(2));
  });

  it('does not poll when no matchup is live', async () => {
    authenticatedFetchMock.mockImplementation(respond('FINAL'));
    render(<LeagueMatchupsPanel leagueId="league-1" currentUserId="user-1" />);
    await totalsTable();

    await act(async () => {
      vi.advanceTimersByTime(LIVE_SCORING_REFRESH_MS * 2);
    });
    expect(authenticatedFetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('LeagueMatchupsPanel in a No Losers league (#1296)', () => {
  const player = (
    playerId: string,
    name: string,
    noLosers: unknown,
    goals: number,
    rawGoals?: number
  ) => ({
    playerId,
    name,
    position: 'MID',
    slot: 'MID',
    slotIndex: 0,
    total: goals,
    hasStats: true,
    noLosers,
    categories: [
      {
        category: 'goals',
        shortLabel: 'G',
        value: goals,
        ...(rawGoals === undefined ? {} : { rawValue: rawGoals }),
      },
    ],
  });

  beforeEach(() => {
    authenticatedFetchMock.mockReset();
    authenticatedFetchMock.mockImplementation(() =>
      Promise.resolve({
        ok: true,
        json: async () => ({
          success: true,
          data: {
            round: 3,
            availableRounds: [3],
            noLosersRound: {
              games: [
                {
                  matchUid: '2025-R3-GEE-HAW',
                  homeClub: 'Geelong',
                  awayClub: 'Hawthorn',
                  homePoints: 90,
                  awayPoints: 70,
                  state: 'FINAL',
                  startsAt: null,
                },
                {
                  matchUid: '2025-R3-SYD-CAR',
                  homeClub: 'Sydney',
                  awayClub: 'Carlton',
                  homePoints: null,
                  awayPoints: null,
                  state: 'RESULT_PENDING',
                  startsAt: null,
                },
              ],
            },
            matchups: [
              {
                id: 'm1',
                round: 3,
                status: 'LIVE',
                provisional: true,
                waitingOnResults: ['Waiting on the result of Sydney v Carlton'],
                noLosersClubCounts: [
                  { club: 'Geelong', home: 1, away: 0 },
                  { club: 'Hawthorn', home: 1, away: 2 },
                ],
                homeMember: {
                  id: 'h',
                  teamName: 'Ball Magnets',
                  players: [
                    player(
                      'p1',
                      'Zeroed Zac',
                      { status: 'COUNTED', clubResult: 'LOSS', margin: -20, multiplier: 0 },
                      0,
                      3
                    ),
                    player(
                      'p2',
                      'Half Hal',
                      { status: 'COUNTED', clubResult: 'LOSS', margin: -4, multiplier: 0.5 },
                      1.5,
                      3
                    ),
                    player('p3', 'Pending Pat', { status: 'RESULT_PENDING' }, 2),
                    player(
                      'p4',
                      'Winner Will',
                      { status: 'COUNTED', clubResult: 'WIN', margin: 20, multiplier: 1 },
                      1
                    ),
                  ],
                },
                awayMember: { id: 'a', teamName: 'Hard Ball Gets', players: [] },
                homeCategoryWins: 1,
                awayCategoryWins: 0,
                drawnCategories: 0,
                categoryRows: [row('goals', 'Goals', 'G', 4.5, 2, 'home')],
              },
            ],
          },
        }),
      })
    );
  });

  it('marks each player row with its club result in words, with the raw line kept', async () => {
    render(<LeagueMatchupsPanel leagueId="league-1" currentUserId="user-1" />);
    const box = within(await screen.findByRole('table', { name: 'Ball Magnets box score' }));

    const zeroed = within(box.getByRole('row', { name: /Zeroed Zac/ }));
    expect(zeroed.getByText('Zeroed: lost by 20')).toBeInTheDocument();
    expect(zeroed.getByText('Zeroed: club lost by 20, not counted')).toBeInTheDocument();
    expect(zeroed.getByText('3').tagName).toBe('S');
    expect(zeroed.getByText(', raw 3 not counted')).toBeInTheDocument();

    const half = within(box.getByRole('row', { name: /Half Hal/ }));
    expect(half.getByText('Half: lost by 4')).toBeInTheDocument();
    expect(half.getByText('1.5')).toBeInTheDocument();
    expect(half.getByText('of 3')).toBeInTheDocument();

    const pending = within(box.getByRole('row', { name: /Pending Pat/ }));
    expect(pending.getByText('Result pending')).toBeInTheDocument();

    const winner = within(box.getByRole('row', { name: /Winner Will/ }));
    expect(winner.getByText('Won by 20')).toBeInTheDocument();
    expect(winner.queryByText(/^of /)).toBeNull();

    expect(screen.getByText('Live · provisional')).toBeInTheDocument();
    expect(screen.getByText('Waiting on the result of Sydney v Carlton')).toBeInTheDocument();
  });

  it("shows the round's AFL games with each side's counted players per club", async () => {
    render(<LeagueMatchupsPanel leagueId="league-1" currentUserId="user-1" />);
    const strip = within(await screen.findByRole('region', { name: 'AFL results this round' }));

    expect(strip.getAllByRole('listitem')).toHaveLength(2);
    expect(
      strip.getByText(
        'Geelong 90 v Hawthorn 70. GEE won by 20. Counted players on Geelong: Ball Magnets 1, Hard Ball Gets 0. On Hawthorn: Ball Magnets 1, Hard Ball Gets 2.'
      )
    ).toBeInTheDocument();
    expect(strip.getByText('Result pending')).toBeInTheDocument();
    expect(strip.getByText('Counted players: Ball Magnets · Hard Ball Gets')).toBeInTheDocument();
  });
});
