/**
 * The Gauntlet: what its page and the tip sheet's card show, and saving a pick. The rules are in
 * gauntletRules.ts; this file loads the season, turns the pool into a view that never carries
 * another player's pick before its match starts, and guards the write.
 */
import type { PrismaClient } from '@prisma/client';

import { prisma } from '@/lib/prisma';

import { tipSheetSeason } from './fixture';
import {
  loadGauntletState,
  lockForGauntletPick,
  type GauntletPoolClient,
  type GauntletState,
} from './gauntletResult';
import {
  clubConflict,
  clubsLeft,
  decidingRound,
  isDeletedWinner,
  isResultLate,
  pickedMatch,
  roundInPlay,
  type GauntletPlayer,
  type GauntletRound,
  type PlayedRound,
} from './gauntletRules';
import type {
  GauntletCard,
  GauntletHistoryEntry,
  GauntletLadderSpot,
  GauntletMatchOption,
  GauntletPhase,
  GauntletPlayerRow,
  GauntletResult,
  GauntletView,
  GauntletWinner,
} from './gauntletView';
import { loadRoundMatchIntel, type MatchIntel, type TeamLadderStanding } from './matchIntel';
import { ACCOUNT_DELETED } from '@/server/account/accountRow';

export type {
  GauntletCard,
  GauntletHistoryEntry,
  GauntletMatchOption,
  GauntletPlayerRow,
  GauntletResult,
  GauntletView,
} from './gauntletView';

export type GauntletCommandCode =
  | 'invalid-input'
  | 'name-required'
  | 'account-deleted'
  | 'entries-closed'
  | 'enter-first'
  | 'finished'
  | 'eliminated'
  | 'club-already-used'
  | 'match-locked'
  | 'pick-locked';

export type GauntletCommandResult<T> =
  { ok: true; data: T } | { ok: false; code: GauntletCommandCode; message: string };

type ReadClient = GauntletPoolClient & Pick<PrismaClient, 'user'>;

const MAX_ROWS = 200;

/** The name saving a tip gives an account that has none (`saveTips`). */
const PLACEHOLDER_NAME = 'Tipster';

function ownName(displayName: string | undefined): string | null {
  const name = displayName?.trim();
  return name && name !== PLACEHOLDER_NAME ? name : null;
}

function opponentOf(entry: PlayedRound): string | null {
  if (!entry.match) return null;
  return entry.match.homeTeam === entry.club ? entry.match.awayTeam : entry.match.homeTeam;
}

function toHistory(entry: PlayedRound): GauntletHistoryEntry {
  const { round, outcome, club, margin } = entry;
  return { round, outcome, club, opponent: opponentOf(entry), margin };
}

/** The viewer's side of the pool: what the page and the card both start from. */
interface Viewer {
  readonly phase: GauntletPhase;
  readonly round: GauntletRound | null;
  readonly me: GauntletPlayer | undefined;
  /** The viewer's `round`, while they are still being judged in it. */
  readonly current: PlayedRound | undefined;
}

function viewerOf({ season, pool, announced }: GauntletState, userId: string): Viewer {
  const me = pool.players.find((player) => player.userId === userId);
  const first = season.rounds[0];
  const phase: GauntletPhase = !first
    ? 'no-fixture'
    : pool.decided
      ? announced
        ? 'finished'
        : 'deciding'
      : me
        ? me.outRound === null
          ? 'in'
          : 'out'
        : first.started
          ? 'closed'
          : 'entry';
  const round = pool.decided
    ? season.rounds.find((counted) => counted.round === pool.decided?.round)!
    : roundInPlay(season, phase === 'in' ? me?.history : undefined);
  return { phase, round, me, current: me?.history.find((entry) => entry.round === round?.round) };
}

