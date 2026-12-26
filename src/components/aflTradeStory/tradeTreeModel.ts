import type {
  AflTradeStory,
  AflTradeStoryAssetPoint,
  AflTradeStoryLineageAsset,
} from '@/server/aflTradeIntelligence/valuation/realizedTradeStory';
import type { AflTradePageBidMatch } from '@/server/aflTradeIntelligence/valuation/realizedTradePageContracts';

import { knownPav, tooEarlyAt } from './tradePageModel';

/**
 * The trade tree (owner's design, 2026-11-17: "Where the trade went", hatched ink for other clubs):
 * the trade at the left, a branch per club, a lane per asset running through time to the player it
 * became, and that player's PAV. This module only arranges the story's own values; it adds none.
 */

/** A column of the time axis: a draft some asset was used in, or a season's end. */
export interface TreeColumn {
  readonly kind: 'draft' | 'season_end';
  readonly season: number;
}

/** Who holds a lane from a column on: the club it went to in this trade, or another club. */
interface TreeSpan {
  /** Column index the span starts at; -1 is the trade itself. */
  readonly from: number;
  readonly clubId: string;
  readonly clubName: string;
  /** Still a pick, not yet a player. */
  readonly pick: boolean;
}

interface TreeOnward {
  /** Column index of the draft (or season) the onward trades come just before. */
  readonly beforeColumn: number;
  readonly clubNames: readonly string[];
  /** The year of each onward trade, in the order of `clubNames`. */
  readonly years: readonly number[];
}

export interface TreeLane {
  readonly asset: AflTradeStoryLineageAsset;
  /** "Collingwood’s 2024 pick 11", or the player's name. */
  readonly label: string;
  /** "via a 2023 trade" when the pick came through earlier trades. */
  readonly via: string | null;
  readonly receiverId: string;
  readonly spans: readonly TreeSpan[];
  readonly onward: TreeOnward | null;
  /** The draft it was used in, with the selection, when it became a player in a draft. */
  readonly drafted: { readonly column: number; readonly selection: number | null } | null;
  /**
   * A pick spent matching a bid (owner, 2026-12-21): the draft it was spent in, the nominee's
   * selection, the share of him it bought, and why his club could match. Such a lane has no
   * `drafted`: the pick did not draft him on its own.
   */
  readonly bid: {
    readonly column: number;
    readonly selection: number | null;
    readonly share: number;
    readonly basis: BidBasis | null;
  } | null;
  /** The column the stint closed at, or the draft it was not used in. */
  readonly endColumn: number | null;
  readonly endReason: 'closed' | 'not_used' | null;
  /** The player it became and where he is, or null for an outcome that is not a player. */
  readonly player: {
    readonly name: string;
    readonly clubName: string;
    readonly away: boolean;
  } | null;
  /** Signed PAV at the story's checkpoint; null when pending. */
  readonly value: number | null;
  readonly latest: AflTradeStoryAssetPoint | null;
}

interface TreeGroup {
  readonly clubId: string;
  readonly clubName: string;
  readonly lanes: readonly TreeLane[];
  /** PAV of the lanes whose player is still at, or ended his stint at, this club. */
  readonly kept: number;
  /** PAV that went to other clubs. */
  readonly elsewhere: number;
}

/** Why a club could match a bid: academy, father-son or Next Generation Academy. */
export type BidBasis = AflTradePageBidMatch['match']['basis'];

export interface TradeTree {
  readonly columns: readonly TreeColumn[];
  readonly groups: readonly TreeGroup[];
  /** One PAV scale for every club of the trade: bar lengths and line thickness read against it. */
  readonly scale: PavScale;
  /** Who is ahead on the trade over time; null unless it is a two-club trade. */
  readonly margin: TreeMargin | null;
}

