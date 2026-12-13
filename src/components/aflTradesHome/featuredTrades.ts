import { tradeStoryHref } from '@/components/aflTradeStory/tradePageModel';
import type { AflTradeStoryListResult } from '@/server/aflTradeIntelligence/development/tradeStoryListResults';
import type { AflTradeStorySampleSummary } from '@/server/aflTradeIntelligence/development/tradeStorySamples';

/**
 * One promoted trade for the home page's compact circles strip: a standout deal from its trade
 * year, ready to render its clubs' guernseys, its PAV trajectory and a short player-led caption.
 */
export interface FeaturedTradeCircle {
  readonly tradeId: string;
  readonly year: number;
  readonly href: string;
  readonly label: string;
  readonly toClub: string;
  readonly fromClub: string;
  readonly net: number;
  readonly curve: readonly number[];
}

const isPlayerLabel = (label: string) =>
  !/^\d{4} /u.test(label) && label !== 'Special draft entitlement';

function headlinePlayer(result: AflTradeStoryListResult): string | null {
  const players = result.received
    .map((label, index) => ({
      label,
      value: result.receivedValues[index] ?? null,
    }))
    .filter(({ label }) => isPlayerLabel(label))
    .sort(
      (left, right) =>
        (right.value ?? -Infinity) - (left.value ?? -Infinity) ||
        left.label.localeCompare(right.label)
    );
  return players[0]?.label ?? null;
}

interface Candidate {
  readonly hasPlayer: boolean;
  readonly item: FeaturedTradeCircle;
}

function toCandidate(story: AflTradeStorySampleSummary): Candidate | null {
  const results = story.results ?? [];
  if (
    results.length < 2 ||
    results.some(({ projected, provisional }) => projected || provisional)
  ) {
    return null;
  }

  const ordered = [...results].sort(
    (left, right) => right.net - left.net || left.clubName.localeCompare(right.clubName)
  );
  const best = ordered[0]!;
  const worst = ordered.at(-1)!;
  if (best.net <= 0) return null;

  const player = headlinePlayer(best);
  const label = player ?? best.received[0] ?? `${best.clubName} deal`;

  return {
    hasPlayer: player !== null,
    item: {
      tradeId: story.tradeId,
      year: story.year,
      href: tradeStoryHref(story.tradeId, 'public'),
      label,
      toClub: best.clubName,
      fromClub: worst.clubName,
      net: best.net,
      curve: best.line.map(({ net }) => net),
    },
  };
}

/**
 * Picks up to `count` standout settled trades from distinct years, spread evenly from the earliest
 * settled year to the latest. Prefers player-led deals and skips `excludeTradeId` (such as the
 * Jeremy Cameron feature already shown on the page) when that year has another settled trade.
 */
export function selectFeaturedTrades(
  stories: readonly AflTradeStorySampleSummary[],
  {
    count = 4,
    excludeTradeId,
  }: {
    readonly count?: number;
    readonly excludeTradeId?: string;
  } = {}
): FeaturedTradeCircle[] {
  if (count <= 0) return [];

  const byYear = new Map<number, Candidate[]>();
  for (const story of stories) {
    const candidate = toCandidate(story);
    if (candidate === null) continue;
    const list = byYear.get(story.year) ?? [];
    list.push(candidate);
    byYear.set(story.year, list);
  }

  const perYear = [...byYear.entries()]
    .sort(([left], [right]) => left - right)
    .map(([, candidates]) => {
      const filtered = excludeTradeId
        ? candidates.filter(({ item }) => item.tradeId !== excludeTradeId)
        : candidates;
      const pool = filtered.length > 0 ? filtered : candidates;
      return [...pool].sort(
        (left, right) =>
          Number(right.hasPlayer) - Number(left.hasPlayer) ||
          right.item.net - left.item.net ||
          left.item.tradeId.localeCompare(right.item.tradeId)
      )[0]!.item;
    });

  if (perYear.length <= count) return perYear;
  if (count === 1) return [perYear.at(-1)!];

  return Array.from({ length: count }, (_, index) => {
    const pickIndex = Math.round((index * (perYear.length - 1)) / (count - 1));
    return perYear[pickIndex]!;
  });
}
