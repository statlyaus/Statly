#!/usr/bin/env tsx
/**
 * A tipping season for walking through /tipping by hand on the local stack: round 1 played with
 * results, round 2 part played (one match still waiting on its result), round 3 still to come, a
 * comp of five tipsters run by the local development tester, and the same five in the Gauntlet.
 *
 *   npm run dev:seed:tipping
 *
 * The fixture is a made-up season (2090) built around the current time, so it never mixes with a
 * real one. Open /tipping/play?season=2090, /tipping/gauntlet?season=2090 and /tipping/comps. Runs only against a loopback
 * PostgreSQL; see docs/development/testing.md.
 */
import { randomUUID } from 'node:crypto';

const SEASON = 2090;
const TESTER = 'statly-dev-tester';
const RIVALS = [
  { id: 'tipping-dev-rival-1', name: 'Jess' },
  { id: 'tipping-dev-rival-2', name: 'Macca' },
  { id: 'tipping-dev-rival-3', name: 'Nonna' },
  { id: 'tipping-dev-rival-4', name: 'Office dog' },
] as const;
const COMP_ID = 'tipping-dev-comp';

/**
 * Each player's Gauntlet clubs for rounds 1 and 2; nobody has picked round 3. The results below put
 * Macca out in round 2 (Richmond lose) and keep the rest in: the tester has won both, Jess's round 2
 * match is under way, Nonna's is still to start and the office dog has yet to pick.
 */
const GAUNTLET_PICKS: Readonly<Record<string, readonly string[]>> = {
  [TESTER]: ['Gold Coast', 'Hawthorn'],
  'tipping-dev-rival-1': ['West Coast', 'Sydney'],
  'tipping-dev-rival-2': ['North Melbourne', 'Richmond'],
  'tipping-dev-rival-3': ['Essendon', 'Melbourne'],
  'tipping-dev-rival-4': ['Collingwood'],
};

const CLUBS = [
  ['Carlton', 'CAR', 'Richmond', 'RIC', 'M.C.G.'],
  ['Geelong', 'GEE', 'Hawthorn', 'HAW', 'Kardinia Park'],
  ['Sydney', 'SYD', 'Collingwood', 'COL', 'S.C.G.'],
  ['Adelaide', 'ADE', 'Brisbane', 'BRI', 'Adelaide Oval'],
  ['Essendon', 'ESS', 'Fremantle', 'FRE', 'Docklands'],
  ['Gold Coast', 'GCS', 'GWS', 'GWS', 'Carrara'],
  ['Melbourne', 'MEL', 'North Melbourne', 'NTH', 'M.C.G.'],
  ['Port Adelaide', 'POR', 'St Kilda', 'STK', 'Adelaide Oval'],
  ['West Coast', 'WCE', 'Western Bulldogs', 'WBD', 'Perth Stadium'],
] as const;

