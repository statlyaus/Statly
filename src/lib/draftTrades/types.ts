// Public draft-trade read shapes. The live archive serves them from PostgreSQL (postgres.ts, read.ts).
import type { DraftClubListItem, DraftClubTradeRefRow } from './contracts';

export interface DraftTradeListItem {
  tradeId: string;
  year: number;
  seqInYear: number;
  title: string;
  clubSlugs: string[];
  clubNames: string[];
  partyCount: number;
  assetCount: number;
  hasPlayers: boolean;
  hasPicks: boolean;
  hasFuturePicks: boolean;
  receivesByClub: Array<{
    clubSlug: string;
    clubName: string;
    assetCount: number;
    playerCount: number;
    pickCount: number;
    futurePickCount: number;
  }>;
}

export interface DraftTradePartyItem {
  id: string;
  tradeId: string;
  year: number;
  seqInYear: number;
  tradeTitle: string;
  clubSlug: string;
  clubName: string;
  rowOrder: number;
  assetsRaw: string;
  expected: number | null;
  actual: number | null;
}

export interface DraftTradeAssetItem {
  id: string;
  tradeId: string;
  year: number;
  clubSlug: string;
  clubName: string;
  assetIndex: number;
  assetType: 'player' | 'pick' | 'future_pick' | 'unknown';
  assetText: string;
  playerName: string | null;
  pick: {
    code: string | null;
    numberGiven: number | null;
    year: number | null;
    round: number | null;
    originalClub: string | null;
    numberActual: number | null;
  };
  draftedPlayer: string | null;
  games: number | null;
  note: string | null;
}

export interface DraftTradeDetail {
  trade: DraftTradeListItem;
  parties: DraftTradePartyItem[];
  assets: DraftTradeAssetItem[];
}

/** @deprecated Use `DraftClubTradeRefRow` from `./contracts` (client-safe). */
export type DraftClubTradeRefItem = DraftClubTradeRefRow;

export type { DraftClubListItem };