function buildCard(
  year: number,
  { season, pool }: GauntletState,
  { phase, round, me, current }: Viewer,
  winners: readonly GauntletWinner[]
): GauntletCard {
  const pickBy =
    phase === 'entry' ? season.rounds[0].firstStart : phase === 'in' ? current?.pickBy : null;
  const knockout = me?.history.find((entry) => entry.round === me.outRound);
  // Until the winner is announced, the count is from before the round that decided it.
  const { before, left } = decidingRound(pool);
  return {
    season: year,
    phase,
    round: round?.round ?? null,
    entrants: pool.entrants,
    stillIn:
      phase === 'deciding'
        ? before
        : phase === 'finished'
          ? left
          : pool.players.filter((player) => player.outRound === null).length,
    roundsSurvived: me?.roundsSurvived ?? 0,
    pick: current?.club
      ? {
          club: current.club,
          startTimeUtc: current.match?.startTimeUtc.toISOString() ?? null,
          outcome: current.outcome,
          margin: current.margin,
          resultLate: current.match !== null && isResultLate(current.match, season.now),
        }
      : null,
    pickBy: pickBy?.toISOString() ?? null,
    out: (phase === 'out' || phase === 'deciding') && knockout ? toHistory(knockout) : null,
    winners,
  };
}

type NameOf = (userId: string) => string;

/** The name account deletion gives an account it has to keep (`deleteAccountForUser`). */
const DELETED_NAME = 'Deleted user';

function namesFrom(users: readonly { id: string; displayName: string }[]): NameOf {
  const names = new Map(users.map((user) => [user.id, user.displayName]));
  return (userId) =>
    isDeletedWinner(userId) ? DELETED_NAME : (ownName(names.get(userId)) ?? 'Player');
}

/** Nobody until the result is announced, so a name shown here never changes hands. */
const announcedWinnerIds = ({ pool, announced }: GauntletState): readonly string[] =>
  announced && pool.decided ? pool.decided.winnerIds : [];

function winnersOf(state: GauntletState, userId: string, nameOf: NameOf): GauntletWinner[] {
  return announcedWinnerIds(state)
    .map((id) => ({ name: nameOf(id), isYou: id === userId }))
    .sort((a, b) => a.name.localeCompare(b.name, 'en-AU'));
}

/** The tip sheet's card: the viewer's own state and the counts, with no other player's row. */
export async function loadGauntletCard(
  input: { userId: string; season?: number; now?: Date },
  client: ReadClient = prisma
): Promise<GauntletCard> {
  const now = input.now ?? new Date();
  const year = input.season ?? (await tipSheetSeason(now, client));
  const state = await loadGauntletState(year, now, client);
  const winnerIds = announcedWinnerIds(state);
  const users = winnerIds.length
    ? await client.user.findMany({
        where: { id: { in: [...winnerIds] } },
        select: { id: true, displayName: true },
      })
    : [];
  const winners = winnersOf(state, input.userId, namesFrom(users));
  return buildCard(year, state, viewerOf(state, input.userId), winners);
}

/** A player's pick as others may see it: nothing about it until its match has started. */
function shownPick(entry: PlayedRound | undefined): GauntletPlayerRow['pick'] {
  if (!entry) return null;
  const { outcome, club, match, margin } = entry;
  if (outcome === 'missed') return 'missed';
  // Settled with no pick to play: their match left the round, or none of their clubs played in it.
  if (entry.settled && (outcome === 'moved' || outcome === 'idle')) return 'no-match';
  const opponent = opponentOf(entry);
  if (!match?.started || !club || !opponent) return 'hidden';
  switch (outcome) {
    case 'pending':
    case 'won':
    case 'drew':
    case 'lost':
    case 'void':
      return { club, opponent, outcome, margin };
    default:
      return 'hidden';
  }
}

/**
 * Rows in order of `placing` (lowest first), then name. Players with the same placing share a rank.
 * The user id only settles two players with one name, so the order never depends on when a row was
 * last written.
 */
function toRows(
  players: readonly GauntletPlayer[],
  placing: (player: GauntletPlayer) => readonly number[],
  context: {
    userId: string;
    nameOf: NameOf;
    pickOf: (player: GauntletPlayer) => GauntletPlayerRow['pick'];
  }
): GauntletPlayerRow[] {
  const compare = (a: readonly number[], b: readonly number[]) =>
    a.map((value, index) => value - b[index]).find((difference) => difference !== 0) ?? 0;
  const sorted = players
    .map((player) => ({ player, place: placing(player), name: context.nameOf(player.userId) }))
    .sort(
      (a, b) =>
        compare(a.place, b.place) ||
        a.name.localeCompare(b.name, 'en-AU') ||
        a.player.userId.localeCompare(b.player.userId)
    );
  let rank = 1;
  return sorted.map(({ player, place, name }, index) => {
    if (index > 0 && compare(sorted[index - 1].place, place) !== 0) rank = index + 1;
    return {
      rank,
      name,
      isYou: player.userId === context.userId,
      margin: player.margin,
      outRound: player.outRound,
      pick: context.pickOf(player),
    };
  });
}

