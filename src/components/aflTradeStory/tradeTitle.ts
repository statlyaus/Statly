import { inSentence, nameList } from './tradePageModel';

/** The parts of a trade story a title reads. */
export interface TitleStory {
  readonly trade: { readonly year: number; readonly clubs: readonly { clubName: string }[] };
  readonly sides: readonly {
    readonly received: readonly { readonly assetKind: string; readonly label: string }[];
  }[];
}

/** "Port Adelaide and Hawthorn", "Port Adelaide, Hawthorn and Carlton". */
export const clubList = (clubs: readonly { clubName: string }[]) =>
  nameList(clubs.map(({ clubName }) => clubName));

/**
 * What the trade moved, as its collage shows it: the players traded, or, in a trade of picks only,
 * the first pick each club got. Two names at most, then a count. Two trades between the same clubs
 * in one year differ here.
 */
export function tradeSubject(story: TitleStory): string {
  const players = story.sides
    .flatMap((side) => side.received)
    .filter((asset) => asset.assetKind === 'player')
    .map((asset) => asset.label);
  const names =
    players.length > 0
      ? players
      : story.sides.flatMap((side) => side.received.slice(0, 1).map((a) => inSentence(a.label)));
  return names.length > 2
    ? `${names[0]}, ${names[1]} and ${names.length - 2} more`
    : nameList(names);
}

/** A trade page's title: "Richmond and GWS trade, 2022: Jacob Hopper | Statly". */
export function tradePageTitle(story: TitleStory): string {
  const subject = tradeSubject(story);
  const name = `${clubList(story.trade.clubs)} trade, ${story.trade.year}`;
  return `${subject ? `${name}: ${subject}` : name} | Statly`;
}
