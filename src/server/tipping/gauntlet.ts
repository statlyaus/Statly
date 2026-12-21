/**
 * The Gauntlet (AFL tipping survival side-game): pick one club each round to win, with no club
 * reused during the season. Win or draw survives; a loss or a missed round eliminates you.
 *
 * Survival status is derived on read from the fixture, official results, and stored Gauntlet picks,
 * just like standard tipping scores.
 */
import { Prisma, type PrismaClient } from '@prisma/client';

import { buildExternalUserEmail } from '@/lib/externalUserEmail';
import { prisma } from '@/lib/prisma';

import {
  currentTippingSeason,
  loadSeasonFixture,
  loadSeasonResults,
  type TippingFixtureRow,
} from './fixture';
import { loadRoundMatchIntel, type MatchIntel } from './matchIntel';
import { currentRound } from './readModels';
import { resultFor, resultIndex, type TippingResult } from './scoring';

export type GauntletPickOutcome = 'open' | 'pending' | 'survived' | 'eliminated' | 'void';

export interface StoredGauntletPick {
  readonly round: number;
  readonly matchUid: string;
  readonly pickedClub: string;
}

export interface GauntletRoundHistory {
  readonly round: number;
  readonly matchUid: string | null;
  readonly pickedClub: string | null;
  readonly opponent: string | null;
  readonly outcome: GauntletPickOutcome | 'missed';
  readonly scoreLine: string | null;
}

export interface GauntletEvaluation {
  readonly alive: boolean;
  readonly eliminatedRound: number | null;
  readonly eliminatedReason: string | null;
  readonly roundsSurvived: number;
  /** Clubs already used in another round (maps club name -> round number). */
  readonly usedClubs: Readonly<Record<string, number>>;
  readonly history: readonly GauntletRoundHistory[];
}

export interface GauntletMatchOption {
  readonly matchUid: string;
  readonly homeTeam: string;
  readonly awayTeam: string;
  readonly venue: string;
  readonly startTimeUtc: string;
  readonly locked: boolean;
  readonly homeUsedInRound: number | null;
  readonly awayUsedInRound: number | null;
  readonly intel: MatchIntel | null;
}

export interface GauntletView {
  readonly season: number;
  readonly round: number;
  readonly rounds: readonly number[];
  readonly alive: boolean;
  readonly eliminatedRound: number | null;
  readonly eliminatedReason: string | null;
  readonly roundsSurvived: number;
  readonly survivorsCount: number;
  readonly entrantsCount: number;
  readonly currentPick: {
    readonly matchUid: string;
    readonly pickedClub: string;
    readonly locked: boolean;
    readonly outcome: GauntletPickOutcome;
  } | null;
  readonly usedClubs: Readonly<Record<string, number>>;
  readonly history: readonly GauntletRoundHistory[];
  readonly matches: readonly GauntletMatchOption[];
}

export type GauntletCommandCode =
  | 'invalid-input'
  | 'not-found'
  | 'eliminated'
  | 'club-already-used'
  | 'match-locked'
  | 'pick-locked';

export type GauntletCommandResult<T> =
  { ok: true; data: T } | { ok: false; code: GauntletCommandCode; message: string };

