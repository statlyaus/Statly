/**
 * Reviewed canonical `Player` catalogue importer (docs/runbooks/player-identity.md).
 *
 *   --propose [--input <ndjson>] [--allow-partial-feed]
 *                               print an unreviewed proposal from Footywire club lists
 *   --manifest <file>           show what a reviewed manifest would create, update, deactivate, or block
 *   --manifest <file> --apply   apply the reviewed manifest in one serializable transaction
 *
 * Add --production to target production (requires DATABASE_URL === STATLY_PLAYER_IDENTITY_PRODUCTION_DB,
 * and STATLY_PLAYER_IDENTITY_BACKUP for --apply). Without --production, the target must be a
 * disposable statly_verify_player_* database (DATABASE_URL === STATLY_VERIFY_DB).
 */
import { spawnSync } from 'node:child_process';
import { promises as fs, readFileSync } from 'node:fs';
import path from 'node:path';

import { PrismaClient } from '@prisma/client';

import { parseFootywirePositionNdjson } from '@/server/players/footywirePositions';
import {
  applyPlayerCatalogueManifest,
  planPlayerCatalogueManifest,
  proposePlayerCatalogueManifest,
} from '@/server/players/playerCatalogueSync';
import {
  validateDisposablePlayerIdentityDatabase,
  validateProductionPlayerIdentityDatabase,
} from '@/server/players/playerIdentityConsolidationCli';

function argValue(argv: readonly string[], flag: string): string | undefined {
  const index = argv.indexOf(flag);
  if (index < 0) return undefined;
  const value = argv[index + 1];
  if (!value || value.startsWith('--')) throw new Error(`${flag} requires a value`);
  return value;
}

function fetchFootywireNdjson(): string {
  const script = path.join(process.cwd(), 'etl', 'fetch_fw_positions.R');
  const result = spawnSync('Rscript', [script], {
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  if (result.error) throw new Error(`Could not run Rscript: ${result.error.message}`);
  if (result.status !== 0) throw new Error(`fetch_fw_positions.R exited with ${result.status}`);
  return result.stdout;
}

async function main() {
  const argv = process.argv.slice(2);
  const propose = argv.includes('--propose');
  const apply = argv.includes('--apply');
  const allowPartialFeed = argv.includes('--allow-partial-feed');
  const manifestPath = argValue(argv, '--manifest');
  const inputPath = argValue(argv, '--input');

  if (propose === Boolean(manifestPath)) {
    throw new Error('Use either --propose [--input <ndjson>] or --manifest <file> [--apply]');
  }
  if (apply && !manifestPath) throw new Error('--apply needs --manifest <file>');
  if ((inputPath || allowPartialFeed) && !propose) {
    throw new Error('--input and --allow-partial-feed are only valid with --propose');
  }

  const databaseUrl = argv.includes('--production')
    ? validateProductionPlayerIdentityDatabase({
        databaseUrl: process.env.DATABASE_URL ?? '',
        expectedUrl: process.env.STATLY_PLAYER_IDENTITY_PRODUCTION_DB ?? '',
        backupPath: process.env.STATLY_PLAYER_IDENTITY_BACKUP,
        requireBackup: apply,
      })
    : validateDisposablePlayerIdentityDatabase({
        databaseUrl: process.env.DATABASE_URL ?? '',
        expectedUrl: process.env.STATLY_VERIFY_DB ?? '',
      });

  const prisma = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
  try {
    if (propose) {
      const text = inputPath
        ? readFileSync(path.resolve(inputPath), 'utf8')
        : fetchFootywireNdjson();
      const rows = parseFootywirePositionNdjson(text);
      if (rows.length === 0) throw new Error('No Footywire rows to sync.');

      const players = await prisma.player.findMany({
        select: { id: true, name: true, club: true, position: true, active: true },
      });
      const proposal = proposePlayerCatalogueManifest({
        rows,
        players,
        allowPartialFeed,
      });

      console.log(JSON.stringify(proposal, null, 2));
      console.error(
        `Proposed creates=${proposal.summary.creates}, updates=${proposal.summary.updates}, ` +
          `deactivations=${proposal.summary.deactivations}, unchanged=${proposal.summary.unchanged}, ` +
          `ambiguous=${proposal.summary.ambiguous}, withoutPosition=${proposal.summary.skippedWithoutPosition}. ` +
          'Review before applying.'
      );
      return;
    }

    const manifest = JSON.parse(await fs.readFile(path.resolve(manifestPath!), 'utf8')) as unknown;
    if (apply) {
      const result = await applyPlayerCatalogueManifest(prisma, manifest);
      console.log(JSON.stringify(result, null, 2));
      return;
    }

    const plan = await planPlayerCatalogueManifest(prisma, manifest);
    console.log(JSON.stringify(plan, null, 2));
    if (plan.blockers.length > 0) process.exitCode = 1;
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
