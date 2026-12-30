import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import LeagueWaiversContainer from '@/components/waivers/LeagueWaiversContainer';
import { useLeagueWaivers } from '@/components/waivers/useLeagueWaivers';

const mocks = vi.hoisted(() => ({ authenticatedFetch: vi.fn() }));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: { uid: 'user-1' }, loading: false }),
}));
vi.mock('@/lib/authenticatedFetch', () => ({ authenticatedFetch: mocks.authenticatedFetch }));

type Answer = { ok: boolean; status: number; json: () => Promise<unknown> };

const ok = (body: unknown): Answer => ({ ok: true, status: 200, json: async () => body });
const refused: Answer = { ok: false, status: 500, json: async () => ({}) };

const roster = { id: 'member-1', userId: 'user-1', teamName: 'Rockers', playerIds: ['owned-1'] };
const bareOwned = { id: 'owned-1', name: 'Bench Forward', team: 'STK', position: 'FWD' };
const ownedWithStats = { ...bareOwned, gamesPlayed: 9, statlyZScore: -0.8, stats: { goals: 1.5 } };
const freeAgent = {
  id: 'player-1',
  name: 'Tom Green',
  team: 'GWS',
  position: 'MID',
  stats: { goals: 0.6 },
  waiverOnly: false,
};

/** The waivers answer; anything a test does not care about keeps its default. */
const snapshot = (overrides: Record<string, unknown> = {}) =>
  ok({
    claims: [],
    activity: [],
    activityNextCursor: null,
    activityHasMore: false,
    roster,
    remainingFAAB: 50,
    initialSettings: { waiverSettings: { system: 'FAAB', faabBudget: 100 } },
    selectedCategories: ['goals'],
    availablePlayers: [freeAgent],
    playersIndex: { 'owned-1': ownedWithStats },
    nextPlayersCursor: null,
    ...overrides,
  });
/** What the route sends when no players were asked for: names only. */
const snapshotWithoutPlayers = (overrides: Record<string, unknown> = {}) =>
  snapshot({ availablePlayers: [], playersIndex: { 'owned-1': bareOwned }, ...overrides });

/** Requests in the order they were sent; the test settles each one when it chooses. */
let requests: Array<{
  path: string;
  params: URLSearchParams;
  answer: (value: Answer) => void;
}>;

async function settle(index: number, value: Answer) {
  await waitFor(() => expect(requests.length).toBeGreaterThan(index));
  await act(async () => {
    requests[index].answer(value);
  });
}

async function renderLoaded(first: Answer = snapshot()) {
  render(<LeagueWaiversContainer leagueId="league-1" membersIndex={{}} />);
  await settle(0, first);
}

const returnToTab = () => fireEvent(document, new Event('visibilitychange'));

