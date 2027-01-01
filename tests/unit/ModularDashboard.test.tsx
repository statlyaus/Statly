import '@testing-library/jest-dom/vitest';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { ManagerHomeLeague } from '@/server/dashboard/managerHome';

const fetchJsonMock = vi.hoisted(() => vi.fn());

vi.mock('@/lib/api', () => ({ fetchJson: fetchJsonMock }));
vi.mock('@/lib/authenticatedFetch', () => ({ authenticatedFetch: vi.fn() }));
vi.mock('@/lib/logger', () => ({ logger: { error: vi.fn() } }));

import ModularDashboard from '@/components/dashboard/ModularDashboard';
import { LeagueCard } from '@/components/dashboard/LeagueCard';
import { buildNeedsYou, formatCountdown, sortLeagues } from '@/components/dashboard/dashboardModel';
import { formatLeagueTime } from '@/lib/leagueTime';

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
    jumper: 0,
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

describe('buildNeedsYou', () => {
  it('ranks a live draft above trade offers, live rounds and waiver claims', () => {
    const items = buildNeedsYou(
      [
        league({ leagueId: 'a', pendingWaiverClaims: 2 }),
        league({
          leagueId: 'b',
          status: { kind: 'round_live', roundLabel: 'Round 4', endsAt: null },
          tradeOffersAwaitingYou: { count: 1, earliestExpiresAt: '2026-09-27T09:00:00.000Z' },
        }),
        league({
          leagueId: 'c',
          status: { kind: 'draft_live', draftId: 'draft-1', currentPick: 12, totalPicks: 220 },
          lineup: { round: 5, roundLabel: 'Round 5', filled: 15, required: 19, locksAt: null },
        }),
      ],
      now
    );

    expect(items.map((item) => item.title)).toEqual([
      'Your draft is live',
      '1 trade offer',
      '4 empty lineup spots',
      '2 waiver claims',
    ]);
    expect(items[0].href).toBe('/drafts/draft-1');
    expect(items[1].href).toBe('/leagues/b?tab=trades');
    expect(items[2].href).toBe('/leagues/c?tab=lineup&round=5');
    expect(items[3].href).toBe('/leagues/a?tab=waivers');
  });

  it('asks only the commissioner to start an overdue draft', () => {
    const overdue = {
      kind: 'draft_scheduled',
      draftId: 'd',
      startsAt: '2026-09-01T00:00:00.000Z',
    } as const;
    expect(buildNeedsYou([league({ status: overdue })], now)).toEqual([]);
    expect(
      buildNeedsYou([league({ role: 'commissioner', status: overdue })], now).map(
        (item) => item.title
      )
    ).toEqual(['Your draft has not started']);
  });

  it('asks you to prepare for a draft only in its last week', () => {
    const titles = (startsAt: string) =>
      buildNeedsYou(
        [league({ status: { kind: 'draft_scheduled', draftId: 'd', startsAt } })],
        now
      ).map((item) => item.title);
    expect(titles('2026-10-03T10:00:00.000Z')).toEqual(['Prepare for your draft']);
    expect(titles('2026-10-03T10:01:00.000Z')).toEqual([]);
  });

  it('ignores drafts that have no start time or already started', () => {
    expect(
      buildNeedsYou(
        [
          league({ status: { kind: 'draft_scheduled', draftId: null, startsAt: null } }),
          league({
            leagueId: 'past',
            status: { kind: 'draft_scheduled', draftId: 'd', startsAt: '2026-09-01T00:00:00.000Z' },
          }),
        ],
        now
      )
    ).toEqual([]);
  });
});

