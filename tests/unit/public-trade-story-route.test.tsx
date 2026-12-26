import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { clubSlug } from '@/components/aflTradeStory/tradesListQuery';
import { createAflTradeStoryBundleSource } from '@/server/aflTradeIntelligence/development/tradeStoryBundle';

import { sampleTradeStoryBundle } from '../fixtures/aflTradeStorySampleBundle';

/**
 * The public trade pages (/afl/trades) render only what the public reader returns: the
 * owner-approved bundle's pages, "unavailable" while there is none, and not found for an id the
 * bundle does not hold.
 */

const { loadStoryMock, listStoriesMock, loadClubChainsMock, notFoundMock } = vi.hoisted(() => ({
  loadStoryMock: vi.fn(),
  listStoriesMock: vi.fn(),
  loadClubChainsMock: vi.fn(),
  notFoundMock: vi.fn(() => {
    throw new Error('NEXT_NOT_FOUND');
  }),
}));

vi.mock('server-only', () => ({}));
// The home page's lead story loads its typefaces through next/font, which only runs inside Next.
vi.mock('next/font/google', () => {
  const font = () => ({ className: 'font', variable: 'font' });
  return { Permanent_Marker: font, Caveat: font, Newsreader: font, Oswald: font };
});
vi.mock('@/server/aflTradeIntelligence/publication/publicTradeStoryReads', () => ({
  publicTradeStoryReads: {
    loadStory: loadStoryMock,
    listStories: listStoriesMock,
    loadClubChains: loadClubChainsMock,
  },
}));
const redirectMock = vi.hoisted(() =>
  vi.fn((href: string) => {
    throw new Error(`NEXT_REDIRECT ${href}`);
  })
);
const permanentRedirectMock = vi.hoisted(() =>
  vi.fn((href: string) => {
    throw new Error(`NEXT_PERMANENT_REDIRECT ${href}`);
  })
);
vi.mock('next/navigation', () => ({
  notFound: notFoundMock,
  redirect: redirectMock,
  permanentRedirect: permanentRedirectMock,
  useRouter: () => ({ push: vi.fn() }),
  // The page's address, as the router reads it on the server and in the browser.
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

import PublicTradeStoryPage, {
  generateMetadata as storyMetadata,
} from '../../src/app/(public)/afl/trades/[tradeId]/page';
import PublicClubTradesPage, {
  generateMetadata as clubMetadata,
} from '../../src/app/(public)/afl/trades/clubs/[clubSlug]/page';
import TradeMethodPage from '../../src/app/(public)/afl/trades/method/page';
import PublicTradesPage from '../../src/app/(public)/afl/trades/page';
import PublicGeneralManagersPage from '../../src/app/(public)/afl/trades/general-managers/page';
import AflHubPage from '../../src/app/(public)/afl/page';
import HomePage from '../../src/app/(public)/page';

const source = createAflTradeStoryBundleSource(sampleTradeStoryBundle(), { audience: 'public' });
const list = source.list();
const first = list.stories[0]!;
/** Every value of this trade is in, so it has a club ahead; the list's first trade does not. */
const valued = list.stories.find(({ tradeId }) => tradeId === 'trade:2020-gws-gee')!;
const available = <T,>(value: T) => ({ available: true as const, value });
const UNAVAILABLE = { available: false as const, reason: 'off' as const };
const FAILED = { available: false as const, reason: 'failed' as const };
const params = <T,>(value: T) => ({ params: Promise.resolve(value) });
/** The club pages read the list to find a club by its address word, then that club's trades. */
const serveClubs = (stories = list) => {
  listStoriesMock.mockResolvedValue(available(stories));
  loadClubChainsMock.mockImplementation(async (clubId: string) =>
    available(source.loadClub(clubId))
  );
};
const firstClub = { id: first.clubIds[0]!, slug: clubSlug(first.clubNames[0]!) };

beforeEach(() => {
  vi.clearAllMocks();
});

describe('public trade pages', () => {
  /** The list's rows: each opens its trade in the preview beside the list. */
  const tradeLinksOnPage = () => [
    ...document.querySelectorAll<HTMLAnchorElement>(
      'section[aria-labelledby="results-heading"] li > a'
    ),
  ];
  const listPage = (searchParams: Record<string, string> = {}) =>
    PublicTradesPage({ searchParams: Promise.resolve(searchParams) });
  /** A rail link by the words before its count ("2025 3" is the 2025 link). */
  const railLink = (words: string) =>
    within(screen.getByRole('navigation', { name: 'Filter the trades' })).getByRole('link', {
      name: new RegExp(`^${words}\\b`, 'u'),
    });

  beforeEach(() => {
    loadStoryMock.mockImplementation(async (tradeId: string) => available(source.load(tradeId)));
  });

  it('lists every year’s trades, one row each, and no private wording', async () => {
    listStoriesMock.mockResolvedValue(available(list));
    render(await listPage({ year: 'all' }));
    expect(screen.getByRole('heading', { level: 1, name: 'AFL trades, valued' })).toBeVisible();
    const tradeLinks = tradeLinksOnPage();
    expect(tradeLinks).toHaveLength(list.stories.length);
    expect(document.body.innerHTML).not.toMatch(/\/dev\/afl-trade-stories|Private/u);
    const row = tradeLinks.find(
      (a) =>
        new URLSearchParams(a.getAttribute('href')!.split('?')[1]).get('trade') === valued.tradeId
    )!;
    for (const result of valued.results!) expect(row).toHaveTextContent(result.clubName);
    const lead = [...valued.results!].sort((left, right) => right.net - left.net)[0]!;
    expect(row).toHaveTextContent(`${lead.clubName} got ${lead.received.join(', ')}`);
    expect(document.querySelector('main')).toBeNull();
  });

  it('opens the first row in the preview, or the trade the address names', async () => {
    listStoriesMock.mockResolvedValue(available(list));
    render(await listPage({ year: 'all' }));
    const [top] = tradeLinksOnPage();
    expect(top).toHaveAttribute('aria-current', 'true');
    expect(loadStoryMock).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('link', { name: 'Open the full trade' })).toHaveAttribute(
      'href',
      expect.stringMatching(/^\/afl\/trades\/[^?]/u)
    );

    const other = list.stories.at(-1)!;
    render(await listPage({ year: 'all', trade: other.tradeId }));
    expect(loadStoryMock).toHaveBeenLastCalledWith(other.tradeId);
  });

  it('opens a searched list from its address, and its rows keep the search', async () => {
    listStoriesMock.mockResolvedValue(available(list));
    const player = first.results![0]!.received[0]!;
    window.history.replaceState(null, '', `/afl/trades?year=all&q=${encodeURIComponent(player)}`);
    render(await listPage({ year: 'all', q: player }));
    window.history.replaceState(null, '', '/');
    expect(screen.getByRole('searchbox', { name: /Search trades/u })).toHaveValue(player);
    const rows = tradeLinksOnPage().map(
      (row) => new URLSearchParams(row.getAttribute('href')!.split('?')[1])
    );
    expect(rows.map((params) => params.get('trade'))).toContain(first.tradeId);
    expect(rows.length).toBeLessThan(list.stories.length);
    for (const params of rows) expect(params.get('q')).toBe(player);
  });

  it('searches every year unless a year is named, and keeps a named trade open', async () => {
    listStoriesMock.mockResolvedValue(available(list));
    const years = list.stories.map(({ year }) => year);
    const oldest = list.stories.find(({ year }) => year === Math.min(...years))!;
    const newest = Math.max(...years);
    const query = `${oldest.year} ${oldest.clubNames[0]}`;
    const { unmount } = render(await listPage({ q: query }));
    const found = tradeLinksOnPage();
    expect(found.length).toBeGreaterThan(0);
    for (const row of found) {
      const params = new URLSearchParams(row.getAttribute('href')!.split('?')[1]);
      const story = list.stories.find(({ tradeId }) => tradeId === params.get('trade'))!;
      expect(story.year).toBe(oldest.year);
      expect(story.clubNames.join()).toContain(oldest.clubNames[0]);
    }
    // The filters keep the search.
    expect(railLink(String(newest))).toHaveAttribute('href', expect.stringContaining('q='));
    unmount();
    const other = list.stories.find(({ year }) => year === newest)!;
    render(await listPage({ year: 'all', q: query, trade: other.tradeId }));
    expect(loadStoryMock).toHaveBeenLastCalledWith(other.tradeId);
  });

  it('shows the latest year by default and marks the current filter choices', async () => {
    listStoriesMock.mockResolvedValue(available(list));
    render(await listPage());
    const latest = Math.max(...list.stories.map(({ year }) => year));
    expect(tradeLinksOnPage()).toHaveLength(
      list.stories.filter(({ year }) => year === latest).length
    );
    expect(railLink(String(latest))).toHaveAttribute('aria-current', 'true');
    expect(railLink('All clubs')).toHaveAttribute('aria-current', 'true');
    expect(railLink('All years')).toHaveAttribute('href', '/afl/trades?year=all');
  });

  it('says when the address names a year, club, order or trade it does not have', async () => {
    listStoriesMock.mockResolvedValue(available(list));
    render(await listPage({ year: '1888', club: 'fitzroy' }));
    expect(screen.getByRole('status')).toHaveTextContent(
      'We do not have year 1888 and club fitzroy, so the list leaves them out.'
    );
    render(await listPage({ year: 'all' }));
    expect(screen.getAllByRole('status')).toHaveLength(1);
  });

  it('keeps several picked years on the club and order links, and marks each year', async () => {
    listStoriesMock.mockResolvedValue(available(list));
    const [newest, next] = [...new Set(list.stories.map(({ year }) => year))].sort((a, b) => b - a);
    render(await listPage({ year: `${newest},${next}` }));
    const years = encodeURIComponent(`${newest},${next}`);
    expect(railLink('Biggest result first')).toHaveAttribute(
      'href',
      `/afl/trades?year=${years}&sort=biggest`
    );
    expect(railLink(String(newest))).toHaveAttribute('aria-current', 'true');
    expect(railLink(String(next))).toHaveAttribute('aria-current', 'true');
    expect(railLink(String(newest))).toHaveAttribute('href', `/afl/trades?year=${newest}`);
  });

  it('filters by club and year together, and offers that club’s trades', async () => {
    listStoriesMock.mockResolvedValue(available(list));
    const clubName = first.clubNames[0]!;
    const slug = clubName.toLowerCase().replace(/[^a-z0-9]+/gu, '-');
    render(await listPage({ club: slug, year: String(first.year) }));
    const expected = list.stories.filter(
      (story) => story.year === first.year && story.clubNames.includes(clubName)
    );
    expect(tradeLinksOnPage()).toHaveLength(expected.length);
    expect(screen.getByRole('link', { name: `${clubName}’s trades` })).toHaveAttribute(
      'href',
      expect.stringContaining('/afl/trades/clubs/')
    );
    // Choosing another year keeps the club.
    expect(railLink('All years')).toHaveAttribute('href', `/afl/trades?year=all&club=${slug}`);
  });

  it('says what the list shows and which trade is open, for screen readers', async () => {
    listStoriesMock.mockResolvedValue(available(list));
    // The list's own region comes last; the Share button's copy notice comes first.
    const status = () => [...document.querySelectorAll('[aria-live="polite"]')].at(-1);
    const { unmount } = render(await listPage({ year: 'all' }));
    const [top] = tradeLinksOnPage();
    const open = list.stories.find(
      ({ tradeId }) =>
        tradeId === new URLSearchParams(top!.getAttribute('href')!.split('?')[1]).get('trade')
    )!;
    const lead = [...open.results!].sort((left, right) => right.net - left.net)[0]!;
    expect(status()).toHaveTextContent(
      `${list.stories.length} trades from every year, newest first. Showing ${lead.clubName} v`
    );
    expect(status()).toHaveTextContent(new RegExp(`, ${open.year}\\.$`, 'u'));
    unmount();

    const clubName = first.clubNames[0]!;
    render(await listPage({ club: clubSlug(clubName), year: String(first.year), sort: 'biggest' }));
    const count = tradeLinksOnPage().length;
    expect(status()).toHaveTextContent(
      `${count} ${clubName} trade${count === 1 ? '' : 's'} from ${first.year}, biggest result first. Showing ${clubName} v`
    );
  });

  it('reads the heading before the filter rail, with a skip to the open trade', async () => {
    listStoriesMock.mockResolvedValue(available(list));
    render(await listPage({ year: 'all' }));
    const heading = screen.getByRole('heading', { level: 1 });
    const rail = screen.getByRole('navigation', { name: 'Filter the trades' });
    expect(heading.compareDocumentPosition(rail) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Skip to the selected trade' })).toHaveAttribute(
      'href',
      '#trade-preview'
    );
    expect(document.getElementById('trade-preview')).not.toBeNull();
  });

  it('spells out a result that is not all valued yet', async () => {
    const provisional = {
      ...list,
      stories: list.stories.map((story) => ({
        ...story,
        results: story.results?.map((result) => ({ ...result, provisional: true })),
      })),
    };
    listStoriesMock.mockResolvedValue(available(provisional));
    render(await listPage({ year: 'all' }));
    const [top] = tradeLinksOnPage();
    expect(top).toHaveTextContent('part not valued yet');
    expect(within(top!).getByText('*')).toHaveAttribute('aria-hidden', 'true');
  });

  it('shows one trade without private wording or private links', async () => {
    loadStoryMock.mockResolvedValue(available(source.load(first.tradeId)));
    render(await PublicTradeStoryPage(params({ tradeId: encodeURIComponent(first.tradeId) })));
    expect(loadStoryMock).toHaveBeenCalledWith(first.tradeId);
    expect(screen.getByRole('link', { name: 'How this works' })).toHaveAttribute(
      'href',
      '/afl/trades/method'
    );
    expect(screen.getByRole('link', { name: 'AFL trades' })).toHaveAttribute('href', '/afl/trades');
    expect(document.body.innerHTML).not.toMatch(
      /\/dev\/afl-trade-stories|Private page|Not for publication/u
    );
    // The public layout provides <main>; the page must not nest a second one.
    expect(document.querySelector('main')).toBeNull();
  });

  it('opens a trade with its collage: one heading, each club’s result, and who led when', async () => {
    const model = source.load(valued.tradeId)!;
    loadStoryMock.mockResolvedValue(available(model));
    render(await PublicTradeStoryPage(params({ tradeId: encodeURIComponent(valued.tradeId) })));
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    const clubs = within(screen.getByRole('list', { name: 'Each club’s result and what it got' }));
    for (const side of model.story.sides)
      expect(clubs.getAllByText(side.clubName).length).toBeGreaterThan(0);
    // One stop for every point the trade's net line holds, oldest first.
    const band = within(screen.getByRole('list', { name: 'Who was ahead, point by point' }));
    expect(band.getAllByRole('listitem')).toHaveLength(model.story.nets.tradeAlone[0]!.line.length);
  });

  it('puts where the trade went straight under the collage, ahead of what each club gave', async () => {
    loadStoryMock.mockResolvedValue(available(source.load(valued.tradeId)!));
    render(await PublicTradeStoryPage(params({ tradeId: encodeURIComponent(valued.tradeId) })));
    const collage = screen.getByRole('list', { name: 'Who was ahead, point by point' });
    const tree = screen.getByRole('region', { name: 'Where the trade went' });
    const gave = screen.getByRole('list', { name: 'What each club gave' });
    expect(collage.compareDocumentPosition(tree) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(tree.compareDocumentPosition(gave) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('shows a club’s trades with public links', async () => {
    serveClubs();
    render(await PublicClubTradesPage(params({ clubSlug: firstClub.slug })));
    expect(loadClubChainsMock).toHaveBeenCalledWith(firstClub.id);
    expect(
      screen.getByRole('heading', { level: 1, name: `${first.clubNames[0]} trades` })
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'AFL trades' })).toHaveAttribute('href', '/afl/trades');
    expect(document.body.innerHTML).not.toMatch(/\/dev\/afl-trade-stories|Private page/u);
    expect(document.querySelector('main')).toBeNull();
  });

  it('moves a club page’s old id address to its name for good', async () => {
    serveClubs();
    await expect(
      PublicClubTradesPage(params({ clubSlug: encodeURIComponent(firstClub.id) }))
    ).rejects.toThrow(`NEXT_PERMANENT_REDIRECT /afl/trades/clubs/${firstClub.slug}`);
    expect(notFoundMock).not.toHaveBeenCalled();
  });

  it('moves a club address in any letter case to its lower-case one', async () => {
    serveClubs();
    for (const typed of [firstClub.slug.toUpperCase(), first.clubNames[0]!])
      await expect(PublicClubTradesPage(params({ clubSlug: typed }))).rejects.toThrow(
        `NEXT_PERMANENT_REDIRECT /afl/trades/clubs/${firstClub.slug}`
      );
    expect(notFoundMock).not.toHaveBeenCalled();
  });

  it('finds no club by an address word two clubs share, or one no club has', async () => {
    serveClubs({
      ...list,
      stories: [{ ...first, clubNames: ['Geelong', 'Geelong'], clubIds: ['club:a', 'club:b'] }],
    });
    await expect(PublicClubTradesPage(params({ clubSlug: 'geelong' }))).rejects.toThrow(
      'NEXT_NOT_FOUND'
    );
    serveClubs();
    await expect(PublicClubTradesPage(params({ clubSlug: 'richmond-tigers' }))).rejects.toThrow(
      'NEXT_NOT_FOUND'
    );
    expect(permanentRedirectMock).not.toHaveBeenCalled();
  });

  it('says unavailable on every page while no approved bundle is served', async () => {
    listStoriesMock.mockResolvedValue(UNAVAILABLE);
    loadStoryMock.mockResolvedValue(UNAVAILABLE);
    loadClubChainsMock.mockResolvedValue(UNAVAILABLE);
    for (const page of [
      await PublicTradesPage({ searchParams: Promise.resolve({}) }),
      await PublicTradeStoryPage(params({ tradeId: 'x' })),
      await PublicClubTradesPage(params({ clubSlug: 'x' })),
    ]) {
      const { unmount } = render(page);
      expect(
        screen.getByText(
          'Trade records are unavailable. This page cannot load until they are back.'
        )
      ).toBeVisible();
      unmount();
    }
    expect(notFoundMock).not.toHaveBeenCalled();
  });

  // A trade or club page is built once per deploy and kept, so a load that failed for a moment must
  // fail the request instead of being kept as the page until the next deploy.
  it('fails a trade or club page, instead of keeping "unavailable", when the bundle cannot load', async () => {
    listStoriesMock.mockResolvedValue(FAILED);
    loadStoryMock.mockResolvedValue(FAILED);
    loadClubChainsMock.mockResolvedValue(FAILED);
    await expect(PublicTradeStoryPage(params({ tradeId: 'x' }))).rejects.toThrow(
      'could not be loaded'
    );
    await expect(PublicClubTradesPage(params({ clubSlug: 'x' }))).rejects.toThrow(
      'could not be loaded'
    );
    expect(notFoundMock).not.toHaveBeenCalled();
  });

  // These are cached for an hour, then served stale for a day, so they must fail the same way: the
  // error answer is never cached.
  it('fails the trades list, /afl and general managers when the bundle cannot load', async () => {
    listStoriesMock.mockResolvedValue(FAILED);
    await expect(listPage()).rejects.toThrow('could not be loaded');
    await expect(AflHubPage()).rejects.toThrow('could not be loaded');
    await expect(PublicGeneralManagersPage()).rejects.toThrow('could not be loaded');
    listStoriesMock.mockResolvedValue(available(list));
    loadStoryMock.mockResolvedValue(FAILED);
    await expect(listPage()).rejects.toThrow('could not be loaded');
  });

  it('answers not found for an unknown or malformed trade or club', async () => {
    loadStoryMock.mockResolvedValue(available(null));
    serveClubs();
    await expect(PublicTradeStoryPage(params({ tradeId: 'unknown' }))).rejects.toThrow(
      'NEXT_NOT_FOUND'
    );
    await expect(PublicClubTradesPage(params({ clubSlug: 'unknown' }))).rejects.toThrow(
      'NEXT_NOT_FOUND'
    );
    await expect(PublicTradeStoryPage(params({ tradeId: '%E0%A4%A' }))).rejects.toThrow(
      'NEXT_NOT_FOUND'
    );
    await expect(PublicTradeStoryPage(params({ tradeId: '../etc' }))).rejects.toThrow(
      'NEXT_NOT_FOUND'
    );
    expect(loadStoryMock).toHaveBeenCalledTimes(1);
  });

  it('titles a trade and a club for search, and hides unavailable or unknown ones', async () => {
    loadStoryMock.mockResolvedValue(available(source.load(first.tradeId)));
    const story = await storyMetadata(params({ tradeId: first.tradeId }));
    expect(story.title).toContain(String(first.year));
    expect(story.robots).toBeUndefined();
    serveClubs();
    expect((await clubMetadata(params({ clubSlug: firstClub.slug }))).title).toBe(
      `${first.clubNames[0]} trades | Statly`
    );
    loadStoryMock.mockResolvedValue(UNAVAILABLE);
    expect((await storyMetadata(params({ tradeId: first.tradeId }))).robots).toEqual({
      index: false,
      follow: false,
    });
  });

  it('walks through the method step by step, says what is not final, and credits each source', () => {
    render(TradeMethodPage());
    expect(
      screen.getByRole('heading', { level: 1, name: 'How Statly values trades' })
    ).toBeVisible();
    const references = screen.getByRole('list', { name: 'References' });
    for (const name of [
      /^HPN/u,
      /^AFL Tables/u,
      /^Footywire and the AFL/u,
      /^Draftguru/u,
      /^Footyinfo/u,
    ])
      expect(within(references).getByText(name)).toBeVisible();
    // Every step is reachable, and the trade steps say what is not final and what PAV misses.
    const next = () => screen.getByRole('button', { name: /^Next/u });
    for (let i = 0; i < 16; i += 1) fireEvent.click(next());
    expect(screen.getByRole('heading', { level: 2, name: "What isn't final yet" })).toBeVisible();
    fireEvent.click(next());
    expect(screen.getByRole('heading', { level: 2, name: "What PAV doesn't see" })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Start again' })).toBeVisible();
  });

  it('makes the AFL hub the trades’ front page: ladder, biggest win and seasons', async () => {
    listStoriesMock.mockResolvedValue(available(list));
    loadStoryMock.mockImplementation(async (tradeId: string) => available(source.load(tradeId)));
    render(await AflHubPage());
    expect(
      screen.getByRole('heading', { level: 1, name: 'Every October, footy goes to market.' })
    ).toBeVisible();
    // The ladder ranks every club and each row opens that club's trades.
    const ladder = screen.getByRole('heading', { name: 'The trade ladder' }).closest('section')!;
    const rows = [...ladder.querySelectorAll('ol a')];
    const clubs = new Set(list.stories.flatMap(({ clubNames }) => clubNames));
    expect(rows).toHaveLength(clubs.size);
    for (const row of rows)
      expect(row.getAttribute('href')).toMatch(/^\/afl\/trades\?year=all&club=[a-z0-9-]+$/u);
    // The biggest wins are a deck of cards, each opening its trade.
    const wins = screen.getByRole('heading', { name: 'The biggest wins' }).closest('section')!;
    const opens = within(wins as HTMLElement).getAllByRole('link', { name: /Open the trade/u });
    expect(opens.length).toBeGreaterThan(0);
    for (const open of opens) expect(open.getAttribute('href')).toMatch(/^\/afl\/trades\//u);
    // The season chart has one bar per trade year, oldest first.
    const seasons = screen.getByRole('heading', { name: 'Season by season' }).closest('section')!;
    const years = [...new Set(list.stories.map(({ year }) => year))].sort((a, b) => a - b);
    expect([...seasons.querySelectorAll('ol > li > a')].map((a) => a.getAttribute('href'))).toEqual(
      years.map((year) => `/afl/trades?year=${year}`)
    );
    const latest = Math.max(...list.stories.map(({ year }) => year));
    expect(
      screen
        .getAllByRole('link')
        .some((a) => a.getAttribute('href') === `/afl/trades?year=${latest}`)
    ).toBe(true);
    expect(screen.getByRole('link', { name: /Read the trade/u })).toHaveAttribute(
      'href',
      expect.stringMatching(/^\/afl\/trades\//u)
    );
    expect(document.body.innerHTML).not.toMatch(/\/dev\/afl-trade-stories|Private/u);
  });

  it('keeps the home page and AFL hub to their own links while the trades are not being served', async () => {
    listStoriesMock.mockResolvedValue(UNAVAILABLE);
    const { unmount } = render(await HomePage());
    expect(screen.getByRole('link', { name: 'See every trade' })).toHaveAttribute(
      'href',
      '/afl/trades'
    );
    expect(screen.queryByRole('heading', { name: 'Pick your club' })).toBeNull();
    unmount();

    render(await AflHubPage());
    expect(screen.getByRole('link', { name: 'See every trade' })).toHaveAttribute(
      'href',
      '/afl/trades'
    );
    expect(screen.queryByRole('heading', { name: 'Pick your club' })).toBeNull();
  });
});
