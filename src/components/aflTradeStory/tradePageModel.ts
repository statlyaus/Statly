import { guernseyFor } from '@/lib/clubGuernseys';
import { ordinal } from '@/lib/formatters';
import { getTeamAbbreviation, getTeamName, isKnownTeam } from '@/lib/teamLogos';
import type {
  AflTradePageAudience,
  AflTradePageBidMatch,
  AflTradePageModel,
} from '@/server/aflTradeIntelligence/valuation/realizedTradePageContracts';
import {
  aflTradeMatchedBidPrice,
  aflTradeMatchedBidSlotPoints,
} from '@/server/aflTradeIntelligence/valuation/matchedBidPriceRules';
import type {
  AflTradeStory,
  AflTradeStoryAsset,
  AflTradeStoryNet,
  AflTradeStoryPendingReason,
  AflTradeStoryValue,
} from '@/server/aflTradeIntelligence/valuation/realizedTradeStory';

import { clubSlug } from './tradesListQuery';

export type {
  AflTradePageAudience,
  AflTradePageBidMatch,
  AflTradePageModel,
} from '@/server/aflTradeIntelligence/valuation/realizedTradePageContracts';

/** One spent pick of a matched bid, joined to the story asset it is. */
export interface AflTradePageBidShare {
  readonly bid: AflTradePageBidMatch;
  readonly spentIndex: number;
}

/** Where the trade pages live: the private reader's path unless the page is the public one. */
export const tradeStoriesHref = (audience: AflTradePageAudience = 'private') =>
  audience === 'public' ? '/afl/trades' : '/dev/afl-trade-stories';

/** One trade's page. */
export const tradeStoryHref = (tradeId: string, audience: AflTradePageAudience = 'private') =>
  `${tradeStoriesHref(audience)}/${encodeURIComponent(tradeId)}`;

/**
 * Every chain of one club (#1051). The public page is addressed by the club's name as an address word
 * (`/afl/trades/clubs/western-bulldogs`), the same word as the list's `?club=` filter. The private
 * reader keeps the bundle's club id.
 */
export const clubChainsHref = (
  clubId: string,
  clubName: string,
  audience: AflTradePageAudience = 'private'
) =>
  `${tradeStoriesHref(audience)}/clubs/${encodeURIComponent(audience === 'public' ? clubSlug(clubName) : clubId)}`;

/** The lineage hash for one trade, so a trade opens from a link. */
export const tradeHash = (tradeId: string) => `#trade=${encodeURIComponent(tradeId)}`;

export function tradeIdFromHash(hash: string): string | null {
  const match = /^#trade=(.+)$/u.exec(hash);
  if (!match) return null;
  try {
    return decodeURIComponent(match[1]!);
  } catch {
    return null;
  }
}

const MINUS = '−';

/** A PAV value, one decimal by default. */
export function formatPav(value: number, digits = 1): string {
  const fixed = Math.abs(value).toFixed(digits);
  return value < 0 && Number(fixed) !== 0 ? `${MINUS}${fixed}` : fixed;
}

/** A signed PAV value: +50.9, −50.9, 0.0. */
export function formatSigned(value: number, digits = 1): string {
  const fixed = Math.abs(value).toFixed(digits);
  if (Number(fixed) === 0) return fixed;
  return `${value < 0 ? MINUS : '+'}${fixed}`;
}

export const formatPoints = (points: number) =>
  points.toLocaleString('en-AU', { maximumFractionDigits: 1 });

export const formatPercent = (share: number) => `${(share * 100).toFixed(1)}%`;

export const knownPav = (value: AflTradeStoryValue) => (value.kind === 'known' ? value.pav : null);

/** Each value line's pending reason, in a few words. */
export const PENDING_TEXT: Record<AflTradeStoryPendingReason, string> = {
  matched_bid: 'used to match a bid not priced yet',
  draft_not_in_evidence: 'draft result not in yet',
  slot_unknown: 'pick slot not known yet',
  traded_player_fit_not_stored: 'estimate not in yet',
  not_used_holder_matched_bid: 'likely spent on a bid at a shifted number, not joined yet',
  not_used_mid_draft: 'not used mid-draft; its draft-night fate is not in evidence yet',
  unavailable: 'value not available yet',
};