function assertLocalDatabase(): void {
  const url = new URL(process.env.DATABASE_URL ?? '');
  const database = url.pathname.replace(/^\//, '');
  if (!['127.0.0.1', 'localhost', '::1'].includes(url.hostname) || /prod/i.test(database)) {
    throw new Error(
      `Refusing to seed ${url.hostname}/${database}: the tipping scenario is for a loopback development database only`
    );
  }
}

const HOUR = 3_600_000;

async function main() {
  assertLocalDatabase();
  const { prisma } = await import('../../src/lib/prisma');
  const now = Date.now();

  await prisma.tippingComp.deleteMany({ where: { id: COMP_ID } });
  await prisma.tip.deleteMany({ where: { season: SEASON } });
  await prisma.tippingCompTip.deleteMany({ where: { match: { season: SEASON } } });
  await prisma.tippingGauntletPick.deleteMany({ where: { season: SEASON } });
  await prisma.tippingGauntletResult.deleteMany({ where: { season: SEASON } });
  await prisma.$executeRaw`DELETE FROM "AflMatchResult" WHERE "season" = ${SEASON}`;
  await prisma.aflMatch.deleteMany({ where: { season: SEASON } });

  // Round 1 started a week ago; round 2 is three games in (two final, one live); round 3 is next week.
  const roundStart = {
    1: now - 7 * 24 * HOUR,
    2: now - 5 * HOUR,
    3: now + 6 * 24 * HOUR,
  };
  const matches = ([1, 2, 3] as const).flatMap((round) =>
    CLUBS.map(([home, homeAbbr, away, awayAbbr, venue], index) => {
      const [h, ha, a, aa] =
        round === 2 ? [away, awayAbbr, home, homeAbbr] : [home, homeAbbr, away, awayAbbr];
      const start = new Date(roundStart[round] + index * (round === 2 ? 2 : 3) * HOUR);
      const started = start.getTime() <= now;
      return {
        matchUid: `${SEASON}-R${round}-${ha}-${aa}`,
        season: SEASON,
        roundNumber: round,
        homeTeam: h,
        awayTeam: a,
        venue,
        startTimeUtc: start,
        status: (started ? (round === 1 || index < 2 ? 'final' : 'in_progress') : 'scheduled') as
          'final' | 'in_progress' | 'scheduled',
        confirmedByeTeamsJson: [],
        lastUpdatedAt: new Date(Math.min(now, start.getTime() + HOUR)),
      };
    })
  );
  await prisma.aflMatch.createMany({ data: matches });

  // Results for every final match; scores chosen so home and away both win some and one draws.
  const finals = matches.filter((match) => match.status === 'final');
  await prisma.aflMatchResult.createMany({
    data: finals.map((match, index) => {
      const homePoints = 60 + ((index * 17) % 50);
      const awayPoints = index === 4 ? homePoints : 55 + ((index * 23) % 55);
      return {
        season: SEASON,
        round: match.roundNumber,
        matchId: String(9_000_000 + index),
        matchUid: match.matchUid,
        homeClub: match.homeTeam,
        awayClub: match.awayTeam,
        homePoints,
        awayPoints,
        margin: homePoints - awayPoints,
        status: 'FINAL' as const,
        fetchedAt: new Date(now),
        contentHash: `dev-${match.matchUid}`,
      };
    }),
  });

  const users = [{ id: TESTER, name: 'Statly Dev Tester' }, ...RIVALS];
  for (const user of users) {
    await prisma.user.upsert({
      where: { id: user.id },
      update: {},
      create: {
        id: user.id,
        email: `${user.id}@statly.dev`,
        passwordHash: 'firebase-auth',
        displayName: user.name,
        timeZone: 'Australia/Melbourne',
      },
    });
  }

  // Everyone tips rounds 1 and 2 (the tester skips one game); nobody has tipped round 3 yet.
  const tips = users.flatMap((user, userIndex) =>
    matches
      .filter((match) => match.roundNumber < 3)
      .filter((match, matchIndex) => !(user.id === TESTER && matchIndex === 5))
      .map((match, matchIndex) => {
        const firstOfRound = matches.find((m) => m.roundNumber === match.roundNumber) === match;
        return {
          id: randomUUID(),
          userId: user.id,
          matchUid: match.matchUid,
          season: SEASON,
          round: match.roundNumber,
          pickedClub: (matchIndex + userIndex) % 3 === 0 ? match.awayTeam : match.homeTeam,
          margin: firstOfRound ? 10 + userIndex * 7 : null,
        };
      })
  );
  await prisma.tip.createMany({ data: tips });

  const gauntletPicks = Object.entries(GAUNTLET_PICKS).flatMap(([userId, clubs]) =>
    clubs.map((pickedClub, index) => {
      const match = matches.find(
        (m) =>
          m.roundNumber === index + 1 && (m.homeTeam === pickedClub || m.awayTeam === pickedClub)
      );
      if (!match) throw new Error(`${pickedClub} have no match in round ${index + 1}`);
      const { matchUid, season, roundNumber: round } = match;
      return { userId, season, round, matchUid, pickedClub };
    })
  );
  await prisma.tippingGauntletPick.createMany({ data: gauntletPicks });

  await prisma.tippingComp.create({
    data: {
      id: COMP_ID,
      name: 'Statly dev tipping comp',
      inviteCode: 'DEVTIP27',
      ownerId: TESTER,
      season: SEASON,
      missedTip: 'AWAY',
      perfectRoundBonus: 1,
      members: {
        create: [
          { userId: TESTER, displayName: 'Dev tester' },
          ...RIVALS.map((rival) => ({ userId: rival.id, displayName: rival.name })),
        ],
      },
    },
  });

  console.log(
    `[tipping-scenario] season ${SEASON}: ${matches.length} matches, ${finals.length} results, ${tips.length} tips, ${gauntletPicks.length} Gauntlet picks, comp code DEVTIP27`
  );
  await prisma.$disconnect();
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
