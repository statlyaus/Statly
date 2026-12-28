import { readFile } from 'node:fs/promises';
import { isAbsolute } from 'node:path';
import { pathToFileURL } from 'node:url';

import { z } from 'zod';

import { canonicalizeAflTradeJson } from '../src/server/aflTradeIntelligence/artifacts/contentAddress';
import {
  verifyAflTradeStoryBundle,
  type AflTradeStoryBundle,
} from '../src/server/aflTradeIntelligence/development/tradeStoryBundle';
import { updateAflTradeStoryBundlePickValues } from '../src/server/aflTradeIntelligence/development/tradeStoryBundlePickValues';
import { requireOutAbsent, writeStoredOutputFile } from './gradingArguments';

/**
 * Values the undrafted picks of an exported trade story bundle by the rules of 2026-12-28. It reads
 * two files and writes a third: no database, no grading machine. The runbook section "Updating pick
 * values in an exported bundle" says when to use it.
 *
 * Usage:
 *   npm run outcomes:grading:update-pick-values -- --in <absolute-path.json> \
 *     --slots <absolute-path.json> --out <absolute-path.json>
 */

/**
 * The order the slots were read from, its clubs' own slots round by round, and each waiting pick's slot
 * by its label in the bundle.
 */
const slot = z.number().int().min(1).max(90);
const slotsSchema = z
  .object({
    source: z.string().url(),
    orderYear: z.number().int(),
    rounds: z.array(z.array(slot).min(18)).min(1),
    slots: z.record(z.string(), slot),
  })
  .strict();

/** Each club's latest net in each trade that moved, old to new, with its pending legs. */
function movedTrades(before: AflTradeStoryBundle, after: AflTradeStoryBundle) {
  const clubs = new Map(before.content.names.clubs);
  const latest = (bundle: AflTradeStoryBundle) =>
    bundle.content.valueLines.content.trades.map((trade) => ({
      trade,
      nets: trade.clubs.map((club) => club.points.at(-1) ?? club.atTrade),
    }));
  const next = latest(after);
  return latest(before).flatMap(({ trade, nets }, at) =>
    nets.every(
      ({ net, provisional }, club) =>
        net === next[at]!.nets[club]!.net && provisional === next[at]!.nets[club]!.provisional
    )
      ? []
      : [
          {
            trade: trade.transactionId,
            year: trade.tradeYear,
            clubs: nets.map((from, club) => ({
              club: clubs.get(trade.clubs[club]!.clubId) ?? trade.clubs[club]!.clubId,
              from: from.net,
              to: next[at]!.nets[club]!.net,
              waitedOn: from.pending.length,
              waitsOn: next[at]!.nets[club]!.pending.length,
            })),
          },
        ]
  );
}

export async function runUpdatePickValuesCommand(input: {
  argv: readonly string[];
  writeOutput?: (line: string) => void;
}): Promise<AflTradeStoryBundle> {
  const [inFlag, inPath, slotsFlag, slotsPath, outFlag, outPath, ...rest] = input.argv;
  if (
    inFlag !== '--in' ||
    slotsFlag !== '--slots' ||
    outFlag !== '--out' ||
    !inPath ||
    !slotsPath ||
    !outPath ||
    rest.length > 0
  )
    throw new TypeError('Give --in <path> --slots <path> --out <path>.');
  if (![inPath, slotsPath, outPath].every((path) => isAbsolute(path)))
    throw new TypeError('--in, --slots and --out must be absolute paths.');
  await requireOutAbsent(outPath, 'trade story bundle');
  const { slots, orderYear, rounds } = slotsSchema.parse(
    JSON.parse(await readFile(slotsPath, 'utf8'))
  );
  const before = verifyAflTradeStoryBundle(JSON.parse(await readFile(inPath, 'utf8')));
  const after = updateAflTradeStoryBundlePickValues(before, new Map(Object.entries(slots)), {
    orderYear,
    rounds,
  });
  const bytes = new TextEncoder().encode(canonicalizeAflTradeJson(after));
  await writeStoredOutputFile(outPath, bytes, null, 'trade story bundle');
  const { inputs, summary } = after.content.valueLines.content;
  (input.writeOutput ?? ((line: string) => process.stdout.write(`${line}\n`)))(
    JSON.stringify({
      from: before.bundleId,
      bundleId: after.bundleId,
      pickUse: inputs.pickUse,
      futurePicks: inputs.futurePicks,
      moved: movedTrades(before, after),
      summary,
      out: outPath,
    })
  );
  return after;
}

const invokedPath = process.argv[1];
if (invokedPath !== undefined && import.meta.url === pathToFileURL(invokedPath).href) {
  runUpdatePickValuesCommand({ argv: process.argv.slice(2) }).catch((error: unknown) => {
    const message = error instanceof Error ? `${error.name}: ${error.message}` : 'Unknown error';
    process.stderr.write(`Updating pick values stopped. ${message}\n`);
    process.exitCode = 1;
  });
}
