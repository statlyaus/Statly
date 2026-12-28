// Types for match log data used across components
export interface MatchLog {
  season?: number;
  round: number;
  opponent: string;
  goals?: number;
  disposals?: number;
  marks?: number;
  tackles?: number;
  clearances?: number;
  metresGained?: number;
  inside50s?: number;
  rebound50s?: number;
  hitouts?: number;
  intercepts?: number;
  goalAssists?: number;
  scoreInvolvements?: number;
  effectiveDisposals?: number;
  disposalEffPct?: number;
  contestedMarks?: number;
  contestedPossessions?: number;
  matchDate?: string | null;
  venue?: string | null;
  statlyZScore?: number | null;
  categoryZScores?: Record<string, number>;
  totalValue?: number | null;
}
