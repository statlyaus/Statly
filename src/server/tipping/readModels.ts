/**
 * What the tipping pages read. Every score is derived here from the fixture, the current official
 * results and stored tips (scoring.ts). Another tipster's pick for a match is only ever returned
 * once that match has locked, so nobody can copy a tip before the bounce.
 */
import type { PrismaClient, TippingMissedTipRule } from '@prisma/client';

import { logger } from '@/lib/logger';
import { prisma } from '@/lib/prisma';

import { normalizeTippingInviteCode, TIPPING_INVITE_CODE_LENGTH } from './compCommands';
import { compTips, gameKey, loadOwnTipsMembership } from './compTips';
import {
  compSeason,
  currentTippingSeason,
  loadSeasonFixture,
  loadSeasonResults,
  type TippingFixtureRow,
  tipSheetSeason,
} from './fixture';
import { countedRounds } from './gauntletRules';
import { loadRoundMatchIntel, type MatchIntel } from './matchIntel';
import {
  buildLadder,
  carryMargins,
  marginMatchFor,
  resultIndex,
  scoreTipster,
  tipLookup,
  type StoredTip,
  type TipOutcome,
  type TipsterScore,
} from './scoring';

type ReadClient = Pick<
  PrismaClient,
  'aflMatch' | 'aflMatchResult' | 'tip' | 'tippingComp' | 'tippingCompMember' | 'tippingCompTip'
> &
  Partial<Pick<PrismaClient, 'tippingJokerRound'>>;

export interface TipSplit {
  readonly home: number;
  readonly away: number;
  readonly total: number;
}

export interface TippingRoundMatch {
  readonly matchUid: string;
  readonly homeTeam: string;
  readonly awayTeam: string;
  readonly venue: string;
  readonly startTimeUtc: string;
  readonly locked: boolean;
  readonly isMarginMatch: boolean;
  readonly myTip: { readonly pickedClub: string; readonly margin: number | null } | null;
  /** On a comp's own sheet only: the usual tip this match takes when it is not changed. */
  readonly usualTip?: { readonly pickedClub: string; readonly margin: number | null } | null;
  readonly outcome: TipOutcome;
  readonly homePoints: number | null;
  readonly awayPoints: number | null;
  readonly winner: string | null;
  /** Shown only once the match has locked, so the split cannot steer tips. */
  readonly split: TipSplit | null;
  /** Objective AFL ladder, recent form, H2H and venue context derived from stored match results. */
  readonly intel?: MatchIntel | null;
}

export interface TippingRoundSummary {
  readonly round: number;
  readonly totalMatches: number;
  readonly tippedCount: number;
  readonly lockedCount: number;
  readonly correctCount: number;
  readonly complete: boolean;
  readonly isCurrent: boolean;
  readonly isJoker: boolean;
}

export interface TippingSeasonPulse {
  readonly totalCorrect: number;
  readonly totalPoints: number;
  readonly totalMarginError: number;
  readonly currentStreak: number;
  readonly bestStreak: number;
  readonly perfectRounds: number;
}

export interface TippingRoundView {
  readonly season: number;
  readonly round: number;
  readonly rounds: readonly number[];
  /** Rounds after this one are finals; null when the fixture has no home and away round yet. */
  readonly lastHomeAwayRound?: number | null;
  readonly matches: readonly TippingRoundMatch[];
  readonly tipped: number;
  readonly correct: number;
  readonly marginError: number | null;
  readonly nextLockAt: string | null;
  /** The comp these tips count in, when they are not the usual ones. */
  readonly comp?: { readonly id: string; readonly name: string } | null;
  readonly roundSummaries?: readonly TippingRoundSummary[];
  readonly seasonPulse?: TippingSeasonPulse;
  readonly jokerRound?: number | null;
  readonly jokerLocked?: boolean;
  readonly firstMatchLocked?: boolean;
}

