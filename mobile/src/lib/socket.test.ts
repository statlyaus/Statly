import { act, renderHook } from '@testing-library/react-native';

import { useLiveSocket } from './socket';

const mockHandlers: Record<string, (detail?: unknown) => void> = {};
const mockSocket = {
  connected: false,
  active: true,
  connect: jest.fn(),
  disconnect: jest.fn(),
  on: (name: string, handler: (detail?: unknown) => void) => (mockHandlers[name] = handler),
};
jest.mock('socket.io-client', () => ({ io: () => mockSocket }));
jest.mock('~/config', () => ({ socketUrl: 'http://sockets' }));
jest.mock('~/lib/firebase', () => ({ auth: null }));

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

it('comes back after the server ends the connection, but not once the page has closed', async () => {
  const { result, unmount } = await renderHook(() => useLiveSocket());
  await act(async () => mockHandlers.connect!());
  expect(result.current.status).toBe('connected');

  mockSocket.connect.mockClear();
  await act(async () => mockHandlers.disconnect!('io server disconnect'));
  expect(result.current.status).toBe('connecting');
  await act(async () => jest.advanceTimersByTime(1000));
  expect(mockSocket.connect).toHaveBeenCalledTimes(1);

  await act(async () => mockHandlers.disconnect!('io server disconnect'));
  await unmount();
  jest.advanceTimersByTime(1000);
  expect(mockSocket.connect).toHaveBeenCalledTimes(1);
});
