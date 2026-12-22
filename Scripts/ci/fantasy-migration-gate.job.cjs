// Runs inside the Cloud Run job that Scripts/ci/fantasy-migration-gate.mjs starts, in the live draft
// worker image and with its statly_app login. It only reads `_prisma_migrations`.
//
// The deployer cannot read this job's log, so the exit code carries the answer:
//   0        the database has every migration in RELEASE_MIGRATIONS
//   20 + n   the oldest missing migration is the nth newest in the release (n stops at 100)
//   10       the login may not read `_prisma_migrations`
//   other    the check itself failed (Node uses 1 to 13 for its own errors)
//
// Log error codes only: Prisma's messages can hold the host, the user or part of the connection string.
const { PrismaClient } = require('@prisma/client');

async function main() {
  const release = (process.env.RELEASE_MIGRATIONS || '').split(' ').filter(Boolean);
  if (release.length === 0) {
    console.error('RELEASE_MIGRATIONS is empty.');
    return 1;
  }

  const prisma = new PrismaClient();
  await prisma.$connect(); // A failure here carries Prisma's error code; the first query's does not.
  // A failed migration has no finished_at, and one marked rolled back has a rolled_back_at.
  const rows = await prisma.$queryRaw`
    SELECT migration_name FROM _prisma_migrations
    WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL`;
  const applied = new Set(rows.map((row) => row.migration_name));
  const missing = release.filter((name) => !applied.has(name));
  if (missing.length === 0) {
    console.log(`All ${release.length} migrations are applied.`);
    return 0;
  }
  console.error(`Missing migrations: ${missing.join(' ')}`);
  return 20 + Math.min(release.length - release.indexOf(missing[0]), 100);
}

main().then(
  (code) => process.exit(code),
  (error) => {
    const code = (error.meta && error.meta.code) || error.errorCode || error.code || error.name;
    console.error(`Could not read the applied migrations: ${code}`);
    process.exit(code === '42501' ? 10 : 1);
  }
);
