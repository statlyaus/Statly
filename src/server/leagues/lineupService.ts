import { isDeepStrictEqual } from 'node:util';

import type { Prisma } from '@prisma/client';

import { SCHEDULED_GAME_LENGTH_MS } from '@/server/etl/missingAflResults';
import { getRoundMatchesResult } from '@/server/etl/etlRoundData';
import { positionSuitsSlot } from '@/lib/leagues/lineupAutoFill';
import { prisma } from '@/lib/prisma';
import { getTeamName } from '@/lib/teamLogos';
import { resolveCanonicalPlayerIds } from '@/server/players/playerIdentityService';

import {
  activeSeasonIdOf,
  currentFixtureMatchupWhere,
  currentFixtureRoundWhere,
  requireActiveSeasonId,
} from './activeSeason';
import { normalizeCompetitionRules, type CompetitionRules } from './competitionRules';
import { INTERACTIVE_LEAGUE_LOCK, LeagueBusyError, lockLeagueRowOrBusy } from './leagueRowLock';
import { lineupMovedOn, readLineupBase } from './lineupConflict';
import { normalizeLineupSlots } from './lineupSettings';
import type { ActiveLineupSlot, LeagueLineupSlot, LineupSlotSettings } from './scoringTypes';
import { resolveCurrentCompetitionRound } from '@/server/leagues/currentCompetitionRound';

const LINEUP_SLOTS = new Set<LeagueLineupSlot>([
  'FWD',
  'DEF',
  'MID',
  'RUC',
  'UTIL',
  'INTERCHANGE',
  'BENCH',
]);

export interface RosterLineupPlayer {
  playerId: string;
  /** Named in a refusal in place of the id. */
  name?: string;
  position: string | null;
  club?: string | null;
  gameStartsAt?: Date | null;
  /** The round has started and this player's AFL game start is unknown, so he is held in place. */
  startTimeUnknown?: boolean;
}

export interface SubmittedLineupPlayer {
  playerId: string;
  slot: LeagueLineupSlot;
  slotIndex: number;
}

export interface ValidateLineupSubmissionInput {
  lineupSlots: LineupSlotSettings;
  rosterPlayers: readonly RosterLineupPlayer[];
  existingLockedPlayers: readonly SubmittedLineupPlayer[];
  submittedPlayers: readonly SubmittedLineupPlayer[];
  interchangeSlots?: number;
  /** Names of submitted players who may have left the squad, for a refusal. */
  playerNames?: ReadonlyMap<string, string>;
  now?: Date;
}

export interface LineupValidationResult {
  ok: boolean;
  errors: string[];
}

export interface MemberLineupRoundContext {
  source: 'PUBLISHED' | 'SETUP_FALLBACK';
  round: number;
  aflRound: number | null;
  /** AFL season year of the round's `LeagueSeason`; null when the round is not linked to one. */
  seasonYear: number | null;
  phase: 'REGULAR' | 'FINALS';
  roundStatus: 'SCHEDULED' | 'NO_MATCHUP' | 'PENDING' | 'LOCKED' | 'FINAL';
  startsAt: Date | null;
  fallbackLockAt: Date | null;
  lockAt: Date | null;
  lockState: 'OPEN' | 'LOCKED' | 'PUBLISHED_PENDING' | 'NO_MATCHUP';
  /** This team's matchup in the round, so a link to it opens theirs and not the viewer's. */
  matchupId?: string | null;
  opponent: { id: string; teamName: string } | null;
}

export type RoundTimingStatus = 'AVAILABLE' | 'PUBLISHED_PENDING';

export type RoundPlayerGameStartsResult =
  | {
      ok: true;
      gameStartsByPlayerId: Map<string, Date>;
      timingStatus: RoundTimingStatus;
      /** Players with no matched AFL game and no confirmed club bye. */
      startUnknownPlayerIds: Set<string>;
      /** The earliest official game start in the AFL round, if any. */
      firstGameStartsAt: Date | null;
    }
  | { ok: false; error: string };

export function resolveRequestedLineupRound({
  requestedRound,
  publishedCurrentRound,
}: {
  requestedRound: string;
  publishedCurrentRound: number | null;
}): number | null {
  if (requestedRound === 'current' || requestedRound === 'next') {
    const resolvedRound = publishedCurrentRound ?? 1;
    return Number.isSafeInteger(resolvedRound) && resolvedRound > 0 ? resolvedRound : null;
  }

  if (!/^[1-9]\d*$/.test(requestedRound)) return null;
  const parsedRound = Number(requestedRound);
  return Number.isSafeInteger(parsedRound) ? parsedRound : null;
}

export function createSetupLineupRoundContext(round: number): MemberLineupRoundContext {
  return {
    source: 'SETUP_FALLBACK',
    round,
    aflRound: null,
    seasonYear: null,
    phase: 'REGULAR',
    roundStatus: 'PENDING',
    startsAt: null,
    fallbackLockAt: null,
    lockAt: null,
    lockState: 'PUBLISHED_PENDING',
    opponent: null,
  };
}

export type SaveMemberLineupResult =
  | { ok: true; data: Awaited<ReturnType<typeof loadMemberLineup>> }
  | {
      ok: false;
      code: 'INVALID_LINEUP' | 'TIMING_UNAVAILABLE' | 'RETRY_REQUIRED' | 'LINEUP_CHANGED';
      errors: string[];
    };

export function isLineupPlayerLocked(
  gameStartsAt: Date | null | undefined,
  now = new Date()
): boolean {
  return Boolean(gameStartsAt && gameStartsAt.getTime() <= now.getTime());
}

interface ZonedDateTimeParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

function getZonedDateTimeParts(date: Date, timeZone: string): ZonedDateTimeParts {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    calendar: 'iso8601',
    numberingSystem: 'latn',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const values = new Map(parts.map((part) => [part.type, Number(part.value)]));

  return {
    year: values.get('year')!,
    month: values.get('month')!,
    day: values.get('day')!,
    hour: values.get('hour')!,
    minute: values.get('minute')!,
    second: values.get('second')!,
  };
}

function zonedDateTimeToUtc(parts: ZonedDateTimeParts, timeZone: string): Date {
  const intendedWallTime = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second
  );
  let candidateTime = intendedWallTime;

  for (let attempt = 0; attempt < 4; attempt += 1) {
    const observed = getZonedDateTimeParts(new Date(candidateTime), timeZone);
    const observedWallTime = Date.UTC(
      observed.year,
      observed.month - 1,
      observed.day,
      observed.hour,
      observed.minute,
      observed.second
    );
    const adjustment = intendedWallTime - observedWallTime;
    if (adjustment === 0) return new Date(candidateTime);
    candidateTime += adjustment;
  }

  throw new RangeError(`Unable to resolve lineup lock time in ${timeZone}.`);
}

