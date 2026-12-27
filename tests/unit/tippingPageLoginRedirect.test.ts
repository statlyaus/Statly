/**
 * A tipping page that finds no session sends the visitor to sign in and back to the page they
 * asked for, query included: the comp invite `?code=`, the tip sheet's season and round, and a
 * comp's round. Dropping it loses the invite or lands the tipster on the wrong round.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

import CompPage from '@/app/(tipping)/tipping/comps/[id]/page';
import CompsPage from '@/app/(tipping)/tipping/comps/page';
import HubPage from '@/app/(tipping)/tipping/hub/page';
import PlayPage from '@/app/(tipping)/tipping/play/page';
import { getAuthenticatedUserIdFromServerContext } from '@/lib/serverAuth';
import { loadTippingRound } from '@/server/tipping/readModels';

vi.mock('next/navigation', () => ({
  redirect: vi.fn((url: string) => {
    throw new Error(`redirect:${url}`);
  }),
  notFound: vi.fn(() => {
    throw new Error('not-found');
  }),
}));
vi.mock('@/lib/serverAuth', () => ({
  getAuthenticatedUserIdFromServerContext: vi.fn(async () => null),
}));
vi.mock('@/server/tipping/readModels', () => ({
  loadTippingHubView: vi.fn(),
  loadTippingCompsHubView: vi.fn(),
  loadTippingRound: vi.fn(),
  loadTippingCompView: vi.fn(),
  loadMyTippingComps: vi.fn(async () => []),
}));
vi.mock('@/server/tipping/gauntlet', () => ({ loadGauntletCard: vi.fn(async () => null) }));
vi.mock('@/server/tipping/tipReminders', () => ({ tipRemindersOn: vi.fn() }));
vi.mock('@/components/tipping/TippingHub', () => ({ TippingHub: () => null }));
vi.mock('@/components/tipping/CompsHub', () => ({ CompsHub: () => null }));
vi.mock('@/components/tipping/TipSheet', () => ({ TipSheet: () => null }));
vi.mock('@/components/tipping/CompView', () => ({ CompView: () => null }));

type SearchParams = Record<string, string | string[] | undefined>;

async function redirectTarget(render: () => Promise<unknown>): Promise<string> {
  const error = await render().then(
    () => null,
    (caught: unknown) => caught
  );
  const message = error instanceof Error ? error.message : '';
  expect(message.startsWith('redirect:')).toBe(true);
  return message.slice('redirect:'.length);
}

function nextOf(target: string): string | null {
  const url = new URL(target, 'https://tipping.statly.com.au');
  expect(url.pathname).toBe('/login');
  return url.searchParams.get('next');
}

const search = (params: SearchParams) => Promise.resolve(params);

describe('tipping pages sending a signed-out visitor to sign in', () => {
  beforeEach(() => vi.clearAllMocks());

  it('sends signed-out hub visitors to login and back to /tipping/hub', async () => {
    const target = await redirectTarget(() => HubPage({ searchParams: search({}) }));
    expect(nextOf(target)).toBe('/tipping/hub');
  });

  it('keeps the comp invite code', async () => {
    const target = await redirectTarget(() =>
      CompsPage({ searchParams: search({ code: 'ABCD1234' }) })
    );
    expect(nextOf(target)).toBe('/tipping/comps?code=ABCD1234');
  });

  it('keeps the tip sheet season and round', async () => {
    const target = await redirectTarget(() =>
      PlayPage({ searchParams: search({ season: '2027', round: '4' }) })
    );
    expect(nextOf(target)).toBe('/tipping/play?season=2027&round=4');
  });

  it('keeps a comp page round', async () => {
    const target = await redirectTarget(() =>
      CompPage({ params: Promise.resolve({ id: 'comp-1' }), searchParams: search({ round: '7' }) })
    );
    expect(nextOf(target)).toBe('/tipping/comps/comp-1?round=7');
  });

  it('adds nothing when there is no query', async () => {
    const target = await redirectTarget(() => PlayPage({ searchParams: search({}) }));
    expect(nextOf(target)).toBe('/tipping/play');
  });

  it('keeps repeated values and encodes them', async () => {
    const target = await redirectTarget(() =>
      CompsPage({ searchParams: search({ code: ['AB&CD', 'EF'] }) })
    );
    expect(nextOf(target)).toBe('/tipping/comps?code=AB%26CD&code=EF');
  });
});

describe('a link to tips for one comp', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getAuthenticatedUserIdFromServerContext).mockResolvedValueOnce('user-1');
  });

  it('goes to the usual tips, and says so, when the player has no others there', async () => {
    vi.mocked(loadTippingRound).mockResolvedValueOnce(null);
    const target = await redirectTarget(() =>
      PlayPage({ searchParams: search({ season: '2027', comp: 'comp-1' }) })
    );
    expect(target).toBe('/tipping/play?usual=1');
    expect(loadTippingRound).toHaveBeenCalledWith({
      userId: 'user-1',
      season: 2027,
      round: undefined,
      compId: 'comp-1',
    });
  });
});
