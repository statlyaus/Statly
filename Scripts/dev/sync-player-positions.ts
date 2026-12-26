#!/usr/bin/env tsx
/**
 * Sync `Player.position` from Footywire club lists (fitzRoy).
 *
 *   npm run players:sync-positions                 # dry run: fetch and report
 *   npm run players:sync-positions -- --apply      # write the changes
 *   npm run players:sync-positions -- --input fw.ndjson [--apply]
 *   npm run players:sync-positions -- --baseline fw-prior-season.ndjson [--apply]
 *
 * Positions are stored as DEF, MID, RUC, FWD, or a dual value such as DEF/MID. Passing
 * --baseline backfills `Player.previousPosition` from a prior-season Footywire NDJSON snapshot
 * without changing `Player.position`. Writes are refused against a non-local database unless
 * --allow-remote is passed.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { PrismaClient } from '@prisma/client';
import { describePositionChange } from '../../src/lib/players/positionChange';
import {
  parseFootywirePositionNdjson,
  planPositionSync,
  planPreviousPositionBackfill,
} from '../../src/server/players/footywirePositions';

interface Options {
  apply: boolean;
  allowRemote: boolean;
  input?: string;
  baseline?: string;
}

function requirePathValue(flag: string, value: string | undefined): string {
  if (!value || value.startsWith('--')) {
    throw new Error(`${flag} requires a file path.`);
  }
  return value;
}

export function parseArgs(argv: string[]): Options {
  const options: Options = { apply: false, allowRemote: false };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--apply') options.apply = true;
    else if (arg === '--allow-remote') options.allowRemote = true;
    else if (arg === '--input') options.input = requirePathValue(arg, argv[++index]);
    else if (arg === '--baseline') options.baseline = requirePathValue(arg, argv[++index]);
    else throw new Error(`Unknown argument: ${arg}`);
  }
  if (options.input && options.baseline) {
    throw new Error(
      'Pass either --input (current positions) or --baseline (prior-season backfill), not both.'
    );
  }
  return options;
}

function isLocalDatabase(): boolean {
  const url = process.env.DATABASE_URL ?? '';
  return url.startsWith('file:') || /@(localhost|127\.0\.0\.1|\[::1\])[:/]/.test(url);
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
  const options = parseArgs(process.argv.slice(2));
  if (options.apply && !options.allowRemote && !isLocalDatabase()) {
    throw new Error('Refusing to write to a non-local database without --allow-remote.');
  }

  const sourceFile = options.baseline ?? options.input;
  const text = sourceFile ? readFileSync(sourceFile, 'utf8') : fetchFootywireNdjson();
  const rows = parseFootywirePositionNdjson(text);
  if (rows.length === 0) throw new Error('No Footywire rows to sync.');

  const prisma = new PrismaClient();
  try {
    const players = await prisma.player.findMany({
      where: { active: true },
      select: { id: true, name: true, club: true, position: true, previousPosition: true },
    });

    if (options.baseline) {
      const backfill = planPreviousPositionBackfill(rows, players);
      console.log(`Baseline rows: ${rows.length}. Statly players: ${players.length}.`);
      console.log(
        `Backfill updates: ${backfill.updates.length}. Unchanged: ${backfill.unchanged}. Unmatched: ${backfill.unmatched.length}. Ambiguous: ${backfill.ambiguous.length}. No position: ${backfill.withoutPosition.length}.`
      );
      for (const update of backfill.updates.slice(0, 25)) {
        console.log(
          `  ${update.name} (${update.club}): previousPosition=${update.previousPosition ?? 'null'} → current ${update.currentPosition}`
        );
      }
      if (backfill.updates.length > 25) {
        console.log(`  … and ${backfill.updates.length - 25} more`);
      }
      for (const row of backfill.ambiguous) {
        console.log(`  Ambiguous: ${row.name} (${row.team}) → ${row.playerIds.join(', ')}`);
      }
      if (!options.apply) {
        console.log('Dry run. Pass --apply to write these previousPosition backfills.');
        return;
      }
      const chunkSize = 50;
      for (let index = 0; index < backfill.updates.length; index += chunkSize) {
        const chunk = backfill.updates.slice(index, index + chunkSize);
        await prisma.$transaction(
          chunk.map((update) =>
            prisma.player.update({
              where: { id: update.playerId },
              data: { previousPosition: update.previousPosition },
            })
          )
        );
      }
      console.log(`Wrote ${backfill.updates.length} previousPosition backfills.`);
      return;
    }

    const plan = planPositionSync(rows, players);

    console.log(`Footywire rows: ${rows.length}. Statly players: ${players.length}.`);
    console.log(
      `Updates: ${plan.updates.length}. Unchanged: ${plan.unchanged}. Unmatched: ${plan.unmatched.length}. Ambiguous: ${plan.ambiguous.length}. No position: ${plan.withoutPosition.length}.`
    );
    for (const update of plan.updates.slice(0, 25)) {
      console.log(`  ${update.name} (${update.club}): ${update.from} → ${update.to}`);
    }
    if (plan.updates.length > 25) console.log(`  … and ${plan.updates.length - 25} more`);
    for (const row of plan.ambiguous) {
      console.log(`  Ambiguous: ${row.name} (${row.team}) → ${row.playerIds.join(', ')}`);
    }

    if (!options.apply) {
      console.log('Dry run. Pass --apply to write these changes.');
      return;
    }
    const chunkSize = 50;
    for (let index = 0; index < plan.updates.length; index += chunkSize) {
      const chunk = plan.updates.slice(index, index + chunkSize);
      await prisma.$transaction(
        chunk.map((update) => {
          const eligibilityChanged = describePositionChange(update.to, update.from).hasChanged;
          return prisma.player.update({
            where: { id: update.playerId },
            data: {
              position: update.to,
              ...(eligibilityChanged ? { previousPosition: update.from } : {}),
            },
          });
        })
      );
    }
    console.log(`Wrote ${plan.updates.length} positions.`);
  } finally {
    await prisma.$disconnect();
  }
}

const isDirectCliExecution =
  typeof process.argv[1] === 'string' &&
  path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname);

if (isDirectCliExecution) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
