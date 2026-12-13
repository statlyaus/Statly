import { formatSigned, tradeStoryHref } from '@/components/aflTradeStory/tradePageModel';
import type { TradeWin } from '@/components/aflTradeStory/tradesListQuery';
import { clubSquare } from '@/lib/clubGuernseys';

/**
 * The home page's deck of the biggest wins (owner, 2026-12-02, canvas "E. Trade motion"): one card
 * per trade, its chart the winning club's net PAV at the trade and at each season end since, its rows
 * what came in and what the other side got. Pure, so the numbers are tested apart from the drawing.
 */

export interface WinsDeckPoint {
  /** The axis mark: "Trade" for the trade itself, then 2020, 2021 and so on, as the trade page writes seasons. */
  readonly mark: string;
  /** What the pointer reads: "At the trade" or "After 2020". */
  readonly reading: string;
  readonly net: number;
  /** The net as the values table shows it: "+112.4", "−12.3" or "0.0". */
  readonly value: string;
  /**
   * Where the winner stood at that point, judged on the shown value so the chart never disagrees with
   * the table: a net that rounds to 0.0 is level. The ribbon has no height below zero, so the chart
   * gives a season behind a mark of its own instead of drawing it like a level one.
   */
  readonly standing: 'ahead' | 'level' | 'behind';
}

export interface WinsDeckRow {
  readonly label: string;
  readonly value: string;
  /** The other side's row, set apart in grey. */
  readonly other: boolean;
}

export interface WinsDeckCard {
  readonly tradeId: string;
  readonly href: string;
  readonly clubName: string;
  readonly net: string;
  readonly year: number;
  /** "2019 trade with Port Adelaide". */
  readonly heading: string;
  readonly rows: readonly WinsDeckRow[];
  /** Compact summary of what the other club received in a two-club trade, e.g. "2019 pick 56". */
  readonly otherDetail?: string;
  /** True when the displayed 1-decimal row values do not sum exactly to the rounded headline net. */
  readonly roundedSumDiffers?: boolean;
  readonly points: readonly WinsDeckPoint[];
  /**
   * The net that fills the ribbon's full height: the biggest on the whole deck, so every card is drawn
   * on the same scale and a bigger win always draws a wider band.
   */
  readonly scaleTop: number;
  /** The colour the lines arrive in (the other side) and grow in (the winner). */
  readonly fromColour: string;
  readonly toColour: string;
}

/** At most this many received assets get a row of their own; the rest share one. */
const ROWS = 3;

