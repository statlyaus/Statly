import 'server-only';

import type { LeagueBite, LeagueLineupSlot } from '@prisma/client';

import { isDoubleForfeit } from '@/lib/leagues/forfeit';
import { prisma } from '@/lib/prisma';
import { loadDraftPlayerStatsLookup } from '@/server/draft/readModels/draftPlayerReadModel';

import { isActivePrismaMembership } from './activeMembership';
import { activeSeasonIdOf, currentFixtureMatchupWhere } from './activeSeason';
import {
  BITE_PARTY_MESSAGE,
  commissionerBiteActions,
  type BiteCommissionerAction,
} from './biteCommissionerActions';
import { loadLeagueScores, pickAutoBitePair } from './bloodsuckerAutoBite';
import {
  assertMatchupFinal,
  assertNoRoundInProgress,
  assertOldestOpenBite,
  BiteError,
} from './bloodsuckerBites';
import { isCommissioner } from './competitionRules';
import { normalizeLeagueFormat, resolveBloodsuckerMemberId } from './leagueFormat';
import { loadEarlierRoundGames } from './playerMoveLock';

// What the Bloodsucker screens read (Bloodsucker 9/9, #1286; BR-40, US-6, US-8, NFR-5). Every member
// sees who the Bloodsucker is, its record and every bite this season. Only the Bloodsucker reads its
// bite picker; only a commissioner reads the bite review (#1343, BR-35). Nothing here writes: the
// screens show what the server would refuse and why, and every change still goes through
// `executeBite` or `commissionerBiteAction`. Every bite is read by league and active season.

export type SlotGroup = 'DEF' | 'MID' | 'RUC' | 'FWD' | 'UTIL' | 'NON_SCORING';

export const SLOT_GROUP_ORDER: readonly SlotGroup[] = [
  'DEF',
  'MID',
  'RUC',
  'FWD',
  'UTIL',
  'NON_SCORING',
];

const SCORING_SLOTS = new Set<LeagueLineupSlot>(['DEF', 'MID', 'RUC', 'FWD', 'UTIL']);

const toGroup = (slot: LeagueLineupSlot): SlotGroup =>
  SCORING_SLOTS.has(slot) ? (slot as SlotGroup) : 'NON_SCORING';

/**
 * Where each player sat in a scored lineup, after autosubs: a replacement takes the slot of the
 * player he came on for, and that player drops to non-scoring. A player not in the lineup is
 * non-scoring too.
 */
export function slotGroupsAfterAutosubs(input: {
  players: ReadonlyArray<{ playerId: string; slot: LeagueLineupSlot }>;
  autosubs: ReadonlyArray<{
    outgoingPlayerId: string;
    replacementPlayerId: string;
    outgoingSlot: LeagueLineupSlot;
  }>;
}): Map<string, SlotGroup> {
  const groups = new Map(input.players.map((row) => [row.playerId, toGroup(row.slot)]));
  for (const autosub of input.autosubs) {
    groups.set(autosub.outgoingPlayerId, 'NON_SCORING');
    groups.set(autosub.replacementPlayerId, toGroup(autosub.outgoingSlot));
  }
  return groups;
}

export class BloodsuckerReadError extends Error {
  constructor(
    public readonly code: 'FORBIDDEN' | 'NOT_FOUND',
    message: string,
    public readonly status: 403 | 404
  ) {
    super(message);
    this.name = 'BloodsuckerReadError';
  }
}

export interface BloodsuckerBiteSummary {
  biteId: string;
  round: number;
  status: LeagueBite['status'];
  victim: { memberId: string; teamName: string };
  takenPlayer: { id: string; name: string } | null;
  returnedPlayer: { id: string; name: string } | null;
  deadlineAt: string;
  executedAt: string | null;
  /** What this viewer may do to the bite as a commissioner (BR-35, E1); empty for everyone else. */
  commissionerActions: BiteCommissionerAction[];
}

