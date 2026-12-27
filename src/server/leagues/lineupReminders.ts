import 'server-only';

import { logger } from '@/lib/logger';
import { prisma } from '@/lib/prisma';
import { isValidTimeZone } from '@/lib/timezone';
import { loadInjuryLookup, type InjuryLookup } from '@/server/injuries/injuryListReadModel';
import { enqueueLeagueEventEmail } from '@/server/notifications/fantasyEmailEvents';
import { sendPushesNow } from '@/server/notifications/pushDispatcher';
import { enqueuePush } from '@/server/notifications/pushOutbox';

import { isActivePrismaMembership } from './activeMembership';
import { currentFixtureMatchupWhere, currentFixtureRoundWhere } from './activeSeason';
import { normalizeCompetitionRules, type CompetitionRules } from './competitionRules';
import { buildLineupSpots } from './defaultLineups';
import {
  isRoundLineupLocked,
  loadRoundPlayerFixtures,
  resolveNextLineupLock,
  type RoundPlayerFixture,
} from './lineupService';
import { normalizeLineupSlots } from './lineupSettings';

const HOUR_MS = 60 * 60 * 1000;
const DAY_BEFORE_MS = 24 * HOUR_MS;
// The scheduler runs hourly, so this one lands 1 to 2 hours before the lock.
const LAST_CALL_MS = 2 * HOUR_MS;
/** Once a round has begun, a player is checked again this long before his own game. */
const BEFORE_GAME_MS = 4 * HOUR_MS;
/** A round deadline or the Thursday lock always falls within a week of the round's first game. */
const ROUND_SPAN_MS = 8 * DAY_BEFORE_MS;

/**
 * DAY_BEFORE and LAST_CALL look at the whole lineup before it locks. BEFORE_GAME looks only at the
 * players about to play, in a league where each one locks at his own game.
 */
export type LineupReminderStage = 'DAY_BEFORE' | 'LAST_CALL' | 'BEFORE_GAME';

interface CompetitionRound {
  round: number;
  aflRound: number | null;
  status: string;
  lockedAt: Date | null;
  startsAt: Date | null;
  fallbackLockAt: Date | null;
}

export interface DueLineupReminder {
  round: number;
  stage: LineupReminderStage;
  /** When the lineup locks, or when its first game starts if players lock one by one. */
  at: Date | null;
  wholeRound: boolean;
}

/** The reminders due now: the next lock's, and one for a round under way whose players lock singly. */
export function dueLineupReminders(
  rules: CompetitionRules,
  rounds: readonly CompetitionRound[],
  now: Date
): DueLineupReminder[] {
  const due: DueLineupReminder[] = [];
  if (rules.lockPolicy === 'INDIVIDUAL_GAME_START') {
    for (const round of rounds) {
      if (!round.startsAt || round.startsAt > now || isRoundLineupLocked(rules, round, now))
        continue;
      due.push({ round: round.round, stage: 'BEFORE_GAME', at: null, wholeRound: false });
    }
  }
  const lock = resolveNextLineupLock(rules, rounds, now);
  const remaining = lock ? lock.at.getTime() - now.getTime() : Infinity;
  if (lock && remaining <= DAY_BEFORE_MS) {
    due.push({ ...lock, stage: remaining <= LAST_CALL_MS ? 'LAST_CALL' : 'DAY_BEFORE' });
  }
  return due;
}

interface LineupPlayer {
  playerId: string;
  name: string;
  slot: string;
}

export interface LineupProblems {
  /** No lineup saved for the round, so Statly will pick one. */
  unconfirmed: boolean;
  /** `gameAt` is set only for a BEFORE_GAME reminder. */
  out: { playerId: string; name: string; reason: string; gameAt?: Date }[];
  empty: { slot: string; count: number }[];
}

/** What is wrong with one team's lineup, or null when there is nothing to tell its coach. */
export function findLineupProblems({
  stage,
  lineup,
  fieldSpots,
  fixturesByPlayerId,
  injuryFor,
  now,
}: {
  stage: LineupReminderStage;
  /** Null when the coach has not saved one. */
  lineup: readonly LineupPlayer[] | null;
  /** How many spots the league has on the field, by position. */
  fieldSpots: ReadonlyMap<string, number>;
  fixturesByPlayerId: ReadonlyMap<string, RoundPlayerFixture>;
  injuryFor: InjuryLookup;
  now: Date;
}): LineupProblems | null {
  if (!lineup) {
    return stage === 'DAY_BEFORE' ? { unconfirmed: true, out: [], empty: [] } : null;
  }
  const beforeGame = stage === 'BEFORE_GAME';
  const problems: LineupProblems = { unconfirmed: false, out: [], empty: [] };
  const onField = lineup.filter((player) => fieldSpots.has(player.slot));
  for (const player of onField) {
    const fixture = fixturesByPlayerId.get(player.playerId);
    const startsAt = fixture?.startsAt ?? null;
    if (beforeGame) {
      const wait = startsAt ? startsAt.getTime() - now.getTime() : 0;
      if (wait <= 0 || wait > BEFORE_GAME_MS) continue;
    }
    const injury = injuryFor(player);
    const reason = fixture?.bye ? 'bye' : injury?.blocksSelection ? injury.label : null;
    if (!reason) continue;
    problems.out.push({
      playerId: player.playerId,
      name: player.name,
      reason,
      ...(beforeGame && startsAt ? { gameAt: startsAt } : {}),
    });
  }
  if (!beforeGame) {
    for (const [slot, limit] of fieldSpots) {
      const count = limit - onField.filter((player) => player.slot === slot).length;
      if (count > 0) problems.empty.push({ slot, count });
    }
  }
  return problems.out.length > 0 || problems.empty.length > 0 ? problems : null;
}