function resolveThursdayLock(startsAt: Date | null, timeZone: string): Date | null {
  if (!startsAt) return null;

  const localStart = getZonedDateTimeParts(startsAt, timeZone);
  const anchor = new Date(Date.UTC(localStart.year, localStart.month - 1, localStart.day));
  const daysSinceThursday = (anchor.getUTCDay() + 3) % 7;
  // A Monday to Wednesday round starts before the Thursday that would lock it, so it locks at its own start
  // rather than on the previous week's Thursday, while the previous round is still being played.
  if (daysSinceThursday >= 4) return startsAt;
  anchor.setUTCDate(anchor.getUTCDate() - daysSinceThursday);

  return zonedDateTimeToUtc(
    {
      year: anchor.getUTCFullYear(),
      month: anchor.getUTCMonth() + 1,
      day: anchor.getUTCDate(),
      hour: 19,
      minute: 0,
      second: 0,
    },
    timeZone
  );
}

/**
 * The Thursday round lock is an AFL-calendar deadline, always 7:00 pm Sydney time, so it falls before
 * the Thursday night game whatever display timezone (`LeagueSettings.timeZone`) the league uses.
 */
const AFL_LOCK_TIME_ZONE = 'Australia/Sydney';

/**
 * AFL fixtures and match times are read for the season the competition round belongs to, the
 * same year scoring uses, rather than the calendar year the request happens to run in.
 */
const ROUND_SEASON_YEAR = { season: { select: { year: true } } } as const;

/** The league's current fixture (activeSeason.ts): its active season at its rules version. */
function currentFixtureOf(
  league: { id: string; activeSeasonId: string | null },
  settings: { competitionRulesVersion: number }
) {
  return {
    leagueId: league.id,
    seasonId: activeSeasonIdOf(league),
    fixtureVersion: settings.competitionRulesVersion,
  };
}

/** When the whole round locks (its deadline, else the Thursday lock), or null when it does not. */
export function resolveRoundLockAt(
  rules: CompetitionRules,
  competitionRound: { startsAt: Date | null; fallbackLockAt: Date | null }
) {
  if (competitionRound.fallbackLockAt) return competitionRound.fallbackLockAt;
  if (rules.lockPolicy === 'THURSDAY_7PM_AEST') {
    return resolveThursdayLock(competitionRound.startsAt, AFL_LOCK_TIME_ZONE);
  }
  return null;
}

export interface NextLineupLock {
  round: number;
  /** When the whole round locks, or when its first game starts if players lock one by one. */
  at: Date;
  wholeRound: boolean;
}

/** The next lineup lock still to come, or null when there is none or its time is not known yet. */
export function resolveNextLineupLock(
  rules: CompetitionRules,
  rounds: readonly {
    round: number;
    status: string;
    lockedAt: Date | null;
    startsAt: Date | null;
    fallbackLockAt: Date | null;
  }[],
  now = new Date()
): NextLineupLock | null {
  for (const round of rounds) {
    if (round.status !== 'SCHEDULED' && round.status !== 'PENDING') continue;
    const roundLockAt = round.lockedAt ?? resolveRoundLockAt(rules, round);
    // A round deadline can fall after the first game, whose players have locked by then.
    const firstGameLocks =
      rules.lockPolicy === 'INDIVIDUAL_GAME_START' &&
      round.startsAt !== null &&
      (!roundLockAt || round.startsAt < roundLockAt);
    const at = firstGameLocks ? round.startsAt : roundLockAt;
    // A later round's lock must not stand in for this one's.
    if (!at) return null;
    if (at > now) return { round: round.round, at, wholeRound: !firstGameLocks };
  }
  return null;
}

/**
 * True once a round's lineup is locked as a whole: the round is closed, or its round lock time (the
 * Thursday lock or a round deadline) has passed. A lineup save refuses such a round, so a roster
 * move must leave its rows alone too.
 */
export function isRoundLineupLocked(
  rules: CompetitionRules,
  competitionRound: {
    status: string;
    lockedAt: Date | null;
    startsAt: Date | null;
    fallbackLockAt: Date | null;
  },
  now: Date
): boolean {
  if (competitionRound.status === 'LOCKED' || competitionRound.status === 'FINAL') return true;
  const lockAt = competitionRound.lockedAt ?? resolveRoundLockAt(rules, competitionRound);
  return Boolean(lockAt && lockAt <= now);
}

export async function loadMemberLineupRoundContext({
  leagueId,
  memberId,
  round,
  now = new Date(),
}: {
  leagueId: string;
  memberId: string;
  round: number;
  now?: Date;
}): Promise<MemberLineupRoundContext | null> {
  const league = await prisma.league.findUnique({
    where: { id: leagueId },
    include: { settings: true },
  });
  if (!league?.settings || league.settings.competitionRulesVersion < 1) return null;

  const fixture = currentFixtureOf(league, league.settings);
  const competitionRound = await prisma.leagueCompetitionRound.findFirst({
    where: { ...currentFixtureRoundWhere(fixture), round },
    include: ROUND_SEASON_YEAR,
  });
  if (!competitionRound) return null;

  const matchup = await prisma.leagueMatchup.findFirst({
    where: {
      AND: [
        currentFixtureMatchupWhere(fixture),
        { round, OR: [{ homeMemberId: memberId }, { awayMemberId: memberId }] },
      ],
    },
    include: {
      homeMember: { select: { id: true, teamName: true } },
      awayMember: { select: { id: true, teamName: true } },
    },
  });
  const opponent =
    matchup?.homeMemberId === memberId
      ? matchup.awayMember
      : matchup?.awayMemberId === memberId
        ? matchup.homeMember
        : null;
  const rules = normalizeCompetitionRules(league.settings.competitionRulesJson, 'goals');
  const lockAt = competitionRound.lockedAt ?? resolveRoundLockAt(rules, competitionRound);
  const lockState = deriveLineupLockState(competitionRound, lockAt, now);

  return {
    source: 'PUBLISHED',
    round: competitionRound.round,
    aflRound: competitionRound.aflRound,
    seasonYear: competitionRound.season?.year ?? null,
    phase: competitionRound.phase,
    roundStatus: competitionRound.status,
    startsAt: competitionRound.startsAt,
    fallbackLockAt: competitionRound.fallbackLockAt,
    lockAt,
    lockState,
    matchupId: matchup?.id ?? null,
    opponent,
  };
}

