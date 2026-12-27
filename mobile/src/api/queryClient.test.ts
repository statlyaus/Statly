import { onlineManager, QueryObserver } from '@tanstack/react-query';

import { queryClient } from './queryClient';

it('asks again when the phone comes back online', async () => {
  queryClient.mount();
  const queryFn = jest.fn(async () => 'answer');
  const stop = new QueryObserver(queryClient, {
    queryKey: ['reconnect'],
    queryFn,
    staleTime: 0,
  }).subscribe(() => {});
  await Promise.resolve();
  onlineManager.setOnline(false);
  onlineManager.setOnline(true);
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(queryFn).toHaveBeenCalledTimes(2);
  stop();
  queryClient.clear();
  queryClient.unmount();
});
