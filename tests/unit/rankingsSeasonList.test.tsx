import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ listStatSeasons: vi.fn() }));

// Like Next's own cache: it keeps what the read returned, and keeps nothing when the read rejects.
vi.mock('next/cache', () => ({
  unstable_cache: (read: (...args: unknown[]) => Promise<unknown>) => {
    const kept = new Map<string, unknown>();
    return async (...args: unknown[]) => {
      const key = JSON.stringify(args);
      if (!kept.has(key)) kept.set(key, await read(...args));
      return kept.get(key);
    };
  },
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/server/players/playerPoolReadModel', () => ({
  listStatSeasons: mocks.listStatSeasons,
}));
vi.mock('@/server/players/currentStatsSeason', () => ({
  resolveCurrentStatsSeason: async () => 2026,
}));
vi.mock('@/server/rankings/getCategoryRankings', () => ({
  getCategoryRankings: async () => ({ players: [] }),
}));
vi.mock('@/lib/logger', () => ({ logger: { warn: vi.fn() } }));

import RankingsPage from '@/app/(app)/rankings/page';

describe('rankings season list', () => {
  it('says the list did not load, and reads it again on the next request', async () => {
    mocks.listStatSeasons
      .mockRejectedValueOnce(new Error('database down'))
      .mockResolvedValue([2026, 2025]);

    const failed = render(
      await RankingsPage({ searchParams: Promise.resolve({ season: '2025' }) })
    );
    expect(screen.getByRole('alert')).toHaveTextContent(
      'The list of seasons did not load, so only 2026 is shown.'
    );
    expect(screen.getByRole('link', { name: 'Try again' })).toHaveAttribute(
      'href',
      '/rankings?season=2025'
    );
    failed.unmount();

    render(await RankingsPage({ searchParams: Promise.resolve({ season: '2025' }) }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: 'Season' })).toHaveValue('2025');
  });
});
