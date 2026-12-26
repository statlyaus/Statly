import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { requestHeaders, league, comp, allowed } = vi.hoisted(() => ({
  requestHeaders: new Headers(),
  league: vi.fn(),
  comp: vi.fn(),
  allowed: vi.fn(),
}));
vi.mock('server-only', () => ({}));
vi.mock('next/headers', () => ({ headers: async () => requestHeaders }));
vi.mock('@/server/leagues/invitePreview', () => ({ getLeagueInvitePreview: league }));
vi.mock('@/lib/prisma', () => ({ prisma: { tippingComp: { findUnique: comp } } }));
vi.mock('@/lib/rateLimit', () => ({ rateLimitConfigs: { public: { check: allowed } } }));
vi.mock('@/components/draft/PracticeDraftWorkspace', () => ({ default: () => null }));
vi.mock('@/lib/serverAuth', () => ({ getAuthenticatedUserIdFromServerContext: vi.fn() }));
vi.mock('@/components/auth/AuthForm', () => ({ default: () => null }));

import { metadata as practiceMetadata } from '@/app/(app)/drafts/practice/page';
import { generateMetadata as joinMetadata } from '@/app/(app)/leagues/join/layout';
import { generateMetadata as loginMetadata } from '@/app/(auth)/login/page';
import { leagueJoinUrl, tippingCompInviteUrl } from '@/lib/statlyOrigins';
import { proxy } from '@/proxy';

const openLeague = {
  leagueName: 'Sunday Sledgers',
  inviteCode: 'ABCD2345',
  joinStatus: 'open',
  maxTeams: 10,
  slots: [],
};

const joinCard = (path: string) => {
  requestHeaders.set('x-statly-request-path', path);
  return joinMetadata();
};
const login = (next?: string) => loginMetadata({ searchParams: Promise.resolve({ next }) });

beforeEach(() => {
  requestHeaders.set('host', 'fantasy.statly.com.au');
  allowed.mockResolvedValue({ allowed: true });
  league.mockReset().mockResolvedValue(openLeague);
  comp.mockReset().mockResolvedValue({ name: 'Office Tips', renewal: null });
});

describe('league invite share card', () => {
  it('names the league and keeps the code in the address, out of search results', async () => {
    const metadata = await joinCard('/leagues/join?code=ABCD2345&team=Mine');

    expect(league).toHaveBeenCalledWith('ABCD2345');
    expect(metadata).toMatchObject({
      title: 'Join a league',
      robots: { index: false },
      openGraph: {
        title: 'Join Sunday Sledgers on Statly Fantasy',
        description: "You're invited to a 10-team AFL fantasy league. Name your team and join.",
        url: leagueJoinUrl('ABCD2345'),
      },
      twitter: { title: 'Join Sunday Sledgers on Statly Fantasy' },
    });
  });

  it('tells an imported league to claim a team', async () => {
    league.mockResolvedValue({ ...openLeague, slots: [{ status: 'UNCLAIMED' }] });
    const { openGraph } = await joinCard('/leagues/join?code=ABCD2345');
    expect(openGraph?.description).toContain('waiting to be claimed');
  });

  it('says so when the league takes no new teams', async () => {
    league.mockResolvedValue({ ...openLeague, joinStatus: 'full' });
    const { openGraph } = await joinCard('/leagues/join?code=ABCD2345');
    expect(openGraph?.description).toBe('This AFL fantasy league is not taking new teams.');
  });

  it.each([
    ['an unknown code', () => league.mockResolvedValue(null)],
    ['a failed lookup', () => league.mockRejectedValue(new Error('database down'))],
    ['a caller over the limit', () => allowed.mockResolvedValue({ allowed: false })],
  ])('uses the general card for %s', async (_case, arrange) => {
    arrange();
    const metadata = await joinCard('/leagues/join?code=ABCD2345');
    expect(metadata).toMatchObject({
      robots: { index: false },
      openGraph: { title: 'Join a league', url: leagueJoinUrl('ABCD2345') },
    });
  });

  it('looks nothing up without a code, and lets search engines list the page', async () => {
    const metadata = await joinCard('/leagues/join');
    expect(league).not.toHaveBeenCalled();
    expect(metadata.robots).toBeUndefined();
    expect(metadata.openGraph?.description).toContain('AFL fantasy league');
  });
});

describe('tipping invite share card', () => {
  it('names the comp on the sign-in page the invite lands on, with no address of its own', async () => {
    const metadata = await login('/tipping/comps?code=ABCD2345');
    expect(metadata).toMatchObject({
      title: 'Sign in | Statly',
      robots: { index: false },
      openGraph: { title: 'Join Office Tips on Statly Tipping' },
    });
    expect(metadata.openGraph).not.toHaveProperty('url');
  });

  it.each([
    ['nothing uses', null],
    ['a renewal retired', { name: 'Office Tips', renewal: { id: 'next' } }],
  ])('leaves the name off for a code %s', async (_case, found) => {
    comp.mockResolvedValue(found);
    const { openGraph } = await login('/tipping/comps?code=ABCD2345');
    expect(openGraph?.title).toBe('Join a tipping comp on Statly');
  });

  it.each([undefined, '/dashboard', '/tipping/comps', '/tipping/hub?code=ABCD2345'])(
    'leaves the plain sign-in page alone for %s',
    async (next) => {
      expect(await login(next)).toEqual({
        title: 'Sign in | Statly',
        description: 'Sign in to your Statly account',
      });
      expect(comp).not.toHaveBeenCalled();
    }
  );
});

it('gives the practice draft its own card at its Fantasy address', () => {
  expect(practiceMetadata.openGraph).toMatchObject({
    title: 'Practice draft against bots',
    url: 'https://fantasy.statly.com.au/drafts/practice',
  });
});

describe('robots.txt', () => {
  const allows = readFileSync(join(process.cwd(), 'public/robots.txt'), 'utf8')
    .split('\n')
    .filter((line) => line.startsWith('Allow: '))
    .map((line) => line.slice('Allow: '.length));
  const isAllowed = (url: string) => {
    const { pathname, search } = new URL(url);
    return allows.some((prefix) => `${pathname}${search}`.startsWith(prefix));
  };

  it('lets a chat app follow both invite links, through the sign-in redirect', async () => {
    const invite = tippingCompInviteUrl('ABCD2345');
    const redirect = (await proxy(new NextRequest(invite))).headers.get('location')!;

    expect(redirect).toContain('/login?');
    expect(isAllowed(leagueJoinUrl('ABCD2345'))).toBe(true);
    expect(isAllowed(invite)).toBe(true);
    expect(isAllowed(redirect)).toBe(true);
    expect(isAllowed('https://statly.com.au/afl/trades?year=2024')).toBe(false);
  });
});
