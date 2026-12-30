import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, userEvent } from '@testing-library/react-native';

import { api } from '~/api/client';

import MatchupPage from './MatchupPage';
import type { MatchupAnswer } from './matchupTypes';

let mockFocused: boolean;
jest.mock('expo-router', () => ({
  Stack: { Screen: () => null },
  useIsFocused: () => mockFocused,
  useRouter: () => ({ push: jest.fn() }),
}));
jest.mock('react-native-reanimated', () => ({ useReducedMotion: () => false }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
jest.mock('~/api/client', () => ({ ...jest.requireActual('~/api/client'), api: jest.fn() }));
jest.mock('~/league/LeagueGate', () => ({
  LeagueGate: ({ children }: { children: (league: object) => React.ReactNode }) =>
    children({ leagueId: 'l1', teamName: 'Rockers', timeZone: 'Australia/Melbourne' }),
}));

const MINUTE = 60_000;
const YOURS = '/api/leagues/l1/matchups';
const ROUND_3 = '/api/leagues/l1/matchups?round=3';

const team = (teamName: string) => ({ id: teamName, teamName, teamLogoUrl: null, players: [] });
const answer = (round: number, status: 'LIVE' | 'FINAL', wins: number): MatchupAnswer => ({
  round,
  availableRounds: [3, 4],
  roundContext: null,
  matchups: [
    {
      id: `m${round}`,
      round,
      status,
      startsAt: null,
      endsAt: null,
      homeMember: team('Rockers'),
      awayMember: team('Rovers'),
      byeMember: null,
      homeCategoryWins: wins,
      awayCategoryWins: 0,
      drawnCategories: 0,
      categoryRows: [],
    },
  ],
  leagueMatchups: [
    {
      id: `m${round}`,
      status,
      isViewer: true,
      home: { teamName: 'Rockers', categoryWins: wins },
      away: { teamName: 'Rovers', categoryWins: 0 },
    },
  ],
});

let client: QueryClient;
let user: ReturnType<typeof userEvent.setup>;
let page: Awaited<ReturnType<typeof render>>;
/** A new element each time, so a rerender reaches the page. */
const app = () => (
  <QueryClientProvider client={client}>
    <MatchupPage />
  </QueryClientProvider>
);
const asked = (path: string) => jest.mocked(api).mock.calls.filter(([url]) => url === path).length;
const wait = (ms: number) => act(() => jest.advanceTimersByTimeAsync(ms));
const press = (name: string) => user.press(screen.getByRole('button', { name }));

beforeEach(async () => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
  mockFocused = true;
  jest
    .mocked(api)
    .mockImplementation(async (path) =>
      path === ROUND_3 ? answer(3, 'FINAL', 1) : answer(4, 'LIVE', 2)
    );
  client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 30_000 } } });
  page = await render(app());
  await wait(0);
  expect(screen.getByRole('button', { name: 'Round 4' })).toBeOnTheScreen();
});
afterEach(() => {
  client.clear();
  jest.useRealTimers();
});

it('asks for your matchup each minute only while it is the one on screen', async () => {
  await wait(2 * MINUTE);
  expect(asked(YOURS)).toBe(3);

  await press('Previous round');
  await wait(3 * MINUTE);
  expect(screen.getByRole('button', { name: 'Round 3' })).toBeOnTheScreen();
  expect(asked(ROUND_3)).toBe(1);
  expect(asked(YOURS)).toBe(3);

  // Back on yours, the score is asked for at once and then each minute again.
  await press('Next round');
  await wait(0);
  expect(asked(YOURS)).toBe(4);
  await wait(MINUTE);
  expect(asked(YOURS)).toBe(5);
});

it('keeps the round list when the tab is left on an earlier round for a long time', async () => {
  await press('Previous round');
  await wait(0);
  mockFocused = false;
  await page.rerender(app());
  await wait(10 * MINUTE);
  mockFocused = true;
  await page.rerender(app());
  await wait(0);

  expect(screen.getByRole('button', { name: 'Round 3' })).toBeOnTheScreen();
  await press('Next round');
  await wait(0);
  expect(screen.getByRole('button', { name: 'Round 4' })).toBeOnTheScreen();
});
