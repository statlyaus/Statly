import { act } from 'react';
import { hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { expect, it, vi } from 'vitest';

import { usableOnceLoaded } from '@/components/league/usableOnceLoaded';

it("keeps a panel's controls disabled until its code runs", async () => {
  const onClick = vi.fn();
  const Panel = usableOnceLoaded(() => <button onClick={onClick}>Claim</button>);
  const host = document.body.appendChild(document.createElement('div'));
  host.innerHTML = renderToString(<Panel />);
  const button = host.querySelector('button')!;
  expect(button.matches(':disabled')).toBe(true);

  const root = await act(async () => hydrateRoot(host, <Panel />));
  expect(button.isConnected).toBe(true);
  expect(button.matches(':disabled')).toBe(false);
  button.click();
  expect(onClick).toHaveBeenCalledTimes(1);

  await act(async () => root.unmount());
  host.remove();
});