export interface BloodsuckerSummary {
  leagueFormat: string;
  bloodsucker: { memberId: string; teamName: string } | null;
  record: { wins: number; losses: number; draws: number };
  bites: BloodsuckerBiteSummary[];
  viewer: { memberId: string; isBloodsucker: boolean; isCommissioner: boolean };
}

async function loadMembership(leagueId: string, userId: string) {
  const league = await prisma.league.findUnique({
    where: { id: leagueId },
    select: {
      id: true,
      activeSeasonId: true,
      settings: {
        select: { leagueFormat: true, bloodsuckerMemberId: true, competitionRulesVersion: true },
      },
      members: {
        select: {
          id: true,
          userId: true,
          teamName: true,
          isActive: true,
          status: true,
          role: true,
          isCoCommissioner: true,
        },
      },
    },
  });
  if (!league?.settings) throw new BloodsuckerReadError('NOT_FOUND', 'League not found.', 404);
  const active = league.members.filter(isActivePrismaMembership);
  const viewer = active.find((member) => member.userId === userId);
  if (!viewer) {
    throw new BloodsuckerReadError('FORBIDDEN', 'You are not a member of this league.', 403);
  }
  const bloodsuckerId = resolveBloodsuckerMemberId(
    league.settings,
    active.map((member) => member.id)
  );
  return { league, settings: league.settings, viewer, bloodsuckerId };
}

/** BR-40: the Bloodsucker, its record and this season's bites, for every member. */
export async function loadBloodsuckerSummary(input: {
  leagueId: string;
  userId: string;
}): Promise<BloodsuckerSummary> {
  const { league, settings, viewer, bloodsuckerId } = await loadMembership(
    input.leagueId,
    input.userId
  );
  const base = {
    leagueFormat: normalizeLeagueFormat(settings.leagueFormat),
    viewer: {
      memberId: viewer.id,
      isBloodsucker: viewer.id === bloodsuckerId,
      isCommissioner: isCommissioner(viewer),
    },
  };
  if (!bloodsuckerId) {
    return { ...base, bloodsucker: null, record: { wins: 0, losses: 0, draws: 0 }, bites: [] };
  }

  const seasonId = activeSeasonIdOf(league);
  const [matchups, bites] = await Promise.all([
    prisma.leagueMatchup.findMany({
      where: {
        ...currentFixtureMatchupWhere({
          leagueId: input.leagueId,
          seasonId,
          fixtureVersion: settings.competitionRulesVersion,
        }),
        status: 'FINAL',
        AND: { OR: [{ homeMemberId: bloodsuckerId }, { awayMemberId: bloodsuckerId }] },
      },
      select: {
        status: true,
        winnerMemberId: true,
        homeMemberId: true,
        awayMemberId: true,
        homeCategoryWins: true,
        awayCategoryWins: true,
        drawnCategories: true,
      },
    }),
    prisma.leagueBite.findMany({
      where: { leagueId: input.leagueId, seasonId },
      orderBy: [{ round: 'asc' }, { opensAt: 'asc' }, { id: 'asc' }],
    }),
  ]);

  const record = { wins: 0, losses: 0, draws: 0 };
  for (const matchup of matchups) {
    if (!matchup.homeMemberId || !matchup.awayMemberId) continue;
    if (matchup.winnerMemberId === bloodsuckerId) record.wins += 1;
    else if (matchup.winnerMemberId || isDoubleForfeit(matchup)) record.losses += 1;
    else record.draws += 1;
  }

  const playerIds = bites.flatMap((bite) =>
    [bite.takenPlayerId, bite.returnedPlayerId].flatMap((id) => id ?? [])
  );
  const players = playerIds.length
    ? await prisma.player.findMany({
        where: { id: { in: playerIds } },
        select: { id: true, name: true },
      })
    : [];
  const playerName = new Map(players.map((player) => [player.id, player.name]));
  const teamName = new Map(league.members.map((member) => [member.id, member.teamName]));
  const player = (id: string | null) =>
    id ? { id, name: playerName.get(id) ?? 'Unknown player' } : null;

  return {
    ...base,
    bloodsucker: {
      memberId: bloodsuckerId,
      teamName: teamName.get(bloodsuckerId) ?? 'Bloodsucker',
    },
    record,
    bites: bites.map((bite) => ({
      biteId: bite.id,
      round: bite.round,
      status: bite.status,
      victim: {
        memberId: bite.victimMemberId,
        teamName: teamName.get(bite.victimMemberId) ?? 'A former team',
      },
      takenPlayer: player(bite.takenPlayerId),
      returnedPlayer: player(bite.returnedPlayerId),
      deadlineAt: bite.deadlineAt.toISOString(),
      executedAt: bite.executedAt?.toISOString() ?? null,
      commissionerActions: commissionerBiteActions(bite, base.viewer),
    })),
  };
}

