import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, userEvent, waitFor, within } from '@testing-library/react-native';

import { api, ApiError } from '~/api/client';
import { confirm } from '~/ui/confirm';

import { lineupAnswer } from './teamFixtures';
import TeamPage from './TeamPage';

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn() }),
  useIsFocused: () => true,
}));
jest.mock('react-native-reanimated', () => ({ useReducedMotion: () => false }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));
jest.mock('~/api/client', () => ({ ...jest.requireActual('~/api/client'), api: jest.fn() }));
jest.mock('~/auth/AuthProvider', () => ({ useAuth: () => ({ user: { uid: 'me' } }) }));
jest.mock('~/ui/confirm', () => ({ confirm: jest.fn() }));
jest.mock('~/league/LeagueGate', () => ({
  LeagueGate: ({ children }: { children: (league: object) => React.ReactNode }) =>
    children({ leagueId: 'l1', timeZone: 'Australia/Melbourne', teamName: 'Mine' }),
}));

const send = jest.mocked(api);
const user = userEvent.setup();
let refusal: Error | null;
/** Another device saves this lineup. */
let elsewhere: (players: ReturnType<typeof lineupAnswer>['players']) => void;

beforeEach(async () => {
  jest.clearAllMocks();
  refusal = null;
  let stored = lineupAnswer();
  elsewhere = (players) => {
    stored = { ...stored, players };
  };
  send.mockImplementation(async (path, options) => {
    if (options?.method === 'PATCH') {
      if (refusal) throw refusal;
      const { players } = options.body as { players: typeof stored.players };
      stored = { ...stored, players: players.map((entry) => ({ ...entry, lockedAt: null })) };
      return { players: stored.players };
    }
    return path.endsWith('/6') ? { ...stored, requestedRound: 6 } : stored;
  });
  await render(
    <QueryClientProvider
      client={
        new QueryClient({
          defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { gcTime: 0 } },
        })
      }
    >
      <TeamPage />
    </QueryClientProvider>
  );
  await user.press(await screen.findByRole('button', { name: /^Defence 1\. Ann Able/ }));
  await user.press(screen.getByRole('button', { name: /^Dee Spare/ }));
});

const sent = () => send.mock.calls.filter(([, options]) => options?.method === 'PATCH');

it('saves the whole lineup only when asked', async () => {
  expect(screen.getByRole('button', { name: /^Defence 1\. Dee Spare/ })).toBeOnTheScreen();
  expect(screen.getByText('1 change not saved')).toBeOnTheScreen();
  expect(sent()).toHaveLength(0);

  await user.press(screen.getByRole('button', { name: 'Save lineup' }));
  expect(await screen.findByText('Round 5 lineup saved.')).toBeOnTheScreen();
  expect(sent()).toHaveLength(1);
  expect(sent()[0][0]).toBe('/api/leagues/l1/lineups/5');
  expect((sent()[0][1]?.body as { players: unknown[] }).players).toEqual(
    expect.arrayContaining([
      { playerId: 'dee', slot: 'DEF', slotIndex: 0 },
      { playerId: 'bea', slot: 'DEF', slotIndex: 1 },
      { playerId: 'rae', slot: 'RUC', slotIndex: 0 },
    ])
  );
  expect(screen.queryByRole('button', { name: 'Save lineup' })).toBeNull();
});

it('keeps the change and names the player when the server refuses', async () => {
  refusal = new ApiError('Invalid lineup', 400, undefined, ['Player dee is locked.']);
  await user.press(screen.getByRole('button', { name: 'Save lineup' }));
  expect(await screen.findByText('Not saved. Dee Spare is locked.')).toBeOnTheScreen();
  expect(screen.getByRole('button', { name: /^Defence 1\. Dee Spare/ })).toBeOnTheScreen();
  expect(screen.queryByText(/lineup saved/)).toBeNull();
});

it('sends what it started from, and after a clash what the other device saved', async () => {
  const bases = () => sent().map(([, options]) => (options?.body as { base: unknown[] }).base);
  refusal = new ApiError('Invalid lineup', 409, 'LINEUP_CHANGED', ['Changed on another device.']);
  elsewhere([{ playerId: 'bea', slot: 'DEF', slotIndex: 1, lockedAt: null }]);
  await user.press(screen.getByRole('button', { name: 'Save lineup' }));
  expect(await screen.findByText('Not saved. Changed on another device.')).toBeOnTheScreen();
  expect(screen.getByRole('button', { name: /^Defence 1\. Dee Spare/ })).toBeOnTheScreen();
  expect(bases()[0]).toHaveLength(3);
  expect(bases()[0]).toContainEqual({ playerId: 'ann', slot: 'DEF', slotIndex: 0 });

  refusal = null;
  await user.press(screen.getByRole('button', { name: 'Save lineup' }));
  expect(await screen.findByText('Round 5 lineup saved.')).toBeOnTheScreen();
  expect(bases()[1]).toEqual([{ playerId: 'bea', slot: 'DEF', slotIndex: 1 }]);
});

it('asks before a round change throws the changes away', async () => {
  jest.mocked(confirm).mockResolvedValueOnce(false);
  await user.press(screen.getByRole('button', { name: 'Next round' }));
  expect(screen.getByText('1 change not saved')).toBeOnTheScreen();

  jest.mocked(confirm).mockResolvedValueOnce(true);
  await user.press(screen.getByRole('button', { name: 'Next round' }));
  const round = await screen.findByRole('button', { name: /^Round 6/ });
  await waitFor(() => expect(within(round).getByText('Round 6')).toBeOnTheScreen());
  expect(screen.queryByText('1 change not saved')).toBeNull();
});
