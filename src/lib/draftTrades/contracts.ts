export interface DraftClubDoc {
  clubSlug: string;
  clubName: string;
  tradeCount: number;
  partyCount: number;
  assetCount: number;
  firstYear: number | null;
  lastYear: number | null;
  importVersion: string;
  createdAt: unknown;
  updatedAt: unknown;
}

/** Club summary for directory UIs; safe for client components (no server-only deps). */
export type DraftClubListItem = Pick<
  DraftClubDoc,
  'clubSlug' | 'clubName' | 'tradeCount' | 'partyCount' | 'assetCount' | 'firstYear' | 'lastYear'
>;

/** Client-safe club trade reference row for UIs and APIs (no server-only fields). */
export type DraftClubTradeRefRow = {
  tradeId: string;
  year: number;
  seqInYear: number;
  title: string;
  clubSlug: string;
  clubName: string;
  assetsRaw: string;
  expected: number | null;
  actual: number | null;
};