export interface BitePickerPlayer {
  id: string;
  name: string;
  position: string;
  club: string;
  group: SlotGroup;
  /** Statly Z under the league's categories; null with no stats. */
  z: number | null;
}

export interface BitePicker {
  biteId: string;
  round: number;
  status: LeagueBite['status'];
  version: number;
  deadlineAt: string;
  serverNow: string;
  victim: { memberId: string; teamName: string };
  score: string;
  victimPlayers: BitePickerPlayer[];
  returnPlayers: BitePickerPlayer[];
  /** What the deadline auto-bite would do now (BR-28). */
  autoBitePreview: { takenPlayerId: string; returnedPlayerId: string } | null;
  /** When the server would refuse a bite right now: every player is disabled with this reason. */
  blocked: { code: string; message: string } | null;
  takenPlayerId: string | null;
  returnedPlayerId: string | null;
}

async function groupsFor(bite: LeagueBite, memberId: string) {
  const lineup = await prisma.leagueLineup.findUnique({
    where: {
      leagueId_seasonId_memberId_round: {
        leagueId: bite.leagueId,
        seasonId: bite.seasonId,
        memberId,
        round: bite.round,
      },
    },
    select: {
      players: { select: { playerId: true, slot: true } },
      autosubs: {
        select: { outgoingPlayerId: true, replacementPlayerId: true, outgoingSlot: true },
      },
    },
  });
  return slotGroupsAfterAutosubs(lineup ?? { players: [], autosubs: [] });
}

async function rosterPlayers(
  bite: LeagueBite,
  memberId: string,
  scores: ReadonlyMap<string, number>
): Promise<BitePickerPlayer[]> {
  const [rows, groups] = await Promise.all([
    prisma.leagueRosterPlayer.findMany({
      where: { leagueId: bite.leagueId, memberId },
      select: { player: { select: { id: true, name: true, position: true, club: true } } },
    }),
    groupsFor(bite, memberId),
  ]);
  return rows
    .map(({ player }) => ({
      id: player.id,
      name: player.name,
      position: player.position ?? '',
      club: player.club ?? '',
      group: groups.get(player.id) ?? 'NON_SCORING',
      z: scores.get(player.id) ?? null,
    }))
    .sort(
      (left, right) =>
        SLOT_GROUP_ORDER.indexOf(left.group) - SLOT_GROUP_ORDER.indexOf(right.group) ||
        left.name.localeCompare(right.name) ||
        left.id.localeCompare(right.id)
    );
}

/** The refusal `executeBite` would give right now, read without writing. */
async function currentRefusal(bite: LeagueBite, now: Date) {
  if (bite.status !== 'OPEN' && bite.status !== 'WAITING_LOCK') {
    return { code: 'BITE_NOT_OPEN', message: 'This bite is done.' };
  }
  try {
    await assertOldestOpenBite(prisma, bite);
    await assertMatchupFinal(prisma, bite);
    await assertNoRoundInProgress(
      prisma,
      bite.leagueId,
      now,
      await loadEarlierRoundGames(bite.leagueId, now)
    );
    return null;
  } catch (error) {
    if (error instanceof BiteError) return { code: error.code, message: error.message };
    throw error;
  }
}

