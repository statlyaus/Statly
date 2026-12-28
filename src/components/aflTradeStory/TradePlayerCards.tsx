import type {
  AflTradeStory,
  AflTradeStoryPlayer,
} from '@/server/aflTradeIntelligence/valuation/realizedTradeStory';

import { bidShareAnchor } from './BidMatchShareCard';
import { ClubBadge } from './ClubBadge';
import {
  bidShareOf,
  inSentence,
  knownPav,
  leftoverPlayersOf,
  nameList,
  PENDING_TEXT,
  pickValuedAtText,
  shareSubject,
  valueText,
  type AflTradePageBidShare,
} from './tradePageModel';
import { SIDE_STROKES, sideStrokes } from './valueLineChart';

/**
 * A card's bar on the cards' shared scale, in per cent of the track: it starts at the zero line and
 * runs right for positive PAV, left for negative. Zero PAV, or nothing to scale against, draws none.
 */
export function pavBar(
  value: number,
  low: number,
  high: number
): { left: number; width: number } | null {
  const span = high - low;
  if (span <= 0 || value === 0) return null;
  const zero = (Math.abs(low) / span) * 100;
  const width = (Math.abs(value) / span) * 100;
  return { left: value > 0 ? zero : zero - width, width };
}

/** The cards' scale: from the lowest value (or zero) to the highest (or zero). */
interface PavScale {
  readonly low: number;
  readonly high: number;
}

/** How the club got the player, in one sentence. */
export function acquiredText(
  player: AflTradeStoryPlayer,
  tradeYears: ReadonlyMap<string, number>
): string {
  const from = player.acquired.fromClubName;
  const { outcome } = player;
  const pick = player.acquired.pickLabel && inSentence(player.acquired.pickLabel);
  if (outcome.kind === 'not_used') return `From ${from}. Not used at the draft.`;
  if (outcome.kind === 'pending') {
    const reason = PENDING_TEXT[outcome.pending];
    return `From ${from}. ${reason[0]!.toUpperCase()}${reason.slice(1)}.`;
  }
  if (outcome.kind === 'pick')
    return `From ${from}. The ${outcome.draftYear} draft is to come: ${pickValuedAtText(outcome)}.`;
  if (outcome.kind === 'bid_share')
    return `From ${from}. ${outcome.clubName} used it to match a bid for ${outcome.playerName}.`;
  if (outcome.selection === null) {
    const year = tradeYears.get(player.acquired.tradeId);
    return `From ${from} in the ${year ?? ''} trade.`.replace('  ', ' ');
  }
  const taken = `Taken with pick ${outcome.selection.selectionNumber} in ${outcome.selection.draftYear}`;
  return player.group === 'got_away'
    ? `${taken} by ${outcome.clubName}, with ${pick}.`
    : `${taken}, with ${pick} from ${from}.`;
}

const isOpenStint = (outcome: AflTradeStoryPlayer['outcome']) =>
  (outcome.kind === 'player' || outcome.kind === 'bid_share') && outcome.stint === 'open';

/**
 * Where the player is now and what that means for his value. Values computed before a trade could end
 * a stint still count what a player traded on was expected to add, so his card says so. A pick that
 * also carries its bid's leftover pick stays open for the other player (`carried`), not for him.
 */
function standingText(
  { stillAtClub, tradedOn, outcome }: AflTradeStoryPlayer,
  clubName: string,
  carried: readonly { readonly name: string }[]
) {
  if (tradedOn) {
    const moved = `Traded to ${tradedOn.clubName} in ${tradedOn.year}`;
    if (!isOpenStint(outcome)) return `${moved} · value is final`;
    return carried.length > 0
      ? `${moved} · value will move with ${nameList(carried.map(({ name }) => name))}`
      : `${moved} · value still includes what he was expected to add`;
  }
  return stillAtClub
    ? `Still at ${clubName} · value will move`
    : `Left ${clubName} · value is final`;
}

const lowerFirst = (text: string) => `${text[0]!.toLowerCase()}${text.slice(1)}`;

