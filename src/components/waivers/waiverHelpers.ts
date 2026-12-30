import {
  FANTASY_CATEGORIES,
  REAL_DATA_NINE_CATEGORY_PRESET,
  type FantasyCategoryKey,
  type PlayerStats,
} from '@/types/fantasyCategories';
import type { LeagueActivityItem } from '@/types/waivers';
import {
  defaultFreeAgentSortDir,
  type FreeAgentAvailability,
  type FreeAgentCategoryDirection,
  type FreeAgentSort,
  type FreeAgentSortDir,
} from '@/lib/waivers/freeAgentOrder';
import type { ClubRecord } from '@/components/league/noLosers/noLosersDisplay';

export type WaiverClaimStatus = 'pending' | 'successful' | 'failed' | 'cancelled';

export interface WaiverClaim {
  id: string;
  playerId: string;
  playerName: string;
  playerPosition: string;
  playerTeam: string;
  dropPlayerId?: string;
  dropPlayerName?: string;
  bidAmount?: number;
  priority: number;
  status: WaiverClaimStatus;
  submittedAt: Date;
  processedAt?: Date;
  /** The daily run that decides a pending claim. */
  settlesAt?: Date;
  /** Why a failed claim was not awarded; claims settled before this was kept have none. */
  reason?: string;
  userId: string;
  userName: string;
}

export interface PlayerOption {
  id: string;
  name: string;
  team?: string;
  club?: string;
  position?: string;
  ownership?: number;
  rosteredPct?: number;
  avgPoints?: number;
  averagePoints?: number;
  fantasyPoints?: number;
  gamesPlayed?: number;
  stats?: Partial<PlayerStats>;
  statsTotal?: Partial<PlayerStats>;
  /** Missing when he has no stats in the league's categories. */
  statlyZScore?: number;
  statlyZBreakdown?: Array<{ category: FantasyCategoryKey; value: number; zScore: number }>;
  statlyZMissingCategories?: FantasyCategoryKey[];
  injuryStatus?: 'healthy' | 'questionable' | 'injured' | 'out';
  injuryDetail?: string;
  injuryReturn?: string;
  /** No Losers leagues only: club season record and this round's game (BR-42). */
  noLosersClub?: WaiverNoLosersClub;
  /** True when the player is held on waivers; false when eligible for immediate Free-Agent Add. */
  waiverOnly?: boolean;
  waiverOnlyReason?: 'PENDING_CLAIM' | 'RECENT_DROP';
}

export interface WaiverTeamCategoryStanding {
  key: FantasyCategoryKey;
  label: string;
  average: number | null;
  leagueAverage: number | null;
  rank: number;
  lowWins: boolean;
}

export interface WaiverTeamCategoryProfile {
  roundsPlayed: number;
  teamCount: number;
  categories: WaiverTeamCategoryStanding[];
  weakCategories: FantasyCategoryKey[];
}

export interface WaiverNoLosersClub {
  record: ClubRecord;
  next: { aflRound: number; opponent: string | null; isHome: boolean | null; bye: boolean } | null;
}

/** BR-42: "Rd 5 v HAW · 8-3-0", facts only. */

// What the server reports after a claim submit: the stored claim, or why nothing was stored.
export type WaiverClaimSubmitResult =
  | {
      ok: true;
      claim: {
        id: string;
        playerName: string;
        bidAmount?: number;
        dropPlayerName?: string;
        settlesAt?: Date;
      };
    }
  | { ok: false; error: string };

export type ActivityFeedItem = LeagueActivityItem & {
  playerName?: string;
  dropPlayerName?: string;
  teamName?: string;
};

export interface WaiverBudgetState {
  currentBalance?: number;
  pendingBids?: number;
  pendingClaimsCount?: number;
  totalBudget?: number;
  waiverSystem?: string;
  waiverPriority?: number;
  // 'loading' until the first waiver snapshot answers; 'failed' when it never did.
  balanceStatus?: 'loading' | 'loaded' | 'failed';
  userTeamName?: string;
  minimumBid?: number;
}

export interface WaiverPlayerPool {
  availablePlayers?: PlayerOption[];
  rosterDropOptions?: PlayerOption[];
  selectedCategories?: FantasyCategoryKey[];
  categoryDirections?: Partial<Record<FantasyCategoryKey, FreeAgentCategoryDirection>>;
  teamCategoryProfile?: WaiverTeamCategoryProfile | null;
  initialPlayerId?: string | null;
  initialPosition?: string | null;
  loadingMorePlayers?: boolean;
  hasMorePlayers?: boolean;
  onLoadMorePlayers?: () => void;
  /** Free agents matching the search and position on every page, not only the loaded rows. */
  matchingTotal?: number;
  /** Every free agent in the league. */
  poolSize?: number;
  /** Every position in the pool, for the filter. */
  positions?: string[];
  /** Called with the search, position and order so the parent can ask for them over every free agent. */
  onSearchPlayers?: (query: string) => void;
  /** Where that search is up to. Until it is idle, the list is not the answer to the search box. */
  searchStatus?: 'idle' | 'searching' | 'failed';
  onRetrySearch?: () => void;
}

