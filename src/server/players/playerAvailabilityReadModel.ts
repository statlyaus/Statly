import { formatLeagueTime } from '@/lib/leagueTime';
import { buildCanonicalPlayerId } from '@/lib/playerIdentity';
import { prisma } from '@/lib/prisma';
import { ACTIVE_SEASON_DRAFT } from '@/server/draft/activeSeasonDraft';
import { loadKeptPlayers } from '@/server/leagues/keptPlayers';
import { getTransactionWindows, type TransactionWindow } from '@/server/leagues/transactionWindow';
import { loadWaiverOnlyHolds } from '@/server/waivers/waiverOnlyPlayers';

// Prisma owns membership, rosters, picks and waiver claims, so it alone decides availability. A failed
// read throws so the API answers 500, never an empty result: an empty result would show every player
// as a free agent.

export type AvailabilityStatus = 'owned' | 'your-roster' | 'waiver' | 'free-agent' | 'closed';
export type AvailabilityActionType = 'trade' | 'waiver' | 'add' | 'roster' | 'league';

type ClosedWindow = Extract<TransactionWindow, { open: false }>;

interface UserLeagueContext {
  leagueId: string;
  leagueName: string;
  teamName: string;
  memberId: string;
  timeZone?: string;
}

export interface AvailabilityOwner {
  memberId: string;
  userId: string;
  teamName: string;
  isCurrentUser: boolean;
  /** Named as a keeper for a draft that has not started, so on no roster yet. */
  kept?: true;
}

interface AvailabilityWaiver {
  processingAt?: Date;
  pendingClaims: number;
}

export interface PlayerLeagueAvailability {
  leagueId: string;
  leagueName: string;
  teamName: string;
  /** The league's IANA timezone; league times in this row are shown in it. */
  timeZone?: string;
  status: AvailabilityStatus;
  statusLabel: string;
  statusDetail: string;
  owner?: AvailabilityOwner;
  waiver?: {
    processingAt?: string;
    pendingClaims: number;
  };
  action: {
    type: AvailabilityActionType;
    label: string;
    href: string;
  };
}

export interface PlayerAvailabilityPayload {
  playerId: string;
  playerIds: string[];
  leagues: PlayerLeagueAvailability[];
  generatedAt: string;
}

const CLOSED_LABEL: Record<ClosedWindow['code'], string> = {
  DRAFT_NOT_COMPLETE: 'Before the draft',
  SEASON_COMPLETE: 'Season over',
  BLOODSUCKER_WINDOW_OPEN: 'Not open yet',
  BLOODSUCKER_AUTO_FILL_PENDING: 'Not open yet',
};

/** Where a coach goes when the league takes no adds, claims or trades: its draft, or the league. */
function closedAction(leagueId: string, closed: ClosedWindow): PlayerLeagueAvailability['action'] {
  const league = `/leagues/${encodeURIComponent(leagueId)}`;
  return closed.code === 'DRAFT_NOT_COMPLETE'
    ? { type: 'league', label: 'View draft', href: `${league}?tab=draft` }
    : { type: 'league', label: 'View league', href: league };
}

export function getAvailabilityActionHref(
  leagueId: string,
  playerId: string,
  type: Exclude<AvailabilityActionType, 'league'>,
  ownerMemberId?: string
): string {
  const league = encodeURIComponent(leagueId);
  const player = encodeURIComponent(playerId);

  if (type === 'trade') {
    const owner = ownerMemberId ? `&ownerMemberId=${encodeURIComponent(ownerMemberId)}` : '';
    return `/leagues/${league}/trades?playerId=${player}${owner}`;
  }

  if (type === 'roster') return `/leagues/${league}?tab=roster&playerId=${player}`;
  // The Waivers tab opens on the player, with Add for a free agent and Claim for one on waivers.
  return `/leagues/${league}?tab=waivers&playerId=${player}&action=claim`;
}

async function loadUserLeagueContexts(userId: string): Promise<UserLeagueContext[]> {
  const memberships = await prisma.leagueMember.findMany({
    where: { userId, isActive: true },
    include: {
      league: {
        select: {
          id: true,
          name: true,
          settings: { select: { timeZone: true } },
        },
      },
    },
    orderBy: { joinedAt: 'desc' },
  });

  return memberships.map((membership) => ({
    leagueId: membership.leagueId,
    leagueName: membership.league.name,
    teamName: membership.teamName,
    memberId: membership.id,
    timeZone: membership.league.settings?.timeZone,
  }));
}

function serializeWaiver(waiver: AvailabilityWaiver): PlayerLeagueAvailability['waiver'] {
  return {
    ...(waiver.processingAt ? { processingAt: waiver.processingAt.toISOString() } : {}),
    pendingClaims: waiver.pendingClaims,
  };
}

