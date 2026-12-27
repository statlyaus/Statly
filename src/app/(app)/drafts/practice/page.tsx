import type { Metadata } from 'next';
import { unstable_cache } from 'next/cache';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';

import { publicPageMetadata } from '@/app/siteMetadata';
import PracticeDraftWorkspace from '@/components/draft/PracticeDraftWorkspace';
import { cn } from '@/lib/utils';
import { buttonStyles } from '@/components/ui/controlStyles';
import {
  PRACTICE_NINE_CATEGORIES,
  type PracticeCategoryKey,
  type PracticeDraftFormat,
  type PracticeDraftPlayer,
  type PracticeDraftPlayerStats,
  type PracticeLeaguePreset,
} from '@/lib/draft/practiceDraftEngine';
import { normalizeDraftPositionLimits } from '@/lib/draftSettings';
import { MAX_LEAGUE_TEAMS, MIN_LEAGUE_TEAMS } from '@/lib/leagues/leagueCapacity';
import { prisma } from '@/lib/prisma';
import { STATLY_FANTASY_ORIGIN } from '@/lib/statlyOrigins';
import { LISTED_AFL_MATCHES } from '@/server/etl/listedAflMatches';
import { getAuthenticatedUserIdFromServerContext } from '@/lib/serverAuth';
import { ACTIVE_SEASON_DRAFT, activeSeasonDraftOf } from '@/server/draft/activeSeasonDraft';
import { isActivePrismaMembership } from '@/server/leagues/activeMembership';
import { resolveCurrentStatsSeason } from '@/server/players/currentStatsSeason';
import { listPoolPlayers, listStatSeasons } from '@/server/players/playerPoolReadModel';
import { getCategoryRankings } from '@/server/rankings/getCategoryRankings';

export const metadata: Metadata = publicPageMetadata({
  title: 'Practice draft against bots',
  description: 'Draft a full AFL fantasy squad against bots. No account needed.',
  path: `${STATLY_FANTASY_ORIGIN}/drafts/practice`,
});

export const dynamic = 'force-dynamic';

const CLUB_NAME_ALIASES: Record<string, string> = {
  'Brisbane Lions': 'Brisbane',
  'GWS Giants': 'GWS',
  'Gold Coast Suns': 'Gold Coast',
  'Sydney Swans': 'Sydney',
  'Geelong Cats': 'Geelong',
  'Adelaide Crows': 'Adelaide',
  'West Coast Eagles': 'West Coast',
};

function normalizeClubKey(club: string): string {
  const trimmed = club.trim();
  return CLUB_NAME_ALIASES[trimmed] ?? trimmed;
}

function perGameFromPoolStats(
  stats: Record<string, number> | undefined,
  games: number,
  key: string
): number | null {
  if (!stats || games <= 0) return null;
  const total = stats[key];
  if (typeof total !== 'number' || !Number.isFinite(total)) return null;
  return total / games;
}

async function loadClubByeRounds(season: number | null): Promise<Map<string, number[]>> {
  const result = new Map<string, number[]>();
  if (season === null) return result;

  const matches = await prisma.aflMatch.findMany({
    where: { season, roundNumber: { gte: 1, lte: 24 }, ...LISTED_AFL_MATCHES },
    select: { roundNumber: true, homeTeam: true, awayTeam: true },
  });
  if (matches.length === 0) return result;

  const roundsPlayedByClub = new Map<string, Set<number>>();
  const allRounds = new Set<number>();
  for (const match of matches) {
    allRounds.add(match.roundNumber);
    for (const rawClub of [match.homeTeam, match.awayTeam]) {
      const club = normalizeClubKey(rawClub);
      const set = roundsPlayedByClub.get(club) ?? new Set<number>();
      set.add(match.roundNumber);
      roundsPlayedByClub.set(club, set);
    }
  }

  const sortedRounds = [...allRounds].sort((a, b) => a - b);
  for (const [club, played] of roundsPlayedByClub.entries()) {
    const byes = sortedRounds.filter((round) => !played.has(round));
    if (byes.length > 0) {
      result.set(club, byes);
    }
  }
  return result;
}

async function loadUpcomingClubByeRounds(
  statsSeason: number | null
): Promise<Map<string, number[]>> {
  if (statsSeason !== null) {
    const nextSeasonByes = await loadClubByeRounds(statsSeason + 1);
    if (nextSeasonByes.size > 0) return nextSeasonByes;
  }
  return loadClubByeRounds(statsSeason);
}

