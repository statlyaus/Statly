/**
 * Which round a tip reminder is about, and who still has matches to tip in it. The email sender reads
 * this too, so it imports nothing from the notifications folder.
 */
import type { PrismaClient } from '@prisma/client';

import { roundIn, roundName } from '@/components/aflFixture/roundNames';

import { currentTippingSeason, loadSeasonFixture, type TippingFixtureRow } from './fixture';
import { gameKey } from './compTips';
import { countedRounds } from './gauntletRules';
import { tipLookup } from './scoring';

/** Event type of the reminder's `NotificationDelivery` row. */
export const TIP_REMINDER_EVENT = 'TIP_REMINDER';

type TipsClient = Pick<PrismaClient, 'tip' | 'tippingCompMember' | 'tippingCompTip'>;
type ReminderClient = TipsClient & Pick<PrismaClient, 'user'>;

export interface UpcomingRound {
  readonly season: number;
  readonly round: number;
  readonly name: string;
  readonly startsAt: Date;
  readonly matches: readonly TippingFixtureRow[];
}

export const eventKeyFor = ({ season, round }: Pick<UpcomingRound, 'season' | 'round'>) =>
  `tipping-reminder:${season}:${round}`;

/**
 * The next round to start, or null when none is listed. Not `currentRound`: a postponed match from an
 * earlier round, played just before this one opens, would make that round current and hide this one.
 */
export async function upcomingRound(
  now: Date,
  client: Pick<PrismaClient, 'aflMatch'>
): Promise<UpcomingRound | null> {
  const season = await currentTippingSeason(now, client);
  const fixture = await loadSeasonFixture(season, client);
  const started = new Set(
    fixture.filter((match) => match.startTimeUtc <= now).map((match) => match.round)
  );
  // The fixture is in start order, so this is the first match of its round.
  const first = fixture.find((match) => !started.has(match.round));
  if (!first) return null;
  const { round } = first;
  return {
    season,
    round,
    name: roundName(roundIn(round, countedRounds(fixture).at(-1))),
    startsAt: first.startTimeUtc,
    matches: fixture.filter((match) => match.round === round),
  };
}

/**
 * How many of the round's matches each person has left to tip. A match without a usual tip still counts
 * as tipped when every comp they are in has its own tip on it, because nothing is waiting for one.
 */
export async function untippedCounts(
  client: TipsClient,
  { season, round, matches }: UpcomingRound,
  userIds: readonly string[]
): Promise<Map<string, number>> {
  const [tips, memberships] = await Promise.all([
    client.tip.findMany({
      where: { season, round, userId: { in: [...userIds] } },
      select: { userId: true, matchUid: true, round: true, pickedClub: true, margin: true },
    }),
    client.tippingCompMember.findMany({
      where: { userId: { in: [...userIds] }, comp: { season } },
      select: { userId: true, compId: true },
    }),
  ]);
  const compTips = memberships.length
    ? await client.tippingCompTip.findMany({
        where: {
          userId: { in: [...userIds] },
          compId: { in: [...new Set(memberships.map((member) => member.compId))] },
        },
        select: { userId: true, compId: true, matchUid: true },
      })
    : [];
  const tippedInComp = new Set(
    compTips.map((tip) => `${tip.userId} ${tip.compId} ${gameKey(tip.matchUid)}`)
  );
  const compsOf = new Map<string, string[]>();
  for (const { userId, compId } of memberships) {
    const list = compsOf.get(userId) ?? [];
    list.push(compId);
    compsOf.set(userId, list);
  }
  const tipsOf = new Map<string, typeof tips>();
  for (const tip of tips) tipsOf.set(tip.userId, [...(tipsOf.get(tip.userId) ?? []), tip]);
  return new Map(
    userIds.map((userId) => {
      const tipOn = tipLookup(tipsOf.get(userId) ?? []);
      const comps = compsOf.get(userId) ?? [];
      const tippedInEvery = (matchUid: string) =>
        comps.length > 0 &&
        comps.every((compId) => tippedInComp.has(`${userId} ${compId} ${gameKey(matchUid)}`));
      return [
        userId,
        matches.filter(({ matchUid }) => !tipOn(matchUid) && !tippedInEvery(matchUid)).length,
      ];
    })
  );
}

/** Why a queued reminder should no longer go out, or null when it still should. */
export async function tipReminderSkipReason(
  client: ReminderClient,
  delivery: { userId: string; eventKey: string },
  upcoming: UpcomingRound | null
): Promise<string | null> {
  const user = await client.user.findUnique({
    where: { id: delivery.userId },
    select: { tippingReminders: true },
  });
  if (!user?.tippingReminders) return 'Tip reminders turned off';
  if (!upcoming || eventKeyFor(upcoming) !== delivery.eventKey) return 'The round has started';
  const left = await untippedCounts(client, upcoming, [delivery.userId]);
  return left.get(delivery.userId) ? null : 'Every match is tipped';
}