function deriveLineupLockState(
  competitionRound: {
    status: MemberLineupRoundContext['roundStatus'];
    startsAt: Date | null;
    fallbackLockAt: Date | null;
  },
  lockAt: Date | null,
  now: Date
): MemberLineupRoundContext['lockState'] {
  if (competitionRound.status === 'NO_MATCHUP') return 'NO_MATCHUP';
  if (competitionRound.status === 'LOCKED' || competitionRound.status === 'FINAL') return 'LOCKED';
  if (lockAt && lockAt <= now) return 'LOCKED';
  if (!competitionRound.startsAt && !competitionRound.fallbackLockAt) return 'PUBLISHED_PENDING';
  return 'OPEN';
}

export interface LineupRoundSummary {
  round: number;
  aflRound: number | null;
  seasonYear: number | null;
  phase: 'REGULAR' | 'FINALS';
  status: MemberLineupRoundContext['roundStatus'];
  startsAt: Date | null;
  endsAt: Date | null;
  lockAt: Date | null;
  lockState: MemberLineupRoundContext['lockState'];
}

/** Every published round with the lock state a manager would see on the lineup page. */
export async function loadLineupRoundSummaries(
  leagueId: string,
  now = new Date()
): Promise<LineupRoundSummary[]> {
  const league = await prisma.league.findUnique({
    where: { id: leagueId },
    include: { settings: true },
  });
  if (!league?.settings || league.settings.competitionRulesVersion < 1) return [];

  const rules = normalizeCompetitionRules(league.settings.competitionRulesJson, 'goals');
  const rounds = await prisma.leagueCompetitionRound.findMany({
    where: currentFixtureRoundWhere(currentFixtureOf(league, league.settings)),
    orderBy: { round: 'asc' },
    include: ROUND_SEASON_YEAR,
  });
  return rounds.map((competitionRound) => {
    const lockAt = competitionRound.lockedAt ?? resolveRoundLockAt(rules, competitionRound);
    return {
      round: competitionRound.round,
      aflRound: competitionRound.aflRound,
      seasonYear: competitionRound.season?.year ?? null,
      phase: competitionRound.phase,
      status: competitionRound.status,
      startsAt: competitionRound.startsAt,
      endsAt: competitionRound.endsAt,
      lockAt,
      lockState: deriveLineupLockState(competitionRound, lockAt, now),
    };
  });
}

/**
 * The first round a manager can still change: the round in progress when players lock
 * individually, otherwise the next round that has not locked. Falls back to the current round.
 * Pass `summaries` when the rounds are already loaded.
 */
export async function resolveNextEditableRoundNumber(
  leagueId: string,
  now = new Date(),
  summaries?: readonly LineupRoundSummary[]
): Promise<number | null> {
  const rounds = summaries ?? (await loadLineupRoundSummaries(leagueId, now));
  const editable = rounds.find(
    (summary) => summary.lockState === 'OPEN' || summary.lockState === 'PUBLISHED_PENDING'
  );
  return editable?.round ?? resolveCurrentCompetitionRoundNumber(leagueId, now);
}

export async function resolveCurrentCompetitionRoundNumber(
  leagueId: string,
  now = new Date()
): Promise<number | null> {
  return (await loadCurrentCompetitionRound(leagueId, now))?.round ?? null;
}

/** The league's current round, by the same definition as the matchups page. */
export async function loadCurrentCompetitionRound(leagueId: string, now = new Date()) {
  const settings = await prisma.leagueSettings.findFirst({
    where: { league: { id: leagueId } },
    select: { competitionRulesVersion: true, league: { select: { activeSeasonId: true } } },
  });
  if (!settings || settings.competitionRulesVersion < 1) return null;

  const rounds = await prisma.leagueCompetitionRound.findMany({
    where: currentFixtureRoundWhere(
      currentFixtureOf(
        { id: leagueId, activeSeasonId: settings.league?.activeSeasonId ?? null },
        settings
      )
    ),
    orderBy: { round: 'asc' },
    select: { round: true, status: true, startsAt: true, endsAt: true },
  });
  return resolveCurrentCompetitionRound(rounds, now);
}

/** One spelling per AFL club, the key of every club lookup in a round's matches. */
export function clubKey(club: string) {
  return getTeamName(club).toUpperCase();
}

type RoundMatch = Extract<
  Awaited<ReturnType<typeof getRoundMatchesResult>>,
  { ok: true }
>['matches'][number];

/** Older than any caller's `now`, which is taken before the matches are read. */
const STARTED_MS_AGO = 60 * 1000;

/**
 * A match being played or finished has started, whatever a corrected start time says. Its start is
 * then put in the past: one at this instant would still be ahead of the caller's `now`, so the
 * player would read as free while the move's timing had already run out.
 */
function resolveMatchStart(match: RoundMatch): Date {
  const scheduledAt = new Date(match.start_time_utc);
  const played = match.status === 'in_progress' || match.status === 'final';
  if (!played || !(scheduledAt.getTime() > Date.now() - STARTED_MS_AGO)) return scheduledAt;
  const startedAgo = match.status === 'final' ? SCHEDULED_GAME_LENGTH_MS : STARTED_MS_AGO;
  return new Date(Date.now() - startedAgo);
}

/** Each club's game start, the clubs on a confirmed bye, and the round's first game start. */
function indexRoundMatchStarts(matches: readonly RoundMatch[]) {
  const startsByClub = new Map<string, Date>();
  const byeClubs = new Set<string>();
  let firstGameStartsAt: Date | null = null;
  for (const match of matches) {
    for (const club of match.confirmed_bye_teams ?? []) {
      if (typeof club === 'string' && club.trim()) byeClubs.add(clubKey(club));
    }
    const startsAt = resolveMatchStart(match);
    if (!Number.isFinite(startsAt.getTime())) continue;
    if (!firstGameStartsAt || startsAt < firstGameStartsAt) firstGameStartsAt = startsAt;
    startsByClub.set(clubKey(match.home_team), startsAt);
    startsByClub.set(clubKey(match.away_team), startsAt);
  }
  return { startsByClub, byeClubs, firstGameStartsAt };
}

const TIMING_UNAVAILABLE_MESSAGE = 'Official AFL match timing is temporarily unavailable.';

