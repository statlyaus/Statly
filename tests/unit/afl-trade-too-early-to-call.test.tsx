import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { AflTradeStoryPage, headline } from '@/components/aflTradeStory/AflTradeStoryPage';
import { ClubChainsPage } from '@/components/aflTradeStory/ClubChainsPage';
import { tradeShareCardModel } from '@/components/aflTradeStory/shareCardModel';
import type { AflTradePageModel } from '@/components/aflTradeStory/tradePageModel';
import { TradesSearchableList } from '@/components/aflTradeStory/TradesSearchableList';
import { tradeLadder, tradeYearSummaries } from '@/components/aflTradeStory/tradesListQuery';
import { rowSides } from '@/components/aflTradeStory/tradesPreviewModel';
import { tradeTree } from '@/components/aflTradeStory/tradeTreeModel';
import { valueLineTakeaway } from '@/components/aflTradeStory/valueLineChart';
import type { AflTradeStorySampleSummary } from '@/server/aflTradeIntelligence/development/tradeStorySamples';
import { aflTradeStorySamples } from '@/server/aflTradeIntelligence/development/tradeStorySamples';

vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams() }));

/**
 * Owner, 2026-12-26: while any part of a trade has no value yet, the headline says "Too early to
 * call" and no club is named as ahead. The values that exist still show.
 */

const textOf = (element: Element) => element.textContent!.replace(/\s+/gu, ' ').trim();

/** The 2021 Geelong and Bulldogs trade with one asset not valued at its latest checkpoint. */
function unpriced(): AflTradePageModel {
  const model = aflTradeStorySamples.load('trade:2021-gee-wbd')!;
  const { nets } = model.story;
  return {
    ...model,
    source: { ...model.source, audience: 'public' },
    story: {
      ...model.story,
      nets: {
        ...nets,
        tradeAlone: nets.tradeAlone.map((net) => ({
          ...net,
          pendingCount: 1,
          line: net.line.map((point, at) =>
            at === net.line.length - 1 ? { ...point, pendingCount: 1 } : point
          ),
        })),
      },
    },
  };
}

const summary = (provisional: boolean, projected: boolean): AflTradeStorySampleSummary => ({
  tradeId: 't1',
  year: 2026,
  clubNames: ['Sydney', 'Collingwood'],
  clubIds: ['club:syd', 'club:col'],
  results: [
    ['club:syd', 'Sydney', -29.8, 'Jamie Elliott'],
    ['club:col', 'Collingwood', 29.8, 'Chad Warner'],
  ].map(([clubId, clubName, net, received]) => ({
    clubId: clubId as string,
    clubName: clubName as string,
    net: net as number,
    provisional,
    projected,
    received: [received as string],
    receivedValues: [null],
    line: [{ season: null, net: net as number }],
  })),
});

describe('a trade with a part not valued yet', () => {
  it('is too early to call on the trade page, with its values still shown', () => {
    const model = unpriced();
    expect(headline(model)).toBe('Too early to call');
    const { container } = render(<AflTradeStoryPage model={model} />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/^Too early to call$/u);
    const last = within(screen.getByRole('list', { name: 'Who was ahead, point by point' }))
      .getAllByRole('listitem')
      .at(-1)!;
    expect(textOf(last)).toMatch(/^End of 2026: too early to call/u);
    expect(textOf(last)).not.toMatch(/Bulldogs|Geelong/u);
    expect(valueLineTakeaway(model.story.nets.tradeAlone)).toBe(
      'It is too early to call, because part of this trade has no value yet.'
    );
    // The margin rail draws who is ahead, so it waits until every part is valued.
    expect(tradeTree(model.story).margin).toBeNull();
    expect(textOf(container)).toContain('+52.5*');
    expect(textOf(container)).toContain('−52.5*');
  });

  it('is too early to call on the share card', () => {
    const card = tradeShareCardModel(unpriced());
    expect(card.verdict).toBe('Too early to call');
    expect(card.lead).toBeNull();
    expect(card.alt).toContain('Too early to call, because part of the trade has no value yet');
    expect(card.alt).not.toMatch(/ahead|level/u);
  });

  it('is too early to call in the list, leading with neither club for being ahead', () => {
    const story = summary(true, true);
    expect(rowSides(story, null)).toMatchObject({
      lead: { clubName: 'Sydney' },
      tooEarly: true,
    });
    expect(rowSides(story, 'collingwood')?.lead.clubName).toBe('Collingwood');
    render(
      <TradesSearchableList
        shown={[story]}
        query={{ year: 2026, club: null, sort: 'newest', trade: null }}
        selectedId={null}
        listKey="k"
        clubName={null}
        yearsShown={2026}
      />
    );
    const row = textOf(screen.getAllByRole('link')[0]!);
    expect(row).toContain('Too early to call');
    expect(row).toContain('Sydney −29.8*, Collingwood +29.8*');
  });

  it('is never a season’s biggest win, nor a win or loss on the ladder', () => {
    expect(tradeYearSummaries([summary(true, true)])[0]!.projectedBiggest).toBeNull();
    const [first] = tradeLadder([summary(true, false)]);
    expect(first).toMatchObject({ name: 'Collingwood', net: 29.8, ahead: 0, behind: 0 });
  });

  it('is too early to call on a club’s page', () => {
    const club = (tooEarly: boolean) => ({
      tradeId: `t-${tooEarly}`,
      year: 2026,
      withClubs: ['Sydney'],
      net: 29.8,
      provisional: tooEarly,
      tooEarly,
      projected: true,
    });
    render(
      <ClubChainsPage
        model={{
          source: { kind: 'sealed_batch', audience: 'public', label: 'Values' },
          chains: {
            clubId: 'club:col',
            clubName: 'Collingwood',
            chains: [],
            standalone: [club(true), club(false)],
            throughSeason: 2026,
          },
        }}
      />
    );
    const [early, priced] = screen
      .getAllByRole('link', { name: /with Sydney/u })
      .map((link) => textOf(link));
    expect(early).toContain('Too early to call');
    expect(early).toContain('+29.8* projected');
    expect(priced).not.toContain('Too early to call');
  });

  it('leaves a projected trade with every part valued as it was', () => {
    const story = summary(false, true);
    expect(rowSides(story, null)).toMatchObject({
      lead: { clubName: 'Collingwood' },
      tooEarly: false,
    });
    expect(tradeYearSummaries([story])[0]!.projectedBiggest?.clubName).toBe('Collingwood');
    const model = unpriced();
    const nets = model.story.nets.tradeAlone.map((net) => ({
      ...net,
      pendingCount: 0,
      line: net.line.slice(0, 1),
    }));
    expect(
      headline({
        ...model,
        story: { ...model.story, nets: { ...model.story.nets, tradeAlone: nets } },
      })
    ).toBe('Western Bulldogs are ahead on projection');
  });
});
