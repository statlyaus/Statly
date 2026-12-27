import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, userEvent, waitFor } from '@testing-library/react-native';

import { api, ApiError } from '~/api/client';

import NotificationSettingsPage from './NotificationSettingsPage';

jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock('~/api/client', () => ({
  ...jest.requireActual('~/api/client'),
  api: jest.fn(),
}));
jest.mock('~/auth/AuthProvider', () => ({ useAuth: () => ({ user: { uid: 'me' } }) }));
jest.mock('~/push/usePush', () => ({ usePush: () => ({ permission: null }) }));
jest.mock('~/league/LeagueProvider', () => ({
  useLeague: () => ({
    league: { leagueId: 'l1', leagueName: 'Pub league' },
    home: { data: { leagues: [{}] } },
  }),
}));

const send = jest.mocked(api);
const trades = () => screen.getByRole('switch', { name: 'Trades' });

async function open() {
  await render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { gcTime: 0 } } })}>
      <NotificationSettingsPage />
    </QueryClientProvider>
  );
  await screen.findByRole('switch', { name: 'Trades' });
}

beforeEach(() => {
  send.mockReset();
  send.mockResolvedValueOnce({ members: [{ userId: 'me' }] });
});

it('puts a switch back, with the reason, when the server refuses it', async () => {
  let refuse: (error: Error) => void = () => undefined;
  send.mockReturnValueOnce(new Promise((_, reject) => (refuse = reject)));
  await open();
  await userEvent.setup().press(trades());
  expect(trades()).not.toBeChecked();
  refuse(new ApiError('Something went wrong at our end. Try again shortly.', 500));
  await waitFor(() => expect(trades()).toBeChecked());
  expect(screen.getByText(/That switch was not saved/)).toBeOnTheScreen();
});

it('sends quick taps one after another, each with every switch', async () => {
  const answers: (() => void)[] = [];
  send.mockImplementation(() => new Promise((resolve) => answers.push(() => resolve({}))));
  await open();
  const user = userEvent.setup();
  await user.press(trades());
  await user.press(screen.getByRole('switch', { name: 'Waivers' }));
  expect(send).toHaveBeenCalledTimes(2);
  answers[0]();
  await waitFor(() => expect(send).toHaveBeenCalledTimes(3));
  expect(send).toHaveBeenLastCalledWith('/api/leagues/l1/members/me', {
    method: 'PATCH',
    body: {
      notificationSettings: {
        tradePush: false,
        waiverPush: false,
        draftReminder: true,
        scoringAlerts: true,
        lineupReminder: true,
        emailNotifications: true,
      },
    },
  });
});