const luminance = (hex: string) => {
  const value = Number.parseInt(hex.replace('#', ''), 16);
  const [r, g, b] = [value >> 16, (value >> 8) & 255, value & 255].map((channel) => {
    const c = channel / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

/**
 * The colour a club's lines are drawn in: its main colour, or its second when the main is black and the
 * second is not white (St Kilda red, Port Adelaide teal, Richmond yellow). Collingwood stays ink.
 */
export function clubLineColour(clubName: string): string {
  const { main, second } = clubSquare(clubName);
  return luminance(main) < 0.02 && luminance(second) < 0.8 ? second : main;
}

const names = (clubs: readonly string[]) =>
  clubs.length <= 1 ? (clubs[0] ?? '') : `${clubs.slice(0, -1).join(', ')} and ${clubs.at(-1)}`;

const signed = (value: number) => (Math.abs(value) < 0.05 ? '0.0' : formatSigned(value));

const roundTenths = (value: number) => Math.round(value * 10) / 10;

const standing = (net: number): WinsDeckPoint['standing'] =>
  Math.abs(net) < 0.05 ? 'level' : net > 0 ? 'ahead' : 'behind';

const compactAsset = (label: string, winnerClub: string) =>
  label.replace(` (${winnerClub})`, '').trim();

const summariseOtherReceived = (received: readonly string[], winnerClub: string) => {
  if (received.length === 0) return undefined;
  const first = compactAsset(received[0]!, winnerClub);
  return received.length === 1 ? first : `${first} + ${received.length - 1} more`;
};

/**
 * A card's chart in words for a screen reader: what the band shows and where it went, then each value
 * (Apple HIG, Charting data: the main point first, then the details).
 */
export function winsDeckSummary({ clubName, year, points }: WinsDeckCard): string {
  const first = points[0];
  const last = points.at(-1);
  if (!first || !last) return '';
  const shows = `The band shows ${clubName}’s net PAV from the ${year} trade: ${first.value} at the trade`;
  if (points.length === 1) return `${shows}.`;
  const way =
    last.value === first.value ? 'and' : last.net > first.net ? 'rising to' : 'falling to';
  const behind = points.filter(({ standing }) => standing === 'behind').length;
  const behindText =
    behind === 0
      ? ''
      : ` ${clubName} were behind at the end of ${behind === 1 ? 'one season' : `${behind} seasons`}.`;
  const values = points.map(({ reading, value }, at) =>
    at === 0 ? `${reading} ${value}` : `${reading.toLowerCase()} ${value}`
  );
  return `${shows}, ${way} ${last.value} ${last.reading.toLowerCase()}.${behindText} ${values.join(', ')}.`;
}

export function winsDeckCards(wins: readonly TradeWin[]): WinsDeckCard[] {
  const scaleTop = Math.max(
    1,
    ...wins.flatMap(({ result }) => result.line.map(({ net }) => Math.abs(net)))
  );
  return wins.map(({ story, clubName, net, result }) => {
    const others = (story.results ?? []).filter((other) => other.clubName !== clubName);
    const otherNames = others.map((other) => other.clubName);
    const came = result.received
      .map((label, index) => ({ label, value: result.receivedValues[index] ?? null }))
      .filter((asset): asset is { label: string; value: number } => asset.value !== null)
      .sort((left, right) => right.value - left.value);
    const cameTotal = came.reduce((sum, { value }) => sum + value, 0);
    const shown = came.length > ROWS ? came.slice(0, ROWS - 1) : came;
    const rest = came.slice(shown.length);
    const restTotal = rest.reduce((sum, { value }) => sum + value, 0);
    const otherValue = -(cameTotal - net);
    const rows: WinsDeckRow[] = [
      ...shown.map(({ label, value }) => ({ label, value: signed(value), other: false })),
      ...(rest.length > 0
        ? [
            {
              label: `${rest.length} more`,
              value: signed(restTotal),
              other: false,
            },
          ]
        : []),
      // What the winner gave is worth what came in less the net. With one other club that is
      // exactly what that club got; with several, they may also have traded among themselves.
      {
        label: others.length === 1 ? `What ${otherNames[0]} got` : `What ${clubName} gave`,
        value: signed(otherValue),
        other: true,
      },
    ];
    const displayedRowSum =
      shown.reduce((sum, { value }) => sum + roundTenths(value), 0) +
      (rest.length > 0 ? roundTenths(restTotal) : 0) +
      roundTenths(otherValue);
    const roundedSumDiffers = Math.abs(displayedRowSum - roundTenths(net)) >= 0.05;
    const otherDetail =
      others.length === 1 ? summariseOtherReceived(others[0]?.received ?? [], clubName) : undefined;
    const points = result.line.map(({ season, net: value }) => ({
      mark: season === null ? 'Trade' : String(season),
      reading: season === null ? 'At the trade' : `After ${season}`,
      net: value,
      value: signed(value),
      standing: standing(value),
    }));
    return {
      tradeId: story.tradeId,
      href: tradeStoryHref(story.tradeId, 'public'),
      clubName,
      net: formatSigned(net),
      year: story.year,
      heading: `${story.year} trade with ${names(otherNames)}`,
      rows,
      ...(otherDetail ? { otherDetail } : {}),
      ...(roundedSumDiffers ? { roundedSumDiffers } : {}),
      points,
      scaleTop,
      fromColour: clubLineColour(otherNames[0] ?? clubName),
      toColour: clubLineColour(clubName),
    };
  });
}