/** The first rows, with the viewer's own in the last place when it falls outside them. */
function capRows(rows: readonly GauntletPlayerRow[]): readonly GauntletPlayerRow[] {
  const own = rows.findIndex((row) => row.isYou);
  return own < MAX_ROWS ? rows.slice(0, MAX_ROWS) : [...rows.slice(0, MAX_ROWS - 1), rows[own]];
}

function buildResult(
  { pool, announced }: GauntletState,
  winners: readonly GauntletWinner[],
  userId: string,
  nameOf: NameOf
): GauntletResult | null {
  if (!announced || !pool.decided) return null;
  const { how, round, winnerIds, contenderIds } = pool.decided;
  const { before, left } = decidingRound(pool);
  const contenders = left || before;
  const byName = (a: GauntletPlayer, b: GauntletPlayer) =>
    nameOf(a.userId).localeCompare(nameOf(b.userId), 'en-AU');
  const won = pool.players.filter((player) => winnerIds.includes(player.userId)).sort(byName);
  const shown = won.find((player) => player.userId === userId) ?? won[0];
  const next = pool.players
    .filter(({ userId: id }) => contenderIds.includes(id) && !winnerIds.includes(id))
    .sort((a, b) => b.margin - a.margin || byName(a, b))[0];
  const wentOut = pool.players.filter((player) => player.outRound === round);
  // With an account gone, whoever is next in the list may not be who the win was over.
  const allContendersHere = contenderIds.length === contenders;
  const last = how === 'last-in' && before - left === 1 && wentOut.length === 1 ? wentOut[0] : null;
  const knockout = last?.history.at(-1);
  return {
    how,
    round,
    winners,
    margin: shown.margin,
    roundsSurvived: shown.roundsSurvived,
    winnerHistory: shown.history.map((entry) => {
      const own = toHistory(entry);
      // A pick whose match left the round was never shown to anyone else.
      return shown.userId === userId || entry.match?.started
        ? own
        : { ...own, club: null, opponent: null };
    }),
    contenders,
    runnerUp:
      winnerIds.length === 1 && next && allContendersHere
        ? {
            name: nameOf(next.userId),
            isYou: next.userId === userId,
            behind: shown.margin - next.margin,
          }
        : null,
    lastOut:
      last && knockout
        ? {
            name: nameOf(last.userId),
            isYou: last.userId === userId,
            club: knockout.club,
            opponent: opponentOf(knockout),
            margin: knockout.margin,
          }
        : null,
  };
}

function toOptions(
  { season, picksByUser }: GauntletState,
  round: GauntletRound,
  userId: string,
  intel: ReadonlyMap<string, MatchIntel>
): GauntletMatchOption[] {
  const picks = picksByUser.get(userId) ?? [];
  // Match intel falls back to last season's ladder; the Gauntlet shows this season's or none.
  const spot = (standing: TeamLadderStanding | null | undefined): GauntletLadderSpot | null => {
    if (!standing || standing.ladderSeason !== round.matches[0].season) return null;
    const { rank, wins, losses, draws } = standing;
    return { rank, wins, losses, draws };
  };
  return round.matches.map((match) => ({
    matchUid: match.matchUid,
    homeTeam: match.homeTeam,
    awayTeam: match.awayTeam,
    venue: match.venue,
    startTimeUtc: match.startTimeUtc.toISOString(),
    started: match.started,
    homeUsedInRound: clubConflict(season, picks, round.round, match.homeTeam),
    awayUsedInRound: clubConflict(season, picks, round.round, match.awayTeam),
    homeLadder: spot(intel.get(match.matchUid)?.homeLadder),
    awayLadder: spot(intel.get(match.matchUid)?.awayLadder),
    score: match.score,
    abandoned: match.abandoned,
  }));
}

