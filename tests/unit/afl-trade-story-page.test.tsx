import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { AflTradeStoryPage, headline } from '@/components/aflTradeStory/AflTradeStoryPage';
import { BidMatchShareCard } from '@/components/aflTradeStory/BidMatchShareCard';
import { pavBar, TradePlayerCards } from '@/components/aflTradeStory/TradePlayerCards';
import {
  bidSharesByPickId,
  PICK_VALUE_TEXT,
  pickValuedAtText,
} from '@/components/aflTradeStory/tradePageModel';
import { TradeTree } from '@/components/aflTradeStory/TradeTree';
import { aflTradeStorySamples } from '@/server/aflTradeIntelligence/development/tradeStorySamples';
import type { AflTradeAssetLedgerBidMatch } from '@/server/aflTradeIntelligence/valuation/assetLedgerContracts';
import type {
  AflTradePageBidMatch,
  AflTradePageModel,
} from '@/server/aflTradeIntelligence/valuation/realizedTradePageContracts';

import { TRADE } from '../fixtures/aflTradeStoryCameronChainFixture';

/** The private trade page, rendered from the #965 Cameron chain fixture and the Darcy bid sample. */

function model(tradeId: string): AflTradePageModel {
  const loaded = aflTradeStorySamples.load(tradeId);
  if (!loaded) throw new Error(`No sample story for ${tradeId}`);
  return loaded;
}

const renderPage = (tradeId: string) => render(<AflTradeStoryPage model={model(tradeId)} />);
const section = (name: string) => screen.getByRole('region', { name });
/** The text a reader hears: aria-hidden parts left out, elements separated by a space. */
function textOf(element: Element): string {
  const parts: string[] = [];
  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) parts.push(node.textContent ?? '');
    else if (node instanceof Element && node.getAttribute('aria-hidden') !== 'true')
      node.childNodes.forEach(walk);
  };
  walk(element);
  return parts
    .join(' ')
    .replace(/\s+/gu, ' ')
    .replace(/\s+([.,:’)])/gu, '$1')
    .trim();
}

beforeAll(() => {
  // jsdom does not lay out, so it has no scrollIntoView.
  Element.prototype.scrollIntoView = vi.fn();
});

afterEach(() => {
  window.history.replaceState(null, '', '/');
});

describe('player card bars: one scale from a zero line', () => {
  it('runs right for positive PAV and left for negative, and draws nothing at zero', () => {
    // All positive: zero is the left edge.
    expect(pavBar(50, 0, 100)).toEqual({ left: 0, width: 50 });
    expect(pavBar(0, 0, 100)).toBeNull();
    // A negative value moves zero in from the left, and its bar runs back from there.
    expect(pavBar(30, -20, 80)).toEqual({ left: 20, width: 30 });
    expect(pavBar(-20, -20, 80)).toEqual({ left: 0, width: 20 });
    expect(pavBar(-5, -20, 80)).toEqual({ left: 15, width: 5 });
    // Nothing to scale against.
    expect(pavBar(0, 0, 0)).toBeNull();
  });
});

describe('pickValuedAtText', () => {
  it('names the slot, and the round when the slot is from an earlier order', () => {
    expect(pickValuedAtText({ selectionNumber: 60, source: 'order' })).toBe('valued at pick 60');
    expect(pickValuedAtText({ selectionNumber: 17, source: 'order_proxy' })).toBe(
      'valued between pick 17 and its round’s average'
    );
  });
});

