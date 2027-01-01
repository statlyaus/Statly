import '@testing-library/jest-dom/vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import type { League } from '@/types/leagues';

const authenticatedFetchMock = vi.hoisted(() => vi.fn());

vi.mock('@/lib/authenticatedFetch', () => ({
  authenticatedFetch: authenticatedFetchMock,
}));

import {
  LeaguePlayersResearchPanel,
  type LeaguePlayersApiPayload,
} from './LeaguePlayersResearchPanel';
import { buildResearchPreview } from './researchPreview';

const sampleLeague: League = {
  id: 'league-1',
  name: 'Statly Keeper League',
  code: 'STAT2026',
  type: 'private',
  ownerId: 'owner-1',
  maxTeams: 10,
  categories: ['goals', 'tackles'],
  tradeSettings: { tradeLimit: 10, tradeReview: 'none' },
  waiverWire: { waiverOrder: [], waiverPeriodHours: 24 },
  createdAt: '2026-06-01T00:00:00.000Z',
  status: 'preseason',
};

function makeResearchPayload(
  draft: {
    id: string;
    status: string;
    canWatchlist?: boolean;
    canQueue?: boolean;
  } | null = {
    id: 'draft-1',
    status: 'SCHEDULED',
    canWatchlist: true,
    canQueue: true,
  },
  statSeasons: number[] = [2026, 2025, 2024]
) {
  return {
    success: true,
    data: {
      leagueId: 'league-1',
      seasonYear: 2026,
      selectedCategories: ['goals', 'tackles'],
      categoryDirections: { goals: 'HIGH_WINS', tackles: 'HIGH_WINS' },
      statSeason: 2026,
      statSeasons,
      draft,
      queuePlayerIds: [] as string[],
      keptPlayerIds: [] as string[],
      watchedPlayerIds: [] as string[],
      watchlistItems: [] as Array<{ playerId: string; priority: number; notes: string | null }>,
      players: [
        {
          id: 'p-daicos',
          name: 'Nick Daicos',
          club: 'Collingwood',
          position: 'DEF/MID',
          previousPosition: 'MID',
          isAvailable: true,
          gamesPlayed: 22,
          statsSeason: 2026,
          stats: { goals: 1.0, tackles: 4.5 },
          seasonTotals: { goals: 22, tackles: 99 },
          statlyZScore: 4.2,
          statlyZBreakdown: [
            { category: 'goals', value: 1.0, zScore: 1.2 },
            { category: 'tackles', value: 4.5, zScore: 3.0 },
          ],
          statlyZMissingCategories: [],
          recentSeasons: [
            {
              season: 2026,
              club: 'Collingwood',
              gamesPlayed: 22,
              stats: { goals: 1.0, tackles: 4.5 },
              seasonTotals: { goals: 22, tackles: 99 },
              statlyZScore: 4.2,
              statlyZBreakdown: [
                { category: 'goals', value: 1.0, zScore: 1.2 },
                { category: 'tackles', value: 4.5, zScore: 3.0 },
              ],
              statlyZMissingCategories: [],
            },
            {
              season: 2025,
              club: 'Collingwood',
              gamesPlayed: 23,
              stats: { goals: 0.9, tackles: 4.0 },
              seasonTotals: { goals: 21, tackles: 92 },
              statlyZScore: 3.1,
              statlyZBreakdown: [],
              statlyZMissingCategories: [],
            },
            {
              season: 2024,
              club: 'Collingwood',
              gamesPlayed: 23,
              stats: { goals: 0.8, tackles: 3.8 },
              seasonTotals: { goals: 18, tackles: 87 },
              statlyZScore: 2.5,
              statlyZBreakdown: [],
              statlyZMissingCategories: [],
            },
          ],
        },
      ],
    },
  };
}

