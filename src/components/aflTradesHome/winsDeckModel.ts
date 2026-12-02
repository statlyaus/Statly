import { formatSigned, tradeStoryHref } from '@/components/aflTradeStory/tradePageModel';
import type { TradeWin } from '@/components/aflTradeStory/tradesListQuery';
import { clubSquare } from '@/lib/clubGuernseys';

/**
 * The home page's deck of the next biggest wins (owner, 2026-12-02, canvas "E. Trade motion"): one card
 * per trade, its chart the winning club's net PAV at the trade and at each season end since, its rows
 * what came in and what the other side got. Pure, so the numbers are tested apart from the drawing.
 */

export interface WinsDeckPoint {
  /** The axis mark: "Trade" for the trade itself, then '20, '21 and so on. */
  readonly mark: string;
  /** What the pointer reads: "At the trade" or "After 2020". */
  readonly reading: string;
  readonly net: number;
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
  readonly points: readonly WinsDeckPoint[];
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

export function winsDeckCards(wins: readonly TradeWin[]): WinsDeckCard[] {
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
    const rows: WinsDeckRow[] = [
      ...shown.map(({ label, value }) => ({ label, value: signed(value), other: false })),
      ...(rest.length > 0
        ? [
            {
              label: `${rest.length} more`,
              value: signed(rest.reduce((sum, { value }) => sum + value, 0)),
              other: false,
            },
          ]
        : []),
      // What the winner gave is worth what came in less the net. With one other club that is
      // exactly what that club got; with several, they may also have traded among themselves.
      {
        label: others.length === 1 ? `What ${otherNames[0]} got` : `What ${clubName} gave`,
        value: signed(-(cameTotal - net)),
        other: true,
      },
    ];
    const points = result.line.map(({ season, net: value }) => ({
      mark: season === null ? 'Trade' : `'${String(season).slice(2)}`,
      reading: season === null ? 'At the trade' : `After ${season}`,
      net: value,
    }));
    return {
      tradeId: story.tradeId,
      href: tradeStoryHref(story.tradeId, 'public'),
      clubName,
      net: formatSigned(net),
      year: story.year,
      heading: `${story.year} trade with ${names(otherNames)}`,
      rows,
      points,
      fromColour: clubLineColour(otherNames[0] ?? clubName),
      toColour: clubLineColour(clubName),
    };
  });
}
