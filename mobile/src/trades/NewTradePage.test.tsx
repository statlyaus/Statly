import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, userEvent, waitFor } from '@testing-library/react-native';

import { api } from '~/api/client';
import { confirm } from '~/ui/confirm';

import NewTradePage from './NewTradePage';

const mockDismissTo = jest.fn();
const mockPreventRemove = jest.fn();
type Ask = (event: { repeat: () => void }) => void;
const mockAsk: { current: Ask } = { current: () => {} };
jest.mock('expo-router', () => {
  const router = { dismissTo: (to: unknown) => mockDismissTo(to) };
  return {
    Stack: { Screen: () => null },
    useRouter: () => router,
    usePreventRemove: (on: boolean, ask: Ask) => {
      mockAsk.current = ask;
      mockPreventRemove(on);
    },
    useLocalSearchParams: () => ({ memberId: 'rival', playerId: 'Bea Best' }),
  };
});
jest.mock('expo-crypto', () => ({ randomUUID: () => 'key-1' }));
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

const team = (memberId: string, teamName: string, player: string) => ({
  memberId,
  teamName,
  teamLogoUrl: null,
  isViewer: memberId === 'me',
  isCommissioner: false,
  players: [{ id: player, name: player, club: 'Carlton', position: 'MID' }],
});

beforeEach(async () => {
  jest.clearAllMocks();
  jest.mocked(api).mockImplementation(async (_path, options) =>
    options?.method === 'POST'
      ? { threadId: 't9', offerId: 'o9', version: 1, status: 'PENDING' }
      : {
          viewerMemberId: 'me',
          isCommissioner: false,
          rules: {
            reviewMode: 'none',
            deadline: null,
            offerExpiryHours: 48,
            reviewHours: 24,
            vetoThreshold: 3,
          },
          playerStats: { context: {}, columns: [], playersById: {} },
          teams: [team('me', 'Rockers', 'Bea Best'), team('rival', 'Rovers', 'Ann Able')],
          trades: [],
          counts: { inbox: 0, sent: 0, history: 0, review: 0 },
          activeView: 'inbox',
          nextCursor: null,
        }
  );
  await render(
    <QueryClientProvider
      client={
        new QueryClient({
          defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { gcTime: 0 } },
        })
      }
    >
      <NewTradePage />
    </QueryClientProvider>
  );
  await screen.findByText('Ann Able');
});

it('leaves a part-built offer only once the coach agrees to lose it', async () => {
  const user = userEvent.setup();
  const ann = await screen.findByText('Ann Able');
  expect(mockPreventRemove).toHaveBeenLastCalledWith(false);

  await user.press(ann);
  expect(mockPreventRemove).toHaveBeenLastCalledWith(true);

  await user.press(ann);
  expect(mockPreventRemove).toHaveBeenLastCalledWith(false);
  await user.press(ann);

  const repeat = jest.fn();
  jest.mocked(confirm).mockResolvedValueOnce(false);
  await act(async () => mockAsk.current({ repeat }));
  expect(repeat).not.toHaveBeenCalled();
  expect(mockPreventRemove).toHaveBeenLastCalledWith(true);

  jest.mocked(confirm).mockResolvedValueOnce(true);
  await act(async () => mockAsk.current({ repeat }));
  expect(repeat).toHaveBeenCalledTimes(1);
  expect(mockPreventRemove).toHaveBeenLastCalledWith(false);
});

it('lets a sent offer go without asking', async () => {
  const user = userEvent.setup();
  await user.press(screen.getByText('Ann Able'));
  await user.press(screen.getByRole('button', { name: 'Review offer' }));
  await user.press(await screen.findByRole('button', { name: /^Send/ }));

  await waitFor(() =>
    expect(mockDismissTo).toHaveBeenCalledWith({
      pathname: '/trades/[tradeId]',
      params: { tradeId: 't9' },
    })
  );
  expect(mockPreventRemove).toHaveBeenLastCalledWith(false);
});