describe('LeaguePlayersResearchPanel', () => {
  beforeAll(() => {
    Element.prototype.scrollIntoView = vi.fn();
  });

  beforeEach(() => {
    authenticatedFetchMock.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('on a phone shows the first screen sent with the page, and the same one once all arrive', async () => {
    vi.stubGlobal('matchMedia', () => ({
      matches: true,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    const payload = makeResearchPayload();
    const [daicos] = payload.data.players;
    // Two lines and uneven scores, so value over replacement depends on everyone, not the first 25.
    payload.data.players = Array.from({ length: 60 }, (_, index) => ({
      ...daicos,
      id: `p-${index}`,
      name: `Player ${String(index).padStart(2, '0')}`,
      position: index % 3 ? 'DEF' : 'RUC',
      statlyZScore: 6 - index * 0.17,
      recentSeasons: daicos.recentSeasons.map((entry) => ({
        ...entry,
        club: entry.season === 2025 ? 'Geelong' : 'Collingwood',
        statlyZScore: entry.season === 2026 ? 6 - index * 0.17 : 1,
      })),
    }));
    payload.data.keptPlayerIds = ['p-3'];
    payload.data.watchedPlayerIds = ['p-1'];
    payload.data.queuePlayerIds = ['p-50'];
    let arrive = (_: unknown) => {};
    authenticatedFetchMock.mockReturnValue(new Promise((resolve) => (arrive = resolve)));
    const data = { ...payload.data, teamCount: 10 } as unknown as LeaguePlayersApiPayload;
    const preview = buildResearchPreview(data);
    expect(preview.players.map((player) => player.id)).toEqual(['p-1', 'p-50']);
    const sent = Promise.resolve(preview);
    const panel = (
      <LeaguePlayersResearchPanel
        league={sampleLeague}
        currentUserId="user-1"
        initialPreview={sent}
      />
    );

    const view = await act(async () => render(panel));
    expect(
      within(screen.getByRole('list', { name: 'Players' })).getAllByRole('listitem')
    ).toHaveLength(25);
    const firstScreen = view.container.querySelector('.space-y-4')!.textContent;
    expect(firstScreen).toContain('Showing 25 of 59 players');
    expect(firstScreen).toContain('1 player is being kept');
    expect(firstScreen).toContain('VORP');

    // A name waits for the player himself; the queue waits so a late answer cannot undo it.
    fireEvent.click(screen.getByRole('button', { name: 'Player 00, view multi-year stats' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Queue Player 00' }));
    expect(authenticatedFetchMock).toHaveBeenCalledTimes(1);

    expect(screen.getByRole('button', { name: 'Filters' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Show 25 more players' })).toBeDisabled();

    await act(async () => arrive({ ok: true, json: async () => ({ success: true, data }) }));
    const sheet = await screen.findByRole('dialog', { name: 'Player 00' });
    fireEvent.click(within(sheet).getByRole('button', { name: /^Close/ }));
    expect(screen.getByRole('button', { name: 'Filters' })).toBeEnabled();
    expect(view.container.querySelector('.space-y-4')!.textContent).toBe(firstScreen);

    // Opened again, it is from before whatever the coach has since saved.
    view.unmount();
    authenticatedFetchMock.mockReturnValue(new Promise(() => {}));
    await act(async () => render(panel));
    expect(screen.queryByRole('list', { name: 'Players' })).not.toBeInTheDocument();
  });

  it('on a phone lists players with the other filters behind one button', async () => {
    vi.stubGlobal('matchMedia', () => ({
      matches: true,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    const payload = makeResearchPayload();
    const [daicos] = payload.data.players;
    payload.data.players = [
      daicos,
      ...Array.from({ length: 29 }, (_, index) => ({
        ...daicos,
        id: `p-${index}`,
        name: `Rookie ${index}`,
        club: 'Geelong Cats',
        statlyZScore: 1,
        recentSeasons: daicos.recentSeasons.map((entry) => ({ ...entry, statlyZScore: 1 })),
      })),
    ];
    authenticatedFetchMock.mockResolvedValue({ ok: true, json: async () => payload });

    render(<LeaguePlayersResearchPanel league={sampleLeague} currentUserId="user-1" />);

    const list = await screen.findByRole('list', { name: 'Players' });
    const rows = () => within(list).getAllByRole('listitem');
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(rows()).toHaveLength(25);
    expect(rows()[0]).toHaveTextContent('Nick Daicos');
    fireEvent.click(screen.getByRole('button', { name: 'Show 5 more players' }));
    expect(rows()).toHaveLength(30);

    // Queue is the row's action; Watch, Pin and the comparison open with the player.
    fireEvent.click(screen.getByRole('button', { name: 'Queue Nick Daicos' }));
    await waitFor(() => {
      expect(authenticatedFetchMock).toHaveBeenCalledWith(
        '/api/drafts/draft-1/pre-queue',
        expect.objectContaining({ method: 'PUT' }),
        'user-1'
      );
    });
    fireEvent.click(within(list).getByRole('button', { name: /^Nick Daicos, view/ }));
    const drawer = screen.getByRole('dialog', { name: 'Nick Daicos' });
    expect(within(drawer).getByRole('button', { name: 'Watchlist' })).toBeInTheDocument();
    fireEvent.click(within(drawer).getByRole('button', { name: 'Pin to compare' }));
    fireEvent.click(within(drawer).getByRole('button', { name: /^Close/ }));
    expect(
      screen.getByRole('region', { name: 'Pinned players for comparison' })
    ).toBeInTheDocument();

    expect(screen.queryByRole('combobox', { name: 'AFL club' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Filters' }));
    fireEvent.change(screen.getByRole('combobox', { name: 'AFL club' }), {
      target: { value: 'Collingwood' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Season totals' }));
    expect(rows()).toHaveLength(1);
    expect(rows()[0]).toHaveTextContent('99');
    expect(screen.getByText('Showing 1 of 1 player, 2026 season totals')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Filters (2)' })).toBeInTheDocument();

    fireEvent.change(screen.getByRole('combobox', { name: 'Stats season' }), {
      target: { value: '2025' },
    });
    expect(rows()[0]).toHaveTextContent('92');

    fireEvent.click(screen.getByRole('button', { name: 'Reset filters' }));
    expect(screen.getByRole('button', { name: 'Filters' })).toBeInTheDocument();
    expect(screen.getByText('Showing 25 of 30 players, 2026 per game')).toBeInTheDocument();
  });

  it('loads league-scored multi-year player research and syncs Watchlist and Pre-draft queue to the active draft', async () => {
    authenticatedFetchMock
      .mockResolvedValueOnce({
        ok: true,
        json: async () => makeResearchPayload(),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ success: true, data: { watchlistItem: { playerId: 'p-daicos' } } }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ success: true, data: { queue: [{ playerId: 'p-daicos', rank: 1 }] } }),
      });

    render(<LeaguePlayersResearchPanel league={sampleLeague} currentUserId="user-1" />);

    expect(await screen.findByText('Nick Daicos')).toBeInTheDocument();
    expect(screen.getByText('Was MID')).toBeInTheDocument();

    // Watch player from league view
    fireEvent.click(screen.getByRole('button', { name: 'Watch Nick Daicos' }));
    await waitFor(() => {
      expect(authenticatedFetchMock).toHaveBeenCalledWith(
        '/api/drafts/draft-1/watchlist',
        expect.objectContaining({ method: 'POST' }),
        'user-1'
      );
    });

    // Queue player from league view
    fireEvent.click(screen.getByRole('button', { name: 'Queue Nick Daicos' }));
    await waitFor(() => {
      expect(authenticatedFetchMock).toHaveBeenCalledWith(
        '/api/drafts/draft-1/pre-queue',
        expect.objectContaining({
          method: 'PUT',
          body: JSON.stringify({
            queue: [{ playerId: 'p-daicos', rank: 1 }],
            basePlayerIds: [],
          }),
        }),
        'user-1'
      );
    });

    // Compare button opens the 3-year side-by-side drawer
    fireEvent.click(screen.getByRole('button', { name: 'Compare Nick Daicos across seasons' }));
    const drawer = screen.getByRole('dialog', { name: 'Nick Daicos' });
    expect(within(drawer).getByText('Multi-year comparison')).toBeInTheDocument();
  });

  it('leaves out players a team is keeping, and says so', async () => {
    const payload = makeResearchPayload();
    const [daicos] = payload.data.players;
    payload.data.players = [daicos, { ...daicos, id: 'p-kept', name: 'Kept Player' }];
    payload.data.keptPlayerIds = ['p-kept'];
    authenticatedFetchMock.mockResolvedValue({ ok: true, json: async () => payload });

    render(<LeaguePlayersResearchPanel league={sampleLeague} currentUserId="user-1" />);

    expect(await screen.findByText(/1 player is being kept by a team/)).toBeInTheDocument();
    expect(screen.getAllByText('Nick Daicos').length).toBeGreaterThan(0);
    expect(screen.queryByText('Kept Player')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'View keepers' })).toHaveAttribute(
      'href',
      '/leagues/league-1?tab=draft'
    );
  });

  it('shows full research before a draft is scheduled and says when the watchlist and queue open', async () => {
    authenticatedFetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => makeResearchPayload(null),
    });

    render(<LeaguePlayersResearchPanel league={sampleLeague} currentUserId="user-1" />);

    expect(await screen.findByText('Nick Daicos')).toBeInTheDocument();
    expect(
      screen.getByText(/watchlist and queue open once your commissioner sets the draft time/)
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Compare Nick Daicos across seasons' })
    ).toBeInTheDocument();
  });

  it('keeps watchlist active while hiding queue controls for a non-drafting Bloodsucker member', async () => {
    authenticatedFetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () =>
        makeResearchPayload({
          id: 'draft-1',
          status: 'SCHEDULED',
          canWatchlist: true,
          canQueue: false,
        }),
    });

    render(<LeaguePlayersResearchPanel league={sampleLeague} currentUserId="user-1" />);

    expect(await screen.findByText('Nick Daicos')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Watch Nick Daicos' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Queue Nick Daicos' })).not.toBeInTheDocument();
    expect(screen.queryByText(/Manage pre-draft queue/i)).not.toBeInTheDocument();
  });

  it('surfaces an inline error alert when loading an older uncached season fails while keeping the loaded pool visible', async () => {
    authenticatedFetchMock
      .mockResolvedValueOnce({
        ok: true,
        json: async () =>
          makeResearchPayload(
            { id: 'draft-1', status: 'SCHEDULED', canWatchlist: true, canQueue: true },
            [2026, 2025, 2024, 2023]
          ),
      })
      .mockResolvedValueOnce({
        ok: false,
        json: async () => ({
          success: false,
          error: { message: '2023 season stats are temporarily unavailable.' },
        }),
      });

    render(<LeaguePlayersResearchPanel league={sampleLeague} currentUserId="user-1" />);

    expect(await screen.findByText('Nick Daicos')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Stats season'), { target: { value: '2023' } });

    expect(await screen.findByRole('alert')).toHaveTextContent(
      '2023 season stats are temporarily unavailable.'
    );
    expect(screen.getByText('Nick Daicos')).toBeInTheDocument();
  });

  it('renders the league-matched mock draft link, squad build analyser, and persists private watchlist notes', async () => {
    const payload = makeResearchPayload();
    payload.data.queuePlayerIds = ['p-daicos'];
    payload.data.watchedPlayerIds = ['p-daicos'];
    payload.data.watchlistItems = [
      { playerId: 'p-daicos', priority: 1, notes: '[Tier 1] Build around him' },
    ];

    authenticatedFetchMock
      .mockResolvedValueOnce({
        ok: true,
        json: async () => payload,
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          success: true,
          data: {
            watchlistItem: { playerId: 'p-daicos', notes: '[Sleeper] Target early' },
          },
        }),
      });

    render(<LeaguePlayersResearchPanel league={sampleLeague} currentUserId="user-1" />);

    // 1-click practice mock draft pre-loaded with this league
    const mockLink = await screen.findByRole('link', { name: 'Practice mock draft' });
    expect(mockLink).toHaveAttribute('href', '/drafts/practice?leagueId=league-1');

    // Squad build analyser renders for queued/watched targets
    expect(screen.getByRole('region', { name: 'Squad build analyser' })).toBeInTheDocument();

    // Open research drawer and save updated note
    fireEvent.click(
      screen.getAllByRole('button', { name: 'Nick Daicos, view multi-year stats' })[0]
    );
    const drawer = screen.getByRole('dialog', { name: 'Nick Daicos' });
    fireEvent.click(within(drawer).getByRole('button', { name: 'Sleeper' }));
    fireEvent.change(within(drawer).getByLabelText('Scouting note'), {
      target: { value: 'Target early' },
    });
    fireEvent.click(within(drawer).getByRole('button', { name: 'Save note' }));

    await waitFor(() => {
      expect(authenticatedFetchMock).toHaveBeenCalledWith(
        '/api/drafts/draft-1/watchlist',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({ playerId: 'p-daicos', notes: '[Sleeper] Target early' }),
        }),
        'user-1'
      );
    });
  });

  it('keeps unsaved scouting note text and shows error feedback when saving fails', async () => {
    const payload = makeResearchPayload();
    authenticatedFetchMock
      .mockResolvedValueOnce({
        ok: true,
        json: async () => payload,
      })
      .mockResolvedValueOnce({
        ok: false,
        json: async () => ({ success: false }),
      });

    render(<LeaguePlayersResearchPanel league={sampleLeague} currentUserId="user-1" />);

    expect(await screen.findByText('Nick Daicos')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Nick Daicos, view multi-year stats' }));
    const drawer = screen.getByRole('dialog', { name: 'Nick Daicos' });
    const noteInput = within(drawer).getByLabelText('Scouting note');
    fireEvent.change(noteInput, { target: { value: 'Must target early' } });
    fireEvent.click(within(drawer).getByRole('button', { name: 'Save note' }));

    expect(
      await within(drawer).findByText('Note could not be saved. Try again.')
    ).toBeInTheDocument();
    expect(within(drawer).queryByText('Saved to your watchlist.')).not.toBeInTheDocument();
    expect(noteInput).toHaveValue('Must target early');
  });

  it('keeps the keyboard in the player card while a note saves, so Escape closes it', async () => {
    const user = userEvent.setup();
    let finishSave = (_response: unknown) => {};
    authenticatedFetchMock
      .mockResolvedValueOnce({ ok: true, json: async () => makeResearchPayload() })
      .mockReturnValueOnce(new Promise((resolve) => (finishSave = resolve)));
    render(<LeaguePlayersResearchPanel league={sampleLeague} currentUserId="user-1" />);

    await user.click(
      await screen.findByRole('button', { name: 'Nick Daicos, view multi-year stats' })
    );
    const drawer = screen.getByRole('dialog', { name: 'Nick Daicos' });
    await user.type(within(drawer).getByLabelText('Scouting note'), 'Target early');
    const save = within(drawer).getByRole('button', { name: 'Save note' });
    await user.click(save);
    // A browser moves focus out of the card when the focused button is disabled; jsdom does not.
    expect(save).toBeEnabled();
    expect(save).toHaveFocus();
    finishSave({ ok: true, json: async () => ({ success: true }) });
    await within(drawer).findByText('Saved to your watchlist.');
    await user.keyboard('{Escape}');
    expect(drawer).not.toBeInTheDocument();
  });

  it('asks before closing a card with unsaved note text', async () => {
    const user = userEvent.setup();
    authenticatedFetchMock.mockResolvedValue({ ok: true, json: async () => makeResearchPayload() });
    render(<LeaguePlayersResearchPanel league={sampleLeague} currentUserId="user-1" />);

    await user.click(
      await screen.findByRole('button', { name: 'Nick Daicos, view multi-year stats' })
    );
    const drawer = screen.getByRole('dialog', { name: 'Nick Daicos' });
    const note = within(drawer).getByLabelText('Scouting note');
    await user.type(note, 'Target early');
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: 'Keep editing' }));
    expect(note).toHaveValue('Target early');

    await user.keyboard('{Escape}');
    // Escape on the question answers it "no"; it does not reach the card behind.
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(drawer).toBeInTheDocument();

    await user.click(within(drawer).getByRole('button', { name: /^Close/ }));
    await user.click(screen.getByRole('button', { name: 'Close without saving' }));
    expect(drawer).not.toBeInTheDocument();
  });

  it('asks before taking off a watched player who has a note', async () => {
    const user = userEvent.setup();
    const payload = makeResearchPayload();
    payload.data.watchedPlayerIds = ['p-daicos'];
    payload.data.watchlistItems = [{ playerId: 'p-daicos', priority: 1, notes: 'Build around' }];
    authenticatedFetchMock.mockResolvedValue({ ok: true, json: async () => payload });
    render(<LeaguePlayersResearchPanel league={sampleLeague} currentUserId="user-1" />);

    const watch = await screen.findByRole('button', { name: 'Watch Nick Daicos' });
    await user.click(watch);
    expect(
      screen.getByRole('alertdialog', { name: 'Take Nick Daicos off your watchlist?' })
    ).toHaveTextContent('This also deletes your note.');
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(watch).toHaveAttribute('aria-pressed', 'true');
    expect(authenticatedFetchMock).toHaveBeenCalledTimes(1);

    await user.click(watch);
    await user.click(screen.getByRole('button', { name: 'Take off watchlist' }));
    expect(authenticatedFetchMock).toHaveBeenLastCalledWith(
      '/api/drafts/draft-1/watchlist?playerId=p-daicos',
      { method: 'DELETE' },
      'user-1'
    );
  });

  describe('once the draft is over', () => {
    const completed = { id: 'draft-1', status: 'COMPLETED', canWatchlist: false, canQueue: false };

    function makeOwnedPayload() {
      const payload = makeResearchPayload(completed);
      const [daicos] = payload.data.players;
      return {
        ...payload,
        data: {
          ...payload.data,
          players: [
            {
              ...daicos,
              leagueStatus: {
                kind: 'owned',
                label: 'Owned by Bay 13 Bruisers',
                action: {
                  label: 'Trade',
                  href: '/leagues/league-1/trades?playerId=p-daicos&ownerMemberId=member-2',
                },
              },
            },
            {
              ...daicos,
              id: 'p-houston',
              name: 'Dan Houston',
              leagueStatus: {
                kind: 'free_agent',
                label: 'Free agent',
                action: {
                  label: 'Add',
                  href: '/leagues/league-1?tab=waivers&playerId=p-houston&action=claim',
                },
              },
            },
          ],
        },
      };
    }

    it('lists owned players beside free agents and narrows by ownership', async () => {
      authenticatedFetchMock.mockResolvedValue({ ok: true, json: async () => makeOwnedPayload() });
      render(<LeaguePlayersResearchPanel league={sampleLeague} currentUserId="user-1" />);

      const daicos = { name: 'Nick Daicos, view multi-year stats' };
      expect(await screen.findByRole('button', daicos)).toBeInTheDocument();
      const ownership = screen.getByLabelText('Ownership');
      expect(ownership).toHaveValue('ALL');

      fireEvent.change(ownership, { target: { value: 'free_agent' } });

      await waitFor(() => expect(screen.queryByRole('button', daicos)).not.toBeInTheDocument());
      expect(
        screen.getByRole('button', { name: 'Dan Houston, view multi-year stats' })
      ).toBeInTheDocument();
    });

    it('offers the trade from the research drawer of an owned player', async () => {
      authenticatedFetchMock.mockResolvedValue({ ok: true, json: async () => makeOwnedPayload() });
      render(<LeaguePlayersResearchPanel league={sampleLeague} currentUserId="user-1" />);

      fireEvent.click(
        await screen.findByRole('button', { name: 'Nick Daicos, view multi-year stats' })
      );

      expect(await screen.findByRole('link', { name: 'Trade for Nick Daicos' })).toHaveAttribute(
        'href',
        '/leagues/league-1/trades?playerId=p-daicos&ownerMemberId=member-2'
      );
    });
  });

  it('has no ownership filter before the draft', async () => {
    authenticatedFetchMock.mockResolvedValue({ ok: true, json: async () => makeResearchPayload() });
    render(<LeaguePlayersResearchPanel league={sampleLeague} currentUserId="user-1" />);

    await screen.findByRole('button', { name: 'Nick Daicos, view multi-year stats' });
    expect(screen.queryByLabelText('Ownership')).not.toBeInTheDocument();
  });
});
