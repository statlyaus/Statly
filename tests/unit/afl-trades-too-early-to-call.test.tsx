import { render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));

import { tradeShareCardModel } from '@/components/aflTradeStory/shareCardModel';
import { TradeCollage } from '@/components/aflTradeStory/TradeCollage';
import { formatSigned, headline, tradeLeader } from '@/components/aflTradeStory/tradePageModel';
import { TradePreview } from '@/components/aflTradeStory/TradePreview';
import {
  biggestWins,
  tradeLadder,
  tradeYearSummaries,
} from '@/components/aflTradeStory/tradesListQuery';
import { rowSides } from '@/components/aflTradeStory/tradesPreviewModel';
import { TradesSearchableList } from '@/components/aflTradeStory/TradesSearchableList';
import { tradeTree } from '@/components/aflTradeStory/tradeTreeModel';
import { marginPointText } from '@/components/aflTradeStory/tradeTreeText';
import { TradeTreeRail } from '@/components/aflTradeStory/TradeTreeRail';
import { valueLineTakeaway } from '@/components/aflTradeStory/valueLineChart';
import { aflTradeStorySamples } from '@/server/aflTradeIntelligence/development/tradeStorySamples';

/**
 * A pick with no value yet counts as 0 in its trade's net, so the net alone would name the other club
 * as ahead. The owner's rule (2026-12-26): while any part of a trade has no value yet, the page says
 * "Too early to call" and names no club as ahead. The values that do exist still show.
 */

// Collingwood gave Adelaide a pick spent on a bid that is not priced, so its value is not in yet.
const model = aflTradeStorySamples.load('trade:2020-col-ade')!;
const { story } = model;
const { stories } = aflTradeStorySamples.list();
const listed = stories.find(({ tradeId }) => tradeId === 'trade:2020-col-ade')!;
// The samples' list carries no results, so the trade's own nets stand in for them.
const summary = {
  ...listed,
  results: story.nets.tradeAlone.map(({ clubId, clubName, net }) => ({
    clubId,
    clubName,
    net,
    provisional: true,
    projected: false,
    received: ['Someone'],
    receivedValues: [null],
    line: [],
  })),
};
const query = { year: null, club: null, sort: 'newest', trade: null } as const;

describe('a trade with a value not in yet', () => {
  it('has a net that is not level, with a leg pending', () => {
    expect(story.nets.tradeAlone.every(({ pendingCount }) => pendingCount > 0)).toBe(true);
    expect(story.nets.tradeAlone.some(({ net }) => Math.abs(net) > 0.1)).toBe(true);
  });

  it('is too early to call in the headline, which the share text and metadata repeat', () => {
    expect(tradeLeader(story)).toBeNull();
    expect(headline(model)).toBe('Too early to call');
  });

  it('is too early to call on the share card, with no lead and no club ahead in its alt text', () => {
    const card = tradeShareCardModel(model);
    expect(card.verdict).toBe('Too early to call');
    expect(card.lead).toBeNull();
    expect(card.alt).toContain('It is too early to call');
    expect(card.alt).not.toMatch(/ahead|level/u);
  });

  it('names no club ahead in the collage, and keeps each net', () => {
    const { container } = render(<TradeCollage story={story} headline={headline(model)} />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Too early to call');
    expect(container.textContent).not.toMatch(/ahead/iu);
    const clubs = screen.getByRole('list', { name: /Each club’s result/u });
    expect(within(clubs).getAllByText(/\d\*$/u)).toHaveLength(2);
  });

  it('names no club ahead in the preview or the trade tree', () => {
    const { container } = render(<TradePreview model={model} stories={stories} query={query} />);
    expect(screen.getByRole('heading', { name: 'Too early to call' })).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/ ahead/u);
  });

  it('names no club ahead beside the tree or in its list for screen readers', () => {
    const margin = tradeTree(story).margin!;
    for (const point of margin.points) {
      expect(marginPointText(point, margin)).toContain('too early to call');
      expect(marginPointText(point, margin)).not.toContain('ahead');
    }
    const { container } = render(
      <TradeTreeRail
        margin={margin}
        colours={{ upper: 'red', lower: 'blue' }}
        height={600}
        mid={300}
        half={200}
        reveal={margin.points.map(() => 0)}
        width={1100}
      />
    );
    expect(container.textContent).toContain('Too early to call');
    expect(container.textContent).not.toContain('ahead');
  });

  it('is too early to call on the chart over time', () => {
    expect(valueLineTakeaway(story.nets.tradeAlone)).toBe(
      'It is too early to call who is ahead, because a value is not in yet.'
    );
  });

  it('does not lead its list row with the club its net favours', () => {
    const [first, second] = summary.results;
    const behindFirst = {
      ...summary,
      results: [
        { ...first!, net: -9 },
        { ...second!, net: 9 },
      ],
    };
    expect(rowSides(behindFirst, null)?.lead.clubId).toBe(first!.clubId);
  });

  it('says so in its list row, with the net so far beneath it', () => {
    window.history.replaceState(null, '', '/afl/trades');
    render(
      <TradesSearchableList
        shown={[summary]}
        query={query}
        selectedId={null}
        listKey="list"
        clubName={null}
        yearsShown={null}
        searchText=""
        follow={() => {}}
        onSearch={() => {}}
      />
    );
    const row = screen.getByRole('link');
    const lead = summary.results[0]!;
    expect(within(row).getByText('Too early to call').tagName).toBe('B');
    expect(row).toHaveTextContent(
      `Too early to call, ${lead.clubName} so far ${formatSigned(lead.net)}*, part not valued yet`
    );
    // The net is there, but no longer in the bold of a result.
    expect(
      within(row).getByText(new RegExp(`${lead.net.toFixed(1).replace('-', '')}`, 'u')).tagName
    ).toBe('SPAN');
  });

  it('keeps the projection in the row of a trade whose parts all have projected values', () => {
    const projected = summary.results.map((result) => ({
      ...result,
      provisional: false,
      projected: true,
    }));
    render(
      <TradesSearchableList
        shown={[{ ...summary, results: projected }]}
        query={query}
        selectedId={null}
        listKey="list"
        clubName={null}
        yearsShown={null}
        searchText=""
        follow={() => {}}
        onSearch={() => {}}
      />
    );
    expect(screen.getByRole('link')).toHaveTextContent(', projected');
    expect(screen.queryByText('Too early to call')).toBeNull();
  });

  it('counts for neither club on the ladder, and is no season’s biggest win', () => {
    expect(tradeLadder([summary]).map(({ ahead, behind }) => [ahead, behind])).toEqual([
      [0, 0],
      [0, 0],
    ]);
    expect(biggestWins([summary], 1)).toEqual([]);
    const projected = {
      ...summary,
      results: summary.results.map((result) => ({ ...result, projected: true })),
    };
    expect(tradeYearSummaries([projected])[0]!.projectedBiggest).toBeNull();
  });
});

describe('a trade with every value in', () => {
  it('still names the club ahead, but not at a past point with a value missing', () => {
    const valued = aflTradeStorySamples.load('trade:2020-gws-gee')!;
    expect(headline(valued)).toBe('Geelong are ahead so far');
    const margin = tradeTree(valued.story).margin!;
    expect(marginPointText(margin.points.at(-1)!, margin)).toContain('Geelong ahead by');
    expect(marginPointText(margin.points[0]!, margin)).toContain('too early to call');
  });
});
