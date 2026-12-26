import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';

import type { DraftPlayer } from '@/types/draft';

import { useResearchPhoneList } from './useResearchPhoneList';

const players = Array.from(
  { length: 30 },
  (_, index): DraftPlayer => ({
    id: `p-${index}`,
    name: `Rookie ${index}`,
    club: 'Geelong Cats',
    position: 'MID',
    isAvailable: true,
    gamesPlayed: 20,
    statsSeason: 2026,
    stats: { goals: 1 },
    seasonTotals: { goals: 20 },
    statlyZScore: 1,
    statlyZBreakdown: [],
    statlyZMissingCategories: [],
  })
);
const selection = {
  canMakePick: false,
  queuedPlayerIds: [],
  watchedPlayerIds: [],
  isLoading: false,
};

function Harness() {
  const [searchQuery, setSearchQuery] = useState('');
  const list = useResearchPhoneList({
    players,
    totalPlayers: players.length,
    selectedCategories: ['goals'],
    vorpConfig: { teamCount: 1, positionLimits: { DEF: 1, MID: 1, RUC: 1, FWD: 1 } },
    selection,
    filters: {
      searchQuery,
      onSearchChange: setSearchQuery,
      positionFilter: 'ALL',
      onPositionFilterChange: () => {},
      sortBy: 'statlyZ',
      onSortChange: () => {},
    },
  } as unknown as Parameters<typeof useResearchPhoneList>[0]);
  return (
    <>
      <output>{list.rows.length}</output>
      <button onClick={list.showMore}>Show more</button>
      <button onClick={() => setSearchQuery((query) => (query ? '' : 'Rookie'))}>Search</button>
    </>
  );
}

let root: Root;
const container = document.createElement('div');
const press = (name: string) =>
  [...container.querySelectorAll('button')].find((entry) => entry.textContent === name)!.click();
const shown = () => container.querySelector('output')?.textContent;

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

it('keeps the extra rows when Show more is pressed as soon as the list appears', async () => {
  // Outside act, React paints before it runs effects, as it does in a browser.
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', false);
  document.body.append(container);
  root = createRoot(container);
  const pressed = new Promise<void>((resolve) => {
    const observer = new MutationObserver(() => {
      observer.disconnect();
      press('Show more');
      resolve();
    });
    observer.observe(container, { childList: true, subtree: true });
  });
  root.render(<Harness />);
  await pressed;
  await vi.waitFor(() => expect(shown()).toBe('30'));
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
});

it('starts again at the first page when a filter changes, and when it changes back', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  document.body.append(container);
  root = createRoot(container);
  await act(async () => root.render(<Harness />));
  expect(shown()).toBe('25');
  await act(async () => press('Show more'));
  expect(shown()).toBe('30');
  await act(async () => press('Search'));
  expect(shown()).toBe('25');
  await act(async () => press('Show more'));
  await act(async () => press('Search'));
  expect(shown()).toBe('25');
});
