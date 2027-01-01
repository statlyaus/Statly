import { act, renderHook } from '@testing-library/react';
import { useState } from 'react';
import { expect, it } from 'vitest';

import { useQueueChanges } from '@/components/draft/useQueueChanges';

/** A queue whose saves wait until the test settles them, as on a slow connection. */
function openQueue(saved: string[]) {
  const requests: {
    queue: string[];
    base: string[];
    resolve: (alsoQueuedElsewhere?: string[]) => Promise<void>;
    reject: () => Promise<void>;
  }[] = [];
  const { result } = renderHook(() => {
    const [savedQueue, setSavedQueue] = useState(saved);
    return useQueueChanges(
      savedQueue,
      (queue, base) =>
        new Promise<string[]>((resolve, reject) => {
          requests.push({
            queue,
            base,
            resolve: (elsewhere = []) =>
              act(async () => {
                setSavedQueue([...queue, ...elsewhere]);
                resolve([...queue, ...elsewhere]);
              }),
            reject: () => act(async () => reject(new Error('Offline'))),
          });
        })
    );
  });
  const press = (...ids: string[]) =>
    act(() => ids.forEach((id) => void result.current.togglePlayer(id)));
  return { result, requests, press };
}

it('counts every press made while an earlier one saves, and sends them together next', async () => {
  const { result, requests, press } = openQueue([]);
  press('a');
  press('b', 'c');
  press('b');
  expect(result.current.queue).toEqual(['a', 'c']);
  expect(requests.map(({ queue }) => queue)).toEqual([['a']]);

  // Another device queued "z" meanwhile; the next save starts from that list, so it stays.
  await requests[0].resolve(['z']);
  expect(result.current.queue).toEqual(['a', 'z', 'c']);
  expect(requests[1]).toMatchObject({ queue: ['a', 'z', 'c'], base: ['a', 'z'] });

  await requests[1].resolve();
  expect(result.current).toMatchObject({ queue: ['a', 'z', 'c'], isSaving: false });
  expect(requests).toHaveLength(2);
});

it('takes back unsaved changes when a save fails, and makes them all again on retry', async () => {
  const { result, requests, press } = openQueue(['a']);
  press('a');
  press('b');
  await requests[0].reject();
  expect(result.current).toMatchObject({ queue: ['a'], isSaving: false });
  expect(requests).toHaveLength(1);

  act(() => void result.current.retry());
  expect(result.current.queue).toEqual(['b']);
  await requests[1].resolve();
  expect(result.current).toMatchObject({ queue: ['b'], isSaving: false });
});