function buildAvailabilityRow(input: {
  league: UserLeagueContext;
  playerId: string;
  owner?: AvailabilityOwner;
  waiver?: AvailabilityWaiver;
  /** Set while the league takes no adds, claims or trades from this member. */
  closed: ClosedWindow | null;
}): PlayerLeagueAvailability {
  const base = {
    leagueId: input.league.leagueId,
    leagueName: input.league.leagueName,
    teamName: input.league.teamName,
    timeZone: input.league.timeZone,
  };

  if (input.owner?.kept) {
    return {
      ...base,
      status: input.owner.isCurrentUser ? 'your-roster' : 'owned',
      statusLabel: input.owner.isCurrentUser ? 'Your keeper' : 'Kept',
      statusDetail: `Kept by ${input.owner.teamName} for the coming draft`,
      owner: input.owner,
      action: {
        type: 'roster',
        label: 'View keepers',
        href: `/leagues/${encodeURIComponent(input.league.leagueId)}?tab=draft`,
      },
    };
  }

  if (input.owner) {
    const actionType = input.owner.isCurrentUser ? 'roster' : 'trade';
    return {
      ...base,
      status: input.owner.isCurrentUser ? 'your-roster' : 'owned',
      statusLabel: input.owner.isCurrentUser ? 'On your roster' : 'Owned',
      statusDetail: input.owner.isCurrentUser
        ? `Rostered by ${input.league.teamName}`
        : `Owned by ${input.owner.teamName}`,
      owner: input.owner,
      action:
        actionType === 'trade' && input.closed
          ? closedAction(input.league.leagueId, input.closed)
          : {
              type: actionType,
              label: input.owner.isCurrentUser ? 'View roster' : 'Trade',
              href: getAvailabilityActionHref(
                input.league.leagueId,
                input.playerId,
                actionType,
                input.owner.memberId
              ),
            },
    };
  }

  if (input.closed) {
    return {
      ...base,
      status: 'closed',
      statusLabel: CLOSED_LABEL[input.closed.code],
      statusDetail: input.closed.reason,
      action: closedAction(input.league.leagueId, input.closed),
    };
  }

  if (input.waiver) {
    return {
      ...base,
      status: 'waiver',
      statusLabel: 'Waivers',
      statusDetail: input.waiver.processingAt
        ? `Claims process ${formatLeagueTime(input.waiver.processingAt, input.league.timeZone)}`
        : `${input.waiver.pendingClaims} pending claim${input.waiver.pendingClaims === 1 ? '' : 's'}`,
      waiver: serializeWaiver(input.waiver),
      action: {
        type: 'waiver',
        label: 'Waiver claim',
        href: getAvailabilityActionHref(input.league.leagueId, input.playerId, 'waiver'),
      },
    };
  }

  return {
    ...base,
    status: 'free-agent',
    statusLabel: 'Free agent',
    statusDetail: 'Not rostered in this league',
    action: {
      type: 'add',
      label: 'Add player',
      href: getAvailabilityActionHref(input.league.leagueId, input.playerId, 'add'),
    },
  };
}

function titleCaseName(value: string): string {
  return value
    .split(/\s+/)
    .filter(Boolean)
    .map((token) => `${token.slice(0, 1).toUpperCase()}${token.slice(1)}`)
    .join(' ');
}

/**
 * The one Prisma player the requested id names: the player with that id, else the single player its
 * slug or name prefixes match. Null when none matches or several do (namesakes are never merged).
 */
async function resolveCanonicalPlayerId(requestedPlayerId: string): Promise<string | null> {
  const normalized = requestedPlayerId.trim();
  const slugAsWords = normalized.replace(/[_-]+/g, ' ').trim();
  const tokens = slugAsWords.split(/\s+/).filter(Boolean);
  const possibleNames = new Set<string>();

  if (slugAsWords) possibleNames.add(titleCaseName(slugAsWords));
  for (let length = tokens.length - 1; length >= 2; length -= 1) {
    possibleNames.add(titleCaseName(tokens.slice(0, length).join(' ')));
  }

  const seedIds = new Set(
    [
      normalized,
      normalized.replace(/-/g, '_'),
      buildCanonicalPlayerId(slugAsWords),
      ...Array.from(possibleNames).map(buildCanonicalPlayerId),
    ].filter(Boolean)
  );

  const players = await prisma.player.findMany({
    where: {
      OR: [
        { id: { in: Array.from(seedIds) } },
        ...Array.from(possibleNames).map((name) => ({ name })),
      ],
    },
    select: { id: true },
    take: 20,
  });

  if (players.some((player) => player.id === normalized)) return normalized;
  const matchedIds = new Set(players.map((player) => player.id));
  return matchedIds.size === 1 ? ([...matchedIds][0] ?? null) : null;
}

