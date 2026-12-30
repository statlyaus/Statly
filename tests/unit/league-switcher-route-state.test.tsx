import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import LeagueSwitcher from '@/components/navigation/LeagueSwitcher';
import { announceLeagueChanged } from '@/components/navigation/useLeagueSwitcher';
import { LAST_LEAGUE_ID_COOKIE } from '@/lib/uiPreferences';

const mocks = vi.hoisted(() => ({
  pathname: '/leagues/new',
  search: '',
  push: vi.fn(),
  replace: vi.fn(),
  user: null as { uid: string } | null,
}));

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: mocks.user }),
}));

vi.mock('next/navigation', () => ({
  usePathname: () => mocks.pathname,
  useRouter: () => ({
    push: mocks.push,
    replace: mocks.replace,
  }),
  useSearchParams: () => new URLSearchParams(mocks.search),
}));

describe('LeagueSwitcher route state', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.pathname = '/leagues/new';
    mocks.search = '';
    mocks.user = null;
    document.cookie = `${LAST_LEAGUE_ID_COOKIE}=; Max-Age=0; path=/`;
    vi.stubGlobal('fetch', vi.fn());
  });

  it('does not persist reserved league routes as the last selected league', async () => {
    document.cookie = `${LAST_LEAGUE_ID_COOKIE}=league-123; path=/`;

    render(<LeagueSwitcher />);

    await screen.findByText('Select a league');

    expect(document.cookie).toContain(`${LAST_LEAGUE_ID_COOKIE}=league-123`);
    expect(document.cookie).not.toContain(`${LAST_LEAGUE_ID_COOKIE}=new`);
  });

  it('continues to persist real league ids from league detail routes', async () => {
    mocks.pathname = '/leagues/league-456';

    render(<LeagueSwitcher />);

    await waitFor(() => {
      expect(document.cookie).toContain(`${LAST_LEAGUE_ID_COOKIE}=league-456`);
    });
  });

  it('does not auto-navigate away from the leagues index after leagues load', async () => {
    mocks.pathname = '/leagues';
    mocks.user = { uid: 'user-1' };
    document.cookie = `${LAST_LEAGUE_ID_COOKIE}=league-123; path=/`;
    vi.mocked(fetch).mockResolvedValue({
      ok: true,
      json: async () => ({
        data: {
          leagues: [{ id: 'league-123', name: 'Test Lab Alpha' }],
        },
      }),
    } as Response);

    render(<LeagueSwitcher />);

    await screen.findByText('Test Lab Alpha');

    expect(mocks.replace).not.toHaveBeenCalled();
    expect(mocks.push).not.toHaveBeenCalled();
  });

  const listLeagues = (...leagues: Array<{ id: string; name: string }>) =>
    vi.mocked(fetch).mockImplementation(async () => Response.json({ data: { leagues } }));
  const alpha = { id: 'alpha', name: 'Alpha League' };
  const beta = { id: 'beta', name: 'Beta League' };

  it.each([
    ['/leagues/alpha', 'tab=lineup&round=7', '/leagues/beta?tab=lineup'],
    ['/leagues/alpha', 'tab=players&player=p1&owner=m1', '/leagues/beta?tab=players'],
    ['/leagues/alpha/social', 'view=board&post=post-1', '/leagues/beta/social?view=board'],
    ['/leagues/alpha/teams/member-1', '', '/leagues/beta?tab=teams'],
    ['/leagues/alpha/bites/bite-1', '', '/leagues/beta'],
    ['/leagues/alpha', '', '/leagues/beta'],
  ])('leaves what belongs to the old league behind (%s?%s)', async (pathname, search, expected) => {
    mocks.pathname = pathname;
    mocks.search = search;
    mocks.user = { uid: 'user-1' };
    listLeagues(alpha, beta);
    render(<LeagueSwitcher />);

    fireEvent.click(await screen.findByRole('button', { name: /Alpha League/ }));
    fireEvent.click(await screen.findByText('Beta League'));
    expect(mocks.push).toHaveBeenCalledWith(expected);
  });

  it.each(['league=beta', 'leagueId=beta'])(
    'shows the league a tool page names in its address (?%s)',
    async (search) => {
      mocks.pathname = '/commissioner';
      mocks.search = search;
      mocks.user = { uid: 'user-1' };
      document.cookie = `${LAST_LEAGUE_ID_COOKIE}=alpha; path=/`;
      listLeagues(alpha, beta);
      render(<LeagueSwitcher />);

      expect(await screen.findByRole('button', { name: /Beta League/ })).toBeInTheDocument();
    }
  );

  it('reads the names again when a league is renamed, and once for a league it does not know', async () => {
    mocks.pathname = '/leagues/alpha';
    mocks.user = { uid: 'user-1' };
    listLeagues(beta);
    const { rerender } = render(<LeagueSwitcher />);
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));

    listLeagues({ ...alpha, name: 'Renamed League' });
    act(() => announceLeagueChanged());
    rerender(<LeagueSwitcher />);
    expect(await screen.findByRole('button', { name: /Renamed League/ })).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it('keeps draft history in the selected league workflow', () => {
    const switcherSource =
      readFileSync(join(process.cwd(), 'src/components/navigation/LeagueSwitcher.tsx'), 'utf8') +
      '\n' +
      readFileSync(join(process.cwd(), 'src/components/navigation/useLeagueSwitcher.ts'), 'utf8');
    const navigationSource = readFileSync(
      join(process.cwd(), 'src/components/navigation/navigationConfig.tsx'),
      'utf8'
    );

    expect(navigationSource).toContain("p.startsWith('/drafts')");
    expect(switcherSource).toContain("pathname?.startsWith('/drafts/history')");
    expect(switcherSource).toContain('router.push(`/drafts/history?leagueId=');
  });
});