/**
 * The Gauntlet page. `round` opens a later counted round to pick ahead; any other value shows the
 * round in play.
 */
export async function loadGauntletView(
  input: { userId: string; season?: number; round?: number; now?: Date },
  client: ReadClient = prisma
): Promise<GauntletView> {
  const { userId } = input;
  const now = input.now ?? new Date();
  const year = input.season ?? (await tipSheetSeason(now, client));
  const [state, users] = await Promise.all([
    loadGauntletState(year, now, client),
    client.user.findMany({
      where: { OR: [{ id: userId }, { tippingGauntletPicks: { some: { season: year } } }] },
      select: { id: true, displayName: true },
    }),
  ]);
  const { season, pool } = state;
  const viewer = viewerOf(state, userId);
  const { phase, round, me } = viewer;
  const nameOf = namesFrom(users);
  const winners = winnersOf(state, userId, nameOf);

  // Nothing is left to pick once the Gauntlet is decided.
  const over = pool.decided !== null;
  const roundsAfter = (from: GauntletRound | null) =>
    from && !over ? season.rounds.filter((counted) => counted.round > from.round) : [];
  const picker = roundsAfter(round).find((counted) => counted.round === input.round) ?? round;
  const ahead =
    phase === 'in' && picker !== round
      ? me?.history.find((entry) => entry.round === picker?.round)
      : undefined;
  const started = season.rounds.filter((r) => r.started).map((r) => r.round);
  const shownRound = started.filter((number) => round && number <= round.round).at(-1) ?? null;

  const byMargin = (player: GauntletPlayer) => [-player.margin];
  const byFinish = (player: GauntletPlayer) => [
    pool.decided?.winnerIds.includes(player.userId) ? 0 : 1,
    // Still in at the end of the season comes ahead of going out in any round.
    -(player.outRound ?? Number.MAX_SAFE_INTEGER),
    -player.margin,
  ];
  const pickOf = (player: GauntletPlayer) => {
    if (phase !== 'finished') {
      return shownPick(player.history.find((entry) => entry.round === shownRound));
    }
    const last = shownPick(player.history.at(-1));
    return last === 'hidden' ? null : last;
  };
  const context = { userId, nameOf, pickOf };
  // Who is left would give the winner away before the announcement.
  const rows =
    phase === 'finished'
      ? toRows(pool.players, byFinish, context)
      : phase === 'deciding'
        ? []
        : toRows(
            pool.players.filter((player) => player.outRound === null),
            byMargin,
            context
          );
  const outRows =
    over || !round
      ? []
      : toRows(
          pool.players.filter((player) => player.outRound === round.round),
          byMargin,
          context
        );
  const intel = picker
    ? await loadRoundMatchIntel({ season: year, matches: picker.matches }, client)
    : new Map<string, MatchIntel>();

  return {
    ...buildCard(year, state, viewer, winners),
    pickerRound: picker?.round ?? null,
    nextRound: roundsAfter(round)[0]?.round ?? null,
    pickerNextRound: roundsAfter(picker)[0]?.round ?? null,
    entriesClose: season.rounds[0]?.firstStart.toISOString() ?? null,
    firstRound: season.rounds[0]?.round ?? null,
    lastRound: season.rounds.at(-1)?.round ?? null,
    roundUnderWay: !over && round !== null && round.started,
    aheadPick: ahead?.club
      ? { club: ahead.club, startTimeUtc: ahead.match?.startTimeUtc.toISOString() ?? null }
      : null,
    needsName: ownName(users.find((user) => user.id === userId)?.displayName) === null,
    margin: me?.margin ?? 0,
    rank: phase === 'in' ? (rows.find((row) => row.isYou)?.rank ?? null) : null,
    clubsLeft: clubsLeft(
      season,
      (me?.history ?? []).filter((entry) => round && entry.round <= round.round)
    ),
    clubsTotal: season.clubs.size,
    history: (me?.history ?? [])
      .filter((entry) => entry.round === round?.round || started.includes(entry.round))
      .map(toHistory),
    leftAfter: phase === 'deciding' ? pool.leftAfter.slice(0, -1) : pool.leftAfter,
    shownRound,
    players: capRows(rows),
    playersTotal: rows.length,
    outThisRound: capRows(outRows),
    outThisRoundTotal: outRows.length,
    waitingOn: pool.waitingOn && {
      round: pool.waitingOn.round,
      matches: pool.waitingOn.matches.map(({ homeTeam, awayTeam, startTimeUtc }) => ({
        homeTeam,
        awayTeam,
        startTimeUtc: startTimeUtc.toISOString(),
      })),
    },
    matches: picker ? toOptions(state, picker, userId, intel) : [],
    result: buildResult(state, winners, userId, nameOf),
  };
}

