import { pathToFileURL } from 'node:url';

import { connectAflOutcomesRepository, requireAflOutcomesDatabaseUrl } from './lib/postgresCli';
import { z } from 'zod';

import {
  PostgresAflTradeExternalCanonicalPromotionRepository,
  type PromoteAflTradeExternalCandidateInput,
  type PromotedAflTradeExternalCandidate,
} from '../src/server/aflTradeIntelligence/source/postgresExternalCanonicalPromotionRepository';

interface PromotionRepository {
  promote(input: PromoteAflTradeExternalCandidateInput): Promise<PromotedAflTradeExternalCandidate>;
}

interface PromotionCommandConnection {
  repository: PromotionRepository;
  close(): Promise<void>;
}

interface PromotionCommandDependencies {
  connect(databaseUrl: string): Promise<PromotionCommandConnection>;
  writeOutput(line: string): void;
}

const commandSchema = z
  .tuple([
    z.literal('--candidate'),
    z.string().regex(/^external-reconciliation:[a-f0-9]{64}$/),
    z.literal('--approval-decision'),
    z.string().regex(/^review-decision:[a-f0-9]{64}$/),
  ])
  .transform(([, candidateId, , approvalDecisionId]) => ({
    candidateId,
    approvalDecisionId,
  }));

function parseCommand(argv: readonly string[]): PromoteAflTradeExternalCandidateInput {
  const parsed = commandSchema.safeParse(argv);
  if (!parsed.success) {
    throw new TypeError(
      'The command requires --candidate <external-reconciliation ID> --approval-decision <review-decision ID>.'
    );
  }
  return parsed.data;
}

const defaultDependencies: PromotionCommandDependencies = {
  connect: (url) =>
    connectAflOutcomesRepository(
      url,
      (client) => new PostgresAflTradeExternalCanonicalPromotionRepository(client)
    ),
  writeOutput: (line) => process.stdout.write(`${line}\n`),
};

export async function runAflTradeExternalCandidatePromotionCommand(
  input: {
    argv: readonly string[];
    env: Readonly<Record<string, string | undefined>>;
  },
  dependencies: PromotionCommandDependencies = defaultDependencies
): Promise<PromotedAflTradeExternalCandidate> {
  const command = parseCommand(input.argv);
  const connection = await dependencies.connect(requireAflOutcomesDatabaseUrl(input.env));
  try {
    const result = await connection.repository.promote(command);
    dependencies.writeOutput(JSON.stringify(result));
    return result;
  } finally {
    await connection.close();
  }
}

const invokedPath = process.argv[1];
if (invokedPath !== undefined && import.meta.url === pathToFileURL(invokedPath).href) {
  runAflTradeExternalCandidatePromotionCommand({
    argv: process.argv.slice(2),
    env: process.env,
  }).catch(() => {
    process.stderr.write(
      'External AFL draft/trade candidate promotion failed; no factual release or publication was assumed.\n'
    );
    process.exitCode = 1;
  });
}
