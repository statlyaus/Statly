export interface WatchlistItem {
  id: string;
  playerId: string;
  priority: number;
  notes?: string;
  player: {
    id: string;
    name: string;
    position: string;
    club: string;
  };
}

export interface PreDraftQueueItem {
  id: string;
  playerId: string;
  rank: number;
  notes?: string;
  player: {
    id: string;
    name: string;
    position: string;
    club: string;
  };
}