/** The round people are tipping: the first with a match still to start, else the last. */
export function currentRound(fixture: readonly TippingFixtureRow[], now: Date): number | null {
  const open = fixture.find((match) => match.startTimeUtc.getTime() > now.getTime());
  if (open) return open.round;
  return fixture.length ? Math.max(...fixture.map((match) => match.round)) : null;
}

/**
 * Tips per club for each locked match, keyed by the match's join key so tips left on a row from
 * before a home and away swap still count.
 */
async function tipSplits(
  client: Pick<PrismaClient, 'tip'>,
  season: number,
  round: number,
  lockedUids: readonly string[]
): Promise<Map<string, Map<string, number>>> {
  const splits = new Map<string, Map<string, number>>();
  if (lockedUids.length === 0) return splits;
  const locked = new Set(lockedUids.map(gameKey));
  // ponytail: a tipster who re-tipped after a swap has a tip on both rows and is counted twice;
  // count distinct users if swaps turn out common.
  const groups = await client.tip.groupBy({
    by: ['matchUid', 'pickedClub'],
    where: { season, round },
    _count: { _all: true },
  });
  for (const group of groups) {
    const key = gameKey(group.matchUid);
    if (!locked.has(key)) continue;
    const clubs = splits.get(key) ?? new Map<string, number>();
    clubs.set(group.pickedClub, (clubs.get(group.pickedClub) ?? 0) + group._count._all);
    splits.set(key, clubs);
  }
  return splits;
}