function refuse(code: GauntletCommandCode, message: string) {
  return { ok: false, code, message } as const;
}

/**
 * Saves a player's pick for one round. The result and the account's row are locked first and
 * everything is read after that, so two saves at once cannot both use one club, no pick lands after
 * the announcement or for a deleted account, and a save that waited is judged by the time it got
 * through. Nothing is written on a refusal.
 */
export async function saveGauntletPick(
  input: {
    userId: string;
    season: number;
    round: number;
    matchUid: string;
    pickedClub: string;
    now?: Date;
  },
  client: Pick<PrismaClient, '$transaction'> = prisma
): Promise<GauntletCommandResult<{ matchUid: string; pickedClub: string; round: number }>> {
  const { userId, matchUid, pickedClub } = input;
  return client.$transaction(async (tx) => {
    const account = await lockForGauntletPick(tx, userId);
    if (account?.deleted) return ACCOUNT_DELETED;
    const state = await loadGauntletState(input.season, input.now ?? new Date(), tx);
    const { season, pool } = state;

    const round = season.rounds.find((counted) => counted.round === input.round);
    if (!round) {
      return refuse('invalid-input', 'That round does not count in the Gauntlet.');
    }
    if (pool.decided) {
      return refuse(
        'finished',
        state.announced
          ? 'This season’s Gauntlet is over.'
          : 'The Gauntlet’s result is being checked, so picks are closed.'
      );
    }
    const me = pool.players.find((player) => player.userId === userId);
    if (me && me.outRound !== null) {
      return refuse('eliminated', `You went out in Round ${me.outRound}, so you can’t pick again.`);
    }
    const first = season.rounds[0];
    if (!me && first.started) {
      return refuse('entries-closed', `Entries closed when Round ${first.round} started.`);
    }
    if (!me && round !== first) {
      return refuse(
        'enter-first',
        `Pick a club for Round ${first.round} first. That pick is your entry.`
      );
    }

    const target = round.matches.find((match) => match.matchUid === matchUid);
    if (!target || (pickedClub !== target.homeTeam && pickedClub !== target.awayTeam)) {
      return refuse('invalid-input', 'That club is not playing in the chosen match.');
    }
    if (!target.open) {
      return refuse('match-locked', 'It is too late to pick from that match. Choose another club.');
    }
    const picks = state.picksByUser.get(userId) ?? [];
    const stored = picks.find((pick) => pick.round === round.round);
    const storedMatch = stored && pickedMatch(round, stored);
    if (storedMatch && !storedMatch.open) {
      return refuse('pick-locked', `Your Round ${round.round} pick can’t be changed now.`);
    }
    const usedIn = clubConflict(season, picks, round.round, pickedClub);
    if (usedIn !== null) {
      return refuse(
        'club-already-used',
        usedIn > round.round
          ? `You have picked ${pickedClub} for Round ${usedIn}. Change that pick first.`
          : `You already used ${pickedClub} in Round ${usedIn}.`
      );
    }
    if (!ownName(account?.displayName)) {
      return refuse(
        'name-required',
        'Add your name first. Other players see it next to your picks.'
      );
    }

    const pick = { matchUid, pickedClub };
    const key = { userId, season: input.season, round: round.round };
    await tx.tippingGauntletPick.upsert({
      where: { userId_season_round: key },
      update: pick,
      create: { ...key, ...pick },
    });
    return { ok: true, data: { ...pick, round: round.round } } as const;
  });
}
