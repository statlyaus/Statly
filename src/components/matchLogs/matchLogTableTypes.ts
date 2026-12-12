import type { MatchLog } from '@/types/matchLogs';

export type SortDirection = 'asc' | 'desc';
export type SortField = keyof MatchLog;
export type QuickFilter = 'all' | 'withValue' | 'categoryData' | 'zeroValue';

export interface MatchLogTableProps {
  matchLogs: MatchLog[];
  playerName?: string;
  isLoading?: boolean;
  onRefresh?: () => void;
  onMatchSelect?: (matchLog: MatchLog) => void;
  className?: string;
  showAdvancedStats?: boolean;
  compact?: boolean;
}

export interface FilterState {
  searchTerm: string;
  minStatlyValue: string;
  maxStatlyValue: string;
  result: 'all' | 'W' | 'L' | 'D';
  minRound: string;
  maxRound: string;
}