/** A point of the margin: the upper club's net on the trade at one checkpoint. */
export interface TreeMarginPoint {
  /** "Trade 2019", "Draft 2019", "End of 2026". */
  readonly label: string;
  /** Known values only; `pendingCount` legs are left out until they are in. */
  readonly value: number;
  readonly pendingCount: number;
  /** No club is named as ahead here: a value is missing at this point, or still missing now. */
  readonly tooEarly: boolean;
  /** The tree column the point sits at; -1 is the trade itself. */
  readonly column: number;
}

/**
 * The margin rail's series (owner, 2026-11-28): who is ahead on the trade, checkpoint by checkpoint.
 * `upper` is the club drawn first, so "ahead" points the same way as its lanes.
 */
export interface TreeMargin {
  readonly upper: string;
  readonly lower: string;
  readonly upperId: string;
  readonly lowerId: string;
  readonly points: readonly TreeMarginPoint[];
}

export interface PavScale {
  /** The largest value in the trade, rounded up to a clean step: the full length of every track. */
  readonly top: number;
  /** One or two gridlines between 0 and `top`. */
  readonly ticks: readonly number[];
}

const NICE_STEPS = [1, 1.5, 2, 3, 4, 5, 6, 8, 10];
const isClean = (value: number) => {
  const power = 10 ** Math.floor(Math.log10(value));
  return [1, 2, 5, 10].some((digit) => Math.abs(value - digit * power) < 1e-9 * power);
};

/**
 * The trade's PAV scale: its largest value rounded up to 1, 1.5, 2, 3, 4, 5, 6 or 8 times a power of
 * ten (57.1 → 60), with gridlines at thirds when they land on clean numbers (20, 40) and otherwise at
 * the half (100 → 50). A trade whose values are all zero or missing still gets a scale of 1.
 */
export function pavScale(largest: number): PavScale {
  const target = Math.max(1, largest);
  const power = 10 ** Math.floor(Math.log10(target));
  const top = NICE_STEPS.map((step) => step * power).find((step) => step >= target - 1e-9)!;
  const third = top / 3;
  return { top, ticks: isClean(third) ? [third, 2 * third] : [top / 2] };
}

const ORDER = { season_end: 0, trade: 1, draft: 2 } as const;
const orderOf = ({ kind, season }: AflTradeStoryAssetPoint['checkpoint']) =>
  season * 3 + ORDER[kind];

/** "2024 pick 11 (Collingwood)" reads as "Collingwood’s 2024 pick 11"; a club ending in s takes the
 * apostrophe alone ("Brisbane Lions’ 2020 round 3"). */
export function laneLabel(label: string): string {
  const match = /^(.*) \((.+)\)$/u.exec(label);
  if (!match) return label;
  const [, pick, club] = match;
  return `${club}${club!.endsWith('s') ? '’' : '’s'} ${pick}`;
}

/** The draft point where a pick became a player: its first point after a `pick` point. */
function draftPoint(line: readonly AflTradeStoryAssetPoint[]) {
  for (let at = 1; at < line.length; at += 1)
    if (line[at - 1]!.state === 'pick' && line[at]!.state !== 'pick') return line[at]!;
  return null;
}

/** Every column the story's lanes need, oldest first. */
function columnsOf(story: AflTradeStory): TreeColumn[] {
  const keys = new Map<number, TreeColumn>();
  const tradeOrder = orderOf({ kind: 'trade', season: story.trade.year });
  for (const asset of story.lineage.assets) {
    for (const point of asset.line)
      if (point.checkpoint.kind === 'season_end' && orderOf(point.checkpoint) > tradeOrder)
        keys.set(orderOf(point.checkpoint), {
          kind: 'season_end',
          season: point.checkpoint.season,
        });
    const drafted = draftPoint(asset.line);
    if (drafted?.checkpoint.kind === 'draft')
      keys.set(orderOf(drafted.checkpoint), { kind: 'draft', season: drafted.checkpoint.season });
  }
  return [...keys.entries()].sort(([left], [right]) => left - right).map(([, column]) => column);
}

