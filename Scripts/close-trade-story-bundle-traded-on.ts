import { readFile } from 'node:fs/promises';
import { isAbsolute } from 'node:path';
import { pathToFileURL } from 'node:url';

import { canonicalizeAflTradeJson } from '../src/server/aflTradeIntelligence/artifacts/contentAddress';
import { closeAflTradeStoryBundleTradedOnStints } from '../src/server/aflTradeIntelligence/development/tradeStoryBundleTradedOn';
import {
  verifyAflTradeStoryBundle,
  type AflTradeStoryBundle,
} from '../src/server/aflTradeIntelligence/development/tradeStoryBundle';
import { requireOutAbsent, writeStoredOutputFile } from './gradingArguments';

/**
 * Closes the stints of players traded on in an exported trade story bundle that was computed before
 * the traded-on rule. It reads one file and writes another: no database, no grading machine. The
 * runbook section "Closing traded-on stints in an exported bundle" says when to use it.
 *
 * Usage:
 *   npm run outcomes:grading:close-traded-on -- --in <absolute-path.json> --out <absolute-path.json>
 */

/** Each line whose latest value moved, by name, old value to new. */
function movedLines(before: AflTradeStoryBundle, after: AflTradeStoryBundle) {
  const names = new Map(before.content.names.players);
  const latest = new Map(
    before.content.valueLines.content.assets.map((asset) => [asset.assetKey, asset.points.at(-1)])
  );
  return after.content.valueLines.content.assets.flatMap((asset) => {
    const from = latest.get(asset.assetKey);
    const to = asset.points.at(-1);
    return from === undefined || to === undefined || from.state === to.state
      ? []
      : [
          {
            player: names.get(asset.playerId ?? '') ?? asset.assetKey,
            basis: asset.basis,
            from: from.value,
            to: to.value,
          },
        ];
  });
}

export async function runCloseTradedOnCommand(input: {
  argv: readonly string[];
  writeOutput?: (line: string) => void;
}): Promise<AflTradeStoryBundle> {
  const [inFlag, inPath, outFlag, outPath, ...rest] = input.argv;
  if (inFlag !== '--in' || outFlag !== '--out' || !inPath || !outPath || rest.length > 0)
    throw new TypeError('Give --in <path> --out <path>.');
  if (!isAbsolute(inPath) || !isAbsolute(outPath))
    throw new TypeError('--in and --out must be absolute paths.');
  await requireOutAbsent(outPath, 'trade story bundle');
  const before = verifyAflTradeStoryBundle(JSON.parse(await readFile(inPath, 'utf8')));
  const after = closeAflTradeStoryBundleTradedOnStints(before);
  if (after.bundleId === before.bundleId)
    throw new Error('The bundle already closes every traded-on stint.');
  const bytes = new TextEncoder().encode(canonicalizeAflTradeJson(after));
  await writeStoredOutputFile(outPath, bytes, null, 'trade story bundle');
  (input.writeOutput ?? ((line: string) => process.stdout.write(`${line}\n`)))(
    JSON.stringify({
      from: before.bundleId,
      bundleId: after.bundleId,
      valueLinesId: after.content.valueLines.valueLinesId,
      moved: movedLines(before, after),
      summary: after.content.valueLines.content.summary,
      out: outPath,
    })
  );
  return after;
}

const invokedPath = process.argv[1];
if (invokedPath !== undefined && import.meta.url === pathToFileURL(invokedPath).href) {
  runCloseTradedOnCommand({ argv: process.argv.slice(2) }).catch((error: unknown) => {
    const message = error instanceof Error ? `${error.name}: ${error.message}` : 'Unknown error';
    process.stderr.write(`Closing traded-on stints stopped. ${message}\n`);
    process.exitCode = 1;
  });
}
