import { AFL_TRADE_REVIEWED_DELISTINGS } from './reviewedDelistings';
import type { AflTradeValueLineRawPoint } from './valueLineAssets';

/**
 * A stint ends at the trade that moves the player on (owner, 2026-12-26). The games read model shows
 * that he left only once a later season is played, so until then his old club was still credited with
 * what he was expected to add. A trade period follows its season directly, so the season-end point of
 * the year he was traded on already reads the trade. A reviewed delisting ends one the same way
 * (`reviewedDelistings.ts`).
 */

/** One player leg of a trade: the club that gave him away, and when. */
export interface AflTradePlayerMove {
  readonly playerId: string;
  readonly fromClubId: string;
  readonly tradeYear: number;
}

/** The first year after `gotYear` in which the club traded the player away or delisted him, or null. */
export type AflTradeTradedOnYear = (
  playerId: string,
  clubId: string,
  gotYear: number
) => number | null;

export function aflTradeTradedOnYears(moves: readonly AflTradePlayerMove[]): AflTradeTradedOnYear {
  const years = new Map<string, number[]>();
  for (const { playerId, fromClubId, tradeYear } of [...moves, ...AFL_TRADE_REVIEWED_DELISTINGS]) {
    const key = `${playerId}|${fromClubId}`;
    years.set(key, [...(years.get(key) ?? []), tradeYear]);
  }
  return (playerId, clubId, gotYear) => {
    const later = (years.get(`${playerId}|${clubId}`) ?? []).filter((year) => year > gotYear);
    return later.length === 0 ? null : Math.min(...later);
  };
}

/**
 * The point once the player's trade to another club is read: what he produced, nothing still expected.
 * A point before that trade, one already closed, and one whose production is unknown stay as they are.
 */
export function aflTradeTradedOnPoint<Point extends AflTradeValueLineRawPoint>(
  point: Point,
  season: number,
  gotYear: number,
  tradedOnYear: number | null
): Point {
  if (tradedOnYear === null || season < tradedOnYear) return point;
  if ((point.state !== 'open' && point.state !== 'pending') || point.produced === null)
    return point;
  return {
    ...point,
    state: 'closed',
    value: point.produced,
    expectedRemaining: 0,
    tenure: point.tenure ?? season - gotYear,
    pending: null,
  };
}