/** With `compId`, that comp's own tips; null when the caller does not pick them apart in it. */
export async function loadTippingRound(
  input: { userId: string; season?: number; round?: number; compId?: string; now?: Date },
  client: ReadClient = prisma
): Promise<TippingRoundView | null> {
  const now = input.now ?? new Date();
  const membership = input.compId
    ? await loadOwnTipsMembership(client, { userId: input.userId, compId: input.compId })
    : null;
  if (input.compId && !membership?.ownTips) return null;
  const comp = membership ? { id: membership.comp.id, name: membership.comp.name } : null;
  const season = input.season ?? membership?.comp.season ?? (await tipSheetSeason(now, client));
  if (membership && membership.comp.season !== season) return null;
  const fixture = await loadSeasonFixture(season, client);
  const rounds = [...new Set(fixture.map((match) => match.round))].sort((a, b) => a - b);
  const round = input.round ?? currentRound(fixture, now);
  if (round === null || !rounds.includes(round)) {
    return rounds.length === 0 && input.round === undefined
      ? {
          season,
          round: 0,
          rounds,
          matches: [],
          tipped: 0,
          correct: 0,
          marginError: null,
          nextLockAt: null,
          comp,
        }
      : null;
  }

  const roundFixture = fixture.filter((match) => match.round === round);
  const [results, usualTips, ownTips, jokerRow, intelMap] = await Promise.all([
    loadSeasonResults(season, client),
    client.tip.findMany({
      where: { userId: input.userId, season },
      select: { matchUid: true, pickedClub: true, margin: true },
    }),
    comp
      ? client.tippingCompTip.findMany({
          where: { compId: comp.id, userId: input.userId },
          select: { matchUid: true, pickedClub: true, margin: true },
        })
      : [],
    client.tippingJokerRound
      ? client.tippingJokerRound.findUnique({
          where: { userId_season: { userId: input.userId, season } },
          select: { round: true },
        })
      : Promise.resolve(null),
    loadRoundMatchIntel({ season, matches: roundFixture }, client).catch((error: unknown) => {
      logger.warn('Tipping round match intel unavailable', { season, round, error });
      return new Map<string, MatchIntel>();
    }),
  ]);
  const seasonTips = compTips(usualTips, ownTips);
  const jokerRound = jokerRow?.round ?? null;
  const resIndex = resultIndex(results);
  const activeRound = currentRound(fixture, now);
  // Score the whole season to power the round strip and personal season pulse.
  const seasonScore = scoreTipster({
    fixture,
    results: resIndex,
    tips: seasonTips,
    rules: { missedTip: 'NONE', perfectRoundBonus: 0 },
    now,
  });
  const scored = seasonScore.rounds.find((r) => r.round === round);
  const lockedUids = scored?.picks.filter((pick) => pick.locked).map((pick) => pick.matchUid) ?? [];
  const splits = await tipSplits(client, season, round, lockedUids);
  const venues = new Map(roundFixture.map((match) => [match.matchUid, match.venue]));
  const tipOn = tipLookup(carryMargins(seasonTips, fixture));
  const usualOn = tipLookup(carryMargins(usualTips, fixture));

  const matches = (scored?.picks ?? []).map((pick): TippingRoundMatch => {
    const clubs = splits.get(gameKey(pick.matchUid));
    const home = clubs?.get(pick.homeTeam) ?? 0;
    const away = clubs?.get(pick.awayTeam) ?? 0;
    const tip = tipOn(pick.matchUid);
    const usual = usualOn(pick.matchUid);
    return {
      matchUid: pick.matchUid,
      homeTeam: pick.homeTeam,
      awayTeam: pick.awayTeam,
      venue: venues.get(pick.matchUid) ?? '',
      startTimeUtc: pick.startTimeUtc.toISOString(),
      locked: pick.locked,
      isMarginMatch: pick.matchUid === scored?.marginMatchUid,
      myTip: tip ? { pickedClub: tip.pickedClub, margin: tip.margin } : null,
      ...(comp && {
        usualTip: usual ? { pickedClub: usual.pickedClub, margin: usual.margin } : null,
      }),
      outcome: pick.outcome,
      homePoints: pick.homePoints,
      awayPoints: pick.awayPoints,
      winner: pick.winner,
      split: pick.locked ? { home, away, total: home + away } : null,
      intel: intelMap.get(pick.matchUid) ?? null,
    };
  });

  const roundSummaries: TippingRoundSummary[] = seasonScore.rounds.map((r) => ({
    round: r.round,
    totalMatches: r.picks.length,
    tippedCount: r.picks.filter((p) => tipOn(p.matchUid) !== undefined).length,
    lockedCount: r.picks.filter((p) => p.locked).length,
    correctCount: r.correct,
    complete: r.complete,
    isCurrent: r.round === activeRound,
    isJoker: jokerRound === r.round,
  }));

  const firstMatchLocked =
    roundFixture.length > 0 && roundFixture[0]!.startTimeUtc.getTime() <= now.getTime();
  const jokerMatches =
    jokerRound !== null ? fixture.filter((match) => match.round === jokerRound) : [];
  const jokerLocked =
    jokerRound !== null &&
    (jokerMatches.length === 0 || jokerMatches[0]!.startTimeUtc.getTime() <= now.getTime());

  const nextLock = roundFixture.find((match) => match.startTimeUtc.getTime() > now.getTime());
  return {
    season,
    round,
    rounds,
    lastHomeAwayRound: countedRounds(fixture).at(-1) ?? null,
    matches,
    tipped: matches.filter((match) => match.myTip).length,
    correct: scored?.correct ?? 0,
    marginError: scored?.marginError ?? null,
    nextLockAt: nextLock ? nextLock.startTimeUtc.toISOString() : null,
    comp,
    roundSummaries,
    seasonPulse: {
      totalCorrect: seasonScore.correct,
      totalPoints: seasonScore.points,
      totalMarginError: seasonScore.marginError,
      currentStreak: seasonScore.currentStreak,
      bestStreak: seasonScore.bestStreak,
      perfectRounds: seasonScore.perfectRounds,
    },
    jokerRound,
    jokerLocked,
    firstMatchLocked,
  };
}

interface CompContext {
  readonly fixture: TippingFixtureRow[];
  readonly results: ReturnType<typeof resultIndex>;
  readonly tipsByUser: Map<string, StoredTip[]>;
  /** Tips that count in one comp only, by comp and then tipster. */
  readonly ownTips: Map<string, Map<string, StoredTip[]>>;
  readonly jokerByUser: Map<string, number>;
}