export interface WaiverClaimActions {
  onSubmitClaim?: (claim: Partial<WaiverClaim>) => Promise<WaiverClaimSubmitResult>;
  onAddFreeAgent?: (input: {
    playerId: string;
    playerName: string;
    dropPlayerId?: string;
    dropPlayerName?: string;
  }) => Promise<WaiverClaimSubmitResult>;
  onCancelClaim?: (id: string) => void;
}

export interface WaiverFAABSystemProps {
  budget?: WaiverBudgetState;
  playerPool?: WaiverPlayerPool;
  userClaims?: WaiverClaim[];
  activityItems?: ActivityFeedItem[];
  actions?: WaiverClaimActions;
  /** Adds and claims are closed for the league: list the players, offer no move. */
  closed?: boolean;
  timeZone?: string;
}

export type WaiverSortKey = FreeAgentSort;

/** The list request for search, filters and order; '' is the list the page opens with. */
export function waiverPlayersQuery(list: {
  search: string;
  position: string;
  availability?: FreeAgentAvailability;
  minGames?: number;
  sortBy: WaiverSortKey;
  sortDir?: FreeAgentSortDir;
  focusCategories?: readonly FantasyCategoryKey[];
}): string {
  const query = new URLSearchParams();
  if (list.search.trim()) query.set('playersSearch', list.search.trim());
  if (list.position !== 'ALL') query.set('playersPosition', list.position);
  if (list.availability && list.availability !== 'ALL') {
    query.set('playersAvailability', list.availability);
  }
  if (list.minGames && list.minGames > 0) {
    query.set('playersMinGames', String(list.minGames));
  }
  if (list.sortBy !== 'statlyZ') query.set('playersSort', list.sortBy);
  const defaultDir = defaultFreeAgentSortDir(list.sortBy);
  if (list.sortDir && list.sortDir !== defaultDir) {
    query.set('playersSortDir', list.sortDir);
  }
  if (list.focusCategories && list.focusCategories.length > 0) {
    query.set('playersFocus', list.focusCategories.join(','));
  }
  return query.toString();
}

export const PLAYER_COLUMN_WIDTH = 340;
// Phones get a narrower pinned Player column, as the draft board does; long names wrap in it.
export const MOBILE_PLAYER_COLUMN_WIDTH = 160;
export const GAMES_COLUMN_WIDTH = 68;
export const PROFILE_COLUMN_WIDTH = 112;
export const STAT_COLUMN_WIDTH = 88;
export const ACTIONS_COLUMN_WIDTH = 280;

export function normalizeCategories(
  selectedCategories: readonly FantasyCategoryKey[]
): FantasyCategoryKey[] {
  const seen = new Set<FantasyCategoryKey>();
  const normalized = selectedCategories.filter((category) => {
    if (!FANTASY_CATEGORIES[category] || seen.has(category)) return false;
    seen.add(category);
    return true;
  });

  return normalized.length > 0 ? normalized : [...REAL_DATA_NINE_CATEGORY_PRESET];
}

export function readPlayerTeam(player: PlayerOption): string {
  return player.team || player.club || '';
}

export function readPlayerRosteredPct(player: PlayerOption): number | null {
  if (typeof player.rosteredPct === 'number' && Number.isFinite(player.rosteredPct)) {
    return player.rosteredPct;
  }
  if (
    typeof player.ownership === 'number' &&
    Number.isFinite(player.ownership) &&
    player.ownership > 0
  ) {
    return player.ownership;
  }
  return null;
}

/**
 * Picks at most one extra badge per row (injury takes priority over top +Z standout), so Position +
 * Free-agent/Waivers + this badge never exceeds the style guide's 3-badge row maximum.
 */