const loadPracticeDraftPool = unstable_cache(
  async (): Promise<{ players: PracticeDraftPlayer[]; statsSeason: number | null }> => {
    const [seasons, defaultSeason] = await Promise.all([
      listStatSeasons().catch(() => [] as number[]),
      resolveCurrentStatsSeason(),
    ]);
    const statsSeason = seasons[0] ?? defaultSeason ?? null;

    const [poolPlayers, rankingsResponse, byeRoundsByClub] = await Promise.all([
      listPoolPlayers({ season: statsSeason }),
      statsSeason !== null
        ? getCategoryRankings({
            season: statsSeason,
            categories: PRACTICE_NINE_CATEGORIES.map((cat) => cat.key),
          }).catch(() => ({ players: [] }))
        : Promise.resolve({ players: [] }),
      loadUpcomingClubByeRounds(statsSeason).catch(() => new Map<string, number[]>()),
    ]);

    const rankingById = new Map(
      rankingsResponse.players.map((entry) => [entry.playerId, entry] as const)
    );

    const merged = poolPlayers.map((player) => {
      const ranked = rankingById.get(player.id);
      const games = ranked?.games ?? player.games ?? 0;
      const stats = player.stats as Record<string, number> | undefined;
      const club = player.team ?? '';
      const perGame: PracticeDraftPlayerStats = {
        disposals: perGameFromPoolStats(stats, games, 'disposals'),
        goals: ranked?.categories.goals?.perGame ?? perGameFromPoolStats(stats, games, 'goals'),
        tackles:
          ranked?.categories.tackles?.perGame ?? perGameFromPoolStats(stats, games, 'tackles'),
        marks: perGameFromPoolStats(stats, games, 'marks'),
        hitouts: perGameFromPoolStats(stats, games, 'hitouts'),
        inside50s:
          ranked?.categories.inside50s?.perGame ?? perGameFromPoolStats(stats, games, 'inside50s'),
        intercepts:
          ranked?.categories.intercepts?.perGame ??
          perGameFromPoolStats(stats, games, 'intercepts'),
        contestedMarks:
          ranked?.categories.contestedMarks?.perGame ??
          perGameFromPoolStats(stats, games, 'contestedMarks'),
        rebound50s:
          ranked?.categories.rebound50s?.perGame ??
          perGameFromPoolStats(stats, games, 'rebound50s'),
        contestedPossessions:
          ranked?.categories.contestedPossessions?.perGame ??
          perGameFromPoolStats(stats, games, 'contestedPossessions'),
        effectiveDisposals:
          ranked?.categories.effectiveDisposals?.perGame ??
          perGameFromPoolStats(stats, games, 'effectiveDisposals'),
        scoreInvolvements:
          ranked?.categories.scoreInvolvements?.perGame ??
          perGameFromPoolStats(stats, games, 'scoreInvolvements'),
      };

      const categoryZ: Partial<Record<PracticeCategoryKey, number | null>> = ranked
        ? Object.fromEntries(
            PRACTICE_NINE_CATEGORIES.map((cat) => [
              cat.key,
              ranked.categories[cat.key]?.zScore ?? null,
            ])
          )
        : {};

      const byeRounds = byeRoundsByClub.get(normalizeClubKey(club)) ?? [];

      return {
        id: player.id,
        name: player.name,
        club,
        position: player.position ?? '',
        games,
        overall: ranked ? ranked.overall : null,
        rankSort: ranked ? ranked.rank : Number.MAX_SAFE_INTEGER,
        perGame,
        categoryZ,
        byeRounds,
      };
    });

    merged.sort((a, b) => a.rankSort - b.rankSort || a.name.localeCompare(b.name));

    const players: PracticeDraftPlayer[] = merged.map((entry, index) => ({
      id: entry.id,
      name: entry.name,
      club: entry.club,
      position: entry.position,
      games: entry.games,
      overall: entry.overall,
      rank: index + 1,
      perGame: entry.perGame,
      categoryZ: entry.categoryZ,
      byeRounds: entry.byeRounds,
    }));

    return { players, statsSeason };
  },
  ['practice-draft:pool:v4'],
  { revalidate: 300 }
);

