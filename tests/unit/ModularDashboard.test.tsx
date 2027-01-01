import '@testing-library/jest-dom/vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { ManagerHomeLeague } from '@/server/dashboard/managerHome';

const fetchJsonMock = vi.hoisted(() => vi.fn());

vi.mock('@/lib/api', () => ({ fetchJson: fetchJsonMock }));
vi.mock('@/lib/authenticatedFetch', () => ({ authenticatedFetch: vi.fn() }));
vi.mock('@/lib/logger', () => ({ logger: { error: vi.fn() } }));

import ModularDashboard from '@/components/dashboard/ModularDashboard';
import { LeagueList } from '@/components/dashboard/LeagueList';
import { formatCountdown, sortLeagues } from '@/components/dashboard/dashboardModel';
import { formatLeagueDate, formatLeagueTime } from '@/lib/leagueTime';

const now = new Date('2026-09-26T10:00:00.000Z');

function league(overrides: Partial<ManagerHomeLeague> = {}): ManagerHomeLeague {
  return {
    leagueId: 'league-1',
    leagueName: 'Friday Night League',
    teamName: 'Ball Magnets',
    role: 'manager',
    memberCount: 8,
    maxTeams: 10,
    logoUrl: null,
    timeZone: 'Australia/Melbourne',
    status: { kind: 'season_setup' },
    record: null,
    matchup: null,
    lineup: null,
    form: [],
    ladder: null,
    tradeOffersAwaitingYou: { count: 0, earliestExpiresAt: null },
    pendingWaiverClaims: 0,
    ...overrides,
  };
}

const user = { uid: 'user-1', email: 'tester@statly.dev' } as never;

describe('league times', () => {
  it('formats times in the league timezone with its abbreviation', () => {
    expect(formatLeagueTime('2026-10-03T09:30:00.000Z', 'Australia/Melbourne')).toMatch(
      /Sat,? 3 Oct.*7:30.*pm.*AEST/i
    );
  });

  it('gives the day alone for the line above the time', () => {
    expect(formatLeagueDate('2026-10-03T15:30:00.000Z', 'Australia/Melbourne')).toBe('Sun 4 Oct');
    expect(formatLeagueDate('2026-10-03T15:30:00.000Z', 'Not/AZone')).toBe('Sat 3 Oct');
  });

  it('falls back to UTC for an unknown timezone', () => {
    expect(formatLeagueTime('2026-10-03T09:30:00.000Z', 'Not/AZone')).toMatch(/UTC/);
  });
});

describe('formatCountdown', () => {
  it('counts whole days, then hours and minutes, and stops at the start', () => {
    const until = (isoDate: string) => formatCountdown(isoDate, now);
    expect(until('2026-10-08T21:00:00.000Z')).toBe('12 days');
    expect(until('2026-09-27T10:00:00.000Z')).toBe('1 day');
    expect(until('2026-09-26T12:14:00.000Z')).toBe('2h 14m');
    expect(until('2026-09-26T10:00:00.000Z')).toBeNull();
  });
});

describe('sortLeagues', () => {
  it('puts live rounds and live drafts ahead of leagues waiting on a draft', () => {
    const sorted = sortLeagues([
      league({
        leagueId: 'waiting',
        status: { kind: 'draft_scheduled', draftId: null, startsAt: null },
      }),
      league({
        leagueId: 'drafting',
        status: { kind: 'draft_live', draftId: 'd', currentPick: 1, totalPicks: 2 },
      }),
      league({
        leagueId: 'live',
        status: { kind: 'round_live', roundLabel: 'Round 1', endsAt: null },
      }),
    ]);
    expect(sorted.map((item) => item.leagueId)).toEqual(['live', 'drafting', 'waiting']);
  });
});