describe('private trade page: the Cameron trade (Geelong ⇄ GWS, 2020)', () => {
  it('leads with each club’s net on this trade alone, not a letter grade', () => {
    const { container } = renderPage(TRADE.cameron);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Geelong are ahead so far');
    const chips = screen.getByRole('list', { name: 'Each club’s net on this trade' });
    expect(textOf(chips)).toContain('+50.9 Geelong');
    expect(textOf(chips)).toContain('−50.9 GWS');
    // The deal strip: what each club gave, highest value first, from the trade's sides.
    const deal = screen.getByRole('list', { name: 'What each club gave' });
    expect(within(deal).getAllByRole('listitem').map(textOf)).toEqual([
      'Geelong gave 2021 4th round, pick 20 → pick 25, pick 15 (WCE), pick 13',
      'GWS gave Jeremy Cameron, 2021 2nd round (GWS), 2021 2nd round (ESS)',
    ]);
    expect(textOf(container)).not.toContain('on this trade, then');
    expect(textOf(container)).not.toMatch(/\bgrade\b/iu);
    // No claim the data does not hold, and no dramatised labels.
    expect(textOf(container)).not.toMatch(/got away|came home|goes home|best player|backfired/iu);
    expect(screen.getByText(/Private page\./u)).toBeInTheDocument();
  });

  it('shows what each club gave and what every asset became', () => {
    renderPage(TRADE.cameron);
    const details = section('Trade details');
    const gws = within(details).getByRole('heading', { name: /GWS gave Geelong/u }).parentElement!;
    // Each asset's value at the trade sits beside its value now, and a reader hears which is which.
    expect(textOf(gws)).toContain(
      'Jeremy Cameron first stint at Geelong · PAV at the trade 70.0, PAV now 95.3'
    );
    expect(textOf(gws)).toContain(
      '2021 2nd round (GWS) became Paul Curtis (at North Melbourne) · PAV at the trade 14.9, PAV now 51.6'
    );
    expect(textOf(gws)).toContain('Geelong received 146.9');
    const geelong = within(details).getByRole('heading', {
      name: /Geelong gave GWS/u,
    }).parentElement!;
    expect(textOf(geelong)).toContain('GWS received 96.0');
    expect(textOf(details)).toContain(
      'On this trade alone Geelong net now +50.9 at the trade +28.1* GWS net now −50.9 at the trade −28.1*'
    );
    // The chain is secondary: shown, never the headline.
    expect(textOf(details)).toContain(
      'With what each club did next Geelong net now −1.6 −52.5 from 1 later trade'
    );
  });

  it('marks players still at their club, and one who left', () => {
    renderPage(TRADE.cameron);
    const players = section('Who they ended up with');
    const cameron = within(players).getByRole('heading', {
      name: /Jeremy Cameron/u,
    }).parentElement!;
    expect(textOf(cameron)).toContain('From GWS in the 2020 trade.');
    expect(textOf(cameron)).toContain('95.3 PAV, produced plus expected');
    expect(textOf(cameron)).toContain('Still at Geelong · value will move');
    const curtis = within(players).getByRole('heading', { name: /Paul Curtis/u }).parentElement!;
    expect(textOf(curtis)).toContain(
      'Taken with pick 35 in 2021 by North Melbourne, with pick 32.'
    );
    expect(
      within(players).getByRole('heading', { name: 'Now at other clubs' })
    ).toBeInTheDocument();
    const mcmahon = within(players).getByRole('heading', { name: /Liam McMahon/u }).parentElement!;
    expect(textOf(mcmahon)).toContain('0.0 PAV produced');
    expect(textOf(mcmahon)).toContain('Left Collingwood · value is final');
  });

  it('draws each card’s bar in its side’s colour, with no bar for nothing', () => {
    renderPage(TRADE.cameron);
    const players = section('Who they ended up with');
    expect(textOf(players)).toContain(
      'A filled dot means the player is still at the club, and an outlined dot means he has left.'
    );
    expect(textOf(players)).not.toMatch(/green/iu);
    const fillOf = (name: RegExp) =>
      within(players).getByRole('heading', { name }).parentElement!.querySelector('[data-pav-bar]');
    // Two sides (style guide): Geelong is first by name, so cobalt; GWS ink.
    expect(fillOf(/Jeremy Cameron/u)).toHaveClass('bg-primary');
    const gws = within(players).getByRole('heading', {
      name: 'What GWS ended up with',
    }).nextElementSibling!;
    const gwsFills = [...gws.querySelectorAll('[data-pav-bar]')];
    expect(gwsFills.length).toBeGreaterThan(0);
    for (const fill of gwsFills) expect(fill).toHaveClass('bg-foreground');
    // Liam McMahon produced 0.0 PAV: an empty track, never a sliver.
    expect(fillOf(/Liam McMahon/u)).toBeNull();
  });

  it('names the club a player came from when it is in none of the lineage’s trades', () => {
    // The live bug: a card read "From club:8eb9443d… in the 2022 trade." for Hawthorn, a club none
    // of the story's trades name. The card reads the name the story resolved from the bundle.
    const cameron = model(TRADE.cameron);
    const withOutsider: AflTradePageModel = {
      ...cameron,
      story: {
        ...cameron.story,
        players: cameron.story.players.map((player) => ({
          ...player,
          acquired: {
            ...player.acquired,
            fromClubId: 'club:outside-the-lineage',
            fromClubName: 'Hawthorn',
          },
        })),
      },
    };
    const { container } = render(<AflTradeStoryPage model={withOutsider} />);
    const players = section('Who they ended up with');
    const cameronCard = within(players).getByRole('heading', {
      name: /Jeremy Cameron/u,
    }).parentElement!;
    expect(textOf(cameronCard)).toContain('From Hawthorn in the 2020 trade.');
    const away = within(players).getByRole('heading', {
      name: 'Now at other clubs',
    }).parentElement!;
    expect(textOf(away)).toContain('From Hawthorn.');
    expect(textOf(container)).not.toContain('club:');
  });

  it('pins every trade and draft on the scarf, with no events until sourced ones exist', () => {
    renderPage(TRADE.cameron);
    const figure = screen.getByRole('figure', {
      name: 'Timeline of the Geelong and GWS trade, 2020',
    });
    const steps = within(figure)
      .getAllByRole('listitem')
      .map(textOf)
      .filter((text) => /^\d{4}\./u.test(text));
    expect(steps.map((step) => step.split('.').slice(0, 2).join('.'))).toEqual([
      '2020. This trade',
      '2020. Collingwood and GWS trade',
      '2020. Other deals',
      '2020. Draft',
      '2021. Geelong and Western Bulldogs trade',
      '2021. North Melbourne and Western Bulldogs trade',
      '2021. Draft',
      '2022. Draft',
    ]);
    expect(textOf(figure)).toContain(
      'Panels are the biggest values in the order they arrived, all the same width whatever their PAV.'
    );
    expect(textOf(figure)).toContain('6 trades in the chain');
    expect(textOf(figure)).toContain('Biggest values');
    // The text alternative lists every asset and pick the callouts shorten.
    const spoken = figure.querySelector('figcaption')!;
    expect(textOf(spoken)).toContain(
      '2020. This trade. Geelong get Jeremy Cameron, 2021 2nd round (GWS) and 2021 2nd round (ESS). GWS get 2021 4th round, pick 20 → pick 25, pick 15 (WCE) and pick 13.'
    );
    expect(textOf(figure)).toContain('This trade now (2026) Geelong +50.9 GWS −50.9');
    expect(textOf(spoken)).toContain(
      '2020. Draft. Cook (pick 25), Angwin (pick 18), Stone (pick 15), McCreery (pick 44)'
    );
    expect(textOf(spoken)).toContain('2026: Geelong +50.9, GWS −50.9.');
  });

  it('lists the scarf’s shortened notes in full behind a visible disclosure', () => {
    renderPage(TRADE.cameron);
    const figure = screen.getByRole('figure', {
      name: 'Timeline of the Geelong and GWS trade, 2020',
    });
    const notes = within(figure).getByText('Show the shortened notes in full').closest('details')!;
    expect(notes.open).toBe(false);
    const items = within(notes).getAllByRole('listitem', { hidden: true }).map(textOf);
    // Only the notes a callout cuts short: a trade's or draft's list past its first items.
    expect(items.map((item) => item.split(' ').slice(0, 2).join(' '))).toEqual([
      '2020, This',
      '2020, Collingwood',
      '2020, Draft',
      '2021, Geelong',
      '2021, Draft',
    ]);
    expect(items[0]).toBe(
      '2020, This trade Geelong get Jeremy Cameron, 2021 2nd round (GWS) and 2021 2nd round (ESS). GWS get 2021 4th round, pick 20 → pick 25, pick 15 (WCE) and pick 13.'
    );
  });
});

