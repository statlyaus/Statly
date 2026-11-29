import { describe, expect, it } from 'vitest';

import { DAWSON_SEASONS, DAWSON_TRADE } from '@/components/aflTradeMethod/dawsonExample';
import { round } from '@/components/aflTradeMethod/explainerFormat';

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
  });
});

describe('How Statly values trades: Dawson’s numbers are the bundle’s', () => {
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