export function formatPlayerExtraBadge(
  player: PlayerOption,
  focusCategories?: readonly FantasyCategoryKey[]
): { label: string; tone: 'neutral' | 'brand' } | null {
  if (player.injuryStatus && player.injuryStatus !== 'healthy') {
    const prefix =
      player.injuryStatus === 'out'
        ? 'Out'
        : player.injuryStatus === 'questionable'
          ? 'Test'
          : 'Injured';
    const label = player.injuryDetail ? `${prefix}: ${player.injuryDetail}` : prefix;
    return { label, tone: 'neutral' };
  }

  const breakdown = player.statlyZBreakdown ?? [];
  if (breakdown.length === 0) return null;
  const focusSet = focusCategories && focusCategories.length > 0 ? new Set(focusCategories) : null;
  const preferredPool = focusSet
    ? breakdown.filter((entry) => focusSet.has(entry.category) && entry.zScore >= 1)
    : [];
  const pool =
    preferredPool.length > 0 ? preferredPool : breakdown.filter((entry) => entry.zScore >= 1);
  if (pool.length === 0) return null;

  const best = [...pool].sort((a, b) => b.zScore - a.zScore)[0];
  if (!best) return null;
  const abbrev = FANTASY_CATEGORIES[best.category]?.abbrev ?? best.category;
  return { label: `+${best.zScore.toFixed(1)} ${abbrev}`, tone: 'brand' };
}

export function formatDropOptionLabel(option: PlayerOption): string {
  const team = readPlayerTeam(option);
  const z =
    typeof option.statlyZScore === 'number' && Number.isFinite(option.statlyZScore)
      ? `${option.statlyZScore > 0 ? '+' : ''}${option.statlyZScore.toFixed(2)} Z`
      : null;
  const parts = [option.position, team, z].filter(Boolean);
  return parts.length > 0 ? `${option.name} (${parts.join(' · ')})` : option.name;
}

export interface AddDropCategoryDelta {
  category: FantasyCategoryKey;
  abbrev: string;
  label: string;
  signedDelta: string;
  outcome: 'up' | 'down' | 'level';
  word: 'Up' | 'Down' | 'Level';
}

export function computeAddDropCategoryDeltas(
  addPlayer: PlayerOption,
  dropPlayer: PlayerOption,
  categories: readonly FantasyCategoryKey[],
  categoryDirections?: Partial<Record<FantasyCategoryKey, FreeAgentCategoryDirection>>
): AddDropCategoryDelta[] {
  const deltas: AddDropCategoryDelta[] = [];
  for (const category of categories) {
    const addValue = readCategoryAverage(addPlayer, category);
    const dropValue = readCategoryAverage(dropPlayer, category);
    if (addValue === null || dropValue === null) continue;

    const categoryMeta = FANTASY_CATEGORIES[category];
    const rawDiff = addValue - dropValue;
    const lowWins = categoryDirections?.[category] === 'LOW_WINS';
    const favourableDiff = lowWins ? dropValue - addValue : rawDiff;
    const decimals = categoryMeta.format === 'decimal' ? 2 : 1;
    const unit = categoryMeta.format === 'percentage' ? '%' : '';
    const magnitudeNumber = Number(Math.abs(rawDiff).toFixed(decimals));

    if (magnitudeNumber === 0) {
      deltas.push({
        category,
        abbrev: categoryMeta.abbrev ?? categoryMeta.shortLabel ?? categoryMeta.label,
        label: categoryMeta.label,
        signedDelta: `${(0).toFixed(decimals)}${unit}`,
        outcome: 'level',
        word: 'Level',
      });
      continue;
    }

    const outcome = favourableDiff > 0 ? 'up' : 'down';
    deltas.push({
      category,
      abbrev: categoryMeta.abbrev ?? categoryMeta.shortLabel ?? categoryMeta.label,
      label: categoryMeta.label,
      signedDelta: `${rawDiff > 0 ? '+' : '-'}${magnitudeNumber.toFixed(decimals)}${unit}`,
      outcome,
      word: outcome === 'up' ? 'Up' : 'Down',
    });
  }
  return deltas;
}

export function readCategoryAverage(
  player: PlayerOption,
  category: FantasyCategoryKey
): number | null {
  const value = player.stats?.[category];
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export function formatCategoryAverage(value: number | null, category: FantasyCategoryKey): string {
  if (value === null) return '-';

  const categoryData = FANTASY_CATEGORIES[category];
  if (categoryData.format === 'percentage') return `${value.toFixed(1)}%`;
  if (categoryData.format === 'decimal') return value.toFixed(2);
  return value.toFixed(1);
}

export function claimStatusLabel(status: WaiverClaimStatus): string {
  return status.charAt(0).toUpperCase() + status.slice(1);
}

export function getClaimStatusTone(status: WaiverClaimStatus): 'brand' | 'danger' | 'neutral' {
  if (status === 'successful') {
    return 'brand';
  }
  if (status === 'failed') {
    return 'danger';
  }
  return 'neutral';
}
