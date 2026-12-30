import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import DraftHistoryPage from '@/app/(app)/drafts/history/page';
import { LAST_LEAGUE_ID_COOKIE, parseLeagueScope } from '@/lib/uiPreferences';

const mocks = vi.hoisted(() => ({ fetchApi: vi.fn(), search: '' }));

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(mocks.search),
}));
vi.mock('@/contexts/AuthContext', () => {
  const auth = { user: { uid: 'user-1' }, loading: false };
  return { useAuth: () => auth };
});
vi.mock('@/lib/api', () => ({ fetchApi: mocks.fetchApi }));

describe('draft history across leagues', () => {
  afterEach(() => {
    document.cookie = `${LAST_LEAGUE_ID_COOKIE}=; Path=/; Max-Age=0`;
    vi.clearAllMocks();
  });

  it('opens on the league last opened, with a way to see every league', async () => {
    document.cookie = `${LAST_LEAGUE_ID_COOKIE}=league-1; Path=/`;
    mocks.fetchApi.mockResolvedValue({ success: true, data: { drafts: [] } });
    const { rerender } = render(<DraftHistoryPage />);

    expect(await screen.findByRole('link', { name: 'All leagues' })).toHaveAttribute(
      'href',
      '/drafts/history?leagueId=all'
    );
    expect(mocks.fetchApi).toHaveBeenLastCalledWith('drafts/history?limit=50&leagueId=league-1');

    mocks.search = 'leagueId=all';
    rerender(<DraftHistoryPage />);
    expect(await screen.findByText('all your leagues')).toBeVisible();
    await waitFor(() =>
      expect(mocks.fetchApi).toHaveBeenLastCalledWith('drafts/history?limit=50&leagueId=all')
    );
    // Looking at every league does not change the league last opened.
    expect(document.cookie).toContain(`${LAST_LEAGUE_ID_COOKIE}=league-1`);
  });

  it('reads "all" ahead of the league last opened', () => {
    expect(parseLeagueScope('all', 'league-1')).toBeUndefined();
    expect(parseLeagueScope(null, 'league-1')).toBe('league-1');
    expect(parseLeagueScope('league-2', 'league-1')).toBe('league-2');
  });
});