/** The column at or after a checkpoint. */
function columnAt(
  columns: readonly TreeColumn[],
  checkpoint: AflTradeStoryAssetPoint['checkpoint']
) {
  const order = orderOf(checkpoint);
  const at = columns.findIndex((column) => orderOf(column) >= order);
  return at === -1 ? columns.length - 1 : at;
}

type Hop = AflTradeStoryLineageAsset['hops'][number];

/** Onward trades sit just before the draft of their year, or before that year's season end. */
function onwardColumnOf(
  columns: readonly TreeColumn[],
  after: readonly Hop[],
  draft: AflTradeStoryAssetPoint | null
): number | null {
  if (after.length === 0) return null;
  const year = after[0]!.year;
  return columnAt(columns, {
    kind: draft && draft.checkpoint.season === year ? 'draft' : 'season_end',
    season: year,
  });
}

/** Who holds the lane from each column: this trade's club, then the last onward club. */
function spansOf(
  thisHop: Hop,
  after: readonly Hop[],
  onwardColumn: number | null,
  draftColumn: number | null,
  startsAsPick: boolean
): TreeSpan[] {
  const spans: TreeSpan[] = [
    { from: -1, clubId: thisHop.clubId, clubName: thisHop.clubName, pick: startsAsPick },
  ];
  if (onwardColumn !== null) {
    const last = after.at(-1)!;
    spans.push({
      from: onwardColumn,
      clubId: last.clubId,
      clubName: last.clubName,
      pick: startsAsPick,
    });
  }
  if (draftColumn !== null && startsAsPick)
    spans.push({ ...spans.at(-1)!, from: draftColumn, pick: false });
  return spans.sort((left, right) => left.from - right.from);
}

/** Where a lane stops early: its stint closed, or the pick was not used. */
function endOf(
  columns: readonly TreeColumn[],
  line: readonly AflTradeStoryAssetPoint[]
): Pick<TreeLane, 'endColumn' | 'endReason'> {
  const closed = line.find(({ state }) => state === 'closed');
  if (closed) return { endColumn: columnAt(columns, closed.checkpoint), endReason: 'closed' };
  const notUsed = line.find(({ state }) => state === 'not_used');
  if (notUsed) return { endColumn: columnAt(columns, notUsed.checkpoint), endReason: 'not_used' };
  return { endColumn: null, endReason: null };
}

function playerOf(asset: AflTradeStoryLineageAsset, receiverId: string): TreeLane['player'] {
  const outcome = asset.outcome;
  if (outcome.kind !== 'player' && outcome.kind !== 'bid_share') return null;
  return {
    name: outcome.playerName,
    clubName: outcome.clubName,
    away: outcome.clubId !== receiverId,
  };
}

function viaOf(before: readonly Hop[]): string | null {
  if (before.length === 0) return null;
  return before.length === 1 ? `via a ${before[0]!.year} trade` : `via ${before.length} trades`;
}

function lane(
  columns: readonly TreeColumn[],
  asset: AflTradeStoryLineageAsset,
  bases: ReadonlyMap<string, BidBasis>
): TreeLane {
  const thisHop = asset.hops.find(({ relation }) => relation === 'this')!;
  const before = asset.hops.filter(({ relation }) => relation === 'before');
  const after = asset.hops.filter(({ relation }) => relation === 'after');
  const startsAsPick = asset.line[0]?.state === 'pick';
  const draft = draftPoint(asset.line);
  const draftColumn = draft ? columnAt(columns, draft.checkpoint) : null;
  const onwardColumn = onwardColumnOf(columns, after, draft);
  const used =
    draft && draft.checkpoint.kind === 'draft' && draft.state !== 'not_used'
      ? { column: draftColumn!, selection: draft.selectionNumber }
      : null;
  const { outcome } = asset;
  const bid =
    used && outcome.kind === 'bid_share'
      ? {
          ...used,
          share: outcome.share,
          basis: bases.get(asset.assetId) ?? bases.get(outcome.playerId) ?? null,
        }
      : null;
  return {
    asset,
    label: startsAsPick ? laneLabel(asset.label) : asset.label,
    via: viaOf(before),
    receiverId: thisHop.clubId,
    spans: spansOf(thisHop, after, onwardColumn, draftColumn, startsAsPick),
    onward:
      onwardColumn === null
        ? null
        : {
            beforeColumn: onwardColumn,
            clubNames: after.map(({ clubName }) => clubName),
            years: after.map(({ year }) => year),
          },
    drafted: bid ? null : used,
    bid,
    ...endOf(columns, asset.line),
    player: playerOf(asset, thisHop.clubId),
    value: knownPav(asset.value),
    latest: asset.line.at(-1) ?? null,
  };
}