async function loadCompContext(
  client: ReadClient,
  season: number,
  userIds: readonly string[],
  compIds: readonly string[]
): Promise<CompContext> {
  const [fixture, results, tips, own, jokers] = await Promise.all([
    loadSeasonFixture(season, client),
    loadSeasonResults(season, client),
    client.tip.findMany({
      where: { season, userId: { in: [...userIds] } },
      select: { userId: true, matchUid: true, pickedClub: true, margin: true },
    }),
    client.tippingCompTip.findMany({
      where: { compId: { in: [...compIds] } },
      select: { compId: true, userId: true, matchUid: true, pickedClub: true, margin: true },
    }),
    client.tippingJokerRound
      ? client.tippingJokerRound.findMany({
          where: { season, userId: { in: [...userIds] } },
          select: { userId: true, round: true },
        })
      : Promise.resolve([]),
  ]);
  const tipsByUser = new Map<string, StoredTip[]>();
  for (const tip of tips) {
    const list = tipsByUser.get(tip.userId) ?? [];
    list.push(tip);
    tipsByUser.set(tip.userId, list);
  }
  const ownTips = new Map<string, Map<string, StoredTip[]>>();
  for (const tip of own) {
    const byUser = ownTips.get(tip.compId) ?? new Map<string, StoredTip[]>();
    const list = byUser.get(tip.userId) ?? [];
    list.push(tip);
    byUser.set(tip.userId, list);
    ownTips.set(tip.compId, byUser);
  }
  const jokerByUser = new Map<string, number>(jokers.map((j) => [j.userId, j.round]));
  return { fixture, results: resultIndex(results), tipsByUser, ownTips, jokerByUser };
}

function scoreMembers(
  compId: string,
  members: readonly { userId: string; displayName: string }[],
  context: CompContext,
  rules: { missedTip: TippingMissedTipRule; perfectRoundBonus: number; jokerEnabled?: boolean },
  now: Date
): { userId: string; name: string; score: TipsterScore }[] {
  return members.map((member) => ({
    userId: member.userId,
    name: member.displayName,
    score: scoreTipster({
      fixture: context.fixture,
      results: context.results,
      // Read whatever the member has chosen since: a tip on a match that has started stands.
      tips: compTips(
        context.tipsByUser.get(member.userId) ?? [],
        context.ownTips.get(compId)?.get(member.userId) ?? []
      ),
      rules,
      now,
      jokerRound: rules.jokerEnabled ? (context.jokerByUser.get(member.userId) ?? null) : null,
    }),
  }));
}

export interface TippingCompSummary {
  readonly id: string;
  readonly name: string;
  readonly season: number;
  readonly memberCount: number;
  readonly isOwner: boolean;
  /** Null until the season has a result: before one, everybody ties for first. */
  readonly myRank: number | null;
  readonly myPoints: number;
  readonly jokerEnabled: boolean;
  /** The tipster picks this comp's tips apart from their usual ones. */
  readonly ownTips: boolean;
}

