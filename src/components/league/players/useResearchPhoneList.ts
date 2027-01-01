import { useMemo, useState } from 'react';

import type { PlayerGridProps } from '@/components/draft/PlayerGrid';
import {
  filterResearchPlayers,
  isSeasonCachedLocally,
  projectPlayersForResearch,
  type ShortlistFilter,
  type StatDisplayBasis,
} from '@/components/draft/playerResearchModel';
import { sortDraftPlayers } from '@/components/draft/sortDraftPlayers';
import type { PlayerMovementFilter } from '@/lib/players/positionChange';
import type { ByeRoundFilter } from '@/lib/players/positionalVorp';
import { getTeamName } from '@/lib/teamLogos';
import type { FantasyCategoryKey } from '@/types/fantasyCategories';

import { PHONE_PAGE_SIZE, type ResearchListPreview } from './researchPreview';

const PAGE_SIZE = PHONE_PAGE_SIZE;

/**
 * The research filters a phone keeps behind its Filters button, and the rows they leave. The rules
 * are the player grid's own (`playerResearchModel`, `sortDraftPlayers`); only the paging differs.
 */
export function useResearchPhoneList({
  players,
  allPlayers = players,
  categoryDirections,
  vorpConfig,
  selection,
  filters,
  preview,
}: PlayerGridProps & { preview?: ResearchListPreview | null }) {
  const { searchQuery, positionFilter, sortBy, statSeason, statSeasons = [] } = filters;
  const { onSearchChange, onPositionFilterChange, onSortChange, onStatSeasonChange } = filters;
  const { ownershipFilter = 'ALL', onOwnershipFilterChange } = filters;
  const { queuedPlayerIds, watchedPlayerIds } = selection;

  const [club, setClub] = useState('ALL');
  const [movement, setMovement] = useState<PlayerMovementFilter>('ALL');
  const [bye, setBye] = useState<ByeRoundFilter>('ALL');
  const [minGames, setMinGames] = useState(0);
  const [shortlist, setShortlist] = useState<ShortlistFilter>('ALL');
  const [statBasis, setStatBasis] = useState<StatDisplayBasis>('perGame');
  const [punted, setPunted] = useState<FantasyCategoryKey[]>([]);
  const [reversed, setReversed] = useState(false);
  // A season already in the loaded rows is shown from them, with no request.
  const [cachedSeason, setCachedSeason] = useState<number | null>(null);
  const season = cachedSeason ?? statSeason ?? null;
  const pagingResetKey = JSON.stringify([
    searchQuery,
    positionFilter,
    club,
    movement,
    bye,
    minGames,
    shortlist,
    ownershipFilter,
    sortBy,
    reversed,
    season,
  ]);
  const [paging, setPaging] = useState({ key: pagingResetKey, count: PAGE_SIZE });
  if (paging.key !== pagingResetKey) {
    setPaging({ key: pagingResetKey, count: PAGE_SIZE });
  }
  const rowCount = paging.key === pagingResetKey ? paging.count : PAGE_SIZE;

  const pool = useMemo(
    () =>
      preview?.rows ??
      projectPlayersForResearch(allPlayers, {
        statSeason: season,
        puntedCategories: punted,
        vorpConfig,
      }),
    [allPlayers, preview, punted, season, vorpConfig]
  );
  const watchedIds = useMemo(() => new Set(watchedPlayerIds), [watchedPlayerIds]);
  const queuedIds = useMemo(() => new Set(queuedPlayerIds), [queuedPlayerIds]);
  const matches = useMemo(() => {
    if (preview) return preview.rows;
    const searched = new Set(players.map((player) => player.id));
    const narrowed = filterResearchPlayers(
      pool.filter((player) => searched.has(player.id)),
      {
        clubFilter: club,
        movementFilter: movement,
        byeFilter: bye,
        minGames,
        shortlistFilter: shortlist,
        watchedIds,
        queuedIds,
      }
    );
    return sortDraftPlayers(narrowed, sortBy, categoryDirections, { reverse: reversed, statBasis });
  }, [
    bye,
    categoryDirections,
    club,
    minGames,
    movement,
    players,
    pool,
    preview,
    queuedIds,
    reversed,
    shortlist,
    sortBy,
    statBasis,
    watchedIds,
  ]);

  const clubs = useMemo(
    () =>
      [
        ...new Set(allPlayers.map((player) => getTeamName(player.club.trim())).filter(Boolean)),
      ].sort((a, b) => a.localeCompare(b)),
    [allPlayers]
  );

  const byeRounds = useMemo(
    () =>
      [...new Set(allPlayers.flatMap((player) => player.byeRounds ?? []))]
        .filter((round) => round >= 11 && round <= 16)
        .sort((a, b) => a - b),
    [allPlayers]
  );

  const setCount = [
    positionFilter !== 'ALL',
    club !== 'ALL',
    movement !== 'ALL',
    bye !== 'ALL',
    minGames > 0,
    shortlist !== 'ALL',
    ownershipFilter !== 'ALL',
    punted.length > 0,
    sortBy !== 'statlyZ' || reversed,
    statBasis !== 'perGame',
    season !== null && statSeasons.length > 0 && season !== statSeasons[0],
  ].filter(Boolean).length;

  const changeSeason = (next: number) => {
    setCachedSeason(isSeasonCachedLocally(allPlayers, next, statSeasons) ? next : null);
    onStatSeasonChange?.(next);
  };

  const matchCount = preview?.total ?? matches.length;

  return {
    club,
    setClub,
    clubs,
    movement,
    setMovement,
    bye,
    setBye,
    byeRounds,
    minGames,
    setMinGames,
    shortlist,
    setShortlist,
    statBasis,
    setStatBasis,
    punted,
    togglePunt: (category: FantasyCategoryKey) =>
      setPunted((current) =>
        current.includes(category)
          ? current.filter((entry) => entry !== category)
          : [...current, category]
      ),
    resetPunts: () => setPunted([]),
    reversed,
    toggleReversed: () => setReversed((current) => !current),
    changeSort: (next: typeof sortBy) => {
      setReversed(false);
      onSortChange(next);
    },
    season,
    changeSeason,
    setCount,
    /** Back to nothing set, which here takes in the season and per-game choice. */
    reset: () => {
      onSearchChange('');
      onPositionFilterChange('ALL');
      onSortChange('statlyZ');
      setClub('ALL');
      setMovement('ALL');
      setBye('ALL');
      setMinGames(0);
      setShortlist('ALL');
      onOwnershipFilterChange?.('ALL');
      setPunted([]);
      setReversed(false);
      setStatBasis('perGame');
      if (statSeasons.length > 0 && season !== statSeasons[0]) changeSeason(statSeasons[0]);
    },
    pool,
    watchedIds,
    queuedIds,
    matchCount,
    rows: matches.slice(0, rowCount),
    nextRows: Math.min(PAGE_SIZE, Math.max(0, matchCount - rowCount)),
    showMore: () =>
      setPaging((current) => ({
        key: pagingResetKey,
        count: (current.key === pagingResetKey ? current.count : PAGE_SIZE) + PAGE_SIZE,
      })),
  };
}

export type ResearchPhoneListState = ReturnType<typeof useResearchPhoneList>;