const CHECKPOINT_WORD = { trade: 'Trade', draft: 'Draft', season_end: 'End of' } as const;

/**
 * The rail's series is the trade's own net (`nets.tradeAlone`), the number the rest of the trade page
 * gives, read from the upper club's side: for two clubs one club's net is the other's, negated.
 */
function marginOf(
  story: AflTradeStory,
  groups: readonly TreeGroup[],
  columns: readonly TreeColumn[]
): TreeMargin | null {
  if (story.trade.clubs.length !== 2 || groups.length !== 2) return null;
  const [upper, lower] = groups as readonly [TreeGroup, TreeGroup];
  const net = story.nets.tradeAlone.find(({ clubId }) => clubId === upper.clubId);
  if (!net || net.line.length === 0) return null;
  return {
    upper: upper.clubName,
    lower: lower.clubName,
    upperId: upper.clubId,
    lowerId: lower.clubId,
    points: net.line.map(({ checkpoint, net: value, pendingCount }, at) => ({
      label: `${CHECKPOINT_WORD[checkpoint.kind]} ${checkpoint.season}`,
      value,
      pendingCount,
      tooEarly: tooEarlyAt(story.nets.tradeAlone, at),
      column: checkpoint.kind === 'trade' ? -1 : columnAt(columns, checkpoint),
    })),
  };
}

/**
 * The tree: a group per club of the trade, its lanes biggest value first. `bidMatches` name why each
 * spent pick's club could match its bid; without them a bid lane still shows its share.
 */
export function tradeTree(
  story: AflTradeStory,
  bidMatches: readonly AflTradePageBidMatch[] = []
): TradeTree {
  const columns = columnsOf(story);
  // By spent pick, and by nominee: some spent picks carry another id for the same pick than the
  // value line does (11 of 107 in bundle f9d841e0), but the reason a club could match is the player's.
  const bases = new Map<string, BidBasis>();
  for (const { match } of bidMatches) {
    for (const { pickId } of match.spentPicks) if (pickId !== null) bases.set(pickId, match.basis);
    if (match.nominee) bases.set(match.nominee.playerId, match.basis);
  }
  const lanes = story.lineage.assets.map((asset) => lane(columns, asset, bases));
  const groups = story.trade.clubs.map((club) => {
    const own = lanes
      .filter(({ receiverId }) => receiverId === club.clubId)
      .sort((left, right) => (right.value ?? -Infinity) - (left.value ?? -Infinity));
    const sum = (rows: readonly TreeLane[]) =>
      rows.reduce((total, row) => total + (row.value ?? 0), 0);
    return {
      clubId: club.clubId,
      clubName: club.clubName,
      lanes: own,
      kept: sum(own.filter(({ player }) => !player?.away)),
      elsewhere: sum(own.filter(({ player }) => player?.away)),
    };
  });
  const shown = groups.filter(({ lanes: rows }) => rows.length > 0);
  return {
    columns,
    groups: shown,
    scale: pavScale(Math.max(1, ...lanes.map(({ value }) => value ?? 0))),
    margin: marginOf(story, shown, columns),
  };
}