export async function loadMyTippingComps(
  input: { userId: string; now?: Date },
  client: ReadClient = prisma
): Promise<TippingCompSummary[]> {
  const now = input.now ?? new Date();
  const memberships = await client.tippingCompMember.findMany({
    where: { userId: input.userId },
    orderBy: { joinedAt: 'asc' },
    select: {
      ownTips: true,
      comp: {
        select: {
          id: true,
          name: true,
          season: true,
          ownerId: true,
          missedTip: true,
          perfectRoundBonus: true,
          jokerEnabled: true,
          members: { select: { userId: true, displayName: true } },
        },
      },
    },
  });

  // Batch fixture, results, and tips once per distinct season instead of reloading per comp.
  const userIdsBySeason = new Map<number, Set<string>>();
  for (const { comp } of memberships) {
    const ids = userIdsBySeason.get(comp.season) ?? new Set<string>();
    for (const member of comp.members) ids.add(member.userId);
    userIdsBySeason.set(comp.season, ids);
  }
  const contextsBySeason = new Map<number, CompContext>();
  await Promise.all(
    [...userIdsBySeason.entries()].map(async ([season, ids]) => {
      contextsBySeason.set(
        season,
        await loadCompContext(
          client,
          season,
          [...ids],
          memberships.flatMap(({ comp }) => (comp.season === season ? [comp.id] : []))
        )
      );
    })
  );

  const summaries: TippingCompSummary[] = [];
  for (const { comp, ownTips } of memberships) {
    const context = contextsBySeason.get(comp.season)!;
    const ladder = buildLadder(
      scoreMembers(comp.id, comp.members, context, comp, now).map((row) => ({
        userId: row.userId,
        name: row.name,
        points: row.score.points,
        correct: row.score.correct,
        marginError: row.score.marginError,
      }))
    );
    const mine = ladder.find((row) => row.userId === input.userId);
    summaries.push({
      id: comp.id,
      name: comp.name,
      season: comp.season,
      memberCount: comp.members.length,
      isOwner: comp.ownerId === input.userId,
      myRank: context.results.size > 0 ? (mine?.rank ?? null) : null,
      myPoints: mine?.points ?? 0,
      jokerEnabled: comp.jokerEnabled,
      ownTips,
    });
  }
  // Latest season first, so a renewed comp sits above last year's; join order within a season.
  return summaries.sort((a, b) => b.season - a.season);
}

export interface TippingLadderRow {
  readonly userId: string;
  readonly name: string;
  /** Null until the season has a result: before that everyone would share first place. */
  readonly rank: number | null;
  readonly points: number;
  readonly correct: number;
  readonly marginError: number;
  readonly perfectRounds: number;
  readonly currentStreak: number;
  readonly bestStreak: number;
  readonly isMe: boolean;
}

export interface TippingGridPick {
  readonly pickedClub: string | null;
  readonly auto: boolean;
  readonly outcome: TipOutcome;
}

export interface TippingCompView {
  readonly comp: {
    readonly id: string;
    readonly name: string;
    readonly season: number;
    /** Null once the comp's season is over or it has been renewed: nobody can join it. */
    readonly inviteCode: string | null;
    readonly missedTip: TippingMissedTipRule;
    readonly perfectRoundBonus: number;
    readonly jokerEnabled?: boolean;
    readonly isOwner: boolean;
    readonly rulesLocked: boolean;
  };
  /** The viewer's own choice, which nobody else is sent. */
  readonly myTips: {
    readonly own: boolean;
    /** Only worth showing to someone in two comps this season, or already on different tips. */
    readonly offered: boolean;
    /** Open matches whose own tip still counts here after going back to the usual tips. */
    readonly kept: readonly {
      readonly matchUid: string;
      readonly homeTeam: string;
      readonly awayTeam: string;
      readonly pickedClub: string;
      readonly margin: number | null;
    }[];
  };
  readonly ladder: readonly TippingLadderRow[];
  readonly round: number | null;
  readonly rounds: readonly number[];
  /** Rounds after this one are finals; null when the fixture has no home and away round yet. */
  readonly lastHomeAwayRound?: number | null;
  /** The comp's season is over, so the ladder is final. */
  readonly finished?: boolean;
  /**
   * For the comp's owner only, and only on the round being tipped: who has open matches without a
   * tip, and how many. It never says which matches, and nobody else is sent it.
   */
  readonly stillToTip?: readonly {
    readonly userId: string;
    readonly name: string;
    readonly matches: number;
  }[];
  readonly roundMatches: readonly {
    readonly matchUid: string;
    readonly homeTeam: string;
    readonly awayTeam: string;
    readonly locked: boolean;
    readonly winner: string | null;
    readonly homePoints?: number | null;
    readonly awayPoints?: number | null;
    readonly isMarginMatch: boolean;
  }[];
  /** Per member, per locked match. Picks for matches still open are never included. */
  readonly roundPicks: readonly {
    readonly userId: string;
    readonly name: string;
    readonly points: number;
    readonly marginError: number | null;
    readonly jokerPlayed?: boolean;
    readonly picks: Readonly<Record<string, TippingGridPick>>;
  }[];
  /** Completed rounds and the tipsters who topped each (points, then margin error). */
  readonly roundWinners: readonly { readonly round: number; readonly names: readonly string[] }[];
  readonly renewal?: TippingCompRenewalView;
}

