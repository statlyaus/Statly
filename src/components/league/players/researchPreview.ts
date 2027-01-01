import {
  projectPlayersForResearch,
  resolveTransferSourceClub,
  type ProjectedResearchPlayer,
} from '@/components/draft/playerResearchModel';
import { sortDraftPlayers } from '@/components/draft/sortDraftPlayers';
import type { DraftPlayer } from '@/types/draft';

import type { LeaguePlayersApiPayload } from './LeaguePlayersResearchPanel';

/** How many players a phone lists at a time. */
export const PHONE_PAGE_SIZE = 25;

/** The phone list's first screen, ranked against every player though only these are sent. */
export interface ResearchListPreview {
  rows: ProjectedResearchPlayer[];
  total: number;
  keptCount: number;
}

/** What the page sends ahead of the full list: `players` holds only the coach's queue and watchlist. */
export type LeaguePlayersPreview = LeaguePlayersApiPayload & { preview: ResearchListPreview };

/** A shortlisted player without his past seasons, keeping the club they say he left. */
function withoutPastSeasons(player: DraftPlayer): ProjectedResearchPlayer {
  const { recentSeasons: _past, ...rest } = player;
  return { ...rest, previousClubForTransfer: resolveTransferSourceClub(player) ?? null };
}

/** Only what a row shows. */
function toRow(player: ProjectedResearchPlayer): ProjectedResearchPlayer {
  const { recentSeasons: _past, seasonTotals: _totals, statlyZBreakdown, ...row } = player;
  return {
    ...row,
    previousClubForTransfer: resolveTransferSourceClub(player) ?? null,
    // An empty one is how a row knows there is no Statly Z to show.
    ...(statlyZBreakdown?.length === 0 ? { statlyZBreakdown } : {}),
  };
}

/** The list exactly as the panel opens it: everyone not kept, best Statly Z first. */
export function buildResearchPreview(snapshot: LeaguePlayersApiPayload): LeaguePlayersPreview {
  const { players, keptPlayerIds, queuePlayerIds, watchedPlayerIds } = snapshot;
  const kept = new Set(keptPlayerIds);
  const shortlisted = new Set([...queuePlayerIds, ...watchedPlayerIds]);
  const listed = sortDraftPlayers(
    projectPlayersForResearch(players, {
      statSeason: snapshot.statSeason,
      vorpConfig: { teamCount: snapshot.teamCount, positionLimits: snapshot.positionLimits },
    }).filter((player) => !kept.has(player.id)),
    'statlyZ',
    snapshot.categoryDirections
  );
  return {
    ...snapshot,
    players: players.filter((player) => shortlisted.has(player.id)).map(withoutPastSeasons),
    preview: {
      rows: listed.slice(0, PHONE_PAGE_SIZE).map(toRow),
      total: listed.length,
      keptCount: players.length - listed.length,
    },
  };
}