export function evaluateGauntlet(input: {
  readonly fixture: readonly TippingFixtureRow[];
  readonly results: readonly TippingResult[] | ReadonlyMap<string, TippingResult>;
  readonly picks: readonly StoredGauntletPick[];
  readonly now: Date;
}): GauntletEvaluation {
  const index =
    input.results instanceof Map ? input.results : resultIndex(input.results as TippingResult[]);
  const byRound = new Map<number, TippingFixtureRow[]>();
  for (const match of input.fixture) {
    const list = byRound.get(match.round) ?? [];
    list.push(match);
    byRound.set(match.round, list);
  }
  const pickByRound = new Map(input.picks.map((p) => [p.round, p]));
  const usedClubs: Record<string, number> = {};
  const history: GauntletRoundHistory[] = [];

  let alive = true;
  let eliminatedRound: number | null = null;
  let eliminatedReason: string | null = null;
  let roundsSurvived = 0;

  const sortedRounds = [...byRound.keys()].sort((a, b) => a - b);
  for (const round of sortedRounds) {
    const matches = byRound.get(round) ?? [];
    const pick = pickByRound.get(round);
    const allLocked =
      matches.length > 0 && matches.every((m) => m.startTimeUtc.getTime() <= input.now.getTime());

    if (!pick) {
      if (allLocked && alive) {
        alive = false;
        eliminatedRound = round;
        eliminatedReason = `Missed Gauntlet pick in ${round === 0 ? 'Opening round' : `Round ${round}`}.`;
        history.push({
          round,
          matchUid: null,
          pickedClub: null,
          opponent: null,
          outcome: 'missed',
          scoreLine: null,
        });
      }
      continue;
    }

    const match = matches.find(
      (m) =>
        m.matchUid === pick.matchUid ||
        m.homeTeam === pick.pickedClub ||
        m.awayTeam === pick.pickedClub
    );
    const opponent = match
      ? match.homeTeam === pick.pickedClub
        ? match.awayTeam
        : match.homeTeam
      : null;
    const locked = match ? match.startTimeUtc.getTime() <= input.now.getTime() : true;
    const res = match ? resultFor(index, match.matchUid) : null;

    if (!locked) {
      usedClubs[pick.pickedClub] = round;
      history.push({
        round,
        matchUid: pick.matchUid,
        pickedClub: pick.pickedClub,
        opponent,
        outcome: 'open',
        scoreLine: null,
      });
      continue;
    }

    if (!res) {
      usedClubs[pick.pickedClub] = round;
      history.push({
        round,
        matchUid: pick.matchUid,
        pickedClub: pick.pickedClub,
        opponent,
        outcome: 'pending',
        scoreLine: null,
      });
      continue;
    }

    if (res.status === 'ABANDONED') {
      // Abandoned matches neither eliminate nor burn the club.
      history.push({
        round,
        matchUid: pick.matchUid,
        pickedClub: pick.pickedClub,
        opponent,
        outcome: 'void',
        scoreLine: 'Abandoned',
      });
      continue;
    }

    usedClubs[pick.pickedClub] = round;
    const myPoints =
      res.homeClub === pick.pickedClub
        ? res.homePoints
        : res.awayClub === pick.pickedClub
          ? res.awayPoints
          : null;
    const oppPoints =
      res.homeClub === pick.pickedClub
        ? res.awayPoints
        : res.awayClub === pick.pickedClub
          ? res.homePoints
          : null;

    if (myPoints === null || oppPoints === null) {
      history.push({
        round,
        matchUid: pick.matchUid,
        pickedClub: pick.pickedClub,
        opponent,
        outcome: 'pending',
        scoreLine: null,
      });
      continue;
    }

    const scoreLine = `${myPoints}–${oppPoints}`;
    if (myPoints >= oppPoints) {
      if (alive) roundsSurvived += 1;
      history.push({
        round,
        matchUid: pick.matchUid,
        pickedClub: pick.pickedClub,
        opponent,
        outcome: 'survived',
        scoreLine,
      });
    } else {
      if (alive) {
        alive = false;
        eliminatedRound = round;
        eliminatedReason = `${pick.pickedClub} lost to ${opponent ?? 'their opponent'} (${scoreLine}).`;
      }
      history.push({
        round,
        matchUid: pick.matchUid,
        pickedClub: pick.pickedClub,
        opponent,
        outcome: 'eliminated',
        scoreLine,
      });
    }
  }

  return {
    alive,
    eliminatedRound,
    eliminatedReason,
    roundsSurvived,
    usedClubs,
    history,
  };
}

type GauntletReadClient = Pick<PrismaClient, 'aflMatch' | 'aflMatchResult' | 'tippingGauntletPick'>;