function PlayerCard({
  player,
  tradeYears,
  scale,
  fill,
  shares,
}: {
  player: AflTradeStoryPlayer;
  tradeYears: ReadonlyMap<string, number>;
  scale: PavScale;
  /** The bar's fill: the side's colour on a two-club trade. */
  fill: string;
  shares: ReadonlyMap<string, AflTradePageBidShare>;
}) {
  const value = knownPav(player.value);
  const { outcome } = player;
  const name = outcome.kind === 'player' ? outcome.playerName : player.acquired.label;
  const share = bidShareOf(player, shares);
  const holder = outcome.kind === 'player' || outcome.kind === 'bid_share' ? outcome : null;
  const bar = value === null ? null : pavBar(value, scale.low, scale.high);
  return (
    <li className="py-4 sm:grid sm:grid-cols-[minmax(0,1fr)_14rem] sm:gap-x-8">
      <h4 className="flex items-center gap-2 font-semibold sm:col-start-1 sm:row-start-1">
        <ClubBadge clubName={player.clubName} />
        {name}
      </h4>
      <p className="mt-1.5 ts-body text-muted-foreground sm:col-start-1 sm:row-start-2">
        {acquiredText(player, tradeYears)}
      </p>
      <p className="mt-2 flex flex-wrap items-baseline gap-x-1.5 sm:col-start-2 sm:row-start-1 sm:mt-0 sm:justify-end">
        <span className="ts-head font-semibold tabular-nums">{valueText(player.value) ?? '—'}</span>
        <span className="ts-small text-muted-foreground">
          {value === null ? (
            'value not in yet'
          ) : outcome.kind === 'bid_share' ? (
            share ? (
              <a
                href={`#${bidShareAnchor(player.assetId)}`}
                className="text-primary underline underline-offset-2"
              >
                PAV, share of {shareSubject(outcome.playerName, share)}
              </a>
            ) : (
              `PAV, share of ${outcome.playerName}`
            )
          ) : outcome.kind === 'pick' ? (
            'PAV before its draft'
          ) : isOpenStint(outcome) ? (
            'PAV, produced plus expected'
          ) : (
            'PAV produced'
          )}
        </span>
      </p>
      {holder ? (
        <p className="mt-2 flex items-center gap-1.5 ts-small text-muted-foreground sm:col-start-1 sm:row-start-3">
          <span
            aria-hidden="true"
            className={`inline-block size-2 rounded-full ${player.stillAtClub ? 'bg-foreground' : 'border border-muted-foreground'}`}
          />
          {outcome.kind === 'bid_share'
            ? `${holder.playerName} ${lowerFirst(standingText(player, holder.clubName, leftoverPlayersOf(share)))}`
            : standingText(player, holder.clubName, [])}
        </p>
      ) : null}
      {value === null ? null : (
        <div
          aria-hidden="true"
          className="relative mt-2 h-1.5 bg-muted sm:col-start-2 sm:row-start-2 sm:self-center"
        >
          {bar ? (
            <span
              data-pav-bar
              className={`absolute inset-y-0 ${fill}`}
              style={{ left: `${bar.left}%`, width: `${bar.width}%` }}
            />
          ) : null}
          {scale.low < 0 ? (
            <span
              className="absolute -inset-y-0.5 w-px bg-foreground"
              style={{ left: `${(Math.abs(scale.low) / (scale.high - scale.low)) * 100}%` }}
            />
          ) : null}
        </div>
      )}
    </li>
  );
}

/** What each club ended up with along its chain, then the players now at other clubs. */
export function TradePlayerCards({
  story,
  shares,
}: {
  story: AflTradeStory;
  shares: ReadonlyMap<string, AflTradePageBidShare>;
}) {
  const tradeYears = new Map(story.lineage.trades.map(({ tradeId, year }) => [tradeId, year]));
  const values = story.players.map(({ value }) => knownPav(value) ?? 0);
  const scale = { low: Math.min(0, ...values), high: Math.max(0, ...values) };
  // Two sides (style guide): cobalt for the club first by name, ink for the other. Players now at
  // other clubs are on neither side.
  const sides = sideStrokes(story.nets.tradeAlone);
  const fillOf = ({ group, clubId }: AflTradeStoryPlayer) =>
    group === 'got_away'
      ? 'bg-muted-foreground'
      : sides?.get(clubId) === SIDE_STROKES[1]
        ? 'bg-foreground'
        : 'bg-primary';
  const groups = [
    ...story.trade.clubs.map((club) => ({
      key: club.clubId,
      club,
      title: `What ${club.clubName} ended up with`,
      players: story.players.filter(
        ({ group, clubId }) => group === 'ended_with' && clubId === club.clubId
      ),
    })),
    {
      key: 'got-away',
      club: null,
      title: 'Now at other clubs',
      players: story.players.filter(({ group }) => group === 'got_away'),
    },
  ].filter(({ players }) => players.length > 0);

  return (
    <section aria-labelledby="players-title" className="mt-12">
      <h2 id="players-title" className="ts-head font-semibold">
        Who they ended up with
      </h2>
      <p className="mt-1 text-muted-foreground">
        Each player, after every later trade. A filled dot means the player is still at the club,
        and an outlined dot means he has left.
      </p>
      {groups.map((group) => (
        <div key={group.key}>
          <h3 className="mt-6 mb-3 flex items-center gap-2 font-semibold">
            {group.club ? <ClubBadge clubName={group.club.clubName} named /> : null}
            {group.title}
          </h3>
          {/* A list, not a grid of cards (Apple, Collections: text scans better in a list), so the
              values and their bars line up down one column and compare at a glance. */}
          <ul className="divide-y divide-border border-y border-border">
            {group.players.map((player) => (
              <PlayerCard
                key={`${player.group}:${player.clubId}:${player.assetId}`}
                player={player}
                tradeYears={tradeYears}
                scale={scale}
                fill={fillOf(player)}
                shares={shares}
              />
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