describe('ModularDashboard', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('keeps each job with its league, whatever else the league is doing', () => {
    render(
      <ModularDashboard
        user={user}
        initialHome={{
          generatedAt: now.toISOString(),
          leagues: [
            league({
              leagueId: 'busy',
              leagueName: 'Busy League',
              tradeOffersAwaitingYou: { count: 1, earliestExpiresAt: null },
              pendingWaiverClaims: 2,
              lineup: { round: 5, roundLabel: 'Round 5', filled: 15, required: 19, locksAt: null },
            }),
            league({ leagueId: 'quiet', leagueName: 'Quiet League' }),
          ],
        }}
      />
    );
    const busy = within(screen.getByRole('article', { name: 'Busy League' }));
    const hrefOf = (name: string) => busy.getByRole('link', { name }).getAttribute('href');
    expect(hrefOf('1 trade offer')).toBe('/leagues/busy?tab=trades');
    expect(hrefOf('2 waiver claims')).toBe('/leagues/busy?tab=waivers');
    expect(hrefOf('Set lineup 15/19')).toBe('/leagues/busy?tab=lineup&round=5');

    const quiet = within(screen.getByRole('article', { name: 'Quiet League' }));
    expect(quiet.getAllByRole('link').map((link) => link.textContent)).toEqual([
      'Quiet League',
      'Lineup',
    ]);
  });

  it('opens the first live league’s categories, and one league at a time', () => {
    const live = (leagueId: string, leagueName: string) =>
      league({
        leagueId,
        leagueName,
        status: { kind: 'round_live', roundLabel: 'Round 4', endsAt: null },
        matchup: {
          roundLabel: 'Round 4',
          status: 'live',
          startsAt: null,
          endsAt: null,
          yourCategoryWins: 1,
          opponentCategoryWins: 0,
          opponent: { teamName: 'Hard Ball Gets', logoUrl: null, record: null },
          categories: [
            {
              key: 'goals',
              label: 'Goals',
              shortLabel: 'G',
              result: 'won',
              yourValue: 12,
              opponentValue: 9,
            },
          ],
        },
      });
    const bye = live('bye', 'Bye League');
    bye.matchup = { ...bye.matchup!, opponent: null };
    render(<LeagueList leagues={[bye, live('a', 'League A'), live('b', 'League B')]} now={now} />);
    expect(screen.queryByRole('button', { name: 'Bye League categories' })).toBeNull();
    const a = screen.getByRole('button', { name: 'League A categories' });
    const b = screen.getByRole('button', { name: 'League B categories' });
    const panelOf = (button: HTMLElement) =>
      document.getElementById(button.getAttribute('aria-controls') as string);
    expect(a).toHaveAttribute('aria-expanded', 'true');
    expect(panelOf(a)).not.toHaveAttribute('inert');
    expect(panelOf(b)).toHaveAttribute('inert');

    fireEvent.click(b);
    expect(a).toHaveAttribute('aria-expanded', 'false');
    expect(b).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(b);
    expect(b).toHaveAttribute('aria-expanded', 'false');
  });

  it('shows both teams, the live score and every category', async () => {
    fetchJsonMock.mockResolvedValue({
      success: true,
      data: {
        generatedAt: now.toISOString(),
        leagues: [
          league({
            status: { kind: 'round_live', roundLabel: 'Round 4', endsAt: null },
            record: { wins: 2, losses: 1, draws: 0, rank: 3, teams: 10 },
            matchup: {
              roundLabel: 'Round 4',
              status: 'live',
              startsAt: null,
              endsAt: null,
              yourCategoryWins: 5,
              opponentCategoryWins: 4,
              opponent: {
                teamName: 'Hard Ball Gets',
                logoUrl: null,
                record: { wins: 3, losses: 0, draws: 0, rank: 1, teams: 10 },
              },
              categories: [
                {
                  key: 'goals',
                  label: 'Goals',
                  shortLabel: 'G',
                  result: 'won',
                  yourValue: 12,
                  opponentValue: 9,
                },
                {
                  key: 'tackles',
                  label: 'Tackles',
                  shortLabel: 'T',
                  result: 'lost',
                  yourValue: 61,
                  opponentValue: 70,
                },
              ],
            },
          }),
        ],
      },
    });

    render(<ModularDashboard user={user} />);

    const card = await screen.findByRole('article', { name: 'Friday Night League' });
    expect(within(card).getByText('2–1, 3rd')).toBeVisible();
    expect(within(card).getByText('3–0, 1st')).toBeVisible();
    expect(within(card).getByRole('link', { name: 'Matchup, 5 categories to 4' })).toHaveAttribute(
      'href',
      '/leagues/league-1?tab=matchups'
    );
    // The winner of each category is filled, and no number on the page is greyed out.
    expect(within(card).getByText('12').closest('dd')).toHaveClass('bg-accent');
    expect(within(card).getByText('12').closest('dd')).toHaveTextContent('Ball Magnets 12 won');
    expect(within(card).getByText('9').closest('dd')).not.toHaveClass('bg-muted');
    expect(within(card).getByText('70').closest('dd')).toHaveClass('bg-muted');
    expect(card.querySelector('.text-muted-foreground')).toBeNull();
    const liveBadge = within(card).getByText('Live');
    expect(liveBadge).toHaveClass('text-status-live');
    expect(liveBadge).not.toHaveClass('text-destructive-text');
    expect(liveBadge).not.toHaveClass('text-destructive');
    expect(fetchJsonMock).toHaveBeenCalledWith(
      '/api/dashboard/home',
      expect.objectContaining({ userId: 'user-1' })
    );
  });

  it('marks a live draft with the live status token, not the destructive one', async () => {
    fetchJsonMock.mockResolvedValue({
      success: true,
      data: {
        generatedAt: now.toISOString(),
        leagues: [
          league({
            status: { kind: 'draft_live', draftId: 'draft-1', currentPick: 12, totalPicks: 220 },
          }),
        ],
      },
    });

    render(<ModularDashboard user={user} />);

    const card = await screen.findByRole('article', { name: 'Friday Night League' });
    expect(within(card).getByText('Draft')).toBeVisible();
    const liveBadge = within(card).getByText('Live');
    expect(liveBadge).toHaveClass('text-status-live');
    expect(liveBadge).not.toHaveClass('text-destructive-text');
    expect(liveBadge).not.toHaveClass('text-destructive');
    expect(liveBadge.querySelector('[aria-hidden="true"]')).toHaveClass('bg-status-live');
  });

  it('offers joining or creating when the user has no leagues', async () => {
    fetchJsonMock.mockResolvedValue({
      success: true,
      data: { generatedAt: now.toISOString(), leagues: [] },
    });

    render(<ModularDashboard user={user} />);

    expect(await screen.findByText('You are not in a league yet')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Join league' })).toHaveAttribute(
      'href',
      '/leagues/join'
    );
  });

  it('shows a retry when loading fails', async () => {
    fetchJsonMock.mockRejectedValue(new Error('offline'));

    render(<ModularDashboard user={user} />);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Leagues could not be loaded. Try again in a moment.'
    );
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it.each([
    ['commissioner', null, 'Set draft date'],
    ['commissioner', '2026-09-01T00:00:00.000Z', 'Set draft date'],
    ['commissioner', '2026-10-03T10:00:00.000Z', 'Draft details'],
    ['manager', null, 'Draft details'],
  ] as const)('sends a %s with no draft (start %s) to "%s"', async (role, startsAt, name) => {
    fetchJsonMock.mockResolvedValue({
      success: true,
      data: {
        generatedAt: now.toISOString(),
        leagues: [league({ role, status: { kind: 'draft_scheduled', draftId: null, startsAt } })],
      },
    });
    render(<ModularDashboard user={user} />);

    const card = await screen.findByRole('article', { name: 'Friday Night League' });
    expect(within(card).getByRole('link', { name })).toHaveAttribute(
      'href',
      '/leagues/league-1?tab=draft'
    );
    expect(screen.queryByRole('link', { name: 'Draft room' })).toBeNull();
  });

  it('shows the countdown, the teams in and an invite for a scheduled draft', async () => {
    fetchJsonMock.mockResolvedValue({
      success: true,
      data: {
        generatedAt: now.toISOString(),
        leagues: [
          league({
            memberCount: 3,
            maxTeams: 12,
            role: 'commissioner',
            inviteCode: 'STATLY2027',
            status: {
              kind: 'draft_scheduled',
              draftId: 'draft-1',
              startsAt: '2026-10-03T10:00:00.000Z',
            },
          }),
        ],
      },
    });

    render(<ModularDashboard user={user} />);

    const card = await screen.findByRole('article', { name: 'Friday Night League' });
    expect(within(card).getByText('7 days')).toBeVisible();
    expect(within(card).getByText(/^Sat,? 3 Oct/)).toBeVisible();
    expect(within(card).getByText('3 of 12 teams')).toBeVisible();
    expect(within(card).getByRole('button', { name: 'Invite' })).toBeVisible();
    expect(within(card).getByRole('link', { name: 'Practice draft' })).toBeVisible();
    expect(within(card).getByRole('link', { name: 'Draft room' })).toHaveAttribute(
      'href',
      '/drafts/draft-1'
    );
    expect(within(card).getByRole('link', { name: 'Friday Night League' })).toHaveAttribute(
      'href',
      '/leagues/league-1'
    );
  });

  it('shows a ladder and activity for one league, and for none of several', () => {
    const ladder = [
      {
        position: 1,
        teamName: 'Ball Magnets',
        logoUrl: null,
        wins: 2,
        losses: 1,
        draws: 0,
        categoryWins: 15,
        categoryLosses: 12,
        isYou: true,
      },
    ];
    const recentActivity = [
      {
        id: 'a1',
        content: 'Ball Magnets claimed Errol Gulden from waivers.',
        createdAt: now.toISOString(),
        involvesYourTeam: true,
        involvesOpponent: false,
      },
    ];
    const first = league({ ladder, recentActivity });
    const home = (leagues: ManagerHomeLeague[]) => ({ generatedAt: now.toISOString(), leagues });

    const { unmount } = render(<ModularDashboard user={user} initialHome={home([first])} />);
    expect(screen.getByRole('region', { name: 'Ladder' })).toBeVisible();
    expect(screen.getByRole('region', { name: 'League activity' })).toBeVisible();
    unmount();

    render(
      <ModularDashboard
        user={user}
        initialHome={home([first, league({ leagueId: 'league-2', leagueName: 'Uni Mates' })])}
      />
    );
    expect(screen.getAllByRole('article')).toHaveLength(2);
    expect(screen.queryByRole('region', { name: 'Ladder' })).toBeNull();
    expect(screen.queryByRole('region', { name: 'League activity' })).toBeNull();
  });

  it('filters league activity down to items involving your team or opponent', async () => {
    fetchJsonMock.mockResolvedValue({
      success: true,
      data: {
        generatedAt: now.toISOString(),
        leagues: [
          league({
            recentActivity: [
              {
                id: 'a1',
                content: 'Ball Magnets claimed Errol Gulden from waivers.',
                createdAt: '2026-09-26T09:30:00.000Z',
                involvesYourTeam: true,
                involvesOpponent: false,
              },
              {
                id: 'a2',
                content: 'Other FC dropped Isaac Heeney.',
                createdAt: '2026-09-26T08:00:00.000Z',
                involvesYourTeam: false,
                involvesOpponent: false,
              },
            ],
          }),
        ],
      },
    });

    render(<ModularDashboard user={user} />);

    const activity = await screen.findByRole('region', { name: 'League activity' });
    expect(within(activity).getByRole('link', { name: 'All league activity' })).toHaveAttribute(
      'href',
      '/leagues/league-1/social?view=activity'
    );
    expect(within(activity).getByText(/Errol Gulden/)).toBeVisible();
    expect(within(activity).getByText(/Isaac Heeney/)).toBeVisible();

    fireEvent.click(within(activity).getByRole('button', { name: 'Your team (1)' }));
    expect(within(activity).getByText(/Errol Gulden/)).toBeVisible();
    expect(within(activity).queryByText(/Isaac Heeney/)).not.toBeInTheDocument();
  });

  it('says so when the invite link could not be copied', async () => {
    const writeText = vi.fn().mockRejectedValue(new Error('denied'));
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    fetchJsonMock.mockResolvedValue({
      success: true,
      data: {
        generatedAt: now.toISOString(),
        leagues: [
          league({
            memberCount: 8,
            maxTeams: 12,
            inviteCode: 'CODE123',
            status: {
              kind: 'draft_scheduled',
              draftId: 'draft-1',
              startsAt: '2026-10-03T10:00:00.000Z',
            },
          }),
        ],
      },
    });

    render(<ModularDashboard user={user} />);

    const card = await screen.findByRole('article', { name: 'Friday Night League' });
    fireEvent.click(within(card).getByRole('button', { name: 'Invite' }));
    expect(
      await within(card).findByText('Could not copy invite link. Open Teams to copy it manually.')
    ).toBeVisible();
  });

  it('offers a practice draft, and no invite once no more teams can join', () => {
    render(
      <LeagueList
        leagues={[
          league({
            memberCount: 4,
            maxTeams: 12,
            inviteCode: null,
            status: { kind: 'draft_scheduled', draftId: 'draft-1', startsAt: null },
          }),
        ]}
        now={now}
      />
    );

    expect(screen.queryByRole('button', { name: 'Invite' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Practice draft' })).toHaveAttribute(
      'href',
      '/drafts/practice?leagueId=league-1'
    );
  });

  describe('copying the invite link', () => {
    const inviteLeague = league({
      inviteCode: 'CODE123',
      status: { kind: 'draft_scheduled', draftId: 'draft-1', startsAt: null },
    });

    function setClipboard(value: unknown) {
      Object.defineProperty(navigator, 'clipboard', { value, configurable: true });
    }

    async function pressCopy() {
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: /Invite|Link copied/ }));
      });
    }

    beforeEach(() => vi.useFakeTimers());
    afterEach(() => {
      vi.useRealTimers();
      setClipboard(undefined);
      Reflect.deleteProperty(document, 'execCommand');
    });

    it('says the link was copied until three seconds after the last press', async () => {
      const writeText = vi.fn().mockResolvedValue(undefined);
      setClipboard({ writeText });
      render(<LeagueList leagues={[inviteLeague]} now={now} />);

      await pressCopy();
      expect(writeText).toHaveBeenCalledWith(expect.stringContaining('CODE123'));
      expect(screen.getByRole('button', { name: 'Link copied' })).toBeVisible();

      act(() => vi.advanceTimersByTime(2000));
      await pressCopy();
      act(() => vi.advanceTimersByTime(2000));
      expect(screen.getByRole('button', { name: 'Link copied' })).toBeVisible();
      act(() => vi.advanceTimersByTime(1000));
      expect(screen.getByRole('button', { name: 'Invite' })).toBeVisible();
    });

    it('still copies in a browser without the Clipboard API', async () => {
      setClipboard(undefined);
      const execCommand = vi.fn(() => true);
      Object.defineProperty(document, 'execCommand', { value: execCommand, configurable: true });
      render(<LeagueList leagues={[inviteLeague]} now={now} />);

      await pressCopy();
      expect(execCommand).toHaveBeenCalledWith('copy');
      expect(screen.getByRole('button', { name: 'Link copied' })).toBeVisible();
    });
  });

  describe('the minute refresh of a live round', () => {
    const homeWith = (teamName: string) => ({
      success: true,
      data: {
        generatedAt: now.toISOString(),
        leagues: [
          league({ teamName, status: { kind: 'round_live', roundLabel: 'Round 4', endsAt: null } }),
        ],
      },
    });

    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it('shows the new home, and keeps it on screen when a later refresh fails', async () => {
      fetchJsonMock.mockReset().mockResolvedValueOnce(homeWith('Ball Magnets'));
      await act(async () => void render(<ModularDashboard user={user} />));
      expect(screen.getByText('Ball Magnets')).toBeVisible();

      fetchJsonMock.mockResolvedValueOnce(homeWith('Sherrin Sharks'));
      await act(() => vi.advanceTimersByTimeAsync(60_000));
      expect(screen.getByText('Sherrin Sharks')).toBeVisible();

      fetchJsonMock.mockRejectedValueOnce(new Error('offline'));
      await act(() => vi.advanceTimersByTimeAsync(60_000));
      expect(screen.getByText('Sherrin Sharks')).toBeVisible();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();

      expect(fetchJsonMock).toHaveBeenCalledTimes(3);
      for (const [url, options] of fetchJsonMock.mock.calls) {
        expect(url).toBe('/api/dashboard/home');
        expect(options).toEqual({
          fetcher: expect.any(Function),
          userId: 'user-1',
          signal: expect.any(AbortSignal),
        });
      }
    });
  });

  it.each([
    [{ kind: 'draft_live', draftId: 'd', currentPick: 12, totalPicks: 220 }, 'Pick 12'],
    [{ kind: 'draft_paused', draftId: 'd' }, 'Paused'],
    [{ kind: 'draft_scheduled', draftId: null, startsAt: null }, 'No date'],
    [{ kind: 'draft_scheduled', draftId: 'd', startsAt: '2026-09-01T00:00:00.000Z' }, 'Overdue'],
  ] as const)('puts the draft in place of an opponent (%o)', (status, value) => {
    render(<LeagueList leagues={[league({ status })]} now={now} />);
    expect(screen.getByText(value)).toBeVisible();
  });

  it('shows no score before a matchup starts or when it did not load', () => {
    const matchup = {
      roundLabel: 'Round 4',
      startsAt: null,
      endsAt: null,
      yourCategoryWins: 0,
      opponentCategoryWins: 0,
      opponent: { teamName: 'Hard Ball Gets', logoUrl: null, record: null },
      categories: [],
    };
    const status = { kind: 'round_live', roundLabel: 'Round 4', endsAt: null } as const;
    const { rerender } = render(
      <LeagueList
        leagues={[
          league({
            status,
            matchup: { ...matchup, status: 'scheduled', startsAt: '2026-10-03T09:30:00.000Z' },
          }),
        ]}
        now={now}
      />
    );
    expect(screen.getByText(/^Sat,? 3 Oct/)).toBeVisible();
    expect(screen.getByText('v')).toBeVisible();
    expect(screen.queryByText('0')).toBeNull();

    rerender(
      <LeagueList
        leagues={[
          league({ status, matchup: { ...matchup, status: 'live', scoreUnavailable: true } }),
        ]}
        now={now}
      />
    );
    expect(screen.getByText('Score didn’t load')).toBeVisible();
    expect(screen.queryByText('0')).toBeNull();
  });

  it('counts down to a round that has no matchup yet', () => {
    const status = {
      kind: 'round_upcoming',
      roundLabel: 'Round 1',
      startsAt: '2026-10-03T09:30:00.000Z',
    } as const;
    render(<LeagueList leagues={[league({ status })]} now={now} />);
    expect(screen.getByText('Round 1')).toBeVisible();
    expect(screen.getByText('6 days')).toBeVisible();
    expect(screen.getByText(/^Sat,? 3 Oct/)).toBeVisible();
  });

  it('shows the picture a coach uploaded beside its name, and nothing for a team without one', () => {
    const { container } = render(
      <LeagueList leagues={[league({ logoUrl: '/uploads/magnets.png' })]} now={now} />
    );
    expect(container.querySelector('img')).toHaveAttribute('src', '/uploads/magnets.png');
    expect(container.querySelectorAll('img')).toHaveLength(1);
  });

  it('splits the bar by categories won, level and lost, and counts the lineup', () => {
    const category = (
      key: 'goals' | 'tackles' | 'intercepts',
      result: 'won' | 'drawn' | 'lost'
    ) => ({
      key,
      label: key,
      shortLabel: key,
      result,
      yourValue: 1,
      opponentValue: 1,
    });
    const { container } = render(
      <LeagueList
        leagues={[
          league({
            status: { kind: 'round_live', roundLabel: 'Round 4', endsAt: null },
            lineup: { round: 5, roundLabel: 'Round 5', filled: 20, required: 22, locksAt: null },
            matchup: {
              roundLabel: 'Round 4',
              status: 'live',
              startsAt: null,
              endsAt: null,
              yourCategoryWins: 1,
              opponentCategoryWins: 1,
              opponent: { teamName: 'Hard Ball Gets', logoUrl: null, record: null },
              categories: [
                category('goals', 'won'),
                category('tackles', 'drawn'),
                category('intercepts', 'lost'),
              ],
            },
          }),
        ]}
        now={now}
      />
    );
    const count = (tone: string) => container.querySelectorAll(`.h-2.${tone}`).length;
    expect([count('bg-primary'), count('bg-border'), count('bg-foreground')]).toEqual([1, 1, 1]);
    expect(screen.getByRole('link', { name: 'Set lineup 20/22' })).toHaveAttribute(
      'href',
      '/leagues/league-1?tab=lineup&round=5'
    );
  });

  it('leads a live draft to its room only', () => {
    const status = { kind: 'draft_live', draftId: 'd', currentPick: 1, totalPicks: 2 } as const;
    render(<LeagueList leagues={[league({ status, inviteCode: 'CODE123' })]} now={now} />);
    expect(screen.getByRole('link', { name: 'Draft room' })).toHaveAttribute('href', '/drafts/d');
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByRole('link', { name: 'Practice draft' })).toBeNull();
  });

  it('marks a live round live even with no matchup to show', () => {
    const status = { kind: 'round_live', roundLabel: 'Round 4', endsAt: null } as const;
    render(<LeagueList leagues={[league({ status })]} now={now} />);
    expect(screen.getByText('Live')).toBeVisible();
  });

  it('says so when both teams forfeited', () => {
    render(
      <LeagueList
        leagues={[
          league({
            status: { kind: 'season_complete' },
            matchup: {
              roundLabel: 'Round 4',
              status: 'final',
              startsAt: null,
              endsAt: null,
              yourCategoryWins: 0,
              opponentCategoryWins: 0,
              forfeit: 'both',
              opponent: { teamName: 'Hard Ball Gets', logoUrl: null, record: null },
              categories: [
                {
                  key: 'goals',
                  label: 'Goals',
                  shortLabel: 'G',
                  result: 'lost',
                  yourValue: 0,
                  opponentValue: 0,
                },
              ],
            },
          }),
        ]}
        now={now}
      />
    );
    expect(screen.getByText('Both teams lost by forfeit')).toBeVisible();
    // Nobody won a category, so there are none to open.
    expect(screen.queryByText('Goals')).toBeNull();
  });

  it('puts the bye, or the final ladder place, where the opponent would be', () => {
    const record = { wins: 9, losses: 2, draws: 0, rank: 3, teams: 10 };
    const { rerender } = render(
      <LeagueList
        leagues={[
          league({
            status: { kind: 'round_live', roundLabel: 'Round 4', endsAt: null },
            matchup: {
              roundLabel: 'Round 4',
              status: 'live',
              startsAt: null,
              endsAt: null,
              yourCategoryWins: 0,
              opponentCategoryWins: 0,
              opponent: null,
              categories: [],
            },
          }),
        ]}
        now={now}
      />
    );
    expect(screen.getByText('Bye')).toBeVisible();

    rerender(
      <LeagueList leagues={[league({ status: { kind: 'season_complete' }, record })]} now={now} />
    );
    expect(screen.getByText('3rd')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Ladder' })).toHaveAttribute(
      'href',
      '/leagues/league-1?tab=standings'
    );
  });
});
