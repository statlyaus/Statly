import 'server-only';

import { matchesFreeAgentFilters, listFreeAgentPositions } from '@/lib/waivers/freeAgentOrder';
import { prisma } from '@/lib/prisma';
import { findActiveSeasonDraft } from '@/server/draft/activeSeasonDraft';
import { calculateStatlyZScores } from '@/server/draft/readModels/draftPlayerReadModel';
import { normalizeCategoryDirections } from '@/server/leagues/categoryDirections';
import { loadKeptPlayers } from '@/server/leagues/keptPlayers';
import { getLeagueMembershipAccess } from '@/server/leagues/membership';
import { getTransactionWindow } from '@/server/leagues/transactionWindow';
import { getPlayerDetail } from '@/server/players/getPlayerDetail';
import { listPoolPlayers, listStatSeasons } from '@/server/players/playerPoolReadModel';
import {
  buildLeaguePlayerStatDataset,
  projectLeaguePlayerStatLine,
} from '@/server/players/readModels/leaguePlayerStatReadModel';
import { getLeagueRosterCapacity } from '@/server/rosters/rosterCapacity';
import { loadWaiverOnlyHolds } from '@/server/waivers/waiverOnlyPlayers';
import {
  isFantasyCategoryKey,
  normalizeFantasyCategoryKeys,
  REAL_DATA_NINE_CATEGORY_PRESET,
} from '@/types/fantasyCategories';
import type { LeagueCategoryColumnDto, LeaguePlayerStatLineDto } from '@/types/leaguePlayerStats';

/**
 * The AFL player pool as one league sees it: who has each player, and their averages in the
 * categories the league scores. Every read checks the caller's active membership first.
 */

export type LeaguePlayerStatus =
  | { kind: 'free_agent' }
  /** Won only by a claim. `decidedAt` is the first waiver run that can award them. */
  | { kind: 'waivers'; decidedAt: string }
  | { kind: 'owned'; memberId: string; teamName: string }
  | { kind: 'yours' };

export interface LeaguePlayerRow {
  id: string;
  name: string;
  club: string;
  position: string;
  gamesPlayed: number;
  /** Per-game averages for the season, by category. */
  averages: LeaguePlayerStatLineDto['values'];
  status: LeaguePlayerStatus;
}

export interface LeaguePlayersPage {
  season: number | null;
  /** The league's scoring categories, in its order. */
  columns: LeagueCategoryColumnDto[];
  /** Every position in the pool, for the filter. */
  positions: string[];
  total: number;
  players: LeaguePlayerRow[];
  /** Where the next page starts, or null on the last one. */
  nextOffset: number | null;
  /** Present while adds, claims and trades are closed to the caller: why, and when they open. */
  closedReason?: string;
}

export interface LeaguePlayerDetail {
  id: string;
  name: string;
  club: string;
  position: string;
  columns: LeagueCategoryColumnDto[];
  /** Newest first. Empty for a player with no recorded matches. */
  seasons: Array<{ season: number; gamesPlayed: number; averages: LeaguePlayerRow['averages'] }>;
  status: LeaguePlayerStatus;
  /** The caller's own roster, so a full one asks for a drop before the add is sent. */
  yourRoster: { count: number; capacity: number };
  closedReason?: string;
}

export class LeaguePlayersError extends Error {
  constructor(
    message: string,
    public readonly status: 403 | 404
  ) {
    super(message);
    this.name = 'LeaguePlayersError';
  }
}

export const PLAYER_AVAILABILITY_FILTERS = ['free_agent', 'waivers', 'owned'] as const;
type PlayerAvailabilityFilter = (typeof PLAYER_AVAILABILITY_FILTERS)[number];

interface LeaguePlayersQuery {
  search?: string;
  position?: string;
  availability?: PlayerAvailabilityFilter;
  /** `value` (the league's own Statly Z, best first), `name`, or one of the league's categories. */
  sort?: string;
  offset?: number;
  limit?: number;
}

export const DEFAULT_PLAYERS_PAGE = 50;
export const MAX_PLAYERS_PAGE = 100;