/** One bite of the league's active season, or NOT_FOUND. */
async function findSeasonBite(leagueId: string, seasonId: string | null, biteId: string) {
  const bite = seasonId
    ? await prisma.leagueBite.findFirst({ where: { id: biteId, leagueId, seasonId } })
    : null;
  if (!bite) throw new BloodsuckerReadError('NOT_FOUND', 'Bite not found.', 404);
  return bite;
}

/** `GET /api/leagues/[id]/bites/[biteId]`: the Bloodsucker's bite picker (US-6, BR-27, BR-28). */
export async function loadBitePicker(input: {
  leagueId: string;
  biteId: string;
  userId: string;
  now?: Date;
}): Promise<BitePicker> {
  const now = input.now ?? new Date();
  const { league, viewer } = await loadMembership(input.leagueId, input.userId);
  const bite = await findSeasonBite(input.leagueId, league.activeSeasonId, input.biteId);
  if (viewer.id !== bite.bloodsuckerMemberId) {
    throw new BloodsuckerReadError('FORBIDDEN', 'Only the Bloodsucker can bite.', 403);
  }

  const { scoreByPlayerId } = await loadLeagueScores(
    input.leagueId,
    await loadDraftPlayerStatsLookup()
  );
  const [victimPlayers, returnPlayers, blocked, matchup] = await Promise.all([
    rosterPlayers(bite, bite.victimMemberId, scoreByPlayerId),
    rosterPlayers(bite, bite.bloodsuckerMemberId, scoreByPlayerId),
    currentRefusal(bite, now),
    prisma.leagueMatchup.findUnique({
      where: { id: bite.matchupId },
      select: { homeMemberId: true, homeCategoryWins: true, awayCategoryWins: true },
    }),
  ]);
  const auto = pickAutoBitePair({
    victimPlayerIds: victimPlayers.map((player) => player.id),
    bloodsuckerPlayerIds: returnPlayers.map((player) => player.id),
    scoreByPlayerId,
  });
  const home = matchup?.homeMemberId === bite.bloodsuckerMemberId;
  const victimTeam = league.members.find((member) => member.id === bite.victimMemberId);

  return {
    biteId: bite.id,
    round: bite.round,
    status: bite.status,
    version: bite.version,
    deadlineAt: bite.deadlineAt.toISOString(),
    serverNow: now.toISOString(),
    victim: { memberId: bite.victimMemberId, teamName: victimTeam?.teamName ?? 'A former team' },
    score: matchup
      ? home
        ? `${matchup.homeCategoryWins}-${matchup.awayCategoryWins}`
        : `${matchup.awayCategoryWins}-${matchup.homeCategoryWins}`
      : '',
    victimPlayers,
    returnPlayers,
    autoBitePreview: auto
      ? { takenPlayerId: auto.takenPlayerId, returnedPlayerId: auto.returnedPlayerId }
      : null,
    blocked,
    takenPlayerId: bite.takenPlayerId,
    returnedPlayerId: bite.returnedPlayerId,
  };
}

export interface BiteReviewPlayer {
  id: string;
  name: string;
  position: string;
  club: string;
}

export interface BiteReview {
  biteId: string;
  round: number;
  status: LeagueBite['status'];
  bloodsucker: { memberId: string; teamName: string };
  victim: { memberId: string; teamName: string };
  takenPlayer: { id: string; name: string } | null;
  returnedPlayer: { id: string; name: string } | null;
  cancelledReason: string | null;
  /** What this commissioner may do (BR-35, E1). */
  actions: BiteCommissionerAction[];
  /** Why there is nothing to do, when `actions` is empty. */
  refusal: { code: string; message: string } | null;
  /** The victim's roster a redo takes from: as it stands once the original swap is undone. */
  victimPlayers: BiteReviewPlayer[];
  /** The Bloodsucker's roster a redo sends back from, on the same basis. */
  returnPlayers: BiteReviewPlayer[];
}