/** Each club's game start in one AFL round, by `clubKey`. */
export async function loadRoundClubStarts({
  aflRound,
  season = new Date().getFullYear(),
}: {
  aflRound: number | null;
  season?: number;
}): Promise<{ ok: true; startsByClub: Map<string, Date> } | { ok: false; error: string }> {
  if (!aflRound) return { ok: true, startsByClub: new Map() };
  const result = await getRoundMatchesResult(season, aflRound);
  if (!result.ok) return { ok: false, error: TIMING_UNAVAILABLE_MESSAGE };
  return { ok: true, startsByClub: indexRoundMatchStarts(result.matches).startsByClub };
}

/**
 * Fail closed: once the round's first game has started (the competition round start or the first
 * official game, whichever is earlier), a player whose own game start is unknown stays where he
 * is. No lock time is stored for him, so a later official start time still applies.
 */
export function resolveStartUnknownHeldPlayerIds(
  timingResult: RoundPlayerGameStartsResult,
  competitionRound: { startsAt: Date | null } | null,
  now: Date
): ReadonlySet<string> {
  if (!timingResult.ok) return new Set();
  const roundStartedAt = [competitionRound?.startsAt, timingResult.firstGameStartsAt]
    .filter((date): date is Date => date instanceof Date)
    .sort((left, right) => left.getTime() - right.getTime())[0];
  return roundStartedAt && roundStartedAt <= now ? timingResult.startUnknownPlayerIds : new Set();
}

export async function loadRoundPlayerGameStarts({
  aflRound,
  players,
  season = new Date().getFullYear(),
}: {
  aflRound: number | null;
  players: readonly Pick<RosterLineupPlayer, 'playerId' | 'club'>[];
  season?: number;
}): Promise<RoundPlayerGameStartsResult> {
  if (!aflRound || players.length === 0) {
    return {
      ok: true,
      gameStartsByPlayerId: new Map<string, Date>(),
      timingStatus: 'PUBLISHED_PENDING',
      startUnknownPlayerIds: new Set(players.map((player) => player.playerId)),
      firstGameStartsAt: null,
    };
  }

  const result = await getRoundMatchesResult(season, aflRound);
  if (!result.ok) {
    return { ok: false, error: TIMING_UNAVAILABLE_MESSAGE };
  }

  const { startsByClub, byeClubs, firstGameStartsAt } = indexRoundMatchStarts(result.matches);
  const gameStartsByPlayerId = new Map<string, Date>();
  const startUnknownPlayerIds = new Set<string>();
  for (const player of players) {
    const club = player.club ? clubKey(player.club) : null;
    const startsAt = club ? startsByClub.get(club) : undefined;
    if (startsAt) gameStartsByPlayerId.set(player.playerId, startsAt);
    else if (!club || !byeClubs.has(club)) startUnknownPlayerIds.add(player.playerId);
  }

  return {
    ok: true,
    gameStartsByPlayerId,
    timingStatus: gameStartsByPlayerId.size === players.length ? 'AVAILABLE' : 'PUBLISHED_PENDING',
    startUnknownPlayerIds,
    firstGameStartsAt,
  };
}

export interface RoundPlayerFixture {
  startsAt: Date | null;
  /** Canonical club name of the AFL opponent, or null on a bye. */
  opponent: string | null;
  isHome: boolean | null;
  bye: boolean;
  status: 'scheduled' | 'in_progress' | 'final' | null;
}

/**
 * Each player's AFL fixture for the round: opponent, home or away, start time, and whether their
 * club has a confirmed bye. Players whose club is not in the fixture list are left out rather than
 * guessed. Display-only: lock enforcement still uses `loadRoundPlayerGameStarts`.
 */
export async function loadRoundPlayerFixtures({
  aflRound,
  players,
  season = new Date().getFullYear(),
}: {
  aflRound: number | null;
  players: readonly Pick<RosterLineupPlayer, 'playerId' | 'club'>[];
  season?: number;
}): Promise<{ ok: true; fixturesByPlayerId: Map<string, RoundPlayerFixture> } | { ok: false }> {
  const fixturesByPlayerId = new Map<string, RoundPlayerFixture>();
  if (!aflRound || players.length === 0) return { ok: true, fixturesByPlayerId };

  const result = await getRoundMatchesResult(season, aflRound);
  if (!result.ok) return { ok: false };

  const byClub = new Map<string, RoundPlayerFixture>();
  const byeClubs = new Set<string>();
  for (const match of result.matches) {
    const parsedStart = new Date(match.start_time_utc);
    const startsAt = Number.isFinite(parsedStart.getTime()) ? parsedStart : null;
    const status = match.status ?? null;
    const home = getTeamName(match.home_team);
    const away = getTeamName(match.away_team);
    byClub.set(home.toUpperCase(), { startsAt, opponent: away, isHome: true, bye: false, status });
    byClub.set(away.toUpperCase(), { startsAt, opponent: home, isHome: false, bye: false, status });
    for (const club of match.confirmed_bye_teams ?? []) {
      if (typeof club === 'string' && club.trim()) byeClubs.add(getTeamName(club).toUpperCase());
    }
  }

  for (const player of players) {
    if (!player.club) continue;
    const key = getTeamName(player.club).toUpperCase();
    const fixture = byClub.get(key);
    if (fixture) fixturesByPlayerId.set(player.playerId, fixture);
    else if (byeClubs.has(key)) {
      fixturesByPlayerId.set(player.playerId, {
        startsAt: null,
        opponent: null,
        isHome: null,
        bye: true,
        status: null,
      });
    }
  }
  return { ok: true, fixturesByPlayerId };
}

