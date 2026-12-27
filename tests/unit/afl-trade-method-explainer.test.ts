import { describe, expect, it } from 'vitest';

import { DAWSON_SEASONS, DAWSON_TRADE } from '@/components/aflTradeMethod/dawsonExample';
import { lastOf, round, sum } from '@/components/aflTradeMethod/explainerFormat';
import { LEAD_POINTS } from '@/components/aflTradeMethod/LeadFigure';
import { scoreSheet } from '@/components/aflTradeMethod/scoreSheet';
import { EXPECTED_SHOWN, STINT_SEASONS } from '@/components/aflTradeMethod/StintFigures';
import { tradeStoryHref } from '@/components/aflTradeStory/tradePageModel';

import { DAWSON_BUNDLE_LINES } from '../fixtures/aflTradeMethodDawsonLines';

const pools = ['off', 'mid', 'def'] as const;

describe('How Statly values trades: printed sums give their printed answers', () => {
  // The method page shows its working; every season's sums must reproduce, at the decimals shown
  // (operands 4, ratings 3 in the rating line and 4 in the share line, all ratings 3, club value 2).
  it.each(DAWSON_SEASONS.map((d) => [d.season, d] as const))('in %i', (_season, d) => {
    const a = d.adelaide;
    const league = round(d.leaguePointsPerInside50, 4);
    expect(round(round(a.pointsFor / a.inside50sFor, 4) / league, 3)).toBe(round(a.rating.off, 3));
    expect(round(a.inside50sFor / a.inside50sAgainst, 3)).toBe(round(a.rating.mid, 3));
    expect(round(2 - round(a.pointsAgainst / a.inside50sAgainst, 4) / league, 3)).toBe(
      round(a.rating.def, 3)
    );
    for (const k of pools) {
      expect(round((d.clubs * 100 * round(a.rating[k], 4)) / round(a.allRatings[k], 3), 1)).toBe(
        round(a.pav[k], 1)
      );
      expect(
        round((round(a.pav[k], 2) * d.dawson.score[k]) / round(d.dawson.clubScore[k], 1), 2)
      ).toBe(round(d.dawson.pav[k], 2));
    }
    // The share chart prints the club's parts to 1 decimal and its total to none, his parts to 3 and total to 1.
    const clubParts = sum(pools.map((k) => round(a.pav[k], 1)));
    expect(round(clubParts, 0)).toBe(round(sum(pools.map((k) => a.pav[k])), 0));
    const hisParts = sum(pools.map((k) => round(d.dawson.pav[k], 3)));
    expect(round(hisParts, 1)).toBe(round(d.dawson.total, 1));
  });
});

describe('How Statly values trades: what is still expected of Dawson', () => {
  const { expected2026: e, dawsonLine, pickLine, adelaideNet2026 } = DAWSON_TRADE;

  it.each(e.seasons.map((s, i) => [s.label, s, EXPECTED_SHOWN[i]!] as const))(
    'multiplies out as printed in %s',
    (_label, s, printed) => {
      expect(round(round(s.stillThere, 4) * round(s.games, 2) * round(s.pavPerGame, 4), 2)).toBe(
        printed
      );
    }
  );

  it('starts from the typical player and adds his own record', () => {
    const next = e.seasons[0];
    expect(round(round(e.typical.games, 2) + round(e.hisEdge.games, 2), 2)).toBe(
      round(next.games, 2)
    );
    expect(round(e.typical.pavPerGame + e.hisEdge.pavPerGame, 4)).toBe(next.pavPerGame);
  });

  it('adds up from the seasons played to his value, and across the two sides to the result', () => {
    expect(EXPECTED_SHOWN.at(-1)).toBeCloseTo(e.later.expected, 1);
    expect(round(sum(EXPECTED_SHOWN), 2)).toBe(round(e.total, 2));
    expect(round(sum(STINT_SEASONS.map(({ value }) => value)), 2)).toBe(lastOf(dawsonLine).value);
    const printed = (played: boolean) =>
      round(sum(STINT_SEASONS.filter((s) => s.played === played).map(({ shown }) => shown)), 1);
    expect(printed(true)).toBe(round(lastOf(dawsonLine).produced, 1));
    expect(printed(false)).toBe(round(e.total, 1));
    // The last column reads "9 × 1.6" and the note under it "14.4 in all".
    const later = STINT_SEASONS.at(-1)!.shown;
    expect(round(9 * round(later / 9, 1), 1)).toBe(later);
    expect(round(lastOf(dawsonLine).value - lastOf(pickLine).value, 2)).toBe(adelaideNet2026);
  });

  it('charts the lead from trade day to the published result', () => {
    expect(LEAD_POINTS.map(({ label }) => label)).toEqual([
      'Trade',
      '2022',
      'Draft',
      '2023',
      '2024',
      '2025',
      '2026',
    ]);
    // At the draft nothing about Dawson had changed since the end of the season.
    expect(LEAD_POINTS[2]!.dawson).toBe(LEAD_POINTS[1]!.dawson);
    expect(LEAD_POINTS[0]!.lead).toBe(-3.48);
    expect(LEAD_POINTS.at(-1)!.lead).toBe(adelaideNet2026);
  });
});

