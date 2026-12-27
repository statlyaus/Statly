#!/usr/bin/env tsx
/**
 * Local and CI only: 480 made-up players with season stats, for the fixtures that draw rosters from
 * the catalogue (`npm run dev:seed:in-season`). Refuses non-local databases. Safe to run again.
 */
import { PrismaClient } from '@prisma/client';

const FIRST_NAMES =
  'Archie Billy Cam Darcy Eddie Fin Gus Hugo Ike Jai Kane Lenny Max Ned Ollie Paddy Quinn Reid Sonny Ted'.split(
    ' '
  );
const LAST_NAMES =
  'Abbott Barlow Cassidy Dunstan Everard Fenwick Garland Hatherley Ingram Jarrett Kestrel Lockyer Mundine Nettle Osmond Pascoe Quilty Ravens Sedgman Tarrant Upton Vickery Wardell Yates'.split(
    ' '
  );
const CLUBS = [
  'Adelaide',
  'Brisbane Lions',
  'Carlton',
  'Collingwood',
  'Essendon',
  'Fremantle',
  'Geelong',
  'Gold Coast',
  'Greater Western Sydney',
  'Hawthorn',
  'Melbourne',
  'North Melbourne',
  'Port Adelaide',
  'Richmond',
  'St Kilda',
  'Sydney',
  'West Coast',
  'Western Bulldogs',
];
const POSITIONS = ['DEF', 'MID', 'RUC', 'FWD', 'MID', 'DEF', 'FWD'];
/** ETL stat key and a middling figure per game. */
const STATS = {
  goals: 1,
  tackles: 4,
  inside_50s: 4,
  intercepts: 4,
  contested_marks: 1,
  rebound_50s: 3,
  contested_possessions: 8,
  effective_disposals: 14,
  score_involvements: 5,
  kicks: 11,
  handballs: 9,
  disposals: 20,
  marks: 5,
};

function assertLocalDatabase(): void {
  const url = process.env.DATABASE_URL ?? '';
  if (!/@(localhost|127\.0\.0\.1|\[::1\])[:/]/.test(url) || process.env.NODE_ENV === 'production') {
    throw new Error('seed-local-players only runs against a local development database');
  }
}

async function main(): Promise<void> {
  assertLocalDatabase();
  const prisma = new PrismaClient();
  const thisSeason = new Date().getFullYear();
  try {
    const players = LAST_NAMES.flatMap((last) =>
      FIRST_NAMES.map((first) => `${first} ${last}`)
    ).map((name, index) => ({
      id: `local-player-${index}`,
      name,
      club: CLUBS[index % CLUBS.length],
      position: POSITIONS[(index * 5) % POSITIONS.length],
    }));
    await prisma.player.createMany({ data: players, skipDuplicates: true });
    await prisma.playerSeasonStat.createMany({
      data: players.flatMap(({ id, club }, index) =>
        [thisSeason - 1, thisSeason].map((season) => {
          const games = 8 + ((index * 7) % 15);
          return {
            playerId: id,
            season,
            club,
            games,
            lastRound: 23,
            totalsJson: Object.fromEntries(
              Object.entries(STATS).map(([key, perGame], column) => [
                key,
                Math.round(
                  perGame * games * (0.4 + ((index * 13 + column * 31 + season) % 100) / 70)
                ),
              ])
            ),
            gamesByStatJson: Object.fromEntries(Object.keys(STATS).map((key) => [key, games])),
            source: 'local_fixture',
          };
        })
      ),
      skipDuplicates: true,
    });
    console.log(`[local-players] ${players.length} players ready.`);
  } finally {
    await prisma.$disconnect();
  }
}

void main();