/**
 * `GET /api/leagues/[id]/bites/[biteId]/commissioner`: what a commissioner sees before cancelling
 * or redoing a bite (BR-35, E1). Any commissioner may read it; one who is part of the bite gets no
 * actions and the reason. The command itself re-checks everything.
 */
export async function loadBiteReview(input: {
  leagueId: string;
  biteId: string;
  userId: string;
}): Promise<BiteReview> {
  const { league, viewer } = await loadMembership(input.leagueId, input.userId);
  if (!isCommissioner(viewer)) {
    throw new BloodsuckerReadError(
      'FORBIDDEN',
      'Only a commissioner can cancel or redo a bite.',
      403
    );
  }
  const bite = await findSeasonBite(input.leagueId, league.activeSeasonId, input.biteId);
  const parties = [bite.victimMemberId, bite.bloodsuckerMemberId];
  const pairIds = [bite.takenPlayerId, bite.returnedPlayerId].flatMap((id) => id ?? []);
  const [rows, pair] = await Promise.all([
    prisma.leagueRosterPlayer.findMany({
      where: { leagueId: input.leagueId, memberId: { in: parties } },
      select: {
        memberId: true,
        player: { select: { id: true, name: true, position: true, club: true } },
      },
    }),
    pairIds.length
      ? prisma.player.findMany({ where: { id: { in: pairIds } }, select: { id: true, name: true } })
      : [],
  ]);
  // A redo swaps the original pair back first, so each of the two is listed with his old team.
  const executed = bite.status === 'EXECUTED' || bite.status === 'AUTO_EXECUTED';
  const ownerBeforeBite = (memberId: string, playerId: string) => {
    if (executed && playerId === bite.takenPlayerId) return bite.victimMemberId;
    if (executed && playerId === bite.returnedPlayerId) return bite.bloodsuckerMemberId;
    return memberId;
  };
  const rosterOf = (memberId: string): BiteReviewPlayer[] =>
    rows
      .filter((row) => ownerBeforeBite(row.memberId, row.player.id) === memberId)
      .map(({ player }) => ({
        id: player.id,
        name: player.name,
        position: player.position ?? '',
        club: player.club ?? '',
      }))
      .sort(
        (left, right) => left.name.localeCompare(right.name) || left.id.localeCompare(right.id)
      );

  const actions = commissionerBiteActions(bite, {
    memberId: viewer.id,
    isCommissioner: true,
  });
  const teamName = (memberId: string, fallback: string) =>
    league.members.find((member) => member.id === memberId)?.teamName ?? fallback;
  const named = (id: string | null) =>
    id ? { id, name: pair.find((player) => player.id === id)?.name ?? 'Unknown player' } : null;
  const refusal = actions.length
    ? null
    : parties.includes(viewer.id)
      ? { code: 'FORBIDDEN', message: BITE_PARTY_MESSAGE }
      : {
          code: 'BITE_NOT_OPEN',
          message: 'This bite is finished, so there is nothing to cancel or redo.',
        };

  return {
    biteId: bite.id,
    round: bite.round,
    status: bite.status,
    bloodsucker: {
      memberId: bite.bloodsuckerMemberId,
      teamName: teamName(bite.bloodsuckerMemberId, 'The Bloodsucker'),
    },
    victim: {
      memberId: bite.victimMemberId,
      teamName: teamName(bite.victimMemberId, 'A former team'),
    },
    takenPlayer: named(bite.takenPlayerId),
    returnedPlayer: named(bite.returnedPlayerId),
    cancelledReason: bite.cancelledReason,
    actions,
    refusal,
    victimPlayers: rosterOf(bite.victimMemberId),
    returnPlayers: rosterOf(bite.bloodsuckerMemberId),
  };
}