/** Links between a comp and its seasons before and after. `compId` is set only for a member. */
export interface TippingCompRenewalView {
  /** The season a renew would start now; null unless the viewer owns the comp and can renew it. */
  readonly nextSeason: number | null;
  readonly continuesIn: { readonly season: number; readonly compId: string | null } | null;
  readonly carriedFrom: { readonly season: number; readonly compId: string | null } | null;
}

export async function loadTippingCompView(
  input: { userId: string; compId: string; round?: number; now?: Date },
  client: ReadClient = prisma
): Promise<TippingCompView | null> {
  const now = input.now ?? new Date();
  const linkedSelect = {
    id: true,
    season: true,
    members: { where: { userId: input.userId }, select: { userId: true } },
  } as const;
  const comp = await client.tippingComp.findUnique({
    where: { id: input.compId },
    include: {
      members: { select: { userId: true, displayName: true, ownTips: true } },
      renewal: { select: linkedSelect },
      renewedFrom: { select: linkedSelect },
    },
  });
  // A comp is visible only to its members; anyone else gets the same answer as no comp at all.
  const me = comp?.members.find((member) => member.userId === input.userId);
  if (!comp || !me) return null;

  const [context, compsThisSeason] = await Promise.all([
    loadCompContext(
      client,
      comp.season,
      comp.members.map((member) => member.userId),
      [comp.id]
    ),
    client.tippingCompMember.count({
      where: { userId: input.userId, comp: { season: comp.season } },
    }),
  ]);
  const scored = scoreMembers(comp.id, comp.members, context, comp, now);
  const ladder = buildLadder(
    scored.map((row) => ({
      userId: row.userId,
      name: row.name,
      points: row.score.points,
      correct: row.score.correct,
      marginError: row.score.marginError,
      perfectRounds: row.score.perfectRounds,
      currentStreak: row.score.currentStreak,
      bestStreak: row.score.bestStreak,
      isMe: row.userId === input.userId,
    }))
  ).map((row) => ({ ...row, rank: context.results.size > 0 ? row.rank : null }));

  const rounds = [...new Set(context.fixture.map((match) => match.round))].sort((a, b) => a - b);
  const round =
    input.round !== undefined && rounds.includes(input.round)
      ? input.round
      : currentRound(context.fixture, now);
  const roundFixture = context.fixture.filter((match) => match.round === round);
  const marginMatch = marginMatchFor(roundFixture);

  const roundFirstLocked =
    roundFixture.length > 0 && roundFixture[0]!.startTimeUtc.getTime() <= now.getTime();
  const roundPicks = scored.map((row) => {
    const scoredRound = row.score.rounds.find((r) => r.round === round);
    const picks: Record<string, TippingGridPick> = {};
    for (const pick of scoredRound?.picks ?? []) {
      if (!pick.locked) continue;
      picks[pick.matchUid] = {
        pickedClub: pick.pickedClub,
        auto: pick.auto,
        outcome: pick.outcome,
      };
    }
    return {
      userId: row.userId,
      name: row.name,
      points: scoredRound?.points ?? 0,
      marginError: scoredRound?.marginError ?? null,
      ...(roundFirstLocked && scoredRound?.jokerApplied ? { jokerPlayed: true } : {}),
      picks,
    };
  });

  const isOwner = comp.ownerId === input.userId;
  const stillToTip = scored.flatMap((row) => {
    const picks = row.score.rounds.find((r) => r.round === round)?.picks ?? [];
    const matches = picks.filter((pick) => !pick.locked && pick.pickedClub === null).length;
    return matches > 0 ? [{ userId: row.userId, name: row.name, matches }] : [];
  });

  const roundWinners = rounds.flatMap((r) => {
    const perMember = scored.map((row) => ({
      name: row.name,
      round: row.score.rounds.find((x) => x.round === r),
    }));
    if (!perMember[0]?.round?.complete) return [];
    const best = Math.max(...perMember.map((m) => m.round?.points ?? 0));
    const top = perMember.filter((m) => (m.round?.points ?? 0) === best);
    const bestMargin = Math.min(...top.map((m) => m.round?.marginError ?? Number.MAX_SAFE_INTEGER));
    const names = top
      .filter((m) => (m.round?.marginError ?? Number.MAX_SAFE_INTEGER) === bestMargin)
      .map((m) => m.name)
      .sort((a, b) => a.localeCompare(b, 'en-AU'));
    return [{ round: r, names }];
  });

  const usualOn = tipLookup(context.tipsByUser.get(input.userId) ?? []);
  const ownOn = tipLookup(context.ownTips.get(comp.id)?.get(input.userId) ?? []);
  const kept = me.ownTips
    ? []
    : context.fixture.flatMap(({ matchUid, homeTeam, awayTeam, startTimeUtc }) => {
        const tip = ownOn(matchUid);
        if (!tip || startTimeUtc <= now) return [];
        const { pickedClub, margin } = tip;
        const usual = usualOn(matchUid);
        return pickedClub === usual?.pickedClub && margin === usual.margin
          ? []
          : [{ matchUid, homeTeam, awayTeam, pickedClub, margin }];
      });

  const firstStarted = context.fixture.some(
    (match) => match.startTimeUtc.getTime() <= now.getTime()
  );
  const openSeason = await compSeason(now, client);
  const finished = openSeason > comp.season;
  const nextSeason = isOwner && !comp.renewal ? openSeason : null;
  const linked = (other: { id: string; season: number; members: unknown[] } | null) =>
    other ? { season: other.season, compId: other.members.length > 0 ? other.id : null } : null;

  return {
    comp: {
      id: comp.id,
      name: comp.name,
      season: comp.season,
      inviteCode: comp.renewal || finished ? null : comp.inviteCode,
      missedTip: comp.missedTip,
      perfectRoundBonus: comp.perfectRoundBonus,
      jokerEnabled: comp.jokerEnabled,
      isOwner,
      rulesLocked: firstStarted,
    },
    myTips: {
      own: me.ownTips,
      offered: !finished && (me.ownTips || compsThisSeason > 1 || kept.length > 0),
      kept,
    },
    ladder,
    round,
    rounds,
    lastHomeAwayRound: countedRounds(context.fixture).at(-1) ?? null,
    finished,
    ...(isOwner && round === currentRound(context.fixture, now) ? { stillToTip } : {}),
    roundMatches: roundFixture.map((match) => {
      const locked = match.startTimeUtc.getTime() <= now.getTime();
      const winnerPick = scored[0]?.score.rounds
        .find((r) => r.round === round)
        ?.picks.find((p) => p.matchUid === match.matchUid);
      return {
        matchUid: match.matchUid,
        homeTeam: match.homeTeam,
        awayTeam: match.awayTeam,
        locked,
        winner: winnerPick?.winner ?? null,
        homePoints: winnerPick?.homePoints ?? null,
        awayPoints: winnerPick?.awayPoints ?? null,
        isMarginMatch: match.matchUid === marginMatch?.matchUid,
      };
    }),
    roundPicks,
    roundWinners,
    renewal: {
      nextSeason: nextSeason !== null && nextSeason > comp.season ? nextSeason : null,
      continuesIn: linked(comp.renewal),
      carriedFrom: linked(comp.renewedFrom),
    },
  };
}

