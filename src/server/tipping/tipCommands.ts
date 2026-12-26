import { randomUUID } from 'node:crypto';

import { Prisma, type PrismaClient } from '@prisma/client';

import { buildExternalUserEmail } from '@/lib/externalUserEmail';
import { prisma } from '@/lib/prisma';

import { loadSeasonFixture } from './fixture';
import { marginMatchFor, tipLookup, tipsterMarginMatch } from './scoring';

export const MAX_MARGIN = 300;

export interface TipInput {
  readonly matchUid: string;
  readonly pickedClub: string;
  readonly margin: number | null;
}

export type TipRefusal = 'locked' | 'club-not-playing' | 'not-in-round';

export type SaveTipsResult =
  | {
      ok: true;
      saved: { matchUid: string; pickedClub: string; margin: number | null }[];
      refused: { matchUid: string; reason: TipRefusal }[];
    }
  | {
      ok: false;
      code: 'invalid-input' | 'invalid-margin' | 'margin-not-allowed';
      message: string;
    };

type TipClient = Pick<PrismaClient, '$transaction' | 'aflMatch' | 'tip'>;

/**
 * Saves a tipster's tips for one round and reports what persisted. Each tip is written by one
 * statement that only proposes the row while the match is still scheduled, starts after the
 * database's clock, sits in this season and round, and the club is playing in it, so a tip can
 * never land after the bounce whatever the app server's clock says. Tips that did not land are
 * returned with the reason; nothing is quietly changed.
 */