async function loadPrismaOwnerships(input: {
  leagueIds: string[];
  playerIds: string[];
  userId: string;
}): Promise<Map<string, AvailabilityOwner>> {
  const ownerByLeagueId = new Map<string, AvailabilityOwner>();
  if (input.leagueIds.length === 0 || input.playerIds.length === 0) return ownerByLeagueId;

  const ownerships = await prisma.leagueRosterPlayer.findMany({
    where: {
      leagueId: { in: input.leagueIds },
      playerId: { in: input.playerIds },
    },
    select: {
      leagueId: true,
      memberId: true,
      member: { select: { userId: true, teamName: true } },
    },
  });

  for (const ownership of ownerships) {
    ownerByLeagueId.set(ownership.leagueId, {
      memberId: ownership.memberId,
      userId: ownership.member.userId,
      teamName: ownership.member.teamName,
      isCurrentUser: ownership.member.userId === input.userId,
    });
  }

  const missingLeagueIds = input.leagueIds.filter((leagueId) => !ownerByLeagueId.has(leagueId));
  if (missingLeagueIds.length === 0) return ownerByLeagueId;

  // Picks reach the roster table only when the draft completes (RosterProjectionService), so a pick
  // decides ownership only while its draft is still running. After that the roster table is the
  // truth, and a drafted player who was later dropped is not owned.
  const draftPicks = await prisma.pick.findMany({
    where: {
      playerId: { in: input.playerIds },
      draft: {
        ...ACTIVE_SEASON_DRAFT.where,
        leagueId: { in: missingLeagueIds },
        status: { not: 'COMPLETED' },
      },
    },
    select: {
      memberId: true,
      draft: { select: { leagueId: true } },
      member: { select: { userId: true, teamName: true } },
    },
  });

  for (const pick of draftPicks) {
    const leagueId = pick.draft.leagueId;
    if (ownerByLeagueId.has(leagueId)) continue;
    ownerByLeagueId.set(leagueId, {
      memberId: pick.memberId,
      userId: pick.member.userId,
      teamName: pick.member.teamName,
      isCurrentUser: pick.member.userId === input.userId,
    });
  }

  for (const keeper of await loadKeptPlayers(prisma, {
    leagueIds: missingLeagueIds,
    playerIds: input.playerIds,
  })) {
    if (ownerByLeagueId.has(keeper.leagueId)) continue;
    ownerByLeagueId.set(keeper.leagueId, {
      memberId: keeper.memberId,
      userId: keeper.member.userId,
      teamName: keeper.member.teamName,
      isCurrentUser: keeper.member.userId === input.userId,
      kept: true,
    });
  }

  return ownerByLeagueId;
}

async function loadPrismaWaivers(input: {
  leagueIds: string[];
  playerIds: string[];
}): Promise<Map<string, AvailabilityWaiver>> {
  const waiversByLeagueId = new Map<string, AvailabilityWaiver>();
  if (input.leagueIds.length === 0 || input.playerIds.length === 0) return waiversByLeagueId;

  // The same waiver-only rule the free-agent add enforces, so the panel offers Claim, never Add.
  const holds = await loadWaiverOnlyHolds(prisma, input);
  for (const hold of holds) {
    const current = waiversByLeagueId.get(hold.leagueId);
    waiversByLeagueId.set(hold.leagueId, {
      processingAt:
        current?.processingAt && current.processingAt < hold.processingAt
          ? current.processingAt
          : hold.processingAt,
      pendingClaims: (current?.pendingClaims ?? 0) + (hold.reason === 'PENDING_CLAIM' ? 1 : 0),
    });
  }

  return waiversByLeagueId;
}

export async function loadPlayerAvailability(input: {
  userId: string;
  requestedPlayerId: string;
}): Promise<PlayerAvailabilityPayload | null> {
  const [leagueContexts, playerId] = await Promise.all([
    loadUserLeagueContexts(input.userId),
    resolveCanonicalPlayerId(input.requestedPlayerId),
  ]);
  if (!playerId) {
    return null;
  }

  const playerIds = [playerId];
  const leagueIds = leagueContexts.map((league) => league.leagueId);

  const [ownershipByLeagueId, waiversByLeagueId, windowsByLeagueId] = await Promise.all([
    loadPrismaOwnerships({ leagueIds, playerIds, userId: input.userId }),
    loadPrismaWaivers({ leagueIds, playerIds }),
    // The guard the add, claim and trade routes ask, so the panel never offers what they refuse.
    getTransactionWindows(leagueContexts),
  ]);

  const leagues = leagueContexts.map((league) => {
    const window = windowsByLeagueId.get(league.leagueId);
    return buildAvailabilityRow({
      league,
      playerId,
      owner: ownershipByLeagueId.get(league.leagueId),
      waiver: waiversByLeagueId.get(league.leagueId),
      closed: window && !window.open ? window : null,
    });
  });

  return {
    playerId: input.requestedPlayerId,
    playerIds,
    leagues,
    generatedAt: new Date().toISOString(),
  };
}