describe('private trade page: Geelong ⇄ Western Bulldogs, 2021', () => {
  it('shows pick 34 as a swap for a share of Sam Darcy', () => {
    renderPage(TRADE.geeWbd);
    const card = screen.getByRole('article', {
      name: 'Pick 34 · 2021 (GEE) became a share of Sam Darcy',
    });
    expect(within(card).getByText('BID MATCH')).toBeInTheDocument();
    expect(textOf(card)).toContain(
      'Western Bulldogs matched a bid for Sam Darcy at pick 2 in 2021. The price was 2,013.6 points, paid with 5 picks.'
    );
    expect(textOf(card)).toContain('9.3 Pick 34 · 2021 (GEE)’s share: 26.9% of Sam Darcy’s value');
    const rows = within(card)
      .getAllByRole('row')
      .slice(1)
      .map((row) => [...row.querySelectorAll('th, td')].map(textOf));
    expect(rows).toEqual([
      ['Pick 34 (this pick)', '542', '26.9%'],
      ['Pick 42', '395', '19.6%'],
      ['Pick 43', '378', '18.8%'],
      ['Pick 44', '362', '18.0%'],
      ['Pick 45 · part used', '336.6', '16.7%'],
    ]);
    expect(textOf(card)).toContain(
      'Pick 45 had 10.4 points left over, which became a new pick 61. It adds nothing to the values here, because the records do not show who it was used on.'
    );
    expect(textOf(card)).not.toContain('not in the totals');
  });

  it('counts each matched-bid pick’s share in the nets, unstarred', () => {
    renderPage(TRADE.geeWbd);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Western Bulldogs are ahead so far'
    );
    const chips = screen.getByRole('list', { name: 'Each club’s net on this trade' });
    expect(textOf(chips)).toContain('−52.5 Geelong');
    expect(textOf(chips)).toContain('+52.5 Western Bulldogs');
    // Each matched-bid pick's value is its value line: its share of the nominee.
    const details = section('Trade details');
    expect(textOf(details)).toMatch(
      /Pick 34 · 2021 \(GEE\) used to match a bid · share of Sam Darcy · PAV at the trade \d+\.\d, PAV now 9\.3 /u
    );
    // The chain still shows the unpriced 2022 bid as pending.
    expect(textOf(details)).toContain('Western Bulldogs net now +32.0* −20.6 from 1 later trade');
    const pick42 = within(section('Who they ended up with')).getByRole('heading', {
      name: /Pick 42$/u,
    }).parentElement!;
    expect(textOf(pick42)).toContain('6.8 PAV, share of Sam Darcy');
    // Pick 42 came to the Bulldogs in their next trade: its share card is on the page too. Each
    // card reads its own table, as its "this pick" row can say what nothing else does.
    const pick42Card = screen.getByRole('article', { name: 'Pick 42 became a share of Sam Darcy' });
    expect(within(pick42Card).getByRole('table')).toBeInTheDocument();
    const pick34Card = screen.getByRole('article', {
      name: 'Pick 34 · 2021 (GEE) became a share of Sam Darcy',
    });
    expect(within(pick34Card).getByRole('table')).toBeInTheDocument();
  });

  it('adds a BID MATCH node to the lineage that links to the share card', () => {
    renderPage(TRADE.geeWbd);
    const lineage = section('Lineage');
    expect(within(lineage).getByText('BID MATCH')).toBeInTheDocument();
    const link = within(lineage).getByRole('link', { name: 'Share of Sam Darcy: 9.3' });
    expect(link).toHaveAttribute('href', '#bid-pick-2021-34-gee');
    expect(document.getElementById('bid-pick-2021-34-gee')).not.toBeNull();
  });
});

