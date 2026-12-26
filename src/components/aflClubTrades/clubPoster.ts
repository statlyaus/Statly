import { nameList } from '@/components/aflTradeStory/tradePageModel';

import {
  countWord,
  nameText,
  ownPlayers,
  settled,
  shownPav,
  sidePlayers,
  type ClubTrade,
  type ClubTradeAsset,
  type ClubTradePlayer,
} from './clubTradesModel';

/** The poster at the top of a club's trades page: its biggest win or loss, told by the players. */

export interface ClubPoster {
  readonly trade: ClubTrade;
  /** The club the trade was with; in a trade of three or more, the one it was won from or lost to. */
  readonly rival: string;
  /** "jacob farrow", "for xavier", "lindsay." */
  readonly lines: readonly string[];
  readonly text: string;
  /** The trades it is the best or worst of: "the best of 29 trades since 2019". */
  readonly among: string;
}

const CAP = 12.5;

/** Words wrapped at a width; `for` and `and` stay with the word after them. */
function wrap(text: string, width: number): string[] {
  const lines: string[] = [];
  for (const word of text.replace(/\b(for|and|a) /gu, '$1\u00a0').split(' ')) {
    const last = lines.at(-1);
    if (last !== undefined && last.length + word.length < width)
      lines[lines.length - 1] += ` ${word}`;
    else lines.push(word);
  }
  return lines;
}

/** At most four lines, set as large as they go and then in as few lines as they fit. */
export function posterLines(got: string, gave: string): string[] {
  const longest = (lines: readonly string[]) => Math.max(CAP, ...lines.map(({ length }) => length));
  const choices = Array.from({ length: 40 }, (_, at) => [
    ...wrap(got, at + 6),
    ...wrap(gave, at + 6),
  ]).filter((lines) => lines.length <= 4);
  return choices.reduce(
    (best, lines) =>
      longest(lines) < longest(best) ||
      (longest(lines) === longest(best) && lines.length < best.length)
        ? lines
        : best,
    [got, gave]
  );
}

/** The players a side is told by: its best, and a second worth at least half of him if `two`. */
function headliners(players: readonly ClubTradePlayer[], two: boolean) {
  const [first, second] = players;
  if (!first) return [];
  return two && second && first.pav > 0 && second.pav * 2 >= first.pav ? [first, second] : [first];
}

/**
 * One side in the headline. A player the club never had is only the start of its picks' story, and
 * one it drafted itself, with a pick that came back to it, was never given up.
 */
function sideText(
  club: string,
  assets: readonly ClubTradeAsset[],
  side: 'got' | 'gave',
  two: boolean
) {
  const players = sidePlayers(assets).filter(({ at }) =>
    side === 'gave' ? at !== club : at === null
  );
  const names = headliners(players, two).map(({ player }) => nameText(player).toLowerCase());
  if (names.length > 0) return names.join(' and ');
  if (assets.length === 0) return 'nothing';
  return assets.length === 1 ? 'a pick' : `${countWord(assets.length)} picks`;
}

/** What became of one side's headline assets, in a sentence or two. */
function sideSentences(
  club: string,
  /** Who the sentence is about, first by name and then as "they". */
  who: string,
  rival: string | null,
  side: 'got' | 'gave',
  assets: readonly ClubTradeAsset[],
  two: boolean
): string[] {
  const picks = assets.filter(({ pick }) => pick !== null);
  const moved =
    side === 'got' ? `${who} got` : rival === null ? `${who} gave` : `${who} sent ${rival}`;
  const which = (count: number) =>
    picks.length === count
      ? count === 1
        ? 'The pick'
        : `The ${countWord(count)} picks`
      : `${countWord(count).replace(/^./u, (letter) => letter.toUpperCase())} of the ${countWord(picks.length)} picks`;
  /** The picks left to tell of once `told` have been. */
  const others = (left: number, told: number) => {
    const first = told + left === picks.length ? 'The other' : 'Another';
    return left === 1 ? first : `${first} ${countWord(left)}`;
  };
  const names = (named: readonly ClubTradePlayer[]) =>
    nameList(
      named.map(
        ({ player, at }) =>
          `${nameText(player)}${at ? ` (${at === club ? 'back ' : ''}at ${at})` : ''}`
      )
    );
  const count = (named: readonly ClubTradePlayer[]) =>
    named.reduce((sum, { picks: each }) => sum + each, 0);
  const players = sidePlayers(assets);
  const gone = players.filter(({ at }) => at !== club);
  const heads = headliners(
    side === 'got' ? ownPlayers(assets) : gone.length > 0 ? gone : players,
    two
  );
  if (heads.length === 0) {
    if (picks.length === 0) return [];
    const waiting = picks.filter(({ unused }) => !unused).length;
    const told = waiting || picks.length;
    return [
      `${which(told)} ${moved} ${
        waiting > 0
          ? `${told === 1 ? 'has' : 'have'} not become a player yet`
          : `${told === 1 ? 'was' : 'were'} not used`
      }.`,
    ];
  }
  const traded = heads.filter(({ picks: each }) => each === 0);
  const drafted = heads.filter(({ picks: each, share }) => each > 0 && !share);
  const bids = heads.filter(({ picks: each, share }) => each > 0 && share);
  const Who = who === 'they' ? 'They' : who;
  return [
    ...(traded.length > 0
      ? [
          side === 'got'
            ? `${Who} got ${names(traded)}${rival === null ? '' : ` from ${rival}`}.`
            : rival === null
              ? `${Who} gave up ${names(traded)}.`
              : `${Who} sent ${rival} ${names(traded)}.`,
        ]
      : []),
    ...(drafted.length > 0 ? [`${which(count(drafted))} ${moved} became ${names(drafted)}.`] : []),
    ...(bids.length > 0
      ? [
          `${drafted.length > 0 ? others(count(bids), count(drafted)) : `${which(count(bids))} ${moved}`} helped match the bid for ${names(bids)}.`,
        ]
      : []),
  ];
}

function poster(club: string, trade: ClubTrade, among: string): ClubPoster {
  const won = trade.net > 0;
  const rival = trade.clubs.reduce((top, other) =>
    (won ? other.net > top.net : other.net < top.net) ? other : top
  ).name;
  const only = trade.clubs.length === 1 ? rival : null;
  const got = sideSentences(club, club, only, 'got', trade.got, won);
  return {
    trade,
    among,
    rival,
    lines: posterLines(
      sideText(club, trade.got, 'got', won),
      `for ${sideText(club, trade.gave, 'gave', !won)}.`
    ),
    text: [
      ...got,
      ...sideSentences(club, got.length > 0 ? 'they' : club, only, 'gave', trade.gave, !won),
    ].join(' '),
  };
}

/** The club's biggest win and biggest loss so far, leaving out trades too early to call. */
export function clubPosters(club: string, trades: readonly ClubTrade[]) {
  const ranked = trades.filter(settled).sort((left, right) => right.net - left.net);
  const [best] = ranked;
  const worst = ranked.at(-1);
  const since = Math.min(...ranked.map(({ year }) => year));
  const among = (pole: string) =>
    ranked.length === 1
      ? 'the one result so far'
      : `the ${pole} of ${ranked.length} results since ${since}`;
  return {
    best: best && shownPav(best.net) > 0 ? poster(club, best, among('best')) : null,
    worst: worst && shownPav(worst.net) < 0 ? poster(club, worst, among('worst')) : null,
  };
}
