import type { MatchLog } from '@/types/matchLogs';

export type SortDirection = 'asc' | 'desc';

/** Every sortable column, in sort-menu order, with the one name each control shows for it. */
export const sortLabels = {
  season: 'Season',
  round: 'Round',
  opponent: 'Opponent',
  totalValue: 'Statly Z',
  goals: 'Goals',
  disposals: 'Disposals',
  marks: 'Marks',
  tackles: 'Tackles',
  clearances: 'Clearances',
  inside50s: 'Inside 50s',
  rebound50s: 'Rebound 50s',
  hitouts: 'Hit-outs',
} satisfies Partial<Record<keyof MatchLog, string>>;

export type SortField = keyof typeof sortLabels;

export interface MatchLogTableProps {
  matchLogs: MatchLog[];
  playerName: string;
  onRefresh: () => void;
}

export interface FilterState {
  searchTerm: string;
  minStatlyValue: string;
  maxStatlyValue: string;
}