describe('private trade page: the headline', () => {
  it('reads this trade alone, never the chain (owner, 2026-10-21)', () => {
    const cameron = model(TRADE.cameron);
    // A chain that leans the other way leaves the headline on this trade's own nets.
    const flipped: AflTradePageModel = {
      ...cameron,
      story: {
        ...cameron.story,
        nets: {
          ...cameron.story.nets,
          withNextMoves: cameron.story.nets.withNextMoves.map((net) => ({
            ...net,
            net: -net.net,
          })),
        },
      },
    };
    expect(headline(flipped)).toBe('Geelong are ahead so far');
    expect(headline(model(TRADE.geeWbd))).toBe('Western Bulldogs are ahead so far');
  });

  it('calls a trade level when its nets read 0.0, in neutral ink', () => {
    const cameron = model(TRADE.cameron);
    const level: AflTradePageModel = {
      ...cameron,
      story: {
        ...cameron.story,
        nets: {
          ...cameron.story.nets,
          tradeAlone: cameron.story.nets.tradeAlone.map((net, at) => ({
            ...net,
            net: at === 0 ? 0.03 : -0.03,
          })),
        },
      },
    };
    expect(headline(level)).toBe('Level so far');
    render(<AflTradeStoryPage model={level} />);
    const chips = screen.getByRole('list', { name: 'Each club’s net on this trade' });
    for (const value of within(chips).getAllByText('0.0')) {
      expect(value.className).toMatch(/\btext-foreground\b/u);
    }
  });

  it('calls a trade no season has been played since a projection', () => {
    const cameron = model(TRADE.cameron);
    const projected: AflTradePageModel = {
      ...cameron,
      story: {
        ...cameron.story,
        nets: {
          ...cameron.story.nets,
          tradeAlone: cameron.story.nets.tradeAlone.map((net) => ({
            ...net,
            line: net.line.filter(({ checkpoint }) => checkpoint.kind !== 'season_end'),
          })),
        },
      },
    };
    expect(headline(projected)).toBe('Geelong are ahead on projection');
    const { container } = render(<AflTradeStoryPage model={projected} />);
    expect(textOf(container)).toContain('No season has been played since this trade');
    expect(headline(cameron)).toBe('Geelong are ahead so far');
  });

  it('sets every net in ink, never in good and bad colours', () => {
    render(<AflTradeStoryPage model={model(TRADE.cameron)} />);
    const chips = screen.getByRole('list', { name: 'Each club’s net on this trade' });
    for (const value of within(chips).getAllByText(/^[+−]/u)) {
      expect(value.className).toMatch(/\btext-foreground\b/u);
      expect(value.className).not.toMatch(/success|destructive|result-|ts-(pos|neg)/u);
    }
  });

  it('names the checkpoint the values were read at', () => {
    const cameron = model(TRADE.cameron);
    const atDraft: AflTradePageModel = {
      ...cameron,
      story: { ...cameron.story, checkpoint: { kind: 'draft', season: 2026 } },
    };
    render(<AflTradeStoryPage model={atDraft} />);
    expect(screen.getByText(/value lines at the 2026 draft:/u)).toBeInTheDocument();
  });

  it('explains PAV once on the public page, under the trade tree', () => {
    const cameron = model(TRADE.cameron);
    const forPublic: AflTradePageModel = {
      ...cameron,
      source: { ...cameron.source, audience: 'public' },
    };
    const { container } = render(<AflTradeStoryPage model={forPublic} />);
    const text = textOf(container);
    expect(text.match(/what each player has given the club/gu)).toHaveLength(1);
    expect(text).toContain(PICK_VALUE_TEXT);
    expect(text).toContain('A pick used to match a bid is worth its share of the player.');
  });

  it('lets a keyboard reach the year band in the public head, which scrolls sideways on a phone', () => {
    const cameron = model(TRADE.cameron);
    render(
      <AflTradeStoryPage
        model={{ ...cameron, source: { ...cameron.source, audience: 'public' } }}
      />
    );
    const band = screen.getByRole('region', { name: /Who was ahead.*scrolls sideways/u });
    expect(band).toHaveAttribute('tabindex', '0');
    expect(within(band).getByRole('list', { name: 'Who was ahead, point by point' })).toBeVisible();
  });

  it('reads each stop of the year band as when, then who led and by how much PAV', () => {
    const cameron = model(TRADE.cameron);
    render(
      <AflTradeStoryPage
        model={{ ...cameron, source: { ...cameron.source, audience: 'public' } }}
      />
    );
    const stops = within(screen.getByRole('list', { name: 'Who was ahead, point by point' }))
      .getAllByRole('listitem')
      .map(textOf);
    const nets = cameron.story.nets.tradeAlone;
    expect(stops).toHaveLength(nets[0]!.line.length);
    // A pick had no slot yet at the trade, so that stop names no club (owner, 2026-12-26).
    expect(stops[0]).toBe('At the trade, 2020: too early to call');
    expect(stops.at(-1)).toMatch(/^End of 2026: .+ ahead by \d+\.\d PAV$/u);
    expect(stops.some((stop) => /^2020 draft: /u.test(stop))).toBe(true);
  });
});

