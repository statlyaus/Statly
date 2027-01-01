import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';

import LeagueSocialPage from '@/app/(app)/leagues/[id]/social/page';

const mocks = vi.hoisted(() => ({ userId: 'owner-user', status: 'completed' }));

vi.mock('next/navigation', () => ({
  notFound: vi.fn(),
  redirect: vi.fn(),
  useRouter: () => ({ push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/lib/serverAuth', () => ({
  getAuthenticatedUserIdFromServerContext: async () => mocks.userId,
}));
vi.mock('@/lib/authenticatedFetch', () => ({
  authenticatedFetch: async () =>
    Response.json({ data: { unread: { chat: 2, board: 0, activity: 0 } } }),
}));
vi.mock('@/server/leagues/memberLeagueOptions', () => ({ loadMemberLeagueOptions: vi.fn() }));
vi.mock('@/server/leagues/leagueDetail', () => ({
  loadAuthorizedLeagueDetail: async () => ({
    ok: true,
    league: { id: 'league-1', name: 'Access League', ownerId: 'owner-user', status: mocks.status },
    members: [
      { id: 'm1', userId: 'owner-user', role: 'owner', isCoCommissioner: false },
      { id: 'm2', userId: 'co-user', role: 'member', isCoCommissioner: true },
      { id: 'm3', userId: 'member-user', role: 'member', isCoCommissioner: false },
    ],
  }),
}));
vi.mock('@/server/leagues/trades/tradeReadModel', () => ({
  loadAuthorizedLeagueTradeDigest: async () => ({ actionRequired: 3, pending: 3, recent: [] }),
}));
vi.mock('@/components/league/social', () => ({ DM_INBOX: 'inbox', LeagueSocialShell: () => null }));
vi.mock('@/components/league/social/LeagueSocialWidgetProvider', () => ({
  activityDiscussionContext: vi.fn(),
  useLeagueSocialWidget: () => ({ open: vi.fn() }),
}));

it.each([
  ['the owner', 'owner-user', 'League settings'],
  ['a co-commissioner', 'co-user', 'Competition rules'],
  ['an ordinary member', 'member-user', null],
])('gives %s the same settings link as the league page', async (_label, userId, settingsName) => {
  mocks.userId = userId;
  render(
    await LeagueSocialPage({
      params: Promise.resolve({ id: 'league-1' }),
      searchParams: Promise.resolve({}),
    })
  );

  expect(screen.getAllByRole('link', { name: 'Overview' })[0]).toHaveAttribute(
    'href',
    '/leagues/league-1'
  );
  const [more] = await screen.findAllByRole('button', { name: /^More: Chat\s+2\s+unread$/ });
  await userEvent.click(more);
  expect(await screen.findByRole('menuitem', { name: 'Team settings' })).toHaveAttribute(
    'href',
    '/leagues/league-1?tab=team-settings'
  );
  const settings = screen
    .getAllByRole('menuitem')
    .find((item) => item.getAttribute('href') === '/leagues/league-1?tab=league-settings');
  expect(settings?.textContent ?? null).toBe(settingsName);

  expect(screen.getByRole('menuitem', { name: 'Posts' })).toHaveAttribute(
    'href',
    '/leagues/league-1/social?view=board'
  );
});

it.each([
  ['completed', ['Overview', 'My Team', 'Matchups', 'Standings', 'Waivers', 'Trades 3 pending']],
  ['preseason', ['Overview', 'Players', 'Draft', 'Teams', 'My Team', 'Waivers']],
])('shows the tabs the league page shows (%s)', async (status, expected) => {
  mocks.status = status;
  render(
    await LeagueSocialPage({
      params: Promise.resolve({ id: 'league-1' }),
      searchParams: Promise.resolve({ view: 'board' }),
    })
  );

  const [bar] = screen.getAllByRole('navigation', { name: 'League sections' });
  expect(within(bar).getAllByRole('link')).toHaveLength(expected.length);
  for (const name of expected) {
    expect(within(bar).getByRole('link', { name })).toBeInTheDocument();
  }
  mocks.status = 'completed';
});