/** For example "7:30 pm AEDT on Friday". */
function formatTime(at: Date, leagueTimeZone: string): string {
  const timeZone = isValidTimeZone(leagueTimeZone) ? leagueTimeZone : 'UTC';
  const part = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat('en-AU', { timeZone, ...options }).format(at);
  const time = part({ hour: 'numeric', minute: '2-digit', timeZoneName: 'short' });
  return `${time} on ${part({ weekday: 'long' })}`;
}

export interface LineupReminderCopy {
  subject: string;
  lines: string[];
  /** The phone notification, which has room for one short paragraph. */
  push: string;
}

export function lineupReminderCopy({
  due,
  problems,
  leagueName,
  timeZone,
}: {
  due: DueLineupReminder;
  problems: LineupProblems;
  leagueName: string;
  timeZone: string;
}): LineupReminderCopy {
  const { out, empty } = problems;
  const gameAt = out[0]?.gameAt;
  const deadline = gameAt ?? due.at;
  const when = deadline ? formatTime(deadline, timeZone) : null;
  const timing = !when
    ? []
    : gameAt
      ? [`The game starts at ${when}.`]
      : due.wholeRound
        ? [`Your lineup locks at ${when}.`]
        : [`The first game starts at ${when}. Each player locks when their own game starts.`];
  if (problems.unconfirmed) {
    return {
      subject: `Confirm your Round ${due.round} team in ${leagueName}`,
      lines: [
        `You haven't confirmed a team for Round ${due.round} in ${leagueName}. If you don't, Statly will use your last team and fill any gaps from your squad.`,
        ...timing,
      ],
      push: `You haven't confirmed a team in ${leagueName}. ${timing[0] ?? ''}`.trim(),
    };
  }
  const outLines = out.map(({ name, reason }) =>
    reason === 'bye' ? `${name} has a bye.` : `${name} is out: ${reason}.`
  );
  const emptyLine = empty.length
    ? [`Empty spots: ${empty.map(({ slot, count }) => `${count} ${slot}`).join(', ')}.`]
    : [];
  const outSummary =
    out.length === 0
      ? ''
      : out.length === 1
        ? outLines[0]
        : `${out.length} of your players are out.`;
  return {
    subject: `Fix your Round ${due.round} team in ${leagueName}`,
    lines: [...outLines, ...emptyLine, ...timing],
    push: [`${leagueName}:`, outSummary, ...emptyLine, timing[0]].filter(Boolean).join(' '),
  };
}

export interface LineupReminderRun {
  /** Coaches with something to fix. One already told about this stage is not told again. */
  coachesDue: number;
  /** Leagues whose reminders failed; the next run tries again while they are still due. */
  failedLeagueIds: string[];
}

/** Leagues in season with a round near enough for a reminder. */
function loadCandidateLeagues(now: Date) {
  const near = {
    gte: new Date(now.getTime() - ROUND_SPAN_MS),
    lte: new Date(now.getTime() + ROUND_SPAN_MS),
  };
  return prisma.league.findMany({
    where: {
      activeSeasonId: { not: null },
      settings: {
        competitionRulesVersion: { gte: 1 },
        competitionStatus: { in: ['PUBLISHED', 'PENDING', 'ACTIVE'] },
      },
      competitionRounds: { some: { OR: [{ startsAt: near }, { fallbackLockAt: near }] } },
    },
    select: {
      id: true,
      name: true,
      activeSeasonId: true,
      settings: {
        select: {
          competitionRulesJson: true,
          competitionRulesVersion: true,
          lineupSlotsJson: true,
          timeZone: true,
        },
      },
    },
  });
}

type CandidateLeague = Awaited<ReturnType<typeof loadCandidateLeagues>>[number];