export interface PublicTippingPreviewMatch {
  readonly matchUid: string;
  readonly homeTeam: string;
  readonly awayTeam: string;
  readonly venue: string;
  readonly startTimeUtc: string;
  readonly locked: boolean;
  readonly isMarginMatch: boolean;
}

export interface PublicTippingPreview {
  readonly season: number;
  readonly round: number;
  readonly lastHomeAwayRound?: number | null;
  readonly nextLockAt: string | null;
  readonly matches: readonly PublicTippingPreviewMatch[];
}

/**
 * Public read-only fixture preview for the signed-out tipping landing page.
 * Returns fixture metadata only (never user tips or pre-bounce tip splits) and degrades cleanly
 * to `null` when no fixture is available or the database is unreachable.
 */
export async function loadPublicTippingPreview(
  input: { now?: Date } = {},
  client: Pick<PrismaClient, 'aflMatch'> = prisma
): Promise<PublicTippingPreview | null> {
  try {
    const now = input.now ?? new Date();
    const season = await currentTippingSeason(now, client, 'next');
    const fixture = await loadSeasonFixture(season, client);
    const round = currentRound(fixture, now);
    if (round === null) return null;
    const roundFixture = fixture.filter((match) => match.round === round);
    if (roundFixture.length === 0) return null;
    const marginMatch = marginMatchFor(roundFixture);
    const nextLock = roundFixture.find((match) => match.startTimeUtc.getTime() > now.getTime());
    return {
      season,
      round,
      lastHomeAwayRound: countedRounds(fixture).at(-1) ?? null,
      nextLockAt: nextLock ? nextLock.startTimeUtc.toISOString() : null,
      matches: roundFixture.map((match) => ({
        matchUid: match.matchUid,
        homeTeam: match.homeTeam,
        awayTeam: match.awayTeam,
        venue: match.venue,
        startTimeUtc: match.startTimeUtc.toISOString(),
        locked: match.startTimeUtc.getTime() <= now.getTime(),
        isMarginMatch: match.matchUid === marginMatch?.matchUid,
      })),
    };
  } catch (error) {
    logger.warn('Public tipping preview unavailable', { error });
    return null;
  }
}