export async function saveTips(
  input: { userId: string; season: number; round: number; tips: readonly TipInput[] },
  client: TipClient = prisma
): Promise<SaveTipsResult> {
  const { userId, season, round, tips } = input;
  if (
    tips.length === 0 ||
    tips.length > 20 ||
    new Set(tips.map((t) => t.matchUid)).size !== tips.length
  ) {
    return {
      ok: false,
      code: 'invalid-input',
      message: 'Send between one and 20 tips, one per match.',
    };
  }
  for (const tip of tips) {
    if (typeof tip.matchUid !== 'string' || typeof tip.pickedClub !== 'string') {
      return { ok: false, code: 'invalid-input', message: 'Each tip needs a match and a club.' };
    }
    if (
      tip.margin !== null &&
      (!Number.isInteger(tip.margin) || tip.margin < 0 || tip.margin > MAX_MARGIN)
    ) {
      return {
        ok: false,
        code: 'invalid-margin',
        message: `The margin must be a whole number from 0 to ${MAX_MARGIN}.`,
      };
    }
  }

  const [fixture, storedTips] = await Promise.all([
    loadSeasonFixture(season, client),
    client.tip.findMany({
      where: { userId, season, round },
      select: { matchUid: true, pickedClub: true, margin: true },
    }),
  ]);
  const roundMatches = fixture.filter((match) => match.round === round);
  const liveMatchUids = new Set(roundMatches.map((match) => match.matchUid));
  // The round's margin match, or the match the tipster's stored margin is already on if a time
  // change has since put another match first.
  const roundMarginMatch = marginMatchFor(roundMatches);
  const storedTipOn = tipLookup(storedTips);
  const ownMarginMatch = tipsterMarginMatch(roundMatches, storedTipOn);
  const marginMatchUids = new Set([roundMarginMatch?.matchUid, ownMarginMatch?.matchUid]);
  // A page opened before a match left the round still sends it, margin and all. That tip is refused
  // on its own below, so the rest of the round still saves.
  const misplacedMargin = tips.find(
    (tip) =>
      tip.margin !== null && liveMatchUids.has(tip.matchUid) && !marginMatchUids.has(tip.matchUid)
  );
  if (misplacedMargin) {
    return {
      ok: false,
      code: 'margin-not-allowed',
      message: 'A margin goes only on the round’s first match.',
    };
  }
  // Clearing that kept margin once the round's first match has started would swap in a margin
  // error the tipster already knows.
  const roundMarginStarted =
    roundMarginMatch !== null && roundMarginMatch.startTimeUtc.getTime() <= Date.now();
  const clearsKeptMargin = tips.some(
    (tip) =>
      tip.margin === null &&
      roundMarginStarted &&
      tip.matchUid === ownMarginMatch?.matchUid &&
      tip.matchUid !== roundMarginMatch?.matchUid &&
      storedTipOn(tip.matchUid)?.margin != null
  );
  if (clearsKeptMargin) {
    return {
      ok: false,
      code: 'margin-not-allowed',
      message: 'Your margin can’t be removed once the round’s first match has started.',
    };
  }

  const eligibleTips = tips.filter((tip) => liveMatchUids.has(tip.matchUid));
  const { saved, matches } = eligibleTips.length
    ? await client.$transaction(async (tx) => {
        await tx.user.upsert({
          where: { id: userId },
          update: {},
          create: {
            id: userId,
            email: buildExternalUserEmail(userId),
            passwordHash: 'firebase-auth',
            displayName: 'Tipster',
            timeZone: 'Australia/Melbourne',
          },
        });

        const ids = eligibleTips.map(() => randomUUID());
        const matchUids = eligibleTips.map((tip) => tip.matchUid);
        const pickedClubs = eligibleTips.map((tip) => tip.pickedClub);
        const margins = eligibleTips.map((tip) => tip.margin);

        const landedRows = await tx.$queryRaw<
          { matchUid: string; pickedClub: string; margin: number | null }[]
        >(
          Prisma.sql`
            INSERT INTO "Tip" ("id", "userId", "matchUid", "season", "round", "pickedClub", "margin", "createdAt", "updatedAt")
            SELECT t.id, ${userId}, m."matchUid", m."season", m."roundNumber", t.picked_club, t.margin,
                   (now() AT TIME ZONE 'UTC'), (now() AT TIME ZONE 'UTC')
              FROM (
                SELECT unnest(${ids}::text[]) AS id,
                       unnest(${matchUids}::text[]) AS match_uid,
                       unnest(${pickedClubs}::text[]) AS picked_club,
                       unnest(${margins}::int4[]) AS margin
              ) AS t
              JOIN "AflMatch" m ON m."matchUid" = t.match_uid
             WHERE m."season" = ${season}
               AND m."roundNumber" = ${round}
               AND m."status" = 'scheduled'
               AND m."startTimeUtc" > (now() AT TIME ZONE 'UTC')
               AND t.picked_club IN (m."homeTeam", m."awayTeam")
             -- One lock order, so two tabs saving the same matches cannot deadlock.
             ORDER BY m."matchUid"
            ON CONFLICT ("userId", "matchUid") DO UPDATE
               SET "pickedClub" = EXCLUDED."pickedClub",
                   "margin" = EXCLUDED."margin",
                   "updatedAt" = EXCLUDED."updatedAt"
            RETURNING "matchUid", "pickedClub", "margin"`
        );

        const landedByUid = new Map(landedRows.map((row) => [row.matchUid, row]));
        const landed = eligibleTips
          .map((tip) => landedByUid.get(tip.matchUid))
          .filter(
            (row): row is { matchUid: string; pickedClub: string; margin: number | null } =>
              row !== undefined
          );
        // Read why the others did not land before the commit: a read failing after it would
        // report tips that did land as not saved.
        const landedUids = new Set(landed.map((tip) => tip.matchUid));
        const unlanded = eligibleTips.filter((tip) => !landedUids.has(tip.matchUid));
        const unlandedMatches = unlanded.length
          ? await tx.aflMatch.findMany({
              where: { matchUid: { in: unlanded.map((tip) => tip.matchUid) } },
              select: {
                matchUid: true,
                season: true,
                roundNumber: true,
                homeTeam: true,
                awayTeam: true,
              },
            })
          : [];
        return { saved: landed, matches: unlandedMatches };
      })
    : { saved: [], matches: [] };

  const landedUids = new Set(saved.map((tip) => tip.matchUid));
  const missing = tips.filter((tip) => !landedUids.has(tip.matchUid));
  const byUid = new Map(matches.map((match) => [match.matchUid, match]));
  const refused = missing.map((tip) => {
    if (!liveMatchUids.has(tip.matchUid)) {
      return { matchUid: tip.matchUid, reason: 'not-in-round' as TipRefusal };
    }
    const match = byUid.get(tip.matchUid);
    let reason: TipRefusal = 'locked';
    if (!match || match.season !== season || match.roundNumber !== round) reason = 'not-in-round';
    else if (tip.pickedClub !== match.homeTeam && tip.pickedClub !== match.awayTeam) {
      reason = 'club-not-playing';
    }
    return { matchUid: tip.matchUid, reason };
  });

  return { ok: true, saved, refused };
}