interface ClubStyle {
  readonly abbreviation: string;
  /** The guernsey's main colour, and a text colour that reads on it. */
  readonly fill: string;
  readonly ink: string;
  readonly trim: string;
}

function luminance(hex: string): number {
  const channels = [1, 3, 5].map((at) => {
    const channel = parseInt(hex.slice(at, at + 2), 16) / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0]! + 0.7152 * channels[1]! + 0.0722 * channels[2]!;
}

const contrast = (left: number, right: number) =>
  (Math.max(left, right) + 0.05) / (Math.min(left, right) + 0.05);

/** The WCAG contrast ratio between two hex colours. */
export const contrastRatio = (left: string, right: string) =>
  contrast(luminance(left), luminance(right));

/** Black or white, whichever has the higher contrast on the fill (never below 4.5:1 on a hex). */
export function inkOn(fill: string): string {
  const fillLuminance = luminance(fill);
  return contrast(fillLuminance, 0) >= contrast(fillLuminance, 1) ? '#000000' : '#ffffff';
}

/**
 * A club's colours. A near-white guernsey (Geelong, North Melbourne, Sydney) shows its trim
 * instead, so the club still reads as a colour on a light page.
 */
export function clubStyle(clubName: string): ClubStyle {
  const guernsey = guernseyFor(clubName);
  const [fill, trim] =
    luminance(guernsey.base) > 0.7
      ? [guernsey.trim, guernsey.base]
      : [guernsey.base, guernsey.trim];
  return { abbreviation: getTeamAbbreviation(clubName), fill, ink: inkOn(fill), trim };
}

export { clubSquare } from '@/lib/clubGuernseys';

/** Each matched-bid share, by the story pick id it was spent as. */
export function bidSharesByPickId(
  bidMatches: readonly AflTradePageBidMatch[]
): ReadonlyMap<string, AflTradePageBidShare> {
  const shares = new Map<string, AflTradePageBidShare>();
  for (const bid of bidMatches)
    bid.match.spentPicks.forEach((spent, spentIndex) => {
      if (spent.pickId !== null) shares.set(spent.pickId, { bid, spentIndex });
    });
  return shares;
}

/** The ledger's matched bid a pick was spent on, if the pick's value line is a share of it. */
export function bidShareOf(
  asset: Pick<AflTradeStoryAsset, 'assetId' | 'outcome'>,
  shares: ReadonlyMap<string, AflTradePageBidShare>
): AflTradePageBidShare | null {
  if (asset.outcome.kind !== 'bid_share') return null;
  return shares.get(asset.assetId) ?? null;
}

/** A value: a known PAV to one decimal, as everywhere else on the site, else null. */
export function valueText(value: AflTradeStoryValue) {
  return value.kind === 'known' ? formatPav(value.pav) : null;
}

/** A pick label inside a sentence: "pick 13", capitalised only where a label starts a line. */
export const inSentence = (label: string) => label.replace(/^Pick\b/u, 'pick');

/** Names in a sentence: "Ethan Matthews", "A and B", "A, B and C". */
export function nameList(names: readonly string[]): string {
  if (names.length <= 1) return names.join('');
  return `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

/** 1st, 2nd, 3rd, 11th, 15th, 22nd. */
export { ordinal };

/**
 * The players a spent pick also carries through its bid's leftover pick (2026-11-26): only the bid's
 * last spent pick, the one partly used, carries them. Empty for every other pick.
 */
export function leftoverPlayersOf(share: AflTradePageBidShare | null) {
  if (share === null) return [];
  const { bid, spentIndex } = share;
  const leftover = bid.match.pricing.status === 'shared' ? bid.match.pricing.leftover : null;
  const spent = bid.match.spentPicks[spentIndex];
  return leftover !== null && spent?.nativePickId === leftover.spentNativePickId
    ? (bid.leftoverPlayers ?? [])
    : [];
}

/** "Ethan Matthews", or "Ethan Matthews, plus Jake Eime" when the pick also carries its leftover. */
export function shareSubject(playerName: string, share: AflTradePageBidShare | null): string {
  const more = leftoverPlayersOf(share).map(({ name }) => name);
  return more.length === 0 ? playerName : `${playerName}, plus ${nameList(more)}`;
}

/**
 * The bid's price in a sentence. Under a ladder rule (2026 on) it says how the price was set: "The
 * price was 2,700 points (3,000 for pick 1, less 10% because Port Adelaide finished 15th)."
 */
export function bidPriceText(bid: AflTradePageBidMatch): string {
  const { match, clubName } = bid;
  const price = match.pricing.status === 'shared' ? match.pricing.pricePoints : null;
  if (price === null) return 'Their next pick paid for him.';
  const count = match.spentPicks.length;
  const paid = `paid with ${count} ${count === 1 ? 'pick' : 'picks'}`;
  const position = match.ladderPosition ?? null;
  const points =
    position === null ? null : aflTradeMatchedBidSlotPoints(match.draftYear, match.selectionNumber);
  const priced =
    points === null
      ? null
      : aflTradeMatchedBidPrice({
          draftYear: match.draftYear,
          selectionNumber: match.selectionNumber,
          roundNumber: null,
          points,
          ladderPosition: position,
        });
  const band = priced?.status === 'priced' ? priced.band : null;
  if (
    band?.ladder === undefined ||
    band.price.kind !== 'percent_off' ||
    priced?.status !== 'priced' ||
    priced.priceTenths !== price * 10
  )
    return `The price was ${formatPoints(price)} points, ${paid}.`;
  const finished = `${clubName} finished ${ordinal(position!)}`;
  const slot = `${formatPoints(points!)} for pick ${match.selectionNumber}`;
  const { percent } = band.price;
  if (percent === 0)
    return `The price was ${formatPoints(price)} points, the full value of pick ${match.selectionNumber} with no discount because ${finished}. They ${paid}.`;
  const how = `${slot}, ${percent > 0 ? 'less' : 'plus'} ${Math.abs(percent)}% because ${finished}`;
  return `The price was ${formatPoints(price)} points (${how}). They ${paid}.`;
}

/** "Geelong ⇄ GWS": shown only. A screen reader hears `clubList` ("Geelong and GWS") instead. */
export const tradeName = (clubs: readonly { clubName: string }[]) =>
  clubs.map(({ clubName }) => clubName).join(' ⇄ ');

/** Where the story read its values: "the end of 2026", "the 2026 draft", "the 2026 trade period". */
export function checkpointText({ kind, season }: AflTradeStory['checkpoint']): string {
  if (kind === 'season_end') return `the end of ${season}`;
  return kind === 'draft' ? `the ${season} draft` : `the ${season} trade period`;
}

/** A net's value, starred when pending assets are left out. */
export const netText = (net: Pick<AflTradeStoryNet, 'net' | 'pendingCount'>) =>
  `${formatSigned(net.net)}${net.pendingCount > 0 ? '*' : ''}`;

/** Every club the story names, by id. */
export function storyClubNames(story: AflTradeStory): ReadonlyMap<string, string> {
  const names = new Map<string, string>();
  for (const club of [
    ...story.trade.clubs,
    ...story.lineage.trades.flatMap(({ clubs }) => clubs),
    ...story.players,
  ])
    names.set(club.clubId, club.clubName);
  return names;
}

/** "GEE ⇄ WBD": shown only, where a full name does not fit. */
export const tradeShortName = (clubs: readonly { clubName: string }[]) =>
  clubs.map(({ clubName }) => clubStyle(clubName).abbreviation).join(' ⇄ ');

/**
 * A draft board's pick label, "R3 (GCS) - Pick 42", shown with the site's own club abbreviation
 * ("R3 (GC) - Pick 42") and read out in words ("Round 3 (Gold Coast), pick 42"), as a screen reader
 * spells an abbreviation letter by letter. A label without a board club code reads as it is.
 */
export function pickLabelText(label: string): { shown: string; spoken: string } {
  const code = /\(([A-Z]{2,4})\)/u.exec(label)?.[1];
  if (code === undefined || !isKnownTeam(code)) return { shown: label, spoken: label };
  const club = getTeamName(code);
  return {
    shown: label.replace(`(${code})`, `(${getTeamAbbreviation(club)})`),
    spoken: label
      .replace(`(${code})`, `(${club})`)
      .replace(/^R(\d+)\b/u, 'Round $1')
      .replace(/ - Pick\b/u, ', pick'),
  };
}

/** How a pick is valued before its draft, for the page's own words about its values. */
export const PICK_VALUE_TEXT =
  'A pick whose draft is to come is valued at its slot, less the chance it is never used. With no draft order out yet, that is averaged with the rest of its round.';

/** The slot a pick is valued at. One borrowed from an earlier draft's order is averaged with its round. */
export const pickValuedAtText = ({
  selectionNumber,
  source,
}: Pick<Extract<AflTradeStoryAsset['outcome'], { kind: 'pick' }>, 'selectionNumber' | 'source'>) =>
  source === 'order_proxy'
    ? `valued between pick ${selectionNumber} and its round’s average`
    : `valued at pick ${selectionNumber}`;

/** What an asset became, in a few words. */
export function becameText(asset: AflTradeStoryAsset, clubNames: ReadonlyMap<string, string>) {
  const { outcome } = asset;
  if (outcome.kind === 'not_used') return 'not used';
  if (outcome.kind === 'pending') return PENDING_TEXT[outcome.pending];
  if (outcome.kind === 'pick')
    return `${outcome.draftYear} draft to come, ${pickValuedAtText(outcome)}`;
  if (outcome.kind === 'bid_share') return 'used to match a bid';
  if (asset.assetKind === 'player') return `first stint at ${outcome.clubName}`;
  const elsewhere = outcome.clubId !== asset.toClubId;
  return `became ${outcome.playerName}${elsewhere ? ` (at ${clubNames.get(outcome.clubId) ?? outcome.clubName})` : ''}`;
}

/**
 * No season has been played since the trade: every value is a projection, a player's from his PAV
 * before it and a pick's from its slot. A trade of year Y reaches a season end only at Y + 1.
 */
export const isProjection = (story: Pick<AflTradeStory, 'nets'>) =>
  !story.nets.tradeAlone.some(({ line }) =>
    line.some(({ checkpoint }) => checkpoint.kind === 'season_end')
  );

/** How sure the verdict is: "so far", or "on projection" before a season is played. */
export const verdictTail = (story: Pick<AflTradeStory, 'nets'>) =>
  isProjection(story) ? 'on projection' : 'so far';

/** What a trade says in place of a verdict while part of it has no value yet. */
export const TOO_EARLY = 'Too early to call';

/**
 * Part of the trade has no value yet (owner, 2026-12-26). A value not in yet counts as 0 in the nets,
 * so they would favour whoever gave it: no club is named as ahead until every value is in.
 */
export const tooEarlyToCall = (nets: readonly { readonly pendingCount: number }[]) =>
  nets.some(({ pendingCount }) => pendingCount > 0);

/** The same for one point of the nets' lines: a value is missing there, or still missing now. */
export const tooEarlyAt = (nets: AflTradeStory['nets']['tradeAlone'], at: number) =>
  tooEarlyToCall(nets) || nets.some(({ line }) => (line[at]?.pendingCount ?? 0) > 0);

/**
 * The club ahead on this trade alone (owner, 2026-10-21), or null when it is too early to call or the
 * top two nets read the same to one decimal, as the chips show them. The chain's nets are secondary
 * and never lead.
 */
export function tradeLeader(story: Pick<AflTradeStory, 'nets'>): AflTradeStoryNet | null {
  if (tooEarlyToCall(story.nets.tradeAlone)) return null;
  const [first, second] = [...story.nets.tradeAlone].sort((left, right) => right.net - left.net);
  const shown = (net: number) => Number(net.toFixed(1));
  if (!first || (second && shown(first.net) === shown(second.net))) return null;
  return first;
}

/**
 * "Geelong are ahead so far", "Level so far", or "… on projection" before a season is played; "Too
 * early to call" while part of the trade has no value yet.
 */
export function headline(model: AflTradePageModel): string {
  if (tooEarlyToCall(model.story.nets.tradeAlone)) return TOO_EARLY;
  const leader = tradeLeader(model.story);
  const tail = verdictTail(model.story);
  return leader ? `${leader.clubName} are ahead ${tail}` : `Level ${tail}`;
}