describe('private trade page: values not in yet', () => {
  it('names a pending traded player on his card, never "Pick"', () => {
    const cameron = model(TRADE.cameron);
    const pending = { kind: 'pending', pending: 'traded_player_fit_not_stored' } as const;
    const withPending: AflTradePageModel = {
      ...cameron,
      story: {
        ...cameron.story,
        players: cameron.story.players.map((player) =>
          player.assetId === cameron.story.players[0]!.assetId
            ? { ...player, outcome: pending, value: pending, stillAtClub: false }
            : player
        ),
      },
    };
    render(<AflTradeStoryPage model={withPending} />);
    const players = section('Who they ended up with');
    const card = within(players).getByRole('heading', { name: /Jeremy Cameron/u }).parentElement!;
    expect(textOf(card)).toContain('From GWS. Estimate not in yet.');
  });

  it('says where a player traded on went, not that he is still at the club', () => {
    const cameron = model(TRADE.cameron);
    const player = cameron.story.players[0]!;
    const tradedOn = { clubId: 'club:fre', clubName: 'Fremantle', year: 2026 };
    const moved: AflTradePageModel = {
      ...cameron,
      story: { ...cameron.story, players: [{ ...player, stillAtClub: false, tradedOn }] },
    };
    render(<AflTradeStoryPage model={moved} />);
    const card = section('Who they ended up with');
    expect(textOf(card)).toContain(
      'Traded to Fremantle in 2026 · value still includes what he was expected to add'
    );
    expect(textOf(card)).toContain('PAV, produced plus expected');
    expect(textOf(card)).not.toMatch(/still at Geelong|value is final/iu);
  });

  it('says a player traded on is final once his value counts only what he produced', () => {
    const cameron = model(TRADE.cameron);
    const player = cameron.story.players[0]!;
    if (player.outcome.kind !== 'player') throw new Error('Cameron is a player.');
    const moved: AflTradePageModel = {
      ...cameron,
      story: {
        ...cameron.story,
        players: [
          {
            ...player,
            outcome: { ...player.outcome, stint: 'closed' },
            stillAtClub: false,
            tradedOn: { clubId: 'club:fre', clubName: 'Fremantle', year: 2026 },
          },
        ],
      },
    };
    render(<AflTradeStoryPage model={moved} />);
    const card = textOf(section('Who they ended up with'));
    expect(card).toContain('Traded to Fremantle in 2026 · value is final');
    expect(card).toContain('PAV produced');
    expect(card).not.toContain('expected');
  });

  it('says whose value still moves when a pick carries a second player and the first moved on', () => {
    const { story } = model(TRADE.cameron);
    const player = story.players[0]!;
    const bid = {
      match: {
        pricing: { status: 'shared', leftover: { spentNativePickId: 'native-1' } },
        spentPicks: [{ nativePickId: 'native-1', pickId: player.assetId }],
      },
      leftoverPlayers: [{ name: 'Ty Gallop', whole: false }],
    } as unknown as AflTradePageBidMatch;
    const outcome = {
      kind: 'bid_share',
      playerId: 'player:n',
      playerName: 'Sam Marshall',
      clubId: player.clubId,
      clubName: 'Geelong',
      stint: 'open',
    } as unknown as typeof player.outcome;
    const tradedOn = { clubId: 'club:mel', clubName: 'Melbourne', year: 2026 };
    const { container } = render(
      <TradePlayerCards
        story={{ ...story, players: [{ ...player, outcome, stillAtClub: false, tradedOn }] }}
        shares={bidSharesByPickId([bid])}
      />
    );
    expect(textOf(container)).toContain(
      'Sam Marshall traded to Melbourne in 2026 · value will move with Ty Gallop'
    );
  });

  it('gives an at-trade value not in yet its reason, and footnotes an at-trade star', () => {
    renderPage(TRADE.cameron);
    const details = section('Trade details');
    expect(textOf(details)).toContain('at the trade +28.1*');
    expect(textOf(details)).toMatch(/at the trade pick slot not known yet/u);
    expect(screen.getByText(/^\* Totals leave out values not in yet/u)).toBeInTheDocument();
  });

  it('says a trade tree lane’s value is not in yet, as the rest of the page does', () => {
    const cameron = model(TRADE.cameron);
    const pending = { kind: 'pending', pending: 'traded_player_fit_not_stored' } as const;
    const { lineage } = cameron.story;
    const { container } = render(
      <TradeTree
        story={{
          ...cameron.story,
          lineage: {
            ...lineage,
            assets: lineage.assets.map((asset, index) =>
              index === 0 ? { ...asset, value: pending } : asset
            ),
          },
        }}
      />
    );
    const list = screen.getByRole('list', { name: 'Every pick and player, and what it became' });
    const chartNumbers = [...container.querySelectorAll('.tt-svg-num')].map(
      (node) => node.textContent
    );
    expect(textOf(list)).toContain('Not in yet');
    expect(textOf(list)).not.toMatch(/pending|not in yet PAV/iu);
    // Each part after a full stop starts a sentence for screen readers.
    expect(textOf(list)).not.toMatch(/\. [a-z]/u);
    expect(chartNumbers).toContain('not in yet');
    expect(chartNumbers).not.toContain('pending');
  });
});

