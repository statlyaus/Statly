import type {
  AflTradeStatlyClubGrade,
  AflTradeStatlyGradeResult,
} from '@/server/aflTradeIntelligence/valuation/statlyGradePolicy';
import type {
  AflTradeValueDetailResponse,
  AflTradeValueSummary,
} from '@/types/aflTradeIntelligence';

export type DraftTradeHeaderView = {
  tradeId: string;
  year: number;
  seqInYear: number;
  title: string;
  clubNames: string[];
};

export type DraftTradePartyView = {
  id: string;
  clubName: string;
  assetsRaw: string;
  rowOrder: number;
  expected: number | null;
  actual: number | null;
};

export type DraftTradeAssetView = {
  id: string;
  assetIndex: number;
  clubName: string;
  assetType: 'player' | 'pick' | 'future_pick' | 'unknown';
  assetText: string;
  playerName: string | null;
  draftedPlayer: string | null;
  games: number | null;
};

export type DraftTradeDetailView = {
  trade: DraftTradeHeaderView;
  parties: DraftTradePartyView[];
  assets: DraftTradeAssetView[];
};

export type DraftTradeDetailProps = {
  detail: DraftTradeDetailView;
  showOpenFullPageLink?: boolean;
  mode?: 'full' | 'inline';
  valueAnalysis?: AflTradeValueDetailResponse;
  statlyValues?: Readonly<{
    atTrade: AflTradeValueSummary;
    current: AflTradeValueSummary;
  }> | null;
};

export function assetTypeLabel(assetType: DraftTradeAssetView['assetType']): string {
  if (assetType === 'future_pick') return 'Future Pick';
  if (assetType === 'pick') return 'Pick';
  if (assetType === 'player') return 'Player';
  return 'Other';
}

/** Asset types are categories, not results, so they share the neutral tone. */
export function assetTypeBadgeTone(
  assetType: DraftTradeAssetView['assetType']
): 'neutral' | 'muted' {
  return assetType === 'player' || assetType === 'pick' || assetType === 'future_pick'
    ? 'neutral'
    : 'muted';
}

/**
 * Some feeds store the receiving column as e.g. "Essendon receives". Strip that suffix so we
 * do not render "Essendon receives receives" in card titles.
 */
function stripTrailingReceivesLabel(raw: string): string {
  const t = raw.trim();
  if (!t) return t;
  const stripped = t.replace(/\s+receives\s*$/i, '').trim();
  return stripped.length > 0 ? stripped : t;
}

function normalizedClubName(raw: string): string {
  return stripTrailingReceivesLabel(raw).trim().toLocaleLowerCase('en-AU');
}

export function gradeForClub(
  result: AflTradeStatlyGradeResult | null,
  clubName: string
): AflTradeStatlyClubGrade | null {
  if (!result) return null;
  const normalized = normalizedClubName(clubName);
  return result.clubs.find((club) => normalizedClubName(club.clubName) === normalized) ?? null;
}

export function groupAssetsByClub(
  assets: DraftTradeAssetView[]
): Array<{ displayClubName: string; assets: DraftTradeAssetView[] }> {
  const grouped = new Map<string, DraftTradeAssetView[]>();
  for (const asset of assets) {
    const raw = asset.clubName || 'Unknown';
    const displayClubName = stripTrailingReceivesLabel(raw);
    const mergeKey = displayClubName.toLowerCase() || 'unknown';
    const existing = grouped.get(mergeKey) ?? [];
    existing.push(asset);
    grouped.set(mergeKey, existing);
  }
  return Array.from(grouped.entries()).map(([, groupedAssets]) => {
    const firstRaw = groupedAssets[0]?.clubName || 'Unknown';
    return {
      displayClubName: stripTrailingReceivesLabel(firstRaw),
      assets: groupedAssets.slice().sort((a, b) => a.assetIndex - b.assetIndex),
    };
  });
}

export function splitAssetsByType(assets: DraftTradeAssetView[]): {
  players: DraftTradeAssetView[];
  picks: DraftTradeAssetView[];
  futurePicks: DraftTradeAssetView[];
  other: DraftTradeAssetView[];
} {
  const players: DraftTradeAssetView[] = [];
  const picks: DraftTradeAssetView[] = [];
  const futurePicks: DraftTradeAssetView[] = [];
  const other: DraftTradeAssetView[] = [];

  for (const asset of assets) {
    if (asset.assetType === 'player') {
      players.push(asset);
      continue;
    }
    if (asset.assetType === 'future_pick') {
      futurePicks.push(asset);
      continue;
    }
    if (asset.assetType === 'pick') {
      picks.push(asset);
      continue;
    }
    other.push(asset);
  }

  return { players, picks, futurePicks, other };
}

/** Same height for every block: avoids one section reading as “selected”. */
