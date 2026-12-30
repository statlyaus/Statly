import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, userEvent } from '@testing-library/react-native';

import { api, ApiError } from '~/api/client';
import { confirm } from '~/ui/confirm';

import type { TeamRosterAnswer } from './ladderTypes';
import TeamRosterPage from './TeamRosterPage';

jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('expo-router', () => ({
  Stack: { Screen: () => null },
  useRouter: () => ({ push: jest.fn() }),
  useLocalSearchParams: () => ({ memberId: 'me' }),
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
let players: TeamRosterAnswer['players'];
let read: () => unknown;
let answer: () => unknown;

beforeEach(async () => {
  jest.clearAllMocks();
  jest.mocked(confirm).mockResolvedValue(true);
  players = ['Tom Target', 'Ann Able'].map((name) => ({
    id: name,
    name,
    club: 'Carlton',
    position: 'MID',
  }));
  read = () => ({ memberId: 'me', teamName: 'Rockers', teamLogoUrl: null, isYours: true, players });
  send.mockImplementation(async (_path, options) =>
    options?.method === 'POST' ? answer() : read()
  );
  await render(
    <QueryClientProvider
      client={
        new QueryClient({
          defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { gcTime: 0 } },
        })
      }
    >
      <TeamRosterPage />
    </QueryClientProvider>
  );
  await screen.findByText('Ann Able');
});

const drop = () => user.press(screen.getByRole('button', { name: 'Drop Tom Target' }));

it('says the player was dropped when only the answer was lost', async () => {
  answer = () => {
    players = players.slice(1);
    throw LOST;
  };
  await drop();
  expect(await screen.findByText('Tom Target dropped. They are on waivers now.')).toBeOnTheScreen();
  expect(screen.queryByText(/not dropped|may or may not/)).toBeNull();
  expect(send).toHaveBeenCalledWith('/api/leagues/l1/actions/u1', {
    method: 'POST',
    body: { actionType: 'DROP_PLAYER', details: { playerId: 'Tom Target' } },
  });
});

it('says it does not know, without waiting for the reload, when the connection is gone', async () => {
  answer = () => {
    read = () => new Promise(() => undefined);
    throw LOST;
  };
  await drop();
  expect(
    await screen.findByText(
      'No answer came back, so Tom Target may or may not have been dropped. Check your team before you try again.'
    )
  ).toBeOnTheScreen();
  expect(screen.getByRole('button', { name: 'Drop Ann Able' })).toBeEnabled();
});
