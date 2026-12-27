import { act, renderHook } from '@testing-library/react-native';

import { usePullToRefresh } from './usePullToRefresh';

it('spins from a pull until the page has its answer', async () => {
  let answer: () => void = () => undefined;
  const refetch = jest.fn(() => new Promise<void>((resolve) => (answer = resolve)));
  const { result } = await renderHook(() => usePullToRefresh(refetch));
  expect(result.current.refreshing).toBe(false);

  await act(async () => result.current.onRefresh());
  expect(refetch).toHaveBeenCalledTimes(1);
  expect(result.current.refreshing).toBe(true);

  await act(async () => answer());
  expect(result.current.refreshing).toBe(false);
});
