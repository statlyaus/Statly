import type {
  AflTradeValueBearingSummary,
  AflTradeValueListResponse,
  AflTradeValueSummary,
} from '@/types/aflTradeIntelligence';

export type DraftTradeHeader = {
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
};

export type DraftTradeParty = {
  id: string;
  clubName: string;
  assetsRaw: string;
  rowOrder: number;
  expected: number | null;
  actual: number | null;
};

export type DraftTradeAsset = {
  id: string;
  clubSlug: string;
  assetIndex: number;
  clubName: string;
  assetType: 'player' | 'pick' | 'future_pick' | 'unknown';
  assetText: string;
  playerName: string | null;
  draftedPlayer: string | null;
  games: number | null;
};

export type DraftTradeDetailData = {
  trade: DraftTradeHeader;
  parties: DraftTradeParty[];
  assets: DraftTradeAsset[];
};

export type ClubReceiveSummary = {
  clubSlug: string;
  clubName: string;
  assetCount: number;
  playerCount: number;
  pickCount: number;
  futurePickCount: number;
};

export type ApiSuccessResponse<T> = {
  success: true;
  data: T;
  timestamp: string;
};

export type DraftTradesExplorerProps = {
  year: number;
  yearOptions: number[];
  trades: DraftTradeHeader[];
  /** RSC snapshot of the URL query — must match the request so SSR and first client paint agree (useSearchParams differs on the server). */
  initialSearchString: string;
  atTradeValueResponse: AflTradeValueListResponse | null;
  currentValueResponse: AflTradeValueListResponse | null;
};

export const detailCache = new Map<string, DraftTradeDetailData>();
export const detailRequestCache = new Map<string, Promise<DraftTradeDetailData>>();

export function normalizeQuery(value: string): string {
  return value.trim().toLowerCase();
}

export function isValueBearingSummary(
  valuation: AflTradeValueSummary
): valuation is AflTradeValueBearingSummary {
  return 'clubValues' in valuation;
}

export function buildClubOptions(
  trades: DraftTradeHeader[]
): Array<{ slug: string; name: string }> {
  const map = new Map<string, string>();
  for (const trade of trades) {
    trade.clubSlugs.forEach((slug, index) => {
      map.set(slug, trade.clubNames[index] ?? slug);
    });
  }
  return Array.from(map.entries())
    .map(([slug, name]) => ({ slug, name }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function summarizeTrade(trade: DraftTradeHeader): string {
  const clubs = trade.clubNames.join(', ');
  return `${clubs} • ${trade.partyCount} parties • ${trade.assetCount} assets`;
}

export function tradeTypeBadges(trade: DraftTradeHeader): string[] {
  const badges: string[] = [];
  if (trade.hasPlayers) badges.push('Players');
  if (trade.hasPicks) badges.push('Picks');
  if (trade.hasFuturePicks) badges.push('Future');
  return badges;
}

export function tradeTypeBadgeTone(label: string): 'neutral' | 'muted' {
  // Trade types are categories, not results, so they share the neutral tone; the label carries
  // the meaning.
  return label === 'Players' || label === 'Picks' || label === 'Future' ? 'neutral' : 'muted';
}

export function filterBadgeTone(kind: 'meta' | 'club' | 'type' | 'query'): 'brand' | 'neutral' {
  return kind === 'club' ? 'brand' : 'neutral';
}

export function fallbackClubSlug(clubName: string): string {
  return clubName.trim().toLowerCase().replace(/\s+/g, '-');
}

export function isInteractiveTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return Boolean(
    target.closest(
      'a, button, input, select, textarea, label, [role="button"], [data-no-row-toggle]'
    )
  );
}

export function updateSearchParam(
  params: URLSearchParams,
  key: string,
  value: string | null
): URLSearchParams {
  const next = new URLSearchParams(params.toString());
  if (!value) {
    next.delete(key);
  } else {
    next.set(key, value);
  }
  return next;
}

export function summarizeClubReceives(detail: DraftTradeDetailData): ClubReceiveSummary[] {
  const grouped = new Map<string, ClubReceiveSummary>();
  for (const asset of detail.assets) {
    const key = asset.clubSlug || asset.clubName || 'unknown';
    const current = grouped.get(key) ?? {
      clubSlug: asset.clubSlug || key,
      clubName: key,
      assetCount: 0,
      playerCount: 0,
      pickCount: 0,
      futurePickCount: 0,
    };
    if (current.clubName === key && asset.clubName) {
      current.clubName = asset.clubName;
    }
    current.assetCount += 1;
    if (asset.assetType === 'player') current.playerCount += 1;
    if (asset.assetType === 'pick') current.pickCount += 1;
    if (asset.assetType === 'future_pick') current.futurePickCount += 1;
    grouped.set(key, current);
  }

  return Array.from(grouped.values()).sort((a, b) => a.clubName.localeCompare(b.clubName));
}

export function formatReceiveSummary(summary: ClubReceiveSummary): string {
  const bits: string[] = [];
  if (summary.playerCount > 0)
    bits.push(`${summary.playerCount} player${summary.playerCount === 1 ? '' : 's'}`);
  if (summary.pickCount > 0)
    bits.push(`${summary.pickCount} pick${summary.pickCount === 1 ? '' : 's'}`);
  if (summary.futurePickCount > 0) {
    bits.push(`${summary.futurePickCount} future pick${summary.futurePickCount === 1 ? '' : 's'}`);
  }
  if (bits.length === 0)
    bits.push(`${summary.assetCount} asset${summary.assetCount === 1 ? '' : 's'}`);
  return bits.join(', ');
}

export function formatClubLabel(
  slug: string,
  options: Array<{ slug: string; name: string }>
): string {
  return options.find((option) => option.slug === slug)?.name ?? slug;
}

export function isDraftTradeDetail(value: unknown): value is DraftTradeDetailData {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as {
    trade?: { title?: unknown; seqInYear?: unknown; year?: unknown };
    parties?: unknown;
    assets?: unknown;
  };
  return (
    !!candidate.trade &&
    typeof candidate.trade.title === 'string' &&
    typeof candidate.trade.seqInYear === 'number' &&
    typeof candidate.trade.year === 'number' &&
    Array.isArray(candidate.parties) &&
    Array.isArray(candidate.assets)
  );
}

export function extractTradeDetail(payload: unknown): DraftTradeDetailData | null {
  if (isDraftTradeDetail(payload)) {
    return payload;
  }

  if (payload && typeof payload === 'object') {
    const wrapped = payload as Partial<ApiSuccessResponse<unknown>>;
    if (wrapped.success === true && isDraftTradeDetail(wrapped.data)) {
      return wrapped.data;
    }
  }

  return null;
}

export async function requestTradeDetail(tradeId: string): Promise<DraftTradeDetailData> {
  const cached = detailCache.get(tradeId);
  if (cached) {
    return cached;
  }

  const inFlight = detailRequestCache.get(tradeId);
  if (inFlight) {
    return inFlight;
  }

  const request = fetch(`/api/draft-trades/${tradeId}`, { method: 'GET' })
    .then(async (response) => {
      if (!response.ok) {
        throw new Error(`Request failed (${response.status})`);
      }
      const json = (await response.json()) as unknown;
      const detail = extractTradeDetail(json);
      if (!detail) {
        throw new Error('Unexpected trade detail response');
      }
      detailCache.set(tradeId, detail);
      return detail;
    })
    .finally(() => {
      detailRequestCache.delete(tradeId);
    });

  detailRequestCache.set(tradeId, request);
  return request;
}