describe('league times', () => {
  it('formats times in the league timezone with its abbreviation', () => {
    expect(formatLeagueTime('2026-10-03T09:30:00.000Z', 'Australia/Melbourne')).toMatch(
      /Sat,? 3 Oct.*7:30.*pm.*AEST/i
    );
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
  it('shows the first three jobs above the leagues and reveals the rest on request', async () => {
    const home = {
      generatedAt: now.toISOString(),
      leagues: Array.from({ length: 5 }, (_, index) =>
        league({ leagueId: `l${index}`, pendingWaiverClaims: 1 })
      ),
    };
    render(<ModularDashboard user={user} initialHome={home} />);

    const strip = screen.getByRole('region', { name: 'Needs you now' });
    const leagues = document.getElementById('leagues') as HTMLElement;
    expect(strip.compareDocumentPosition(leagues)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    const jobs = () => within(strip).getAllByRole('link', { name: /1 waiver claim/ });
    expect(jobs()).toHaveLength(3);
    expect(jobs()[0]).toHaveTextContent('Friday Night League');
    expect(jobs()[0]).toHaveAttribute('href', '/leagues/l0?tab=waivers');

    const toggle = within(strip).getByRole('button', { name: 'Show 2 more tasks' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(toggle);
    expect(jobs()).toHaveLength(5);
    expect(within(strip).getByRole('button', { name: 'Show fewer tasks' })).toHaveAttribute(
      'aria-expanded',
      'true'
    );
  });

  it('shows no strip when nothing needs you', () => {
    render(
      <ModularDashboard
        user={user}
        initialHome={{ generatedAt: now.toISOString(), leagues: [league()] }}
      />
    );
    expect(screen.queryByRole('region', { name: 'Needs you now' })).toBeNull();
  });

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows both teams, the live score and two ways in', async () => {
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
                jumper: 1,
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
    expect(within(card).getByText('2–1 · 3rd')).toBeVisible();
    expect(within(card).getByText('3–0 · 1st')).toBeVisible();
    expect(within(card).getByText('5 categories to 4')).toBeInTheDocument();
    expect(within(card).getByText('4')).toHaveClass('text-muted-foreground');
    expect(within(card).getByText('5')).not.toHaveClass('text-muted-foreground');
    expect(within(card).getByRole('link', { name: 'Matchup' })).toHaveAttribute(
      'href',
      '/leagues/league-1?tab=matchups'
    );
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
    expect(within(card).getByRole('link', { name: 'Draft room' })).toHaveAttribute(
      'href',
      '/drafts/draft-1'
    );
    const shortcuts = within(card).getByRole('navigation', {
      name: 'Friday Night League shortcuts',
    });
    expect(within(shortcuts).getAllByRole('link')).toHaveLength(1);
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
        jumper: 0,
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

  it('offers a practice draft in place of the invite once no more teams can join', () => {
    render(
      <LeagueCard
        league={league({
          memberCount: 4,
          maxTeams: 12,
          inviteCode: null,
          status: { kind: 'draft_scheduled', draftId: 'draft-1', startsAt: null },
        })}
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
      render(<LeagueCard league={inviteLeague} now={now} />);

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
      render(<LeagueCard league={inviteLeague} now={now} />);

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
    render(<LeagueCard league={league({ status })} now={now} />);
    expect(screen.getByText(value)).toBeVisible();
  });

  it('shows no score before a matchup starts or when it did not load', () => {
    const matchup = {
      roundLabel: 'Round 4',
      startsAt: null,
      endsAt: null,
      yourCategoryWins: 0,
      opponentCategoryWins: 0,
      opponent: { teamName: 'Hard Ball Gets', logoUrl: null, jumper: 1, record: null },
      categories: [],
    };
    const status = { kind: 'round_live', roundLabel: 'Round 4', endsAt: null } as const;
    const { rerender } = render(
      <LeagueCard
        league={league({
          status,
          matchup: { ...matchup, status: 'scheduled', startsAt: '2026-10-03T09:30:00.000Z' },
        })}
        now={now}
      />
    );
    expect(screen.getByText(/^Sat,? 3 Oct/)).toBeVisible();
    expect(screen.getByText('v')).toBeVisible();
    expect(screen.queryByText('0')).toBeNull();

    rerender(
      <LeagueCard
        league={league({ status, matchup: { ...matchup, status: 'live', scoreUnavailable: true } })}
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
    render(<LeagueCard league={league({ status })} now={now} />);
    expect(screen.getByText('Round 1')).toBeVisible();
    expect(screen.getByText('6 days')).toBeVisible();
    expect(screen.getByText(/^Sat,? 3 Oct/)).toBeVisible();
  });

  it('shows the picture a coach uploaded in place of the jumper', () => {
    const { container } = render(
      <LeagueCard league={league({ logoUrl: '/uploads/magnets.png' })} now={now} />
    );
    expect(container.querySelector('img')).toHaveAttribute('src', '/uploads/magnets.png');
    expect(container.querySelector('[data-illustration]')).toBeNull();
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
      <LeagueCard
        league={league({
          status: { kind: 'round_live', roundLabel: 'Round 4', endsAt: null },
          lineup: { round: 5, roundLabel: 'Round 5', filled: 20, required: 22, locksAt: null },
          matchup: {
            roundLabel: 'Round 4',
            status: 'live',
            startsAt: null,
            endsAt: null,
            yourCategoryWins: 5,
            opponentCategoryWins: 3,
            opponent: { teamName: 'Hard Ball Gets', logoUrl: null, jumper: 1, record: null },
            categories: [
              category('goals', 'won'),
              category('tackles', 'drawn'),
              category('intercepts', 'lost'),
            ],
          },
        })}
        now={now}
      />
    );
    const parts = [...container.querySelectorAll<HTMLElement>('[style*="flex-grow"]')];
    expect(parts.map((part) => [part.className, part.style.flexGrow])).toEqual([
      ['bg-primary', '5'],
      ['bg-border', '1'],
      ['bg-foreground', '3'],
    ]);
    expect(screen.getByRole('link', { name: 'Lineup 20/22' })).toHaveAttribute(
      'href',
      '/leagues/league-1?tab=lineup&round=5'
    );
  });

  it('leads a live draft to its room only', () => {
    const status = { kind: 'draft_live', draftId: 'd', currentPick: 1, totalPicks: 2 } as const;
    render(<LeagueCard league={league({ status, inviteCode: 'CODE123' })} now={now} />);
    const shortcuts = screen.getByRole('navigation', { name: 'Friday Night League shortcuts' });
    expect(within(shortcuts).getByRole('link')).toHaveAttribute('href', '/drafts/d');
    expect(within(shortcuts).queryByRole('button')).toBeNull();
  });

  it('marks a live round live even with no matchup to show', () => {
    const status = { kind: 'round_live', roundLabel: 'Round 4', endsAt: null } as const;
    render(<LeagueCard league={league({ status })} now={now} />);
    expect(screen.getByText('Live')).toBeVisible();
  });

  it('says so when both teams forfeited', () => {
    render(
      <LeagueCard
        league={league({
          status: { kind: 'season_complete' },
          matchup: {
            roundLabel: 'Round 4',
            status: 'final',
            startsAt: null,
            endsAt: null,
            yourCategoryWins: 0,
            opponentCategoryWins: 0,
            forfeit: 'both',
            opponent: { teamName: 'Hard Ball Gets', logoUrl: null, jumper: 1, record: null },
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
        })}
        now={now}
      />
    );
    expect(screen.getByText('Both teams lost by forfeit')).toBeVisible();
  });

  it('puts the bye, or the final ladder place, where the opponent would be', () => {
    const record = { wins: 9, losses: 2, draws: 0, rank: 3, teams: 10 };
    const { rerender } = render(
      <LeagueCard
        league={league({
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
        })}
        now={now}
      />
    );
    expect(screen.getByText('Bye')).toBeVisible();

    rerender(
      <LeagueCard league={league({ status: { kind: 'season_complete' }, record })} now={now} />
    );
    expect(screen.getByText('3rd')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Ladder' })).toHaveAttribute(
      'href',
      '/leagues/league-1?tab=standings'
    );
  });
});