async function remindLeague(league: CandidateLeague, now: Date): Promise<number> {
  const seasonId = league.activeSeasonId;
  if (!seasonId) return 0;
  const rules = normalizeCompetitionRules(league.settings.competitionRulesJson, 'goals');
  const fixture = {
    leagueId: league.id,
    seasonId,
    fixtureVersion: league.settings.competitionRulesVersion,
  };
  const rounds = await prisma.leagueCompetitionRound.findMany({
    where: currentFixtureRoundWhere(fixture),
    orderBy: { round: 'asc' },
    include: { season: { select: { year: true } } },
  });
  const allDue = dueLineupReminders(rules, rounds, now);
  if (allDue.length === 0) return 0;

  const fieldSpots = new Map<string, number>();
  for (const { slot } of buildLineupSpots(
    normalizeLineupSlots(league.settings.lineupSlotsJson),
    0
  )) {
    fieldSpots.set(slot, (fieldSpots.get(slot) ?? 0) + 1);
  }
  const injuryFor = await loadInjuryLookup({
    prisma,
    now,
    logContext: { leagueId: league.id, scope: 'lineup reminders' },
  });

  let coachesDue = 0;
  for (const due of allDue) {
    const { round, stage } = due;
    const matchups = await prisma.leagueMatchup.findMany({
      where: {
        AND: [
          currentFixtureMatchupWhere(fixture),
          { round, homeMemberId: { not: null }, awayMemberId: { not: null } },
        ],
      },
      select: { homeMemberId: true, awayMemberId: true },
    });
    const playing = matchups.flatMap(({ homeMemberId, awayMemberId }) =>
      [homeMemberId, awayMemberId].filter((id): id is string => id !== null)
    );
    // A team with nobody on it forfeits, and no lineup would change that.
    const members = await prisma.leagueMember.findMany({
      where: { leagueId: league.id, id: { in: playing }, rosterPlayers: { some: {} } },
      orderBy: { id: 'asc' },
      select: { id: true, userId: true, isActive: true, status: true },
    });
    const lineups = await prisma.leagueLineup.findMany({
      where: { leagueId: league.id, seasonId, round, memberId: { in: playing } },
      select: {
        memberId: true,
        players: {
          select: { playerId: true, slot: true, player: { select: { name: true, club: true } } },
        },
      },
    });
    const lineupByMember = new Map(lineups.map((lineup) => [lineup.memberId, lineup.players]));
    const roundRow = rounds.find((entry) => entry.round === round);
    const fixtures = await loadRoundPlayerFixtures({
      aflRound: roundRow?.aflRound ?? null,
      season: roundRow?.season?.year ?? undefined,
      players: lineups.flatMap((lineup) =>
        lineup.players.map(({ playerId, player }) => ({ playerId, club: player.club }))
      ),
    });

    const pushKeys: string[] = [];
    for (const member of members.filter(isActivePrismaMembership)) {
      const problems = findLineupProblems({
        stage,
        lineup:
          lineupByMember
            .get(member.id)
            ?.map(({ playerId, slot, player }) => ({ playerId, slot, name: player.name })) ?? null,
        fieldSpots,
        fixturesByPlayerId: fixtures.ok ? fixtures.fixturesByPlayerId : new Map(),
        injuryFor,
        now,
      });
      if (!problems) continue;
      coachesDue += 1;
      // Before a game each player gets his own message, sent once. One message for all of them would
      // go out again whenever another player joined the list or one of them ran out.
      const notices =
        stage === 'BEFORE_GAME'
          ? problems.out.map((player) => ({ ...problems, out: [player] }))
          : [problems];
      for (const notice of notices) {
        const copy = lineupReminderCopy({
          due,
          problems: notice,
          leagueName: league.name,
          timeZone: league.settings.timeZone,
        });
        // The key is what stops a repeat.
        const eventKey = [
          'lineup',
          seasonId,
          round,
          stage,
          ...(stage === 'BEFORE_GAME' ? [notice.out[0].playerId] : []),
        ].join(':');
        await enqueueLeagueEventEmail({
          leagueId: league.id,
          userId: member.userId,
          preferenceKey: 'lineupReminder',
          eventKey,
          eventType: 'LINEUP_REMINDER',
          subject: copy.subject,
          heading: `Your Round ${round} team`,
          bodyLines: copy.lines,
          ctaLabel: 'Open My Team',
          ctaPath: `/leagues/${encodeURIComponent(league.id)}?tab=lineup`,
        });
        await enqueuePush(prisma, {
          leagueId: league.id,
          userIds: [member.userId],
          preferenceKey: 'lineupReminder',
          eventKey,
          eventType: 'LINEUP_REMINDER',
          title: `Your Round ${round} team`,
          body: () => copy.push,
          path: '/team',
        });
        pushKeys.push(eventKey);
      }
    }
    if (pushKeys.length > 0) await sendPushesNow([...new Set(pushKeys)]);
  }
  return coachesDue;
}

/**
 * Tells coaches whose lineup needs them, by email and on their phone: the day before it locks, again
 * in the last two hours if it still does, and before a player's own game once the round has begun.
 * A coach whose lineup is ready hears nothing.
 */
export async function sendDueLineupReminders(now = new Date()): Promise<LineupReminderRun> {
  const run: LineupReminderRun = { coachesDue: 0, failedLeagueIds: [] };
  // One league at a time, so a failure in one never stops the others.
  for (const league of await loadCandidateLeagues(now)) {
    try {
      run.coachesDue += await remindLeague(league, now);
    } catch (error) {
      run.failedLeagueIds.push(league.id);
      logger.error('Lineup reminders failed for a league', {
        leagueId: league.id,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
  return run;
}
