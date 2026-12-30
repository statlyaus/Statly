import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, userEvent } from '@testing-library/react-native';

import { api, ApiError } from '~/api/client';
import { confirm } from '~/ui/confirm';

import PlayerPage from './PlayerPage';
import type { LeaguePlayerDetail } from './playersTypes';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('expo-router', () => ({
  Stack: { Screen: () => null },
  useIsFocused: () => true,
  useRouter: () => ({ push: jest.fn() }),
  useLocalSearchParams: () => ({ id: 'target' }),
}));
jest.mock('~/api/client', () => ({ ...jest.requireActual('~/api/client'), api: jest.fn() }));
jest.mock('~/auth/AuthProvider', () => ({ useAuth: () => ({ user: { uid: 'u1' } }) }));
jest.mock('~/ui/confirm', () => ({ confirm: jest.fn() }));
jest.mock('~/league/LeagueGate', () => ({
  LeagueGate: ({ children }: { children: (league: object) => React.ReactNode }) =>
    children({ leagueId: 'l1', timeZone: 'Australia/Melbourne' }),
}));

const send = jest.mocked(api);
const user = userEvent.setup();
const LOST = new ApiError('Statly could not be reached. Check your connection and try again.', 0);
const UNKNOWN =
  'No answer came back, so Tom Target may or may not have been dropped. Check your team before you try again.';
let status: LeaguePlayerDetail['status'];
let read: () => unknown;
let answer: () => unknown;

beforeEach(async () => {
  jest.clearAllMocks();
  jest.mocked(confirm).mockResolvedValue(true);
  status = { kind: 'yours' };
  read = () => ({
    id: 'target',
    name: 'Tom Target',
    club: 'Carlton',
    position: 'MID',
    columns: [],
    seasons: [],
    status,
    yourRoster: { count: 4, capacity: 4 },
  });
  send.mockImplementation(async (path, options) => {
    if (options?.method === 'POST') return answer();
    return path.endsWith('/matches') ? [] : read();
  });
  await render(
    <QueryClientProvider
      client={
        new QueryClient({
          defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { gcTime: 0 } },
        })
      }
    >
      <PlayerPage />
    </QueryClientProvider>
  );
  await screen.findByText('Tom Target');
});

const drop = () => user.press(screen.getByRole('button', { name: 'Drop player' }));

it('says the player was dropped when only the answer was lost', async () => {
  answer = () => {
    status = { kind: 'waivers', decidedAt: '2026-06-16T20:00:00.000Z' };
    throw LOST;
  };
  await drop();
  expect(await screen.findByText('Tom Target was dropped from your team.')).toBeOnTheScreen();
  expect(screen.queryByText(/not dropped|may or may not/)).toBeNull();
  expect(screen.queryByText('On your team')).toBeNull();
});

it('says it does not know, without waiting for the reload, when the connection is gone', async () => {
  answer = () => {
    read = () => new Promise(() => undefined);
    throw LOST;
  };
  await drop();
  expect(await screen.findByText(UNKNOWN)).toBeOnTheScreen();
  expect(screen.getByRole('button', { name: 'Drop player' })).toBeEnabled();
});

it("keeps the server's own words when it refuses", async () => {
  answer = () => {
    throw new ApiError('Tom Target has already played this round.', 409);
  };
  await drop();
  expect(
    await screen.findByText('Tom Target was not dropped. Tom Target has already played this round.')
  ).toBeOnTheScreen();
});

it('warns about trade offers before dropping', async () => {
  jest.mocked(confirm).mockResolvedValue(false);
  await drop();
  expect(confirm).toHaveBeenCalledWith(
    expect.objectContaining({
      message: expect.stringContaining('Any trade offer with them in it is called off.'),
    })
  );
  expect(send).not.toHaveBeenCalledWith(expect.stringContaining('/actions/'), expect.anything());
});