export async function loadGauntletView(
  input: { userId: string; season?: number; round?: number; now?: Date },
  client: GauntletReadClient = prisma
): Promise<GauntletView | null> {
  const now = input.now ?? new Date();
  const season = input.season ?? (await currentTippingSeason(now, client, 'next'));
  const fixture = await loadSeasonFixture(season, client);
  const rounds = [...new Set(fixture.map((m) => m.round))].sort((a, b) => a - b);
  const round = input.round ?? currentRound(fixture, now);
  if (round === null || !rounds.includes(round)) {
    return rounds.length === 0 && input.round === undefined
      ? {
          season,
          round: 0,
          rounds,
          alive: true,
          eliminatedRound: null,
          eliminatedReason: null,
          roundsSurvived: 0,
          survivorsCount: 0,
          entrantsCount: 0,
          currentPick: null,
          usedClubs: {},
          history: [],
          matches: [],
        }
      : null;
  }

  const [results, seasonPicks] = await Promise.all([
    loadSeasonResults(season, client),
    client.tippingGauntletPick.findMany({
      where: { season },
      select: { userId: true, round: true, matchUid: true, pickedClub: true },
    }),
  ]);
  const resIndex = resultIndex(results);

  const picksByUser = new Map<string, StoredGauntletPick[]>();
  for (const row of seasonPicks) {
    const list = picksByUser.get(row.userId) ?? [];
    list.push({ round: row.round, matchUid: row.matchUid, pickedClub: row.pickedClub });
    picksByUser.set(row.userId, list);
  }

  const myPicks = picksByUser.get(input.userId) ?? [];
  const mine = evaluateGauntlet({ fixture, results: resIndex, picks: myPicks, now });

  let survivorsCount = 0;
  for (const [, userPicks] of picksByUser) {
    const status = evaluateGauntlet({ fixture, results: resIndex, picks: userPicks, now });
    if (status.alive) survivorsCount += 1;
  }

  const roundMatches = fixture.filter((m) => m.round === round);
  const intelMap = await loadRoundMatchIntel({ season, matches: roundMatches }, client).catch(
    () => new Map<string, MatchIntel>()
  );

  const myRoundPick = myPicks.find((p) => p.round === round);
  const myRoundHistory = mine.history.find((h) => h.round === round);
  const pickedMatch = myRoundPick
    ? roundMatches.find((m) => m.matchUid === myRoundPick.matchUid)
    : undefined;
  const currentPick = myRoundPick
    ? {
        matchUid: myRoundPick.matchUid,
        pickedClub: myRoundPick.pickedClub,
        locked: pickedMatch ? pickedMatch.startTimeUtc.getTime() <= now.getTime() : true,
        outcome:
          myRoundHistory && myRoundHistory.outcome !== 'missed' ? myRoundHistory.outcome : 'open',
      }
    : null;

  const matches: GauntletMatchOption[] = roundMatches.map((match) => {
    const homeUsed = mine.usedClubs[match.homeTeam];
    const awayUsed = mine.usedClubs[match.awayTeam];
    return {
      matchUid: match.matchUid,
      homeTeam: match.homeTeam,
      awayTeam: match.awayTeam,
      venue: match.venue,
      startTimeUtc: match.startTimeUtc.toISOString(),
      locked: match.startTimeUtc.getTime() <= now.getTime(),
      homeUsedInRound: homeUsed !== undefined && homeUsed !== round ? homeUsed : null,
      awayUsedInRound: awayUsed !== undefined && awayUsed !== round ? awayUsed : null,
      intel: intelMap.get(match.matchUid) ?? null,
    };
  });

  return {
    season,
    round,
    rounds,
    alive: mine.alive,
    eliminatedRound: mine.eliminatedRound,
    eliminatedReason: mine.eliminatedReason,
    roundsSurvived: mine.roundsSurvived,
    survivorsCount,
    entrantsCount: picksByUser.size,
    currentPick,
    usedClubs: mine.usedClubs,
    history: mine.history,
    matches,
  };
}