export interface TippingHubView {
  readonly round: TippingRoundView | null;
  readonly comps: readonly TippingCompSummary[];
  readonly displayName: string;
}

export interface TippingCompsHubView {
  readonly comps: readonly TippingCompSummary[];
  /** Already in a comp of the season new ones go on. */
  readonly offerOwnTips: boolean;
  readonly displayName: string;
}

type HubReadClient = ReadClient & Pick<PrismaClient, 'user'>;

/** Loads all data needed by the signed-in Tipping Hub in one server boundary call. */
export async function loadTippingHubView(
  input: { userId: string; now?: Date },
  client: HubReadClient = prisma
): Promise<TippingHubView> {
  const [round, comps, user] = await Promise.all([
    loadTippingRound({ userId: input.userId, now: input.now }, client),
    loadMyTippingComps({ userId: input.userId, now: input.now }, client),
    client.user.findUnique({ where: { id: input.userId }, select: { displayName: true } }),
  ]);
  return {
    round,
    comps,
    displayName: user?.displayName ?? '',
  };
}

/** Loads the signed-in user's tipping comps and default tipping display name. */
export async function loadTippingCompsHubView(
  input: { userId: string; now?: Date },
  client: HubReadClient = prisma
): Promise<TippingCompsHubView> {
  const [comps, user, season] = await Promise.all([
    loadMyTippingComps({ userId: input.userId, now: input.now }, client),
    client.user.findUnique({ where: { id: input.userId }, select: { displayName: true } }),
    compSeason(input.now ?? new Date(), client),
  ]);
  return {
    comps,
    offerOwnTips: comps.some((comp) => comp.season === season),
    displayName: user?.displayName ?? '',
  };
}

/**
 * The name of the comp an invite code opens, for the link's share card. Null for a code nothing uses
 * or one retired by a renewal. Anyone holding a current code can read it, signed in or not.
 */
export async function getTippingInviteName(
  rawCode: string,
  client: Pick<PrismaClient, 'tippingComp'> = prisma
): Promise<string | null> {
  const inviteCode = normalizeTippingInviteCode(rawCode);
  if (inviteCode.length !== TIPPING_INVITE_CODE_LENGTH) return null;
  const comp = await client.tippingComp.findUnique({
    where: { inviteCode },
    select: { name: true, renewal: { select: { id: true } } },
  });
  return comp && !comp.renewal ? comp.name : null;
}
