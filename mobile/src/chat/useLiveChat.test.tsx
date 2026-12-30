import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react-native';

import { chatKeys } from './chatApi';
import { useLiveChat } from './useLiveChat';

const mockHandlers = new Map<string, (envelope: object) => void>();
const mockSocket = {
  id: 's1',
  timeout: () => ({ emitWithAck: async () => ({ ok: true }) }),
  on: (event: string, handler: (envelope: object) => void) => mockHandlers.set(event, handler),
  off: (event: string) => mockHandlers.delete(event),
};
jest.mock('expo-router', () => ({ useIsFocused: () => true }));
jest.mock('~/lib/socket', () => ({
  useLiveSocket: () => ({ socket: mockSocket, status: 'connected' }),
}));

const KEYS = {
  summary: chatKeys.summary('l1'),
  conversations: chatKeys.conversations('l1'),
  messages: chatKeys.messages('l1', 'c1'),
};

it.each([
  ['social:read-state', ['summary', 'conversations']],
  ['social:message', ['summary', 'conversations', 'messages']],
])('reloads only what %s can have changed', async (event, changed) => {
  const client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
  await renderHook(() => useLiveChat('l1', []), {
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    ),
  });
  // Joining reloads everything, so what is loaded here comes after it.
  for (const key of Object.values(KEYS)) client.setQueryData(key, {});

  await act(async () => mockHandlers.get(event)!({ event, leagueId: 'l1' }));
  const reloaded = Object.entries(KEYS)
    .filter(([, key]) => client.getQueryState(key)?.isInvalidated)
    .map(([name]) => name);
  expect(reloaded).toEqual(changed);
  client.clear();
});