describe('waivers after a refresh', () => {
  beforeEach(() => {
    requests = [];
    vi.spyOn(console, 'error').mockImplementation(() => {});
    mocks.authenticatedFetch.mockImplementation(
      (url: string) =>
        new Promise<Answer>((resolve) => {
          const { pathname, searchParams } = new URL(url, 'http://localhost');
          requests.push({ path: pathname, params: searchParams, answer: resolve });
        })
    );
  });
  afterEach(() => vi.restoreAllMocks());

  it('keeps the add and drop comparison when a refresh sends the roster without stats', async () => {
    await renderLoaded();
    fireEvent.click(screen.getByRole('button', { name: 'Add Tom Green' }));
    fireEvent.change(screen.getByLabelText('Drop player'), { target: { value: 'owned-1' } });
    expect(screen.getByRole('region', { name: /Net per-game change/ })).toBeInTheDocument();

    returnToTab();
    await settle(1, snapshotWithoutPlayers());

    expect(requests[1].params.get('playersLimit')).toBe('0');
    expect(screen.getByRole('region', { name: /Net per-game change/ })).toBeInTheDocument();
    expect(
      screen.getByRole('option', { name: 'Bench Forward (FWD · STK · -0.80 Z)' })
    ).toBeInTheDocument();
  });

  it('replaces the old stats when a refresh brings new ones', async () => {
    await renderLoaded();
    fireEvent.click(screen.getByRole('button', { name: 'Add Tom Green' }));

    fireEvent.change(screen.getByLabelText('Search players'), { target: { value: 'tom' } });
    // Scored in no league category now, so the answer carries stats and no Z score.
    const { statlyZScore: _oldScore, ...unscored } = ownedWithStats;
    await settle(1, snapshot({ playersIndex: { 'owned-1': unscored } }));

    expect(screen.getByRole('option', { name: 'Bench Forward (FWD · STK)' })).toBeInTheDocument();
  });

  const pendingClaim = {
    id: 'claim-1',
    userId: 'user-1',
    teamId: 'member-1',
    playerId: 'player-1',
    priority: 1,
    status: 'PENDING',
    bidAmount: 4,
    createdAt: '2026-06-22T00:00:00.000Z',
  };
  const namedIndex = { 'owned-1': bareOwned, 'player-1': { id: 'player-1', name: 'Tom Green' } };

  async function cancelClaim() {
    fireEvent.click(screen.getByRole('button', { name: 'Cancel claim for Tom Green' }));
    const dialog = await screen.findByRole('alertdialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel claim' }));
  }

  it('says a claim was cancelled when only the refresh after it fails, and Retry reloads the players', async () => {
    await renderLoaded(snapshot({ claims: [pendingClaim], playersIndex: namedIndex }));
    await cancelClaim();
    await settle(1, ok({ success: true }));
    await settle(2, refused);

    expect(requests[1].path).toBe('/api/leagues/league-1/waivers/cancel');
    expect(screen.getByRole('alert')).toHaveTextContent(
      'The claim was cancelled, but this page did not refresh.'
    );
    expect(screen.getByText('Cancelled')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancel claim for Tom Green' })).toBeNull();

    // A refresh without players leaves the list behind, so the offer to reload it stays.
    returnToTab();
    await settle(3, snapshotWithoutPlayers({ playersIndex: namedIndex }));
    expect(screen.getByRole('alert')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Retry waiver data' }));
    await settle(4, snapshot({ availablePlayers: [{ ...freeAgent, name: 'Tom Green Reloaded' }] }));
    expect(requests[4].params.get('playersLimit')).toBe('100');
    expect(screen.getByRole('link', { name: 'Tom Green Reloaded' })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('still says a claim is active when the cancel itself is refused', async () => {
    await renderLoaded(snapshot({ claims: [pendingClaim], playersIndex: namedIndex }));
    await cancelClaim();
    await settle(1, refused);

    expect(screen.getByRole('alert')).toHaveTextContent(
      'The claim was not cancelled. It is still active.'
    );
    expect(screen.getByRole('button', { name: 'Cancel claim for Tom Green' })).toBeInTheDocument();
    expect(requests).toHaveLength(2);
  });

  /** One activity row per minute: a higher number is newer. */
  const won = (minute: number) => ({
    id: `row-${minute}`,
    leagueId: 'league-1',
    type: 'waiver-successful',
    playerId: `p${minute}`,
    userId: 'user-2',
    timestamp: `2026-06-22T00:${String(minute).padStart(2, '0')}:00.000Z`,
  });
  const activityPage = (minutes: number[], more: boolean) => ({
    activity: minutes.map(won),
    activityNextCursor: `after-${minutes.at(-1)}`,
    activityHasMore: more,
  });
  const shownActivity = () =>
    within(screen.getByRole('region', { name: 'League activity' }))
      .getAllByRole('listitem')
      .map((row) => Number(/claimed Player p(\d+)/.exec(row.textContent ?? '')?.[1]));
  const loadOlder = () =>
    fireEvent.click(screen.getByRole('button', { name: 'Load older activity' }));

  async function renderWithOlderActivity() {
    await renderLoaded(snapshot({ ...activityPage([20, 19], true), nextPlayersCursor: 'next' }));
    loadOlder();
    await settle(1, snapshotWithoutPlayers(activityPage([18, 17], true)));
    expect(shownActivity()).toEqual([20, 19, 18, 17]);
  }

  it('keeps older activity through a search and Load more, which do not ask for activity', async () => {
    await renderWithOlderActivity();

    fireEvent.click(screen.getByRole('button', { name: 'Load more free agents' }));
    await settle(2, snapshot({ activityHasMore: true, nextPlayersCursor: 'next' }));
    fireEvent.change(screen.getByLabelText('Search players'), { target: { value: 'tom' } });
    await settle(3, snapshot({ activityHasMore: true }));

    expect(requests[2].params.get('activityLimit')).toBe('0');
    expect(requests[3].params.get('activityLimit')).toBe('0');
    expect(shownActivity()).toEqual([20, 19, 18, 17]);
    loadOlder();
    await waitFor(() => expect(requests).toHaveLength(5));
    expect(requests[4].params.get('activityCursor')).toBe('after-17');
  });

  it('adds new activity to the top on a refresh and still pages from the oldest row', async () => {
    await renderWithOlderActivity();

    returnToTab();
    await settle(2, snapshotWithoutPlayers(activityPage([21, 20], true)));

    expect(shownActivity()).toEqual([21, 20, 19, 18, 17]);
    loadOlder();
    await waitFor(() => expect(requests).toHaveLength(4));
    expect(requests[3].params.get('activityCursor')).toBe('after-17');
    await settle(3, snapshotWithoutPlayers({ activityHasMore: false }));
    expect(screen.queryByRole('button', { name: 'Load older activity' })).toBeNull();
  });

  it('keeps activity in order when two refreshes answer out of order', async () => {
    await renderLoaded(snapshot(activityPage([20, 19], true)));
    returnToTab();
    returnToTab();
    await settle(2, snapshotWithoutPlayers(activityPage([22, 21], true)));
    await settle(1, snapshotWithoutPlayers(activityPage([21, 20], true)));

    expect(shownActivity()).toEqual([22, 21, 20]);
  });

  it('starts the feed again when a refresh leaves a gap before the loaded rows', async () => {
    await renderLoaded(snapshot(activityPage([20, 19], true)));
    returnToTab();
    await settle(1, snapshotWithoutPlayers(activityPage([31, 30], true)));

    expect(shownActivity()).toEqual([31, 30]);
    loadOlder();
    await waitFor(() => expect(requests).toHaveLength(3));
    expect(requests[2].params.get('activityCursor')).toBe('after-30');
  });

  it('asks a search for activity when the first load failed', async () => {
    render(<LeagueWaiversContainer leagueId="league-1" membersIndex={{}} />);
    fireEvent.change(screen.getByLabelText('Search players'), { target: { value: 'tom' } });
    await settle(0, refused);
    await settle(1, snapshot(activityPage([20, 19], false)));

    expect(requests[1].params.get('playersSearch')).toBe('tom');
    expect(requests[1].params.get('activityLimit')).toBe('50');
    expect(shownActivity()).toEqual([20, 19]);
  });

  async function claimTomGreen() {
    fireEvent.click(screen.getByRole('button', { name: 'Submit claim for Tom Green' }));
    const dialog = await screen.findByRole('alertdialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Place bid' }));
  }
  const expectOnWaivers = () => {
    expect(screen.getByRole('button', { name: 'Claim Tom Green' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add Tom Green' })).toBeNull();
    expect(screen.getByText('Waivers')).toBeInTheDocument();
    expect(screen.queryByText('Free agent')).toBeNull();
  };

  it('shows a player as on waivers once he is claimed, whatever id the claim is stored under', async () => {
    await renderLoaded();
    fireEvent.click(screen.getByRole('button', { name: 'Add Tom Green' }));
    await claimTomGreen();
    await settle(1, ok({ id: 'claim-1', playerId: 'canonical-1', bidAmount: 4 }));
    await settle(
      2,
      snapshotWithoutPlayers({ claims: [{ ...pendingClaim, playerId: 'canonical-1' }] })
    );

    expect(requests[2].params.get('playersLimit')).toBe('0');
    expectOnWaivers();
  });

  it('shows a claimed player as on waivers when the refresh after the claim fails', async () => {
    await renderLoaded();
    fireEvent.click(screen.getByRole('button', { name: 'Add Tom Green' }));
    await claimTomGreen();
    await settle(1, ok({ id: 'claim-1', playerId: 'player-1', bidAmount: 4 }));
    await settle(2, refused);

    expectOnWaivers();
  });

  it('keeps a claimed player on waivers when a search from before the claim answers late', async () => {
    await renderLoaded();
    fireEvent.click(screen.getByRole('button', { name: 'Add Tom Green' }));
    fireEvent.change(screen.getByLabelText('Search players'), { target: { value: 'tom' } });
    await waitFor(() => expect(requests).toHaveLength(2));
    await claimTomGreen();
    await settle(2, ok({ id: 'claim-1', playerId: 'player-1', bidAmount: 4 }));
    await settle(3, snapshotWithoutPlayers({ claims: [pendingClaim] }));
    await settle(1, snapshot());

    expectOnWaivers();
  });

  it('reloads the player list after a cancel, so a player nobody else holds can be added', async () => {
    await renderLoaded(
      snapshot({
        claims: [pendingClaim],
        playersIndex: namedIndex,
        availablePlayers: [{ ...freeAgent, waiverOnly: true, waiverOnlyReason: 'PENDING_CLAIM' }],
      })
    );
    fireEvent.change(screen.getByLabelText('Position'), { target: { value: 'MID' } });
    await waitFor(() => expect(requests).toHaveLength(2));
    await cancelClaim();
    await settle(2, ok({ success: true }));
    await settle(
      3,
      snapshot({ claims: [{ ...pendingClaim, status: 'CANCELLED' }], playersIndex: namedIndex })
    );

    expect(requests[3].params.get('playersLimit')).toBe('100');
    expect(requests[3].params.get('playersPosition')).toBe('MID');
    expect(screen.getByRole('button', { name: 'Add Tom Green' })).toBeInTheDocument();
  });

  const expectClaimCancelled = () => {
    expect(screen.getByText('Cancelled')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancel claim for Tom Green' })).toBeNull();
  };
  const startSearch = async () => {
    const sent = requests.length;
    fireEvent.change(screen.getByLabelText('Search players'), { target: { value: 'tom' } });
    await waitFor(() => expect(requests).toHaveLength(sent + 1));
  };

  it('keeps a claim cancelled, and its Retry, when a search from before the cancel answers late', async () => {
    await renderLoaded(snapshot({ claims: [pendingClaim], playersIndex: namedIndex }));
    await startSearch();
    await cancelClaim();
    await settle(2, ok({ success: true }));
    await settle(3, refused);
    await settle(
      1,
      snapshot({
        claims: [pendingClaim],
        availablePlayers: [{ ...freeAgent, name: 'Tom Green Found' }],
      })
    );

    expectClaimCancelled();
    expect(screen.getByRole('alert')).toHaveTextContent(
      'The claim was cancelled, but this page did not refresh.'
    );
    // The search itself still finishes.
    expect(screen.getByRole('link', { name: 'Tom Green Found' })).toBeInTheDocument();
    expect(screen.getByText('Showing 1 of 1 free agents')).toBeInTheDocument();
  });

  it('keeps a claim cancelled when a tab refresh from before the cancel answers late', async () => {
    await renderLoaded(snapshot({ claims: [pendingClaim], playersIndex: namedIndex }));
    returnToTab();
    await cancelClaim();
    await settle(2, ok({ success: true }));
    await settle(1, snapshotWithoutPlayers({ claims: [pendingClaim], playersIndex: namedIndex }));

    expectClaimCancelled();
  });

  it('keeps a new claim and the balance after it when a search from before it answers late', async () => {
    await renderLoaded();
    fireEvent.click(screen.getByRole('button', { name: 'Add Tom Green' }));
    await startSearch();
    await claimTomGreen();
    await settle(2, ok({ id: 'claim-1', playerId: 'player-1', bidAmount: 4 }));
    await settle(
      3,
      snapshotWithoutPlayers({
        claims: [pendingClaim],
        playersIndex: namedIndex,
        remainingFAAB: 46,
      })
    );
    await settle(1, snapshot());

    expect(screen.getByRole('button', { name: 'Cancel claim for Tom Green' })).toBeInTheDocument();
    expect(screen.getByText('$46')).toBeInTheDocument();
  });

  it('keeps the Retry after an add when a search from before it answers late', async () => {
    await renderLoaded();
    fireEvent.click(screen.getByRole('button', { name: 'Add Tom Green' }));
    await startSearch();
    fireEvent.click(screen.getByRole('button', { name: 'Add Tom Green as free agent' }));
    const dialog = await screen.findByRole('alertdialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add player' }));
    await settle(2, ok({ success: true }));
    await settle(3, refused);
    await settle(1, snapshot());

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Tom Green was added, but this page did not refresh.'
    );
  });

  it('clears the Retry when its answer lands after a newer tab refresh', async () => {
    await renderLoaded(snapshot({ claims: [pendingClaim], playersIndex: namedIndex }));
    await cancelClaim();
    await settle(1, ok({ success: true }));
    await settle(2, refused);
    fireEvent.click(screen.getByRole('button', { name: 'Retry waiver data' }));
    returnToTab();
    await settle(4, snapshotWithoutPlayers({ remainingFAAB: 54 }));
    await settle(3, snapshot({ remainingFAAB: 50 }));

    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByText('$54')).toBeInTheDocument();
  });

  it('stops loading when the only answer that arrives is from before a saved add', async () => {
    const { result } = renderHook(() =>
      useLeagueWaivers({ leagueId: 'league-1', membersIndex: {} }, 'user-1')
    );
    act(() => {
      void result.current.handleAddFreeAgent({ playerId: 'player-1', playerName: 'Tom Green' });
    });
    await settle(1, ok({ success: true }));
    await settle(2, refused);
    expect(result.current.balanceStatus).toBe('loading');
    await settle(0, snapshot());

    expect(result.current.balanceStatus).toBe('loaded');
    expect(result.current.waiverLoadError).toMatch(/was added/);
  });

  it('drops an older refresh that does not reach the restarted feed', async () => {
    await renderLoaded(snapshot(activityPage([20, 19], true)));
    returnToTab();
    returnToTab();
    await settle(2, snapshotWithoutPlayers(activityPage([31, 30], true)));
    await settle(1, snapshotWithoutPlayers(activityPage([21, 20], true)));

    expect(shownActivity()).toEqual([31, 30]);
    loadOlder();
    await waitFor(() => expect(requests).toHaveLength(4));
    expect(requests[3].params.get('activityCursor')).toBe('after-30');
  });

  it.each([
    ['a page of rows', activityPage([18, 17], true)],
    ['an empty page', { activityHasMore: false }],
  ])('drops %s asked for before the feed started again', async (_name, olderPage) => {
    await renderLoaded(snapshot(activityPage([20, 19], true)));
    loadOlder();
    returnToTab();
    await settle(2, snapshotWithoutPlayers(activityPage([31, 30], true)));
    await settle(1, snapshotWithoutPlayers(olderPage));

    expect(shownActivity()).toEqual([31, 30]);
    loadOlder();
    await waitFor(() => expect(requests).toHaveLength(4));
    expect(requests[3].params.get('activityCursor')).toBe('after-30');
  });

  it('orders activity from the same moment by id, as the server does', async () => {
    const sameMoment = (id: string, player: number) => ({
      ...won(20),
      id,
      playerId: `p${player}`,
    });
    await renderLoaded(snapshot({ activity: [sameMoment('b', 2), sameMoment('a', 1)] }));
    returnToTab();
    await settle(1, snapshotWithoutPlayers({ activity: [sameMoment('c', 3), sameMoment('b', 2)] }));

    expect(shownActivity()).toEqual([3, 2, 1]);
  });

  it('reloads the players when Retry follows a failed Load more', async () => {
    await renderLoaded(snapshot({ nextPlayersCursor: 'next' }));
    fireEvent.click(screen.getByRole('button', { name: 'Load more free agents' }));
    await settle(1, refused);
    expect(screen.getByRole('alert')).toHaveTextContent('Could not load more free agents.');

    fireEvent.click(screen.getByRole('button', { name: 'Retry waiver data' }));
    await waitFor(() => expect(requests).toHaveLength(3));
    expect(requests[2].params.get('playersLimit')).toBe('100');
    await settle(2, snapshot({ nextPlayersCursor: 'next' }));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('offers Add again once a claim made here is cancelled', async () => {
    await renderLoaded();
    fireEvent.click(screen.getByRole('button', { name: 'Add Tom Green' }));
    await claimTomGreen();
    await settle(1, ok({ id: 'claim-1', playerId: 'player-1', bidAmount: 4 }));
    await settle(2, snapshotWithoutPlayers({ claims: [pendingClaim], playersIndex: namedIndex }));
    expectOnWaivers();

    await cancelClaim();
    await settle(3, ok({ success: true }));
    await settle(
      4,
      snapshot({ claims: [{ ...pendingClaim, status: 'CANCELLED' }], playersIndex: namedIndex })
    );
    expect(screen.getByRole('button', { name: 'Add Tom Green' })).toBeInTheDocument();
    expect(screen.getByText('Free agent')).toBeInTheDocument();
  });
});