export function validateLineupSubmission(
  input: ValidateLineupSubmissionInput
): LineupValidationResult {
  const errors: string[] = [];
  const now = input.now ?? new Date();
  const rosterByPlayerId = new Map(input.rosterPlayers.map((player) => [player.playerId, player]));
  const nameOf = (playerId: string) =>
    rosterByPlayerId.get(playerId)?.name ??
    input.playerNames?.get(playerId) ??
    `Player ${playerId}`;
  const seenPlayerIds = new Set<string>();
  const occupiedSlots = new Set<string>();
  const activeSlotCounts = new Map<ActiveLineupSlot, number>();
  const lockedPlayersById = new Map(
    input.existingLockedPlayers.map((player) => [player.playerId, player])
  );

  for (const player of input.submittedPlayers) {
    if (seenPlayerIds.has(player.playerId)) {
      errors.push(`${nameOf(player.playerId)} is a duplicate lineup selection.`);
    }
    seenPlayerIds.add(player.playerId);

    if (!LINEUP_SLOTS.has(player.slot)) {
      errors.push(`Slot ${player.slot} is not supported.`);
      continue;
    }

    const slotKey = `${player.slot}:${player.slotIndex}`;
    if (occupiedSlots.has(slotKey)) {
      errors.push(`Slot ${slotKey} has more than one player.`);
    }
    occupiedSlots.add(slotKey);

    if (!Number.isInteger(player.slotIndex) || player.slotIndex < 0) {
      errors.push(`Slot index for ${nameOf(player.playerId)} must be a non-negative integer.`);
    }

    const rosterPlayer = rosterByPlayerId.get(player.playerId);
    if (!rosterPlayer) {
      errors.push(`${nameOf(player.playerId)} is no longer in your squad.`);
      continue;
    }

    const lockedPlayer = lockedPlayersById.get(player.playerId);
    const isUnchangedLockedAssignment = Boolean(
      lockedPlayer &&
      lockedPlayer.slot === player.slot &&
      lockedPlayer.slotIndex === player.slotIndex
    );
    if (lockedPlayer && !isUnchangedLockedAssignment) {
      errors.push(`${nameOf(player.playerId)} is locked.`);
    }
    if (rosterPlayer.startTimeUnknown && !lockedPlayer) {
      errors.push(
        `${nameOf(player.playerId)} is locked: his AFL game start time is not known and the round has started.`
      );
    } else if (isLineupPlayerLocked(rosterPlayer.gameStartsAt, now) && !lockedPlayer) {
      errors.push(`${nameOf(player.playerId)} is locked.`);
    }
    // DEF, MID, RUC and FWD take only players listed in that position; UTIL and interchange
    // take anyone. A locked player already in place is left alone.
    if (
      !isUnchangedLockedAssignment &&
      player.slot !== 'BENCH' &&
      !positionSuitsSlot(rosterPlayer.position, player.slot)
    ) {
      errors.push(
        `${nameOf(player.playerId)} is listed as ${rosterPlayer.position || 'no position'} and can't play ${player.slot}.`
      );
    }

    if (player.slot === 'INTERCHANGE') {
      if (player.slotIndex >= (input.interchangeSlots ?? 0) && !isUnchangedLockedAssignment) {
        errors.push(
          `Interchange slot ${player.slotIndex + 1} exceeds the configured interchange count.`
        );
      }
    } else if (player.slot !== 'BENCH') {
      const activeSlot = player.slot;
      const exceedsConfiguredSlots = player.slotIndex >= input.lineupSlots[activeSlot];
      if (!(isUnchangedLockedAssignment && exceedsConfiguredSlots)) {
        activeSlotCounts.set(activeSlot, (activeSlotCounts.get(activeSlot) ?? 0) + 1);
      }
      if (exceedsConfiguredSlots && !isUnchangedLockedAssignment) {
        errors.push(`Slot ${player.slot}:${player.slotIndex} exceeds the configured lineup count.`);
      }
    }
  }

  for (const [slot, count] of activeSlotCounts) {
    if (count > input.lineupSlots[slot]) {
      errors.push(`${slot} has ${count} players but only ${input.lineupSlots[slot]} are allowed.`);
    }
  }

  for (const lockedPlayer of input.existingLockedPlayers) {
    const submittedPlayer = input.submittedPlayers.find(
      (player) => player.playerId === lockedPlayer.playerId
    );
    if (
      !submittedPlayer ||
      submittedPlayer.slot !== lockedPlayer.slot ||
      submittedPlayer.slotIndex !== lockedPlayer.slotIndex
    ) {
      errors.push(`${nameOf(lockedPlayer.playerId)} is locked and must remain in place.`);
    }
  }

  return { ok: errors.length === 0, errors };
}

function isLeagueLineupSlot(value: unknown): value is LeagueLineupSlot {
  return typeof value === 'string' && LINEUP_SLOTS.has(value as LeagueLineupSlot);
}

export function normalizeLegacyBenchAssignments<
  TPlayer extends { slot: string; slotIndex: number },
>(players: readonly TPlayer[]): Array<TPlayer & { slot: LeagueLineupSlot }> {
  const occupiedInterchangeIndexes = new Set(
    players.flatMap((player) =>
      player.slot === 'INTERCHANGE' &&
      Number.isSafeInteger(player.slotIndex) &&
      player.slotIndex >= 0
        ? [player.slotIndex]
        : []
    )
  );

  return players.map((player) => {
    if (player.slot !== 'BENCH') {
      return { ...player, slot: player.slot as LeagueLineupSlot };
    }

    let slotIndex =
      Number.isSafeInteger(player.slotIndex) &&
      player.slotIndex >= 0 &&
      !occupiedInterchangeIndexes.has(player.slotIndex)
        ? player.slotIndex
        : 0;
    while (occupiedInterchangeIndexes.has(slotIndex)) slotIndex += 1;
    occupiedInterchangeIndexes.add(slotIndex);

    return { ...player, slot: 'INTERCHANGE', slotIndex };
  });
}

function normalizeSubmittedPlayers(players: readonly unknown[]): SubmittedLineupPlayer[] {
  const parsedPlayers = players.flatMap((player) => {
    if (!player || typeof player !== 'object') return [];
    const source = player as Record<string, unknown>;
    const slotIndex =
      typeof source.slotIndex === 'number'
        ? source.slotIndex
        : typeof source.slotIndex === 'string' && source.slotIndex.trim() !== ''
          ? Number(source.slotIndex)
          : Number.NaN;

    const playerId = typeof source.playerId === 'string' ? source.playerId.trim() : '';
    if (!playerId || !isLeagueLineupSlot(source.slot)) {
      return [];
    }

    return {
      playerId,
      slot: source.slot,
      slotIndex,
    };
  });

  return normalizeLegacyBenchAssignments(parsedPlayers).map((player, index) => {
    const submittedSlotIndex = parsedPlayers[index]?.slotIndex;
    const hasValidSlotIndex =
      Number.isSafeInteger(submittedSlotIndex) && (submittedSlotIndex ?? -1) >= 0;

    return {
      ...player,
      slotIndex: hasValidSlotIndex ? player.slotIndex : (submittedSlotIndex ?? Number.NaN),
    };
  });
}

type PersistedLineupPlayer = {
  id: string;
  playerId: string;
  slot: string;
  slotIndex: number;
  lockedAt: Date | null;
};

async function normalizePersistedBenchAssignments(
  tx: Prisma.TransactionClient,
  players: readonly PersistedLineupPlayer[]
) {
  const normalizedPlayers = normalizeLegacyBenchAssignments(players);
  for (let index = 0; index < players.length; index += 1) {
    if (players[index]?.slot !== 'BENCH') continue;
    const normalizedPlayer = normalizedPlayers[index];
    if (!normalizedPlayer) continue;
    await tx.leagueLineupPlayer.update({
      where: { id: normalizedPlayer.id },
      data: { slot: 'INTERCHANGE', slotIndex: normalizedPlayer.slotIndex },
    });
  }
  return normalizedPlayers;
}

