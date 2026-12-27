import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import { loadQueue, saveQueue } from './draftApi';
import type { DraftedPlayer } from './draftTypes';
import { useDraftQueue } from './useDraft';

jest.mock('./draftApi', () => ({
  ...jest.requireActual('./draftApi'),
  loadQueue: jest.fn(),
  saveQueue: jest.fn(),
}));

jest.mock('../auth/AuthProvider', () => ({ useAuth: () => ({ user: null }) }));

const player = (id: string) => ({ id, name: id }) as DraftedPlayer;

it('does not count a player whose save failed as already on the server', async () => {
  jest.mocked(loadQueue).mockResolvedValue([{ playerId: 'a', rank: 1, player: player('a') }]);
  let failSave = () => {};
  jest
    .mocked(saveQueue)
    .mockReturnValueOnce(
      new Promise((_, reject) => {
        failSave = () => reject(new Error('offline'));
      })
    )
    .mockResolvedValue([]);
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: Infinity },
      mutations: { gcTime: Infinity },
    },
  });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  const { result } = await renderHook(() => useDraftQueue('draft', true), { wrapper });
  await waitFor(() => expect(result.current.query.data).toHaveLength(1));

  await act(async () => result.current.add(player('x')));
  await waitFor(() => expect(result.current.query.data).toHaveLength(2));
  await act(async () => {
    result.current.add(player('y'));
    failSave();
  });
  await waitFor(() => expect(saveQueue).toHaveBeenCalledTimes(2));

  expect(jest.mocked(saveQueue).mock.calls[1]).toEqual(['draft', ['a', 'x', 'y'], ['a']]);
});