describe('private trade page: the lineage map', () => {
  it('opens a trade inside the map, with its hash and its own page link', () => {
    renderPage(TRADE.cameron);
    const lineage = section('Lineage');
    const open = within(lineage).getAllByRole('button', {
      name: /Geelong and Western Bulldogs, 2021 trade$/u,
    })[0]!;
    fireEvent.click(open);

    const panel = within(lineage).getByRole('region', {
      name: /Geelong and Western Bulldogs, 2021/u,
    });
    expect(open).toHaveAttribute('aria-expanded', 'true');
    expect(open).toHaveAttribute('aria-controls', panel.id);
    expect(within(panel).getByRole('heading')).toHaveFocus();
    expect(window.location.hash).toBe('#trade=trade%3A2021-gee-wbd');
    expect(textOf(panel)).toContain(
      'Pick 32 · 2021 (GWS) · became Paul Curtis (at North Melbourne) PAV now 51.6'
    );
    expect(
      within(panel).getByRole('link', { name: 'Trade page for Geelong and Western Bulldogs, 2021' })
    ).toHaveAttribute('href', '/dev/afl-trade-stories/trade%3A2021-gee-wbd');

    fireEvent.keyDown(panel, { key: 'Escape' });
    expect(within(lineage).queryByRole('region')).toBeNull();
    expect(open).toHaveFocus();
    expect(open).toHaveAttribute('aria-expanded', 'false');
    expect(window.location.hash).toBe('');
  });

  it('opens the trade a hash names when the page loads', () => {
    window.history.replaceState(null, '', '/#trade=trade%3A2020-col-pta');
    renderPage(TRADE.cameron);
    const panel = screen.getByRole('region', { name: /Collingwood and Port Adelaide, 2020/u });
    expect(within(panel).getByRole('heading')).toHaveFocus();
  });

  it('follows a hash change, and ignores a hash for a trade not in the lineage', () => {
    renderPage(TRADE.cameron);
    act(() => {
      window.history.replaceState(null, '', '/#trade=trade%3A2099-unknown');
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    expect(screen.queryByRole('region', { name: /2099/u })).toBeNull();
    act(() => {
      window.history.replaceState(null, '', '/#trade=trade%3A2020-gws-gee');
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    const panel = screen.getByRole('region', { name: /Geelong and GWS, 2020 \(this trade\)/u });
    expect(within(panel).queryByRole('link', { name: /Trade page/u })).toBeNull();
  });
});

describe('private trade page: this trade over time (#789 step 7)', () => {
  it('leads with who is ahead now and names the unit', () => {
    renderPage(TRADE.cameron);
    const chart = section('This trade over time');
    expect(textOf(chart)).toContain(
      'This trade over time Geelong are ahead at the end of 2026, with a net of +50.9 PAV. Each club’s net PAV on this trade'
    );
  });

  it('reads each club’s net at the latest checkpoint first, as the chart’s legend', () => {
    renderPage(TRADE.cameron);
    const chart = section('This trade over time');
    const readout = within(chart).getByRole('list', { name: 'Each club’s net at this point' });
    expect(textOf(readout)).toBe('+50.9 Geelong −50.9 GWS');
    // The readout names the checkpoint; the values table names it again.
    expect(within(chart).getAllByText('End of 2026')).toHaveLength(2);
    const slider = within(chart).getByRole('slider', { name: 'Point in time' });
    expect(slider).toHaveAttribute('aria-valuetext', 'End of 2026: Geelong +50.9, GWS −50.9');
  });

  it('steps back to the trade with the keyboard, at-trade net starred', () => {
    renderPage(TRADE.cameron);
    const chart = section('This trade over time');
    const slider = within(chart).getByRole('slider', { name: 'Point in time' });
    fireEvent.keyDown(slider, { key: 'Home' });
    expect(slider).toHaveAttribute('aria-valuenow', '0');
    expect(slider).toHaveAttribute(
      'aria-valuetext',
      'At the trade, 2020: Geelong +28.1*, GWS −28.1*'
    );
    expect(
      within(chart).getByText(/A hollow point leaves out values not in yet\./u)
    ).toBeInTheDocument();
    fireEvent.keyDown(slider, { key: 'ArrowLeft' });
    expect(slider).toHaveAttribute('aria-valuenow', '0');
    fireEvent.keyDown(slider, { key: 'End' });
    fireEvent.keyDown(slider, { key: 'ArrowRight' });
    expect(slider).toHaveAttribute('aria-valuetext', 'End of 2026: Geelong +50.9, GWS −50.9');
  });

  it('lists every checkpoint in the values table, the same nets the story holds', () => {
    const { story } = model(TRADE.cameron);
    renderPage(TRADE.cameron);
    const table = within(section('This trade over time')).getByRole('table');
    const rows = within(table).getAllByRole('row').slice(1);
    const geelong = story.nets.tradeAlone[0]!;
    expect(rows).toHaveLength(geelong.line.length);
    expect(textOf(rows[0]!)).toBe('At the trade, 2020 +28.1* −28.1*');
    expect(textOf(rows.at(-1)!)).toBe('End of 2026 +50.9 −50.9');
  });
});

describe('bid match card: a 2026 Draftguru order bid (owner, 2026-11-24)', () => {
  const spent = (asPick: number, label: string, countedPoints: number | null) => ({
    nativePickId: `order-${asPick}`,
    label,
    originalNumber: null,
    originalClubId: null,
    pointsUsed: 0,
    pickId: `pick-${asPick}`,
    link: 'order_row' as const,
    countedPoints,
    share: countedPoints === null ? null : countedPoints / 2700,
    use: countedPoints === null ? null : ('full' as const),
    value: null,
    asPick,
  });
  /** Port Adelaide matched Dougie Cochrane's bid at 1 with picks 6 and 22, 355 points short. */
  const portBid = (fields: Partial<AflTradeAssetLedgerBidMatch> = {}): AflTradePageBidMatch => ({
    match: {
      bidMatchId: 'external-draft-order-bid-match:test',
      source: 'draftguru_order',
      draftYear: 2026,
      draftType: 'national',
      selectionNumber: 1,
      clubId: 'port',
      bidClubId: 'essendon',
      basis: 'next_generation_academy',
      ladderPosition: 15,
      nominee: {
        selectionId: 'sel-c',
        playerId: 'cochrane',
        firstStint: {
          clubId: 'port',
          startSeason: 2027,
          endSeason: null,
          status: 'open',
          arrivalReviewed: false,
          beganBeforeCoverage: false,
          seasons: [],
          seasonsMissingPav: [],
          total: 0,
          value: 0,
        },
      },
      pricing: {
        status: 'shared',
        ruleId: 'afl-bid-price-2026-ladder',
        pricePoints: 2700,
        leftover: null,
        deficit: { points: 355, against: 'next_draft_first_pick' },
      },
      spentPicks: [spent(6, 'Pick 6', 1659), spent(22, 'Pick 22 (from Richmond)', 686)],
      ...fields,
    },
    nomineeName: 'Dougie Cochrane',
    clubName: 'Port Adelaide',
    leftoverLabels: [],
  });
  const renderCard = (
    bid: AflTradePageBidMatch,
    value: Parameters<typeof BidMatchShareCard>[0]['value'] = { kind: 'known', pav: 21.3 },
    season = 2026,
    kind: 'season_end' | 'draft' = 'season_end'
  ) =>
    render(
      <BidMatchShareCard
        assetId="pick-22"
        label="Pick 22 (from Richmond)"
        share={{ bid, spentIndex: 1 }}
        value={value}
        checkpoint={{ kind, season }}
      />
    ).container;

  it('says the deficit comes off next year’s first-round pick, and the value is projected', () => {
    const card = renderCard(portBid());
    expect(textOf(card)).toContain(
      'Port Adelaide matched a bid for Dougie Cochrane at pick 1 in 2026. The price was 2,700 points (3,000 for pick 1, less 10% because Port Adelaide finished 15th). They paid with 2 picks.'
    );
    expect(textOf(card)).toContain(
      'Port Adelaide were 355 points short. Those points come off their first-round pick in the 2027 draft.'
    );
    // The shortfall is a row of its own, so the shares add up with the bar's pale segment.
    const rows = within(card)
      .getAllByRole('row')
      .slice(1)
      .map((row) => [...row.querySelectorAll('th, td')].map(textOf));
    expect(rows).toEqual([
      ['Pick 6', '1,659', '61.4%'],
      ['Pick 22 (from Richmond) (this pick)', '686', '25.4%'],
      ['Points short (off the 2027 first-round pick)', '355', '13.1%'],
    ]);
    expect(textOf(card)).toContain(
      '21.3 Pick 22 (from Richmond)’s share: 25.4% of Dougie Cochrane’s projected value'
    );
    expect(textOf(card)).toContain(
      'Dougie Cochrane has not played a season yet, so his value is projected from pick 1.'
    );
    expect(textOf(card)).not.toContain('price is not known');
  });

  it('keys the bar’s three parts: this pick, the other picks and the points short', () => {
    const card = renderCard(portBid());
    const key = card.querySelector('[data-bar-key]')!;
    expect(key.textContent).toBe('This pickOther picksPoints short');
    // Each part has its own fill, so the other picks and the shortfall never look alike.
    const fills = [...key.querySelectorAll('i')].map((swatch) => swatch.className);
    expect(fills[0]).toContain('bg-primary');
    expect(fills[1]).toContain('bg-foreground');
    expect(fills[2]).toContain('bg-muted');
    const segments = [...card.querySelectorAll('[data-bid-bar] > span')];
    expect(segments.map((segment) => segment.className)).toEqual([
      expect.stringContaining('bg-foreground'),
      expect.stringContaining('bg-primary'),
    ]);
    // With no shortfall there is no pale part, so the key leaves it out.
    const paid = renderCard(
      portBid({
        pricing: {
          status: 'shared',
          ruleId: 'afl-bid-price-2026-ladder',
          pricePoints: 2345,
          leftover: null,
          deficit: null,
        },
      })
    );
    expect(paid.querySelector('[data-bar-key]')!.textContent).toBe('This pickOther picks');
  });

  it('names the leftover pick and its player, and says the card’s pick is the one traded as another number', () => {
    // GWS matched Ethan Matthews at 6 (1,493.1) with pick 8 and pick 13, traded as Melbourne's
    // pick 12; pick 13 had 1,029.9 points left over, which became GWS pick 13, used on Jake Eime.
    const gws = portBid({
      selectionNumber: 6,
      clubId: 'gws',
      ladderPosition: 12,
      pricing: {
        status: 'shared',
        ruleId: 'afl-bid-price-2026-ladder',
        pricePoints: 1493.1,
        leftover: {
          spentNativePickId: 'order-13',
          remainderPoints: 1029.9,
          boardLeftoverPickIds: ['order-eime'],
        },
        deficit: null,
      },
      spentPicks: [
        {
          ...spent(8, 'Pick 8 (from Gold Coast via Melbourne, Port Adelaide and Sydney)', 1443),
          share: 1443 / 1493.1,
        },
        {
          ...spent(13, 'Pick 13 (from Melbourne via Port Adelaide)', 50.1),
          pointsUsed: 1080,
          share: 50.1 / 1493.1,
          use: 'partial',
        },
      ],
    });
    const card = render(
      <BidMatchShareCard
        assetId="pick-13"
        label="2026 pick 12 (Melbourne)"
        share={{
          bid: {
            ...gws,
            nomineeName: 'Ethan Matthews',
            clubName: 'GWS',
            leftoverLabels: ['a new pick 13, used on Jake Eime'],
            leftoverPlayers: [{ name: 'Jake Eime', whole: true }],
          },
          spentIndex: 1,
        }}
        value={{ kind: 'known', pav: 4.1 }}
        checkpoint={{ kind: 'draft', season: 2026 }}
      />
    ).container;
    expect(textOf(card)).toContain(
      'The price was 1,493.1 points (1,659 for pick 6, less 10% because GWS finished 12th). They paid with 2 picks.'
    );
    const rows = within(card)
      .getAllByRole('row')
      .slice(1)
      .map((row) => [...row.querySelectorAll('th, td')].map(textOf));
    expect(rows).toEqual([
      ['Pick 8 (from Gold Coast via Melbourne, Port Adelaide and Sydney)', '1,443', '96.6%'],
      ['Pick 13 on the night (traded as pick 12) · this pick · part used', '50.1', '3.4%'],
    ]);
    expect(textOf(card)).toContain(
      'Pick 13 (from Melbourne via Port Adelaide) had 1,029.9 points left over, which became a new pick 13, used on Jake Eime.'
    );
    expect(textOf(card)).not.toContain('adds nothing');
    expect(textOf(card)).toContain(
      '4.1 2026 pick 12 (Melbourne)’s share: 3.4% of Ethan Matthews’s projected value, plus all of Jake Eime’s'
    );
    expect(textOf(card)).toContain(
      'Ethan Matthews and Jake Eime have not played a season yet, so their values are projected from their draft picks.'
    );
  });

  it('says a club that finished in the middle paid the full value, with no discount', () => {
    const carlton = portBid({
      selectionNumber: 3,
      ladderPosition: 8,
      pricing: {
        status: 'shared',
        ruleId: 'afl-bid-price-2026-ladder',
        pricePoints: 2178,
        leftover: null,
        deficit: { points: 369, against: 'next_draft_first_pick' },
      },
    });
    expect(textOf(renderCard({ ...carlton, clubName: 'Carlton' }))).toContain(
      'The price was 2,178 points, the full value of pick 3 with no discount because Carlton finished 8th. They paid with 2 picks.'
    );
  });

  it('drops the projection once the nominee has played, and the deficit line with no deficit', () => {
    const card = renderCard(
      portBid({
        pricing: {
          status: 'shared',
          ruleId: 'afl-bid-price-2026-ladder',
          pricePoints: 2345,
          leftover: null,
          deficit: null,
        },
      }),
      { kind: 'known', pav: 21.3 },
      2027
    );
    expect(textOf(card)).toContain('of Dougie Cochrane’s value');
    expect(textOf(card)).not.toContain('projected');
    expect(textOf(card)).not.toContain('points short');
    // A story read at the next draft comes after that season's end: still played, not projected.
    const atDraft = renderCard(portBid(), { kind: 'known', pav: 21.3 }, 2027, 'draft');
    expect(textOf(atDraft)).not.toContain('projected');
    // At the bid's own draft the nominee has not played.
    const atBid = renderCard(portBid(), { kind: 'known', pav: 21.3 }, 2026, 'draft');
    expect(textOf(atBid)).toContain('projected value');
  });

  it('says why a share is not in: an unpriced bid, or a nominee value not in yet', () => {
    const unpriced = portBid({
      pricing: { status: 'refused', reason: 'ladder_position_missing', detail: 'no ladder' },
      spentPicks: [spent(6, 'Pick 6', null), spent(22, 'Pick 22 (from Richmond)', null)],
    });
    expect(textOf(renderCard(unpriced, { kind: 'pending', pending: 'matched_bid' }))).toContain(
      'This bid has no price yet, so the pick’s share is not in yet.'
    );
    expect(textOf(renderCard(portBid(), { kind: 'pending', pending: 'unavailable' }))).toContain(
      'Pick 22 (from Richmond)’s share is 25.4% of Dougie Cochrane. His value is not in yet.'
    );
  });
});
