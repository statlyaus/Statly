/**
 * Prisma filter for the `AflMatch` rows the AFL still lists. When a match moves to another round, or
 * its clubs swap home and away, the fixture ETL marks the row it leaves behind (`leftoverMatches` in
 * etl/fixtureIngest.ts, which owns the value) and keeps it, because tips and Gauntlet picks point at
 * it. Every reader of a season's or a round's fixture uses this filter.
 */
export const LISTED_AFL_MATCHES = { dataSource: { not: 'footywire_fitzroy_unlisted' } };