export async function loadLeaguePlayers(
  leagueId: string,
  userId: string,
  query: LeaguePlayersQuery = {}
): Promise<LeaguePlayersPage> {
  const league = await requireLeague(leagueId, userId);
  const [season = null] = await listStatSeasons();
  const pool = await listPoolPlayers({ season });
  const dataset = buildLeaguePlayerStatDataset(pool, {
    categories: league.categories,
    categoryDirections: league.categoryDirections,
    season,
  });
  const statuses = await loadLeaguePlayerStatuses(
    league,
    pool.map((player) => player.id)
  );

  const rows = pool.map((player): LeaguePlayerRow => {
    const line = dataset.playersById[player.id];
    return {
      id: player.id,
      name: player.name,
      club: player.team ?? '',
      position: player.position ?? '',
      gamesPlayed: line?.gamesPlayed ?? 0,
      averages: line?.values ?? {},
      status: statuses.get(player.id) ?? { kind: 'free_agent' },
    };
  });

  const matching = rows
    .filter(
      (row) =>
        matchesFreeAgentFilters(row, { search: query.search, position: query.position }) &&
        matchesAvailability(row.status, query.availability)
    )
    .sort(compareRows(query.sort, dataset.columns, rows));
  const offset = query.offset ?? 0;
  const end = offset + (query.limit ?? DEFAULT_PLAYERS_PAGE);

  return {
    season,
    columns: dataset.columns,
    positions: listFreeAgentPositions(rows),
    total: matching.length,
    players: matching.slice(offset, end),
    nextOffset: end < matching.length ? end : null,
    ...league.closed,
  };
}

export async function loadLeaguePlayer(
  leagueId: string,
  userId: string,
  requestedPlayerId: string
): Promise<LeaguePlayerDetail> {
  const league = await requireLeague(leagueId, userId);
  const player = await getPlayerDetail(requestedPlayerId);
  if (!player) throw new LeaguePlayersError('Player not found', 404);

  const [statuses, count] = await Promise.all([
    loadLeaguePlayerStatuses(league, [player.id]),
    prisma.leagueRosterPlayer.count({ where: { leagueId, memberId: league.memberId } }),
  ]);
  const { columns } = buildLeaguePlayerStatDataset([player], {
    categories: league.categories,
    categoryDirections: league.categoryDirections,
  });

  return {
    id: player.id,
    name: player.name,
    club: player.team ?? '',
    position: player.position ?? '',
    columns,
    seasons: (player.availableStatSeasons ?? []).map((season) => {
      const line = projectLeaguePlayerStatLine(player, league.categories, season);
      return { season, gamesPlayed: line.gamesPlayed, averages: line.values };
    }),
    status: statuses.get(player.id) ?? { kind: 'free_agent' },
    yourRoster: { count, capacity: league.rosterCapacity },
    ...league.closed,
  };
}

export interface LeagueOwnership {
  /** The league takes adds, claims and trades from the caller now. */
  open: boolean;
  /** Players somebody has or who are on waivers. Everyone else is unowned. */
  statuses: Record<string, Exclude<LeaguePlayerStatus, { kind: 'free_agent' }>>;
}

/** Who has each player in one league. Members only. */
export async function loadLeagueOwnership(
  leagueId: string,
  userId: string,
  playerIds: string[]
): Promise<LeagueOwnership> {
  const league = await requireLeague(leagueId, userId);
  const statuses: LeagueOwnership['statuses'] = {};
  for (const [playerId, status] of await loadLeaguePlayerStatuses(league, playerIds)) {
    if (status.kind !== 'free_agent') statuses[playerId] = status;
  }
  return { open: !league.closed.closedReason, statuses };
}

type LeagueContext = Awaited<ReturnType<typeof requireLeague>>;

async function requireLeague(leagueId: string, userId: string) {
  const access = await getLeagueMembershipAccess(leagueId, userId);
  if (!access.isMember || !access.memberId) {
    throw new LeaguePlayersError('League membership required', 403);
  }
  const memberId = access.memberId;
  const [league, window] = await Promise.all([
    prisma.league.findUnique({
      where: { id: leagueId },
      select: {
        categoriesJson: true,
        settings: { select: { categoryDirectionsJson: true, rosterSize: true, benchSize: true } },
      },
    }),
    // The guard the add, claim and trade routes ask, so no screen offers a move they will refuse.
    getTransactionWindow(leagueId, prisma, { memberId }),
  ]);
  if (!league) throw new LeaguePlayersError('League not found', 404);

  const categories = normalizeFantasyCategoryKeys(
    league.categoriesJson,
    REAL_DATA_NINE_CATEGORY_PRESET
  );
  return {
    leagueId,
    memberId,
    categories,
    categoryDirections: normalizeCategoryDirections(
      categories,
      league.settings.categoryDirectionsJson
    ),
    rosterCapacity: getLeagueRosterCapacity(league.settings),
    // BR-12: inside its exclusive window the Bloodsucker takes anyone unowned, held or not.
    ignoresWaivers: window.open && window.bloodsuckerExclusive === true,
    closed: window.open ? {} : { closedReason: window.reason },
  };
}