/**
 * A lock is stamped with the match's start time and outlives a postponement. Once the fixture gives
 * that player a start still to come, the old stamp holds nobody.
 */
function isStaleLock(
  player: Pick<PersistedLineupPlayer, 'playerId' | 'lockedAt'>,
  gameStartsByPlayerId: ReadonlyMap<string, Date>,
  now: Date
): boolean {
  const gameStartsAt = gameStartsByPlayerId.get(player.playerId);
  return Boolean(player.lockedAt && gameStartsAt && gameStartsAt > now);
}

function clearStaleLock(
  db: Pick<Prisma.TransactionClient, 'leagueLineupPlayer'>,
  player: Pick<PersistedLineupPlayer, 'id' | 'lockedAt'>
) {
  return db.leagueLineupPlayer.updateMany({
    where: { id: player.id, lockedAt: player.lockedAt },
    data: { lockedAt: null },
  });
}

export async function synchronizeLineupPlayerLocks({
  players,
  gameStartsByPlayerId,
  now = new Date(),
  persist = true,
}: {
  players: readonly Pick<PersistedLineupPlayer, 'id' | 'playerId' | 'lockedAt'>[];
  gameStartsByPlayerId: ReadonlyMap<string, Date>;
  now?: Date;
  /** False works the locks out without storing them, for a coach looking at someone else's team. */
  persist?: boolean;
}) {
  const effectiveLocksByPlayerId = new Map<string, Date>();
  const updates: Promise<unknown>[] = [];

  for (const player of players) {
    if (isStaleLock(player, gameStartsByPlayerId, now)) {
      if (persist) updates.push(clearStaleLock(prisma, player));
      continue;
    }
    if (player.lockedAt) {
      effectiveLocksByPlayerId.set(player.playerId, player.lockedAt);
      continue;
    }
    const gameStartsAt = gameStartsByPlayerId.get(player.playerId);
    if (!isLineupPlayerLocked(gameStartsAt, now) || !gameStartsAt) continue;
    effectiveLocksByPlayerId.set(player.playerId, gameStartsAt);
    if (!persist) continue;
    updates.push(
      prisma.leagueLineupPlayer.updateMany({
        where: { id: player.id, lockedAt: null },
        data: { lockedAt: gameStartsAt },
      })
    );
  }

  await Promise.all(updates);
  return effectiveLocksByPlayerId;
}

export async function loadMemberLineup({
  leagueId,
  memberId,
  round,
  persist = true,
}: {
  leagueId: string;
  memberId: string;
  round: number;
  /** False leaves old BENCH rows as they are stored, for a coach looking at someone else's team. */
  persist?: boolean;
}) {
  return prisma.$transaction(async (tx) => {
    const seasonId = await requireActiveSeasonId(tx, leagueId);
    const query = {
      where: { leagueId_seasonId_memberId_round: { leagueId, seasonId, memberId, round } },
      include: {
        players: {
          include: { player: true },
          orderBy: [{ slot: 'asc' as const }, { slotIndex: 'asc' as const }],
        },
        autosubs: {
          orderBy: [{ resolvedAt: 'asc' as const }, { outgoingSlotIndex: 'asc' as const }],
        },
      },
    };
    const lineup = await tx.leagueLineup.findUnique(query);
    if (!persist || !lineup?.players.some((player) => player.slot === 'BENCH')) return lineup;

    await normalizePersistedBenchAssignments(tx, lineup.players);
    return tx.leagueLineup.findUnique(query);
  });
}

/** The listed players who are in another member's lineup for the round: each scores for one team. */
export async function findPlayersInOtherLineups(
  tx: Pick<Prisma.TransactionClient, 'leagueLineupPlayer'>,
  {
    leagueId,
    seasonId,
    round,
    memberId,
    playerIds,
  }: {
    leagueId: string;
    seasonId: string;
    round: number;
    memberId: string;
    playerIds: readonly string[];
  }
): Promise<Array<{ playerId: string; name: string }>> {
  if (playerIds.length === 0) return [];
  const rows = await tx.leagueLineupPlayer.findMany({
    where: {
      playerId: { in: [...playerIds] },
      lineup: { leagueId, seasonId, round, memberId: { not: memberId } },
    },
    select: { playerId: true, player: { select: { name: true } } },
  });
  return rows.map((row) => ({ playerId: row.playerId, name: row.player.name }));
}

/**
 * Splits off the players who already played for this team in the round and then left the squad. Their
 * rows stay whatever is submitted, so a submission may leave them out or name them where they are,
 * but it cannot move them or use their slot.
 */
function splitDepartedPlayers(
  submittedPlayers: readonly SubmittedLineupPlayer[],
  departedPlayers: ReadonlyArray<SubmittedLineupPlayer & { name: string }>
): { submitted: SubmittedLineupPlayer[]; errors: string[] } {
  const slotKey = (player: SubmittedLineupPlayer) => `${player.slot}:${player.slotIndex}`;
  const conflicts = departedPlayers.filter((departed) =>
    submittedPlayers.some(
      (player) =>
        (player.playerId === departed.playerId) !== (slotKey(player) === slotKey(departed))
    )
  );
  const departedIds = new Set(departedPlayers.map((player) => player.playerId));
  return {
    submitted: submittedPlayers.filter((player) => !departedIds.has(player.playerId)),
    errors: conflicts.map(
      ({ name }) =>
        `${name} played for your team this round before leaving your squad, so that spot stays taken.`
    ),
  };
}

