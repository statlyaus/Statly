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

/** Row for `clubs/{slug}/tradeRefs` in UIs/APIs (no Firestore-only fields). Safe to pass to client components. */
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
