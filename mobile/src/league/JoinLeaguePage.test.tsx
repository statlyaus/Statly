import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { ApiError } from '~/api/client';

import JoinLeaguePage from './JoinLeaguePage';
import { fetchInvite, joinLeague } from './leagueApi';

jest.mock('expo-router', () => ({
  useLocalSearchParams: () => ({ code: 'MOVED123' }),
  useRouter: () => ({ push: jest.fn() }),
}));
jest.mock('expo-router/react-navigation', () => ({
  HeaderHeightContext: jest.requireActual('react').createContext(0),
}));
jest.mock('~/auth/AuthProvider', () => ({ useAuth: () => ({ user: { uid: 'coach' } }) }));
jest.mock('./leagueApi');
const mockOpen = jest.fn();
jest.mock('./useOpenLeague', () => ({ useOpenLeague: () => mockOpen }));

const invite = jest.mocked(fetchInvite);
const join = jest.mocked(joinLeague);
const slot = (id: string, teamName: string, status: 'UNCLAIMED' | 'CLAIMED') => ({
  id,
  teamName,
  placeholderCoach: null,
  prevFinishRank: null,
  legacyBadge: null,
  status,
});

const client = new QueryClient({
  defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { gcTime: Infinity } },
});
const open = () =>
  render(
    <QueryClientProvider client={client}>
      <JoinLeaguePage />
    </QueryClientProvider>
  );

beforeEach(() => {
  client.clear();
  join.mockResolvedValue({ league: { id: 'league', name: 'Moved League' } });
});

it('joins as the team a coach picks from those brought over', async () => {
  invite.mockResolvedValue({
    leagueName: 'Moved League',
    maxTeams: 4,
    memberCount: 2,
    slots: [slot('a', 'Fitzroy Press', 'UNCLAIMED'), slot('b', 'Bayside Ballers', 'CLAIMED')],
  });
  await open();

  await fireEvent.press(await screen.findByRole('button', { name: 'Fitzroy Press' }));
  expect(screen.queryByText('Bayside Ballers')).toBeNull();
  expect(screen.getByDisplayValue('Fitzroy Press')).toBeOnTheScreen();
  await fireEvent.press(screen.getByRole('button', { name: 'Join league' }));

  await waitFor(() => expect(mockOpen).toHaveBeenCalledWith('league'));
  expect(join).toHaveBeenCalledWith('MOVED123', 'Fitzroy Press', 'a');
});

it('still joins when the league cannot be looked up', async () => {
  invite.mockRejectedValue(new ApiError('Could not load league preview.', 500));
  await open();
  await fireEvent.press(screen.getByRole('button', { name: 'Join league' }));
  await waitFor(() => expect(join).toHaveBeenCalledWith('MOVED123', undefined, undefined));
});

it('lets go of a team someone else took first', async () => {
  const league = { leagueName: 'Moved League', maxTeams: 4, memberCount: 2 };
  invite
    .mockResolvedValueOnce({ ...league, slots: [slot('a', 'Fitzroy Press', 'UNCLAIMED')] })
    .mockResolvedValue({ ...league, slots: [slot('a', 'Fitzroy Press', 'CLAIMED')] });
  join.mockRejectedValue(
    new ApiError('That team has already been claimed.', 409, 'slot-already-claimed')
  );
  await open();
  await fireEvent.press(await screen.findByRole('button', { name: 'Fitzroy Press' }));
  await fireEvent.press(screen.getByRole('button', { name: 'Join league' }));

  await waitFor(() => expect(screen.queryByDisplayValue('Fitzroy Press')).toBeNull());
  expect(screen.getByText('That team has already been claimed.')).toBeOnTheScreen();
});