export async function saveMemberLineup({
  leagueId,
  memberId,
  round,
  players,
  base,
}: {
  leagueId: string;
  memberId: string;
  round: number;
  players: readonly unknown[];
  /** The saved lineup these changes started from. An older app does not send it. */
  base?: unknown;
}): Promise<SaveMemberLineupResult> {
  if (!Number.isSafeInteger(round) || round <= 0) {
    return { ok: false, code: 'INVALID_LINEUP', errors: ['Invalid round.'] };
  }

  const normalizedPlayers = normalizeSubmittedPlayers(players);
  if (normalizedPlayers.length !== players.length) {
    return {
      ok: false,
      code: 'INVALID_LINEUP',
      errors: ['Lineup payload contains invalid player rows.'],
    };
  }

  const playerIdsByRequestedId = await resolveCanonicalPlayerIds(
    normalizedPlayers.map((player) => player.playerId)
  );
  if (normalizedPlayers.some((player) => !playerIdsByRequestedId.has(player.playerId))) {
    return {
      ok: false,
      code: 'INVALID_LINEUP',
      errors: ['Lineup contains a player who no longer exists.'],
    };
  }
  const submittedPlayers = normalizedPlayers.map((player) => ({
    ...player,
    playerId: playerIdsByRequestedId.get(player.playerId)!,
  }));

  const [league, initialRosterPlayers] = await Promise.all([
    prisma.league.findUnique({
      where: { id: leagueId },
      include: { settings: true },
    }),
    prisma.leagueRosterPlayer.findMany({
      where: { leagueId, memberId },
      include: { player: true },
    }),
  ]);

  if (!league?.settings) {
    return { ok: false, code: 'INVALID_LINEUP', errors: ['League not found.'] };
  }
  // A league in setup saves lineups without a round: before its first publication, after its fixture
  // is withdrawn, and after a new season starts, when its version still names last season's rounds.
  const initialCompetitionRound =
    league.settings.competitionStatus === 'SETUP' && league.settings.competitionRulesVersion === 0
      ? null
      : await prisma.leagueCompetitionRound.findFirst({
          where: { ...currentFixtureRoundWhere(currentFixtureOf(league, league.settings)), round },
          include: ROUND_SEASON_YEAR,
        });
  const initialIsSetupFallback =
    league.settings.competitionStatus === 'SETUP' && !initialCompetitionRound;
  if (!initialCompetitionRound && !initialIsSetupFallback) {
    return {
      ok: false,
      code: 'INVALID_LINEUP',
      errors: ['Publish the competition before saving lineups.'],
    };
  }

  const initialRules = normalizeCompetitionRules(league.settings.competitionRulesJson, 'goals');
  if (
    initialCompetitionRound &&
    (initialCompetitionRound.status === 'NO_MATCHUP' ||
      isRoundLineupLocked(initialRules, initialCompetitionRound, new Date()))
  ) {
    return { ok: false, code: 'INVALID_LINEUP', errors: ['This round is locked.'] };
  }

  // Players no longer in the squad keep their row once they have played, so their games count too.
  const savedRows = await prisma.leagueLineupPlayer.findMany({
    where: { lineup: { leagueId, seasonId: activeSeasonIdOf(league), memberId, round } },
    select: { playerId: true, player: { select: { name: true, club: true } } },
  });
  const savedNames = new Map(savedRows.map((row) => [row.playerId, row.player.name]));
  const squadIds = new Set(initialRosterPlayers.map((row) => row.playerId));
  const unnamedIds = submittedPlayers
    .map((player) => player.playerId)
    .filter((playerId) => !squadIds.has(playerId) && !savedNames.has(playerId));
  if (unnamedIds.length > 0) {
    const gone = await prisma.player.findMany({
      where: { id: { in: unnamedIds } },
      select: { id: true, name: true },
    });
    for (const player of gone) savedNames.set(player.id, player.name);
  }
  const clubByPlayerId = new Map(
    [...savedRows, ...initialRosterPlayers].map((row) => [row.playerId, row.player.club])
  );

  const timingResult: RoundPlayerGameStartsResult =
    initialRules.lockPolicy === 'INDIVIDUAL_GAME_START'
      ? await loadRoundPlayerGameStarts({
          aflRound: initialCompetitionRound?.aflRound ?? null,
          season: initialCompetitionRound?.season?.year ?? undefined,
          players: [...clubByPlayerId].map(([playerId, club]) => ({ playerId, club })),
        })
      : {
          ok: true,
          gameStartsByPlayerId: new Map<string, Date>(),
          timingStatus: 'AVAILABLE',
          startUnknownPlayerIds: new Set<string>(),
          firstGameStartsAt: null,
        };
  const roundNotStarted = Boolean(
    initialCompetitionRound?.startsAt && initialCompetitionRound.startsAt > new Date()
  );
  if (!timingResult.ok && !roundNotStarted) {
    return {
      ok: false,
      code: 'TIMING_UNAVAILABLE',
      errors: [timingResult.error],
    };
  }
  const gameStartsByPlayerId = timingResult.ok
    ? timingResult.gameStartsByPlayerId
    : new Map<string, Date>();

  const initialRosterFingerprint = initialRosterPlayers
    .map((row) => `${row.playerId}:${row.player.club}`)
    .sort()
    .join('|');

  const saveUnderLeagueLock = async (
    tx: Prisma.TransactionClient
  ): Promise<SaveMemberLineupResult> => {
    // Drops, trades, waiver awards and free-agent adds change rosters under the League row lock.
    // Taking it before the roster is re-read means a roster move either commits first (and the
    // roster check below sees it) or waits until this lineup is stored (and then clears the player
    // from it). Without it a drop could commit between the check and the write, leaving a lineup
    // that names a player who is no longer on the roster.
    await lockLeagueRowOrBusy(tx, leagueId, INTERACTIVE_LEAGUE_LOCK.waitMs);
    const [currentLeague, currentRosterPlayers] = await Promise.all([
      tx.league.findUnique({
        where: { id: leagueId },
        include: { settings: true },
      }),
      tx.leagueRosterPlayer.findMany({
        where: { leagueId, memberId },
        include: { player: true },
      }),
    ]);
    if (!currentLeague?.settings) {
      return { ok: false, code: 'INVALID_LINEUP', errors: ['League not found.'] };
    }

    const currentCompetitionRound =
      currentLeague.settings.competitionStatus === 'SETUP' &&
      currentLeague.settings.competitionRulesVersion === 0
        ? null
        : await tx.leagueCompetitionRound.findFirst({
            where: {
              ...currentFixtureRoundWhere(currentFixtureOf(currentLeague, currentLeague.settings)),
              round,
            },
          });
    const currentIsSetupFallback =
      currentLeague.settings.competitionStatus === 'SETUP' && !currentCompetitionRound;
    if (!currentCompetitionRound && !currentIsSetupFallback) {
      return {
        ok: false,
        code: 'INVALID_LINEUP',
        errors: ['Publish the competition before saving lineups.'],
      };
    }

    const currentRosterFingerprint = currentRosterPlayers
      .map((row) => `${row.playerId}:${row.player.club}`)
      .sort()
      .join('|');
    if (
      currentLeague.settings.competitionRulesVersion !== league.settings.competitionRulesVersion ||
      !isDeepStrictEqual(
        currentLeague.settings.competitionRulesJson,
        league.settings.competitionRulesJson
      ) ||
      currentCompetitionRound?.aflRound !== initialCompetitionRound?.aflRound ||
      currentRosterFingerprint !== initialRosterFingerprint
    ) {
      return {
        ok: false,
        code: 'RETRY_REQUIRED',
        errors: ['Lineup state changed while saving. Please try again.'],
      };
    }

    const currentRules = normalizeCompetitionRules(
      currentLeague.settings.competitionRulesJson,
      'goals'
    );
    const saveNow = new Date();
    if (
      currentCompetitionRound &&
      (currentCompetitionRound.status === 'NO_MATCHUP' ||
        isRoundLineupLocked(currentRules, currentCompetitionRound, saveNow))
    ) {
      return { ok: false, code: 'INVALID_LINEUP', errors: ['This round is locked.'] };
    }

    const seasonId = activeSeasonIdOf(currentLeague);
    const startUnknownPlayerIds = resolveStartUnknownHeldPlayerIds(
      timingResult,
      currentCompetitionRound,
      saveNow
    );

    const existingLineup = await tx.leagueLineup.findUnique({
      where: { leagueId_seasonId_memberId_round: { leagueId, seasonId, memberId, round } },
      include: { players: true },
    });
    const normalizedExistingPlayers = existingLineup
      ? await normalizePersistedBenchAssignments(tx, existingLineup.players)
      : [];
    const existingPlayersWithLocks = await Promise.all(
      normalizedExistingPlayers.map(async (player) => {
        if (isStaleLock(player, gameStartsByPlayerId, saveNow)) {
          await clearStaleLock(tx, player);
          return { ...player, lockedAt: null };
        }
        if (player.lockedAt) return player;
        const gameStartsAt = gameStartsByPlayerId.get(player.playerId);
        if (!isLineupPlayerLocked(gameStartsAt, saveNow) || !gameStartsAt) return player;
        await tx.leagueLineupPlayer.updateMany({
          where: { id: player.id, lockedAt: null },
          data: { lockedAt: gameStartsAt },
        });
        return { ...player, lockedAt: gameStartsAt };
      })
    );
    const lockedPlayers = existingPlayersWithLocks
      .filter((player) => player.lockedAt || startUnknownPlayerIds.has(player.playerId))
      .map((player) => ({
        playerId: player.playerId,
        slot: player.slot,
        slotIndex: player.slotIndex,
      }));
    const rosterIds = new Set(currentRosterPlayers.map((row) => row.playerId));
    const lockedPlayerIds = new Set(lockedPlayers.map((player) => player.playerId));
    const loadedLineup = readLineupBase(base);
    const canMove = (playerId: string) => rosterIds.has(playerId) && !lockedPlayerIds.has(playerId);
    if (
      existingLineup &&
      loadedLineup &&
      lineupMovedOn(loadedLineup, existingPlayersWithLocks, canMove) &&
      // A second try at a save whose answer was lost is not a clash.
      lineupMovedOn(submittedPlayers, existingPlayersWithLocks, canMove)
    ) {
      return {
        ok: false,
        code: 'LINEUP_CHANGED',
        errors: [
          'This lineup was changed on another device after you opened it. Check it, then save again.',
        ],
      };
    }
    const existingLockedPlayers = lockedPlayers.filter((player) => rosterIds.has(player.playerId));
    const departed = splitDepartedPlayers(
      submittedPlayers,
      lockedPlayers
        .filter((player) => !rosterIds.has(player.playerId))
        .map((player) => ({ ...player, name: savedNames.get(player.playerId) ?? 'A player' }))
    );
    if (departed.errors.length > 0) {
      return { ok: false, code: 'INVALID_LINEUP', errors: departed.errors };
    }

    const validationResult = validateLineupSubmission({
      lineupSlots: normalizeLineupSlots(currentLeague.settings.lineupSlotsJson),
      rosterPlayers: currentRosterPlayers.map((row) => ({
        playerId: row.playerId,
        name: row.player.name,
        position: row.player.position,
        club: row.player.club,
        gameStartsAt: gameStartsByPlayerId.get(row.playerId) ?? null,
        startTimeUnknown: startUnknownPlayerIds.has(row.playerId),
      })),
      existingLockedPlayers,
      submittedPlayers: departed.submitted,
      interchangeSlots: currentRules.interchangeSlots,
      playerNames: savedNames,
      now: saveNow,
    });
    if (!validationResult.ok) {
      return {
        ok: false,
        code: 'INVALID_LINEUP',
        errors: validationResult.errors,
      };
    }

    const mutableSubmittedPlayers = departed.submitted.filter(
      (player) => !lockedPlayerIds.has(player.playerId)
    );
    const elsewhere = await findPlayersInOtherLineups(tx, {
      leagueId,
      seasonId,
      round,
      memberId,
      playerIds: mutableSubmittedPlayers.map((player) => player.playerId),
    });
    if (elsewhere.length > 0) {
      return {
        ok: false,
        code: 'INVALID_LINEUP',
        errors: elsewhere.map(
          ({ name }) => `${name} is in another team's lineup for this round, so pick someone else.`
        ),
      };
    }

    const upserted = await tx.leagueLineup.upsert({
      where: { leagueId_seasonId_memberId_round: { leagueId, seasonId, memberId, round } },
      create: { leagueId, seasonId, memberId, round },
      update: {},
    });
    await tx.leagueLineupPlayer.deleteMany({
      where: {
        lineupId: upserted.id,
        playerId: { notIn: [...lockedPlayerIds] },
      },
    });
    if (mutableSubmittedPlayers.length > 0) {
      await tx.leagueLineupPlayer.createMany({
        data: mutableSubmittedPlayers.map((player) => ({
          lineupId: upserted.id,
          playerId: player.playerId,
          slot: player.slot,
          slotIndex: player.slotIndex,
        })),
      });
    }

    const lineup = await tx.leagueLineup.findUnique({
      where: { id: upserted.id },
      include: {
        players: {
          include: { player: true },
          orderBy: [{ slot: 'asc' }, { slotIndex: 'asc' }],
        },
        autosubs: {
          orderBy: [{ resolvedAt: 'asc' }, { outgoingSlotIndex: 'asc' }],
        },
      },
    });
    return { ok: true, data: lineup };
  };

  try {
    return await prisma.$transaction(saveUnderLeagueLock, INTERACTIVE_LEAGUE_LOCK.transaction);
  } catch (error) {
    // Round scoring or another roster move still holds the League row: nothing was saved.
    if (error instanceof LeagueBusyError) {
      return { ok: false, code: 'RETRY_REQUIRED', errors: [error.message] };
    }
    throw error;
  }
}
