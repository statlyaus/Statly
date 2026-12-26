import { formatInjurySummary } from '@/lib/players/positionalVorp';
import type { DraftPlayer } from '@/types/draft';

export interface WatchlistItem {
  playerId: string;
  priority?: number;
  rank?: number;
  addedAt: string;
  notes?: string;
  player?: {
    id: string;
    name: string;
    position: string;
    club: string;
  };
}

export type WatchlistRow = {
  item: WatchlistItem;
  player: Pick<DraftPlayer, 'id' | 'name' | 'position' | 'club'> &
    Partial<
      Pick<
        DraftPlayer,
        | 'adp'
        | 'byeRounds'
        | 'injuryStatus'
        | 'injuryDetail'
        | 'injuryReturn'
        | 'isAvailable'
        | 'statlyZScore'
        | 'statlyZBreakdown'
        | 'statlyZMissingCategories'
      >
    >;
  draftablePlayer: DraftPlayer | null;
  order: number;
  isDrafted: boolean;
  isUnavailable: boolean;
  isQueued: boolean;
};

export function getWatchlistOrder(item: WatchlistItem, index: number): number {
  const explicitOrder = item.priority ?? item.rank;

  return typeof explicitOrder === 'number' && Number.isFinite(explicitOrder)
    ? explicitOrder
    : index + 1;
}

export function getAvailabilityLabel(row: WatchlistRow): string {
  if (row.isDrafted) return 'Drafted';
  if (row.isUnavailable) return 'Unavailable';

  return 'Available';
}

export function getAvailabilityClassName(row: WatchlistRow): string {
  if (row.isDrafted) {
    return 'border-destructive/30 bg-destructive/10 text-destructive-text';
  }

  if (row.isUnavailable) {
    return 'border-warning/50 bg-warning/20 text-foreground';
  }

  return 'border-success/40 bg-success-soft text-foreground';
}

export function getInjuryLabel(player: WatchlistRow['player']): string | null {
  if (player.injuryDetail || player.injuryReturn) {
    return formatInjurySummary(player);
  }
  if (player.injuryStatus === 'injured' || player.injuryStatus === 'out') return 'Injured';
  if (player.injuryStatus === 'questionable') return 'Questionable';

  return null;
}