type GauntletWriteClient = Pick<
  PrismaClient,
  '$transaction' | 'aflMatch' | 'aflMatchResult' | 'tippingGauntletPick'
>;

export async function saveGauntletPick(
  input: {
    userId: string;
    season: number;
    round: number;
    matchUid: string;
    pickedClub: string;
    now?: Date;
  },
  client: GauntletWriteClient = prisma
): Promise<GauntletCommandResult<{ matchUid: string; pickedClub: string; round: number }>> {
  const now = input.now ?? new Date();
  if (typeof input.matchUid !== 'string' || typeof input.pickedClub !== 'string') {
    return { ok: false, code: 'invalid-input', message: 'Choose a match and a club.' };
  }

  const [fixture, results, myPicks] = await Promise.all([
    loadSeasonFixture(input.season, client),
    loadSeasonResults(input.season, client),
    client.tippingGauntletPick.findMany({
      where: { userId: input.userId, season: input.season },
      select: { round: true, matchUid: true, pickedClub: true },
    }),
  ]);

  const evaluation = evaluateGauntlet({ fixture, results, picks: myPicks, now });
  if (!evaluation.alive) {
    return {
      ok: false,
      code: 'eliminated',
      message: evaluation.eliminatedReason ?? 'You have been eliminated from The Gauntlet.',
    };
  }

  const roundMatches = fixture.filter((m) => m.round === input.round);
  const targetMatch = roundMatches.find((m) => m.matchUid === input.matchUid);
  if (
    !targetMatch ||
    (input.pickedClub !== targetMatch.homeTeam && input.pickedClub !== targetMatch.awayTeam)
  ) {
    return {
      ok: false,
      code: 'invalid-input',
      message: 'That club is not playing in the chosen match.',
    };
  }
  if (targetMatch.startTimeUtc.getTime() <= now.getTime() || targetMatch.status !== 'scheduled') {
    return {
      ok: false,
      code: 'match-locked',
      message: 'That match has already locked. Pick a club from an open match.',
    };
  }

  const existingRoundPick = myPicks.find((p) => p.round === input.round);
  if (existingRoundPick) {
    const prevMatch = roundMatches.find((m) => m.matchUid === existingRoundPick.matchUid);
    if (!prevMatch || prevMatch.startTimeUtc.getTime() <= now.getTime()) {
      return {
        ok: false,
        code: 'pick-locked',
        message: 'Your Gauntlet pick for this round has already bounced and cannot be changed.',
      };
    }
  }

  const usedInRound = evaluation.usedClubs[input.pickedClub];
  if (usedInRound !== undefined && usedInRound !== input.round) {
    return {
      ok: false,
      code: 'club-already-used',
      message: `You already used ${input.pickedClub} in ${usedInRound === 0 ? 'Opening round' : `Round ${usedInRound}`}.`,
    };
  }

  try {
    await client.$transaction(async (tx) => {
      await tx.user.upsert({
        where: { id: input.userId },
        update: {},
        create: {
          id: input.userId,
          email: buildExternalUserEmail(input.userId),
          passwordHash: 'firebase-auth',
          displayName: 'Tipster',
          timeZone: 'Australia/Melbourne',
        },
      });
      await tx.tippingGauntletPick.upsert({
        where: {
          userId_season_round: {
            userId: input.userId,
            season: input.season,
            round: input.round,
          },
        },
        update: {
          matchUid: targetMatch.matchUid,
          pickedClub: input.pickedClub,
        },
        create: {
          userId: input.userId,
          season: input.season,
          round: input.round,
          matchUid: targetMatch.matchUid,
          pickedClub: input.pickedClub,
        },
      });
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return {
        ok: false,
        code: 'club-already-used',
        message: `You already used ${input.pickedClub} this season.`,
      };
    }
    throw error;
  }

  return {
    ok: true,
    data: { matchUid: targetMatch.matchUid, pickedClub: input.pickedClub, round: input.round },
  };
}
