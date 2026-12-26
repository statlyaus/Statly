import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, userEvent } from '@testing-library/react-native';

import { api, ApiError } from '~/api/client';
import { confirm } from '~/ui/confirm';

import TradePage from './TradePage';
import type { Trade, TradesSnapshot } from './tradesTypes';

jest.mock('expo-router', () => ({
  Stack: { Screen: () => null },
  useRouter: () => ({ push: jest.fn(), dismissTo: jest.fn() }),
  useIsFocused: () => true,
  useLocalSearchParams: () => ({ tradeId: 't1' }),
}));
jest.mock('expo-crypto', () => {
  let made = 0;
  return { randomUUID: () => `key-${(made += 1)}` };
});
jest.mock('react-native-reanimated', () => ({ useReducedMotion: () => false }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
jest.mock('~/api/client', () => ({ ...jest.requireActual('~/api/client'), api: jest.fn() }));
jest.mock('~/ui/confirm', () => ({ confirm: jest.fn() }));
jest.mock('~/league/LeagueGate', () => ({
  LeagueGate: ({ children }: { children: (league: object) => React.ReactNode }) =>
    children({ leagueId: 'l1', leagueName: 'Paddock', timeZone: 'Australia/Melbourne' }),
}));

const player = (name: string, fromMemberId: string, toMemberId: string) => ({
  id: name,
  name,
  club: 'Carlton',
  position: 'MID',
  fromMemberId,
  toMemberId,
});

function openTrade(): Trade {
  const currentOffer: Trade['currentOffer'] = {
    id: 'o1',
    sequence: 1,
    proposerMemberId: 'rival',
    recipientMemberId: 'me',
    status: 'PENDING',
    message: null,
    expiresAt: '2026-10-03T09:30:00.000Z',
    reviewMode: 'none',
    reviewEndsAt: null,
    vetoThreshold: 3,
    vetoCount: 0,
    players: [player('Ann Able', 'rival', 'me'), player('Bea Best', 'me', 'rival')],
    createdAt: '2026-10-02T00:00:00.000Z',
  };
  return {
    id: 't1',
    status: 'PENDING',
    version: 1,
    memberOne: { memberId: 'rival', teamName: 'Rovers', teamLogoUrl: null },
    memberTwo: { memberId: 'me', teamName: 'Rockers', teamLogoUrl: null },
    currentOffer,
    offerHistory: [currentOffer],
    events: [],
    resolvedAt: null,
    updatedAt: '2026-10-02T00:00:00.000Z',
    allowedActions: ['accept', 'decline', 'counter'],
    heldReason: null,
  };
}

const send = jest.mocked(api);
const user = userEvent.setup();
let trade: Trade;
/** Settled trades between other teams are in none of a reviewer's lists. */
let listed: boolean;
let answer: () => { status: string };

beforeEach(async () => {
  jest.clearAllMocks();
  jest.mocked(confirm).mockResolvedValue(true);
  trade = openTrade();
  listed = true;
  send.mockImplementation(async (path, options) => {
    if (options?.method === 'POST')
      return { threadId: 't1', offerId: 'o1', version: 9, ...answer() };
    const snapshot: TradesSnapshot = {
      viewerMemberId: 'me',
      isCommissioner: false,
      rules: {
        reviewMode: 'none',
        deadline: null,
        offerExpiryHours: 48,
        reviewHours: 24,
        vetoThreshold: 3,
      },
      playerStats: {
        context: {
          basis: 'PER_GAME',
          period: 'SEASON',
          season: 2026,
          availableSeasons: [2026],
          dataThrough: null,
        },
        columns: [],
        playersById: {},
      },
      teams: [],
      trades: listed && path.includes('view=inbox') ? [trade] : [],
      counts: { inbox: 1, sent: 0, history: 0, review: 0 },
      activeView: 'inbox',
      nextCursor: null,
    };
    return snapshot;
  });
  await render(
    <QueryClientProvider
      client={
        new QueryClient({
          defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { gcTime: 0 } },
        })
      }
    >
      <TradePage />
    </QueryClientProvider>
  );
  await screen.findByText('Ann Able');
});

const sent = () =>
  send.mock.calls
    .filter(([, options]) => options?.method === 'POST')
    .map(([, options]) => options?.body as Record<string, unknown>);
const press = (name: string) => user.press(screen.getByRole('button', { name }));

it('shows what changes hands before accepting, and does nothing if the coach backs out', async () => {
  jest.mocked(confirm).mockResolvedValue(false);
  await press('Accept trade');

  expect(confirm).toHaveBeenCalledWith(
    expect.objectContaining({ message: 'You get Ann Able. You give Bea Best.' })
  );
  expect(sent()).toHaveLength(0);
});

it('says what the server did, even when that is not what was asked', async () => {
  answer = () => {
    trade = { ...trade, version: 2, status: 'EXPIRED', allowedActions: [] };
    return { status: 'EXPIRED' };
  };
  await press('Accept trade');

  expect(await screen.findByText('This offer had expired, so it was closed.')).toBeOnTheScreen();
  expect(sent()[0]).toMatchObject({ action: 'accept', expectedVersion: 1 });
  expect(screen.queryByRole('button', { name: 'Accept trade' })).toBeNull();
});

it('answers the newer offer only after showing it', async () => {
  answer = () => {
    trade = {
      ...trade,
      version: 2,
      currentOffer: {
        ...trade.currentOffer,
        players: [player('Cat Cole', 'rival', 'me'), player('Bea Best', 'me', 'rival')],
      },
    };
    throw new ApiError('This trade changed. Refresh and try again.', 409, 'STALE_VERSION');
  };
  await press('Accept trade');

  expect(await screen.findByText(/^This trade changed before your answer/)).toBeOnTheScreen();
  expect(screen.getByText('Cat Cole')).toBeOnTheScreen();
  expect(screen.queryByText('Ann Able')).toBeNull();

  answer = () => ({ status: 'COMPLETED' });
  await press('Accept trade');
  await screen.findByText('Trade accepted. The players have swapped.');
  expect(sent()[1]).toMatchObject({ expectedVersion: 2 });
  expect(sent()[1]?.idempotencyKey).not.toBe(sent()[0]?.idempotencyKey);
});

it('sends the same key again after a dropped connection, so the trade happens once', async () => {
  answer = () => {
    throw new ApiError('No connection.', 0);
  };
  await press('Accept trade');
  await screen.findByText('No connection.');

  answer = () => ({ status: 'COMPLETED' });
  await press('Accept trade');
  await screen.findByText('Trade accepted. The players have swapped.');
  expect(sent()).toHaveLength(2);
  expect(sent()[1]).toEqual(sent()[0]);
  expect(sent()[0]?.idempotencyKey).toMatch(/^key-/);
});

it('keeps the outcome on screen once a reviewed trade leaves the lists', async () => {
  answer = () => {
    listed = false;
    return { status: 'DECLINED' };
  };
  await press('Decline trade');

  expect(await screen.findByText('Trade declined.')).toBeOnTheScreen();
  expect(screen.queryByText('Trade not found')).toBeNull();
});