async function loadUserLeaguePresets(
  userId: string,
  preferredLeagueId?: string | null
): Promise<PracticeLeaguePreset[]> {
  try {
    const memberships = await prisma.leagueMember.findMany({
      where: { userId },
      select: { leagueId: true, isActive: true, status: true, draftSlot: true },
    });
    const activeMemberships = memberships.filter(isActivePrismaMembership);
    const leagueIds = activeMemberships.map((m) => m.leagueId);
    if (leagueIds.length === 0) return [];
    const draftSlotByLeagueId = new Map(
      activeMemberships.map((m) => [m.leagueId, m.draftSlot ?? null] as const)
    );

    const leagueSelect = {
      id: true,
      name: true,
      settings: {
        select: {
          maxTeams: true,
          draftType: true,
          positionLimitsJson: true,
        },
      },
      drafts: {
        ...ACTIVE_SEASON_DRAFT,
        select: { orders: { select: { slot: true, member: { select: { userId: true } } } } },
      },
    } as const;

    const leagues = await prisma.league.findMany({
      where: { id: { in: leagueIds } },
      select: leagueSelect,
      orderBy: { createdAt: 'desc' },
      take: 10,
    });

    if (
      preferredLeagueId &&
      leagueIds.includes(preferredLeagueId) &&
      !leagues.some((league) => league.id === preferredLeagueId)
    ) {
      const preferred = await prisma.league.findUnique({
        where: { id: preferredLeagueId },
        select: leagueSelect,
      });
      if (preferred) {
        leagues.unshift(preferred);
      }
    }

    return leagues.map((league) => {
      // Once the draft has an order, it says who drafts and where. Until then the league may still fill.
      const orders = activeSeasonDraftOf(league)?.orders ?? [];
      const teamCount = Math.min(
        MAX_LEAGUE_TEAMS,
        Math.max(MIN_LEAGUE_TEAMS, orders.length || (league.settings?.maxTeams ?? 8))
      );
      const format: PracticeDraftFormat =
        league.settings?.draftType === 'LINEAR' ? 'LINEAR' : 'SNAKE';
      const positionLimits = normalizeDraftPositionLimits(league.settings?.positionLimitsJson);
      const rawSlot =
        orders.find((order) => order.member.userId === userId)?.slot ??
        draftSlotByLeagueId.get(league.id) ??
        null;
      const userDraftSlot =
        typeof rawSlot === 'number' && rawSlot >= 1 && rawSlot <= teamCount ? rawSlot : null;
      return {
        leagueId: league.id,
        leagueName: league.name,
        teamCount,
        positionLimits,
        format,
        userDraftSlot,
      };
    });
  } catch {
    return [];
  }
}

// Fantasy's red bar; its `data-product` gives the whole room Fantasy's colours.
function DraftRoomBar({ isAuthenticated }: { isAuthenticated: boolean }) {
  return (
    // The marker sits on a wrapper: on the bar itself it would override the red ground's ring.
    <div data-product="fantasy" className="sticky top-0 z-40">
      <nav
        aria-label="Draft room"
        data-draft-room-bar
        className="ground-ink flex min-h-[var(--draft-room-bar)] items-center justify-between border-b border-border px-4 py-1.5 sm:px-6 lg:px-8"
      >
        <Link
          href={isAuthenticated ? '/drafts' : '/'}
          className={cn(buttonStyles(), 'hover:bg-brand-bar-hover')}
        >
          <ArrowLeft className="size-5" aria-hidden="true" />
          {isAuthenticated ? 'Back to drafts' : 'Home'}
        </Link>
        {!isAuthenticated && (
          <Link
            href={`/login?next=${encodeURIComponent('/drafts/practice')}`}
            className={buttonStyles({ variant: 'primary', size: 'sm' })}
          >
            Sign in
          </Link>
        )}
      </nav>
    </div>
  );
}

interface PracticeDraftPageProps {
  searchParams?: Promise<{ leagueId?: string | string[] }>;
}

export default async function PracticeDraftPage({ searchParams }: PracticeDraftPageProps) {
  const [userId, resolvedSearchParams] = await Promise.all([
    getAuthenticatedUserIdFromServerContext(),
    searchParams ?? Promise.resolve({} as { leagueId?: string | string[] }),
  ]);

  const rawLeagueId = resolvedSearchParams?.leagueId;
  const initialLeagueId =
    typeof rawLeagueId === 'string'
      ? rawLeagueId.trim() || null
      : Array.isArray(rawLeagueId)
        ? rawLeagueId[0]?.trim() || null
        : null;

  const [{ players, statsSeason }, leaguePresets] = await Promise.all([
    loadPracticeDraftPool(),
    userId ? loadUserLeaguePresets(userId, initialLeagueId) : Promise.resolve([]),
  ]);

  return (
    <>
      <DraftRoomBar isAuthenticated={Boolean(userId)} />
      <PracticeDraftWorkspace
        players={players}
        statsSeason={statsSeason}
        leaguePresets={leaguePresets}
        initialLeagueId={initialLeagueId}
        isAuthenticated={Boolean(userId)}
      />
    </>
  );
}
