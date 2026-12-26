import {
  FANTASY_CATEGORIES,
  REAL_DATA_NINE_CATEGORY_PRESET,
  type FantasyCategoryKey,
  type PlayerStats,
} from '@/types/fantasyCategories';
import type { LeagueActivityItem } from '@/types/waivers';
import type { FreeAgentSort } from '@/lib/waivers/freeAgentOrder';
import type { ClubRecord } from '@/components/league/noLosers/noLosersDisplay';

export type WaiverClaimStatus = 'pending' | 'successful' | 'failed' | 'outbid' | 'cancelled';

export interface WaiverClaim {
  id: string;
  playerId: string;
  playerName: string;
  playerPosition: string;
  playerTeam: string;
  action: 'add' | 'drop' | 'trade';
  dropPlayerId?: string;
  dropPlayerName?: string;
  bidAmount?: number;
  priority: number;
  status: WaiverClaimStatus;
  submittedAt: Date;
  processedAt?: Date;
  /** The daily run that decides a pending claim. */
  settlesAt?: Date;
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
  avgPoints?: number;
  averagePoints?: number;
  fantasyPoints?: number;
  gamesPlayed?: number;
  stats?: Partial<PlayerStats>;
  statsTotal?: Partial<PlayerStats>;
  statlyZScore?: number;
  statlyZBreakdown?: Array<{ category: FantasyCategoryKey; value: number; zScore: number }>;
  statlyZMissingCategories?: FantasyCategoryKey[];
  /** No Losers leagues only: club season record and this round's game (BR-42). */
  noLosersClub?: WaiverNoLosersClub;
  /** True when the player is held on waivers; false when eligible for immediate Free-Agent Add. */
  waiverOnly?: boolean;
  waiverOnlyReason?: 'PENDING_CLAIM' | 'RECENT_DROP';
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
  initialPlayerId?: string | null;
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

/** The list request for a search, position and order; '' is the list the page opens with. */
export function waiverPlayersQuery(list: {
  search: string;
  position: string;
  sortBy: WaiverSortKey;
}): string {
  const query = new URLSearchParams();
  if (list.search.trim()) query.set('playersSearch', list.search.trim());
  if (list.position !== 'ALL') query.set('playersPosition', list.position);
  if (list.sortBy !== 'statlyZ') query.set('playersSort', list.sortBy);
  return query.toString();
}

export const PLAYER_COLUMN_WIDTH = 340;
// Phones get a narrower pinned Player column, as the draft board does; long names wrap in it.
export const MOBILE_PLAYER_COLUMN_WIDTH = 160;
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

export function readStatlyZ(player: PlayerOption): number | null {
  return typeof player.statlyZScore === 'number' && Number.isFinite(player.statlyZScore)
    ? player.statlyZScore
    : null;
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