describe('How Statly values trades: his score sheets', () => {
  it.each(DAWSON_SEASONS.map((d) => [d.season, d] as const))(
    'add up to the score used for his share in %i',
    (_season, d) => {
      for (const k of pools)
        expect(sum(scoreSheet(k, d).map(({ count, weight }) => count * weight))).toBeCloseTo(
          d.dawson.score[k],
          6
        );
    }
  );
});

describe('How Statly values trades: Dawson’s numbers are the bundle’s', () => {
  it('links to the trade’s own public page', () => {
    const id =
      'external-transaction:fb29c01d05d9ccfe4ad5241548d170904c8910025e4649d2b3d6ff77fe65c278';
    expect(DAWSON_TRADE.href).toBe(tradeStoryHref(id, 'public'));
  });

  const printed = ({
    produced,
    expectedRemaining,
    value,
  }: (typeof DAWSON_BUNDLE_LINES.dawson)[0]) => ({
    produced: round(produced, 2),
    expected: round(expectedRemaining, 2),
    value: round(value, 2),
  });

  it('prints his line at the end of each season as the bundle has it', () => {
    const seasonEnds = DAWSON_BUNDLE_LINES.dawson.filter(({ kind }) => kind === 'season_end');
    expect(DAWSON_TRADE.dawsonLine).toEqual(
      seasonEnds.map((point) => ({ season: point.season, ...printed(point) }))
    );
    expect(round(DAWSON_TRADE.expected2026.total, 2)).toBe(
      round(seasonEnds.at(-1)!.expectedRemaining, 2)
    );
  });

  it('prints each season’s PAV as the step in what he had produced', () => {
    const seasonEnds = DAWSON_BUNDLE_LINES.dawson.filter(({ kind }) => kind === 'season_end');
    expect(DAWSON_SEASONS.map(({ season }) => season)).toEqual(
      seasonEnds.map(({ season }) => season)
    );
    DAWSON_SEASONS.forEach((season, index) => {
      const before = index === 0 ? 0 : seasonEnds[index - 1]!.produced;
      expect(round(season.dawson.total, 4)).toBe(round(seasonEnds[index]!.produced - before, 4));
    });
  });

  it('prints the pick’s line, its draft and each season end, as the bundle has it', () => {
    const label = ({ kind, season }: (typeof DAWSON_BUNDLE_LINES.pick)[0]) =>
      kind === 'draft' ? `${season} draft` : `End of ${season}`;
    expect(DAWSON_TRADE.pickLine).toEqual(
      DAWSON_BUNDLE_LINES.pick
        .filter(({ kind }) => kind !== 'trade')
        .map((point) => ({ label: label(point), ...printed(point) }))
    );
  });
});