/** Who has each of these players. A player missing from the map is a free agent. */
export async function loadLeaguePlayerStatuses(
  {
    leagueId,
    memberId,
    ignoresWaivers,
  }: Pick<LeagueContext, 'leagueId' | 'memberId' | 'ignoresWaivers'>,
  playerIds: string[]
): Promise<Map<string, LeaguePlayerStatus>> {
  const [rosters, draft, kept, holds] = await Promise.all([
    prisma.leagueRosterPlayer.findMany({
      where: { leagueId, playerId: { in: playerIds } },
      select: { playerId: true, memberId: true, member: { select: { teamName: true } } },
    }),
    // Picks reach the roster table only when the draft completes, so until then they decide it.
    findActiveSeasonDraft(prisma, leagueId, {
      status: true,
      picks: {
        where: { playerId: { in: playerIds } },
        select: { playerId: true, memberId: true, member: { select: { teamName: true } } },
      },
    }),
    loadKeptPlayers(prisma, { leagueIds: [leagueId], playerIds }),
    ignoresWaivers ? [] : loadWaiverOnlyHolds(prisma, { leagueIds: [leagueId], playerIds }),
  ]);

  const statuses = new Map<string, LeaguePlayerStatus>();
  // Soonest first, so the first hold on a player is the run that decides them.
  for (const hold of [...holds].sort((a, b) => +a.processingAt - +b.processingAt)) {
    if (!statuses.has(hold.playerId)) {
      statuses.set(hold.playerId, {
        kind: 'waivers',
        decidedAt: hold.processingAt.toISOString(),
      });
    }
  }
  const picks = draft && draft.status !== 'COMPLETED' ? draft.picks : [];
  for (const owned of [...kept, ...picks, ...rosters]) {
    if (!owned.playerId) continue;
    statuses.set(
      owned.playerId,
      owned.memberId === memberId
        ? { kind: 'yours' }
        : { kind: 'owned', memberId: owned.memberId, teamName: owned.member.teamName }
    );
  }
  return statuses;
}

function matchesAvailability(
  status: LeaguePlayerStatus,
  filter: PlayerAvailabilityFilter | undefined
): boolean {
  if (!filter) return true;
  if (filter === 'owned') return status.kind === 'owned' || status.kind === 'yours';
  return status.kind === filter;
}

/** Best first in the league's own direction. Ties and unrecorded stats fall back to name, then id. */
function compareRows(
  sort: string | undefined,
  columns: readonly LeagueCategoryColumnDto[],
  rows: readonly LeaguePlayerRow[]
): (left: LeaguePlayerRow, right: LeaguePlayerRow) => number {
  const byName = (left: LeaguePlayerRow, right: LeaguePlayerRow) =>
    left.name.localeCompare(right.name) || left.id.localeCompare(right.id);
  if (sort === 'name') return byName;

  const column = isFantasyCategoryKey(sort) && columns.find((entry) => entry.key === sort);
  if (column) {
    const worst = column.direction === 'LOW_WINS' ? Infinity : -Infinity;
    const sign = column.direction === 'LOW_WINS' ? 1 : -1;
    const value = (row: LeaguePlayerRow) => row.averages[column.key] ?? worst;
    return (left, right) =>
      value(left) === value(right) ? byName(left, right) : sign * (value(left) - value(right));
  }

  const scores = calculateStatlyZScores(
    rows
      .filter((row) => row.gamesPlayed > 0)
      .map((row) => ({
        id: row.id,
        stats: Object.fromEntries(
          Object.entries(row.averages).filter(
            (entry): entry is [string, number] => entry[1] !== null
          )
        ),
      })),
    columns.map((entry) => entry.key),
    Object.fromEntries(columns.map((entry) => [entry.key, entry.direction]))
  );
  const score = (row: LeaguePlayerRow) => scores.get(row.id)?.score ?? -Infinity;
  return (left, right) =>
    score(left) === score(right) ? byName(left, right) : score(right) - score(left);
}
