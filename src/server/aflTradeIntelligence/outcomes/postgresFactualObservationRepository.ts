import {
  canonicalizeAflTradeJson,
  canonicalizeAndSha256AflTradeJson,
  createAflTradeContentAddress,
  sha256AflTradeCanonicalJson,
} from '../artifacts/contentAddress';
import type {
  AflOutcomeSqlClient,
  AflOutcomeSqlTransaction,
} from './postgresOutcomeReleaseRepository';
import {
  aflTradeSourceFactBatchSchema,
  type AflTradeSourceFact,
  type AflTradeSourceFactBatch,
} from './factualObservationContracts';

export const AFL_TRADE_FACT_EXTRACTOR_VERSION =
  'afl-trade-factual-observation-extractor/v1' as const;

export interface AflTradeFactualObservationExecutionContext {
  environment: 'test_fixture' | 'non_production' | 'production';
}

export interface PersistedAflTradeSourceFactBatch {
  batchId: string;
  factCount: number;
  sourceRowCount: number;
  idempotentReplay: boolean;
  publicationEligible: false;
}

export class AflTradeFactualObservationPersistenceError extends Error {
  constructor(
    readonly code:
      | 'INVALID_BATCH'
      | 'ENVIRONMENT_MISMATCH'
      | 'STAGING_MISMATCH'
      | 'CANDIDATE_MISMATCH'
      | 'REPLAY_CONFLICT'
      | 'UNSUPPORTED_SCOPE'
      | 'PERSISTENCE_REJECTED',
    message: string
  ) {
    super(message);
    this.name = 'AflTradeFactualObservationPersistenceError';
  }
}

interface RunContextRow {
  normalization_run_id: string;
  capture_id: string;
  staging_sha256: string;
  source_row_count: number;
  issue_count: number;
  finalized_at: string | Date | null;
  field_map_sha256: string;
  environment: string;
  provider: string;
  capability_id: string | null;
  competition: string;
}

interface DecodedRowContext {
  provider_decoded_row_id: string;
  source_row_number: number;
  source_row_sha256: string;
  row_status: string;
  identity_candidate_sha256: string | null;
  match_candidate_sha256: string | null;
}

interface IssueContext {
  provider_decoded_row_id: string;
  issue_id: string;
  issue_code: string;
  source_field: string | null;
  details_json: unknown;
}

interface MetricCandidateContext {
  provider_decoded_row_id: string;
  metric_code: string;
  candidate_json: unknown;
}

interface AchievementCandidateContext {
  provider_decoded_row_id: string;
  achievement_candidate_id: string;
  candidate_json: unknown;
}

export class PostgresAflTradeFactualObservationRepository {
  constructor(private readonly client: AflOutcomeSqlClient) {}

  async persistBatch(
    input: unknown,
    execution: AflTradeFactualObservationExecutionContext
  ): Promise<PersistedAflTradeSourceFactBatch> {
    let batch: AflTradeSourceFactBatch;
    try {
      batch = aflTradeSourceFactBatchSchema.parse(input);
    } catch (error) {
      throw new AflTradeFactualObservationPersistenceError(
        'INVALID_BATCH',
        error instanceof Error ? error.message : 'The factual source batch is invalid.'
      );
    }
    if (!execution || execution.environment !== batch.content.environment) {
      throw new AflTradeFactualObservationPersistenceError(
        'ENVIRONMENT_MISMATCH',
        'The execution environment must equal the immutable factual batch environment.'
      );
    }

    const { canonicalJson: receiptCanonicalJson, sha256: receiptCanonicalSha256 } =
      canonicalizeAndSha256AflTradeJson(batch);
    try {
      return await this.client.transaction(async (transaction) => {
        await transaction.query(`SELECT pg_advisory_xact_lock(hashtextextended($1, 0))`, [
          `provider-fact-batch:${batch.batchId}`,
        ]);
        const replay = await transaction.query<{
          receipt_json: unknown;
          receipt_is_text: boolean;
          receipt_representation_valid: boolean;
          receipt_text_matches: boolean | null;
          status: string;
          finalized_at: string | Date | null;
        }>(
          `SELECT CASE WHEN receipt_canonical_json IS NULL THEN receipt_json ELSE NULL END AS receipt_json,
                  receipt_canonical_json IS NOT NULL AS receipt_is_text,
                  ((receipt_json IS NOT NULL AND receipt_canonical_json IS NULL AND receipt_canonical_sha256 IS NULL)
                   OR (receipt_json IS NULL AND receipt_canonical_json IS NOT NULL AND receipt_canonical_sha256 IS NOT NULL))
                    AS receipt_representation_valid,
                  (receipt_canonical_json = $2::text AND receipt_canonical_sha256 = $3) AS receipt_text_matches,
                  status, finalized_at
             FROM outcome_provider_fact_batch WHERE fact_batch_id = $1`,
          [batch.batchId, receiptCanonicalJson, receiptCanonicalSha256]
        );
        if (replay.rows[0]) {
          const receipt = replay.rows[0];
          if (
            receipt.status !== 'approved' ||
            receipt.finalized_at === null ||
            receipt.finalized_at === undefined ||
            receipt.receipt_representation_valid !== true ||
            (receipt.receipt_is_text
              ? receipt.receipt_text_matches !== true
              : canonicalizeAflTradeJson(receipt.receipt_json) !== receiptCanonicalJson)
          ) {
            throw new AflTradeFactualObservationPersistenceError(
              'REPLAY_CONFLICT',
              'The fact-batch ID already exists with different immutable content.'
            );
          }
          return persistedResult(batch, true);
        }

        const context = await requireExactFinalizedStaging(transaction, batch);
        await insertOpenBatch(transaction, batch, receiptCanonicalJson, receiptCanonicalSha256);
        await insertRowAccounting(transaction, batch);
        await insertAppearanceCandidates(transaction, batch);
        await insertFacts(transaction, batch);
        await insertIssueClosures(transaction, batch);
        await transaction.query(
          `UPDATE outcome_provider_fact_batch
              SET status = 'approved', completed_at = $2, finalized_at = $2
            WHERE fact_batch_id = $1 AND finalized_at IS NULL`,
          [batch.batchId, batch.content.createdAt]
        );
        const finalized = await transaction.query<{ finalized_at: string | Date | null }>(
          `SELECT finalized_at FROM outcome_provider_fact_batch WHERE fact_batch_id = $1`,
          [batch.batchId]
        );
        if (!finalized.rows[0]?.finalized_at || context.finalized_at === null) {
          throw new AflTradeFactualObservationPersistenceError(
            'PERSISTENCE_REJECTED',
            'The factual source batch did not finalize atomically.'
          );
        }
        return persistedResult(batch, false);
      });
    } catch (error) {
      if (error instanceof AflTradeFactualObservationPersistenceError) throw error;
      throw new AflTradeFactualObservationPersistenceError(
        'PERSISTENCE_REJECTED',
        error instanceof Error ? error.message : 'PostgreSQL rejected the factual source batch.'
      );
    }
  }
}

function persistedResult(
  batch: AflTradeSourceFactBatch,
  idempotentReplay: boolean
): PersistedAflTradeSourceFactBatch {
  return {
    batchId: batch.batchId,
    factCount: batch.content.facts.length,
    sourceRowCount: batch.content.sourceRowCount,
    idempotentReplay,
    publicationEligible: false,
  };
}

async function requireExactFinalizedStaging(
  transaction: AflOutcomeSqlTransaction,
  batch: AflTradeSourceFactBatch
): Promise<RunContextRow> {
  const run = await transaction.query<RunContextRow>(
    `SELECT r.normalization_run_id, r.capture_id, r.staging_sha256, r.source_row_count,
            r.issue_count, r.finalized_at, fm.field_map_sha256, c.environment, c.provider,
            c.capability_id, c.competition
       FROM outcome_provider_normalization_run r
       JOIN outcome_provider_field_map fm ON fm.field_map_id = r.field_map_id
       JOIN outcome_source_capture c ON c.capture_id = r.capture_id
      WHERE r.normalization_run_id = $1 AND r.capture_id = $2`,
    [batch.content.normalizationRunId, batch.content.captureId]
  );
  const context = run.rows[0];
  const finalizedAt = context?.finalized_at ? new Date(context.finalized_at).toISOString() : null;
  const expectedFinalization = createAflTradeContentAddress('provider-normalization-finalization', {
    normalizationRunId: batch.content.normalizationRunId,
    stagingSha256: context?.staging_sha256,
    finalizedAt,
  });
  if (
    !context ||
    finalizedAt === null ||
    finalizedAt !== batch.content.normalizationFinalizedAt ||
    context.staging_sha256 !== batch.content.stagingSha256 ||
    context.source_row_count !== batch.content.sourceRowCount ||
    context.issue_count !== batch.content.sourceIssueCount ||
    context.field_map_sha256 !== batch.content.fieldMapSha256 ||
    context.environment !== batch.content.environment ||
    context.provider !== batch.content.provider ||
    context.capability_id !== batch.content.capabilityId ||
    context.competition !== batch.content.competition ||
    batch.content.normalizationFinalization.id !== expectedFinalization
  ) {
    throw new AflTradeFactualObservationPersistenceError(
      'STAGING_MISMATCH',
      'The batch does not match one exact finalized normalization run.'
    );
  }

  const rows = await transaction.query<DecodedRowContext>(
    `SELECT r.provider_decoded_row_id, r.source_row_number, r.source_row_sha256, r.row_status,
            ic.candidate_sha256 AS identity_candidate_sha256,
            mc.candidate_sha256 AS match_candidate_sha256
       FROM outcome_provider_decoded_row r
       LEFT JOIN outcome_provider_identity_candidate ic ON ic.provider_decoded_row_id = r.provider_decoded_row_id
       LEFT JOIN outcome_provider_match_candidate mc ON mc.provider_decoded_row_id = r.provider_decoded_row_id
      WHERE r.normalization_run_id = $1
      ORDER BY r.provider_decoded_row_id`,
    [batch.content.normalizationRunId]
  );
  const ledger = batch.content.rowAccounting;
  if (
    rows.rows.length !== ledger.length ||
    rows.rows.some(
      (row, index) =>
        row.provider_decoded_row_id !== ledger[index]?.providerDecodedRowId ||
        row.source_row_sha256 !== ledger[index]?.sourceRowSha256
    ) ||
    sha256AflTradeCanonicalJson(
      rows.rows.map(({ provider_decoded_row_id, source_row_sha256 }) => ({
        providerDecodedRowId: provider_decoded_row_id,
        sourceRowSha256: source_row_sha256,
      }))
    ) !== batch.content.sourceRowSetSha256
  ) {
    throw new AflTradeFactualObservationPersistenceError(
      'STAGING_MISMATCH',
      'The batch row ledger is not the complete finalized normalization row set.'
    );
  }

  const issues = await transaction.query<IssueContext>(
    `SELECT r.provider_decoded_row_id, i.issue_id, i.issue_code, i.source_field, i.details_json
       FROM outcome_provider_normalization_issue i
       JOIN outcome_provider_decoded_row r
         ON r.normalization_run_id = i.normalization_run_id
        AND r.source_row_number = i.source_row_number
      WHERE i.normalization_run_id = $1
      ORDER BY r.provider_decoded_row_id, i.issue_id`,
    [batch.content.normalizationRunId]
  );
  const issuesByRow = new Map<string, IssueContext[]>();
  for (const issue of issues.rows) {
    const current = issuesByRow.get(issue.provider_decoded_row_id) ?? [];
    current.push(issue);
    issuesByRow.set(issue.provider_decoded_row_id, current);
  }
  for (const row of ledger) {
    const actual = issuesByRow.get(row.providerDecodedRowId) ?? [];
    const expectedIssueSet = createAflTradeContentAddress('provider-resolution-issue-set', {
      normalizationRunId: batch.content.normalizationRunId,
      providerDecodedRowId: row.providerDecodedRowId,
      issues: actual.map(({ issue_id, issue_code, source_field, details_json }) => ({
        issue_id,
        issue_code,
        source_field,
        details_json,
      })),
    });
    if (
      row.issueSet.id !== expectedIssueSet ||
      actual.length !== row.issueIds.length ||
      actual.some(({ issue_id }, index) => row.issueIds[index] !== issue_id) ||
      actual.some(({ issue_id }, index) => row.blockingIssueIds[index] !== issue_id)
    ) {
      throw new AflTradeFactualObservationPersistenceError(
        'STAGING_MISMATCH',
        'A row issue ledger does not match its exact immutable normalization issues.'
      );
    }
  }

  const metricCandidates = await transaction.query<MetricCandidateContext>(
    `SELECT m.provider_decoded_row_id, m.metric_code, m.candidate_json
       FROM outcome_provider_metric_candidate m
       JOIN outcome_provider_decoded_row r ON r.provider_decoded_row_id = m.provider_decoded_row_id
      WHERE r.normalization_run_id = $1`,
    [batch.content.normalizationRunId]
  );
  const achievements = await transaction.query<AchievementCandidateContext>(
    `SELECT a.provider_decoded_row_id, a.achievement_candidate_id, a.candidate_json
       FROM outcome_provider_achievement_candidate a
       JOIN outcome_provider_decoded_row r ON r.provider_decoded_row_id = a.provider_decoded_row_id
      WHERE r.normalization_run_id = $1`,
    [batch.content.normalizationRunId]
  );
  requireCandidateDigests(batch, rows.rows, metricCandidates.rows, achievements.rows);
  return context;
}

function requireCandidateDigests(
  batch: AflTradeSourceFactBatch,
  rows: readonly DecodedRowContext[],
  metrics: readonly MetricCandidateContext[],
  achievements: readonly AchievementCandidateContext[]
) {
  const rowsById = new Map(rows.map((row) => [row.provider_decoded_row_id, row]));
  const metricByKey = new Map(
    metrics.map((metric) => [
      `${metric.provider_decoded_row_id}:${metric.metric_code}`,
      sha256AflTradeCanonicalJson(metric.candidate_json),
    ])
  );
  const achievementById = new Map(
    achievements.map((achievement) => [
      achievement.achievement_candidate_id,
      sha256AflTradeCanonicalJson(achievement.candidate_json),
    ])
  );
  for (const fact of batch.content.facts) {
    const row = rowsById.get(fact.content.source.providerDecodedRowId);
    const digests = fact.content.source.candidateDigests;
    if (
      !row ||
      (digests.identity !== null && digests.identity !== row.identity_candidate_sha256) ||
      (digests.match !== null && digests.match !== row.match_candidate_sha256)
    ) {
      throw new AflTradeFactualObservationPersistenceError(
        'CANDIDATE_MISMATCH',
        'A source fact does not bind the exact staged identity and match candidates.'
      );
    }
    if (
      (fact.content.factKind === 'player_match_metric' ||
        fact.content.factKind === 'player_season_metric') &&
      digests.metric !==
        metricByKey.get(`${fact.content.source.providerDecodedRowId}:${fact.content.metricCode}`)
    ) {
      throw new AflTradeFactualObservationPersistenceError(
        'CANDIDATE_MISMATCH',
        'A metric fact does not bind the exact staged metric candidate.'
      );
    }
    if (
      fact.content.factKind === 'player_achievement' &&
      digests.achievement !== achievementById.get(fact.content.achievementCandidateId)
    ) {
      throw new AflTradeFactualObservationPersistenceError(
        'CANDIDATE_MISMATCH',
        'An achievement fact does not bind the exact staged achievement candidate.'
      );
    }
  }
}

async function insertOpenBatch(
  transaction: AflOutcomeSqlTransaction,
  batch: AflTradeSourceFactBatch,
  receiptCanonicalJson: string,
  receiptCanonicalSha256: string
) {
  const content = batch.content;
  await transaction.query(
    `INSERT INTO outcome_provider_fact_batch
      (fact_batch_id, normalization_run_id, capture_id, environment, provider, capability_id,
       competition, season_year, extractor_version, normalization_finalization_id,
       normalization_finalization_sha256, normalization_finalized_at, source_staging_sha256,
       source_row_set_sha256, source_issue_set_sha256, fact_batch_sha256, status,
       source_row_count, match_fact_count, appearance_fact_count, metric_fact_count,
       achievement_fact_count, issue_count, normalized_row_count, non_normalized_row_count,
       started_at, completed_at, finalized_at, receipt_json,
       receipt_canonical_json, receipt_canonical_sha256)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,'staged',
             $17,$18,$19,$20,$21,$22,$23,$24,$25,NULL,NULL,NULL,$26::text,$27)`,
    [
      batch.batchId,
      content.normalizationRunId,
      content.captureId,
      content.environment,
      content.provider,
      content.capabilityId,
      content.competition,
      content.seasonYear,
      AFL_TRADE_FACT_EXTRACTOR_VERSION,
      content.normalizationFinalization.id,
      content.normalizationFinalization.sha256,
      content.normalizationFinalizedAt,
      content.stagingSha256,
      content.sourceRowSetSha256,
      content.sourceIssueSetSha256,
      batch.batchSha256,
      content.sourceRowCount,
      content.counts.matchUniverse,
      content.counts.playerAppearances,
      content.counts.playerMatchMetrics + content.counts.playerSeasonMetrics,
      content.counts.playerAchievements,
      content.sourceIssueCount,
      content.counts.normalizedRows,
      content.counts.nonNormalizedRows,
      content.createdAt,
      receiptCanonicalJson,
      receiptCanonicalSha256,
    ]
  );
}

async function insertRowAccounting(
  transaction: AflOutcomeSqlTransaction,
  batch: AflTradeSourceFactBatch
) {
  if (batch.content.rowAccounting.length === 0) return;
  const rows = batch.content.rowAccounting.map((row) => {
    const { canonicalJson, sha256 } = canonicalizeAndSha256AflTradeJson(row);
    return {
      fact_batch_id: batch.batchId,
      provider_decoded_row_id: row.providerDecodedRowId,
      source_row_sha256: row.sourceRowSha256,
      disposition: row.disposition,
      fact_count: row.factIds.length,
      issue_count: row.issueIds.length,
      blocking_issue_count: row.blockingIssueIds.length,
      issue_set_id: row.issueSet.id,
      issue_set_sha256: row.issueSet.sha256,
      reason_code: row.reasonCode,
      accounting_sha256: sha256,
      accounting_json: canonicalJson,
    };
  });
  await transaction.query(
    `INSERT INTO outcome_provider_fact_row_accounting
      (fact_batch_id, provider_decoded_row_id, source_row_sha256, disposition, fact_count,
       issue_count, blocking_issue_count, issue_set_id, issue_set_sha256, reason_code,
       accounting_sha256, accounting_json)
     SELECT r.fact_batch_id, r.provider_decoded_row_id, r.source_row_sha256, r.disposition,
            r.fact_count, r.issue_count, r.blocking_issue_count, r.issue_set_id,
            r.issue_set_sha256, r.reason_code, r.accounting_sha256, r.accounting_json::jsonb
       FROM jsonb_to_recordset($1::jsonb) AS r(
         fact_batch_id text,
         provider_decoded_row_id text,
         source_row_sha256 text,
         disposition text,
         fact_count integer,
         issue_count integer,
         blocking_issue_count integer,
         issue_set_id text,
         issue_set_sha256 text,
         reason_code text,
         accounting_sha256 text,
         accounting_json text
       )`,
    [JSON.stringify(rows)]
  );
}

async function insertAppearanceCandidates(
  transaction: AflOutcomeSqlTransaction,
  batch: AflTradeSourceFactBatch
) {
  const candidates = new Map<
    string,
    Extract<AflTradeSourceFact['content'], { factKind: 'player_appearance' }>['appearanceCandidate']
  >();
  for (const fact of batch.content.facts) {
    if (fact.content.factKind === 'player_appearance') {
      candidates.set(
        fact.content.appearanceCandidate.candidateId,
        fact.content.appearanceCandidate
      );
    }
  }
  if (candidates.size === 0) return;
  const rows = [...candidates.values()].map((candidate) => ({
    appearance_candidate_id: candidate.candidateId,
    provider_decoded_row_id: candidate.content.providerDecodedRowId,
    candidate_sha256: candidate.candidateSha256,
    candidate_digests_json: canonicalizeAflTradeJson({
      identity: candidate.content.identityCandidateSha256,
      match: candidate.content.matchCandidateSha256,
    }),
    candidate_json: canonicalizeAflTradeJson(candidate.content),
  }));
  await transaction.query(
    `INSERT INTO outcome_provider_appearance_candidate
      (appearance_candidate_id, provider_decoded_row_id, observed, candidate_sha256,
       candidate_digests_json, candidate_json)
     SELECT r.appearance_candidate_id, r.provider_decoded_row_id, TRUE, r.candidate_sha256,
            r.candidate_digests_json::jsonb, r.candidate_json::jsonb
       FROM jsonb_to_recordset($1::jsonb) AS r(
         appearance_candidate_id text,
         provider_decoded_row_id text,
         candidate_sha256 text,
         candidate_digests_json text,
         candidate_json text
       )
     ON CONFLICT (appearance_candidate_id) DO NOTHING`,
    [JSON.stringify(rows)]
  );
}

async function insertFacts(transaction: AflOutcomeSqlTransaction, batch: AflTradeSourceFactBatch) {
  const appearanceRows: Record<string, unknown>[] = [];
  const matchRows: Record<string, unknown>[] = [];
  const metricRows: Record<string, unknown>[] = [];
  const achievementRows: Record<string, unknown>[] = [];

  for (const fact of batch.content.facts) {
    switch (fact.content.factKind) {
      case 'player_appearance':
        appearanceRows.push(buildAppearanceFactRow(batch, fact, fact.content));
        break;
      case 'match_universe':
        matchRows.push(buildMatchFactRow(batch, fact, fact.content));
        break;
      case 'player_match_metric':
      case 'player_season_metric':
        metricRows.push(buildMetricFactRow(batch, fact, fact.content));
        break;
      case 'player_achievement':
        achievementRows.push(buildAchievementFactRow(batch, fact, fact.content));
        break;
    }
  }

  // Canonical content-address order is not dependency order. Match metrics require
  // their appearance rows to exist, without changing the immutable batch or receipt.
  if (appearanceRows.length > 0) {
    await transaction.query(
      `INSERT INTO outcome_provider_player_appearance_fact
        (appearance_fact_id,fact_batch_id,normalization_run_id,provider_decoded_row_id,
         appearance_candidate_id,identity_candidate_id,match_candidate_id,
         player_resolution_decision_id,player_assignment_decision_id,match_resolution_decision_id,
         match_assignment_decision_id,represented_club_resolution_decision_id,
         represented_club_assignment_decision_id,player_identity_id,match_identity_id,
         represented_club_identity_id,player_id,match_id,represented_club_id,competition,season_year,
         availability,appeared,reason_code,effective_at,recorded_at,candidate_sha256,
         candidate_digests_json,fact_sha256,fact_json)
       SELECT r.appearance_fact_id, r.fact_batch_id, r.normalization_run_id,
              r.provider_decoded_row_id, r.appearance_candidate_id, r.identity_candidate_id,
              r.match_candidate_id, r.player_resolution_decision_id,
              r.player_assignment_decision_id, r.match_resolution_decision_id,
              r.match_assignment_decision_id, r.represented_club_resolution_decision_id,
              r.represented_club_assignment_decision_id, r.player_identity_id, r.match_identity_id,
              r.represented_club_identity_id, r.player_id, r.match_id, r.represented_club_id,
              r.competition, r.season_year, 'measured', TRUE, NULL, r.effective_at, r.recorded_at,
              r.candidate_sha256, r.candidate_digests_json::jsonb, r.fact_sha256,
              r.fact_json::jsonb
         FROM jsonb_to_recordset($1::jsonb) AS r(
           appearance_fact_id text,
           fact_batch_id text,
           normalization_run_id text,
           provider_decoded_row_id text,
           appearance_candidate_id text,
           identity_candidate_id text,
           match_candidate_id text,
           player_resolution_decision_id text,
           player_assignment_decision_id text,
           match_resolution_decision_id text,
           match_assignment_decision_id text,
           represented_club_resolution_decision_id text,
           represented_club_assignment_decision_id text,
           player_identity_id text,
           match_identity_id text,
           represented_club_identity_id text,
           player_id text,
           match_id text,
           represented_club_id text,
           competition text,
           season_year integer,
           effective_at timestamptz,
           recorded_at timestamptz,
           candidate_sha256 text,
           candidate_digests_json text,
           fact_sha256 text,
           fact_json text
         )`,
      [JSON.stringify(appearanceRows)]
    );
  }
  if (matchRows.length > 0) {
    await transaction.query(
      `INSERT INTO outcome_provider_match_universe_fact
        (match_fact_id,fact_batch_id,normalization_run_id,provider_decoded_row_id,match_candidate_id,
         match_resolution_decision_id,match_assignment_decision_id,match_identity_id,match_id,
         competition,season_year,availability,completion_state,reason_code,effective_at,recorded_at,
         candidate_sha256,candidate_digests_json,fact_sha256,fact_json)
       SELECT r.match_fact_id, r.fact_batch_id, r.normalization_run_id, r.provider_decoded_row_id,
              r.match_candidate_id, r.match_resolution_decision_id, r.match_assignment_decision_id,
              r.match_identity_id, r.match_id, r.competition, r.season_year,
              r.availability::"OutcomeFactualAvailability",
              r.completion_state::"OutcomeMatchCompletionState",
              r.reason_code, r.effective_at, r.recorded_at, r.candidate_sha256,
              r.candidate_digests_json::jsonb, r.fact_sha256, r.fact_json::jsonb
         FROM jsonb_to_recordset($1::jsonb) AS r(
           match_fact_id text,
           fact_batch_id text,
           normalization_run_id text,
           provider_decoded_row_id text,
           match_candidate_id text,
           match_resolution_decision_id text,
           match_assignment_decision_id text,
           match_identity_id text,
           match_id text,
           competition text,
           season_year integer,
           availability text,
           completion_state text,
           reason_code text,
           effective_at timestamptz,
           recorded_at timestamptz,
           candidate_sha256 text,
           candidate_digests_json text,
           fact_sha256 text,
           fact_json text
         )`,
      [JSON.stringify(matchRows)]
    );
  }
  if (metricRows.length > 0) {
    await transaction.query(
      `INSERT INTO outcome_provider_numeric_metric_fact
        (metric_fact_id,fact_batch_id,normalization_run_id,provider_decoded_row_id,appearance_fact_id,
         identity_candidate_id,player_resolution_decision_id,player_assignment_decision_id,
         player_identity_id,player_id,match_id,club_scope_kind,club_resolution_decision_id,
         club_assignment_decision_id,club_identity_id,club_id,club_scope_decision_id,
         club_scope_reason_code,competition,season_year,grain,metric_code,definition_version,
         availability,numeric_value,unit,reason_code,effective_at,recorded_at,candidate_sha256,
         candidate_digests_json,fact_sha256,fact_json)
       SELECT r.metric_fact_id, r.fact_batch_id, r.normalization_run_id, r.provider_decoded_row_id,
              r.appearance_fact_id, r.identity_candidate_id, r.player_resolution_decision_id,
              r.player_assignment_decision_id, r.player_identity_id, r.player_id, r.match_id,
              r.club_scope_kind, r.club_resolution_decision_id, r.club_assignment_decision_id,
              r.club_identity_id, r.club_id, r.club_scope_decision_id, r.club_scope_reason_code,
              r.competition, r.season_year, r.grain::"OutcomeObservationGrain", r.metric_code,
              r.definition_version, r.availability::"OutcomeFactualAvailability",
              r.numeric_value, r.unit, r.reason_code, r.effective_at, r.recorded_at,
              r.candidate_sha256, r.candidate_digests_json::jsonb, r.fact_sha256,
              r.fact_json::jsonb
         FROM jsonb_to_recordset($1::jsonb) AS r(
           metric_fact_id text,
           fact_batch_id text,
           normalization_run_id text,
           provider_decoded_row_id text,
           appearance_fact_id text,
           identity_candidate_id text,
           player_resolution_decision_id text,
           player_assignment_decision_id text,
           player_identity_id text,
           player_id text,
           match_id text,
           club_scope_kind text,
           club_resolution_decision_id text,
           club_assignment_decision_id text,
           club_identity_id text,
           club_id text,
           club_scope_decision_id text,
           club_scope_reason_code text,
           competition text,
           season_year integer,
           grain text,
           metric_code text,
           definition_version text,
           availability text,
           numeric_value numeric,
           unit text,
           reason_code text,
           effective_at timestamptz,
           recorded_at timestamptz,
           candidate_sha256 text,
           candidate_digests_json text,
           fact_sha256 text,
           fact_json text
         )`,
      [JSON.stringify(metricRows)]
    );
  }
  if (achievementRows.length > 0) {
    await transaction.query(
      `INSERT INTO outcome_provider_achievement_fact
        (achievement_fact_id,fact_batch_id,normalization_run_id,provider_decoded_row_id,
         achievement_candidate_id,identity_candidate_id,player_resolution_decision_id,
         player_assignment_decision_id,player_identity_id,player_id,club_scope_kind,
         club_resolution_decision_id,club_assignment_decision_id,club_identity_id,club_id,
         club_scope_decision_id,club_scope_reason_code,competition,season_year,achievement_code,
         availability,evidence_value,reason_code,effective_at,recorded_at,candidate_sha256,
         candidate_digests_json,fact_sha256,fact_json)
       SELECT r.achievement_fact_id, r.fact_batch_id, r.normalization_run_id,
              r.provider_decoded_row_id, r.achievement_candidate_id, r.identity_candidate_id,
              r.player_resolution_decision_id, r.player_assignment_decision_id,
              r.player_identity_id, r.player_id, r.club_scope_kind,
              r.club_resolution_decision_id, r.club_assignment_decision_id, r.club_identity_id,
              r.club_id, r.club_scope_decision_id, r.club_scope_reason_code, r.competition,
              r.season_year, r.achievement_code, r.availability::"OutcomeFactualAvailability",
              r.evidence_value, r.reason_code, r.effective_at, r.recorded_at, r.candidate_sha256,
              r.candidate_digests_json::jsonb, r.fact_sha256, r.fact_json::jsonb
         FROM jsonb_to_recordset($1::jsonb) AS r(
           achievement_fact_id text,
           fact_batch_id text,
           normalization_run_id text,
           provider_decoded_row_id text,
           achievement_candidate_id text,
           identity_candidate_id text,
           player_resolution_decision_id text,
           player_assignment_decision_id text,
           player_identity_id text,
           player_id text,
           club_scope_kind text,
           club_resolution_decision_id text,
           club_assignment_decision_id text,
           club_identity_id text,
           club_id text,
           club_scope_decision_id text,
           club_scope_reason_code text,
           competition text,
           season_year integer,
           achievement_code text,
           availability text,
           evidence_value text,
           reason_code text,
           effective_at timestamptz,
           recorded_at timestamptz,
           candidate_sha256 text,
           candidate_digests_json text,
           fact_sha256 text,
           fact_json text
         )`,
      [JSON.stringify(achievementRows)]
    );
  }
}

function buildMatchFactRow(
  batch: AflTradeSourceFactBatch,
  fact: AflTradeSourceFact,
  content: Extract<AflTradeSourceFact['content'], { factKind: 'match_universe' }>
) {
  const completion = content.completion;
  return {
    match_fact_id: fact.factId,
    fact_batch_id: batch.batchId,
    normalization_run_id: content.source.normalizationRunId,
    provider_decoded_row_id: content.source.providerDecodedRowId,
    match_candidate_id: content.matchCandidateId,
    match_resolution_decision_id: content.match.decision.id,
    match_assignment_decision_id: content.match.assignment.decisionId,
    match_identity_id: content.match.matchIdentityId,
    match_id: content.match.matchId,
    competition: content.competition,
    season_year: content.seasonYear,
    availability: completion.state === 'quarantined' ? 'quarantined' : 'measured',
    completion_state:
      completion.state === 'completed'
        ? 'completed'
        : completion.state === 'not_completed'
          ? completion.reasonCode
          : 'unknown',
    reason_code: completion.state === 'quarantined' ? completion.reasonCode : null,
    effective_at: content.effectiveAt,
    recorded_at: content.recordedAt,
    candidate_sha256: content.source.candidateDigests.match,
    candidate_digests_json: canonicalizeAflTradeJson(content.source.candidateDigests),
    fact_sha256: fact.factSha256,
    fact_json: canonicalizeAflTradeJson(content),
  };
}

function buildAppearanceFactRow(
  batch: AflTradeSourceFactBatch,
  fact: AflTradeSourceFact,
  content: Extract<AflTradeSourceFact['content'], { factKind: 'player_appearance' }>
) {
  return {
    appearance_fact_id: fact.factId,
    fact_batch_id: batch.batchId,
    normalization_run_id: content.source.normalizationRunId,
    provider_decoded_row_id: content.source.providerDecodedRowId,
    appearance_candidate_id: content.appearanceCandidate.candidateId,
    identity_candidate_id: content.player.identityCandidateId,
    match_candidate_id: content.match.matchCandidateId,
    player_resolution_decision_id: content.player.decision.id,
    player_assignment_decision_id: content.player.assignment?.decisionId ?? null,
    match_resolution_decision_id: content.match.decision.id,
    match_assignment_decision_id: content.match.assignment.decisionId,
    represented_club_resolution_decision_id: content.representedClub.decision.id,
    represented_club_assignment_decision_id: content.representedClub.assignment.decisionId,
    player_identity_id: content.player.playerIdentityId,
    match_identity_id: content.match.matchIdentityId,
    represented_club_identity_id: content.representedClub.clubIdentityId,
    player_id: content.player.playerId,
    match_id: content.match.matchId,
    represented_club_id: content.representedClub.clubId,
    competition: content.competition,
    season_year: content.seasonYear,
    effective_at: content.effectiveAt,
    recorded_at: content.recordedAt,
    candidate_sha256: content.source.candidateDigests.appearance,
    candidate_digests_json: canonicalizeAflTradeJson(content.source.candidateDigests),
    fact_sha256: fact.factSha256,
    fact_json: canonicalizeAflTradeJson(content),
  };
}

function clubScopeColumns(
  content: Extract<
    AflTradeSourceFact['content'],
    { factKind: 'player_season_metric' | 'player_achievement' }
  >
) {
  const scope = content.seasonClubScope;
  if (scope.kind === 'reviewed_unattributed') {
    return [scope.kind, null, null, null, null, scope.decision.id, scope.reasonCode] as const;
  }
  return [
    scope.kind,
    scope.club.decision.id,
    scope.club.assignment.decisionId,
    scope.club.clubIdentityId,
    scope.club.clubId,
    null,
    null,
  ] as const;
}

function buildMetricFactRow(
  batch: AflTradeSourceFactBatch,
  fact: AflTradeSourceFact,
  content: Extract<
    AflTradeSourceFact['content'],
    { factKind: 'player_match_metric' | 'player_season_metric' }
  >
) {
  const isMatch = content.factKind === 'player_match_metric';
  const [
    clubScopeKind,
    clubResolutionDecisionId,
    clubAssignmentDecisionId,
    clubIdentityId,
    clubId,
    clubScopeDecisionId,
    clubScopeReasonCode,
  ] = isMatch
    ? (['appearance_fact', null, null, null, null, null, null] as const)
    : clubScopeColumns(content);
  if (clubScopeKind === 'reviewed_unattributed') {
    throw new AflTradeFactualObservationPersistenceError(
      'UNSUPPORTED_SCOPE',
      'Reviewed-unattributed season club scope requires retained governed evidence before persistence.'
    );
  }
  return {
    metric_fact_id: fact.factId,
    fact_batch_id: batch.batchId,
    normalization_run_id: content.source.normalizationRunId,
    provider_decoded_row_id: content.source.providerDecodedRowId,
    appearance_fact_id: isMatch ? content.appearanceFactId : null,
    identity_candidate_id: content.player.identityCandidateId,
    player_resolution_decision_id: content.player.decision.id,
    player_assignment_decision_id: content.player.assignment?.decisionId ?? null,
    player_identity_id: content.player.playerIdentityId,
    player_id: content.player.playerId,
    match_id: isMatch ? content.match.matchId : null,
    club_scope_kind: clubScopeKind,
    club_resolution_decision_id: clubResolutionDecisionId,
    club_assignment_decision_id: clubAssignmentDecisionId,
    club_identity_id: clubIdentityId,
    club_id: clubId,
    club_scope_decision_id: clubScopeDecisionId,
    club_scope_reason_code: clubScopeReasonCode,
    competition: content.competition,
    season_year: content.seasonYear,
    grain: isMatch ? 'match' : 'season',
    metric_code: content.metricCode,
    definition_version: content.definitionVersion,
    availability: content.availability.state,
    numeric_value: content.availability.numericValue,
    unit: content.unit,
    reason_code: content.availability.reasonCode,
    effective_at: content.effectiveAt,
    recorded_at: content.recordedAt,
    candidate_sha256: content.source.candidateDigests.metric,
    candidate_digests_json: canonicalizeAflTradeJson(content.source.candidateDigests),
    fact_sha256: fact.factSha256,
    fact_json: canonicalizeAflTradeJson(content),
  };
}

function buildAchievementFactRow(
  batch: AflTradeSourceFactBatch,
  fact: AflTradeSourceFact,
  content: Extract<AflTradeSourceFact['content'], { factKind: 'player_achievement' }>
) {
  const [
    clubScopeKind,
    clubResolutionDecisionId,
    clubAssignmentDecisionId,
    clubIdentityId,
    clubId,
    clubScopeDecisionId,
    clubScopeReasonCode,
  ] = clubScopeColumns(content);
  if (clubScopeKind === 'reviewed_unattributed') {
    throw new AflTradeFactualObservationPersistenceError(
      'UNSUPPORTED_SCOPE',
      'Reviewed-unattributed achievement scope requires retained governed evidence before persistence.'
    );
  }
  return {
    achievement_fact_id: fact.factId,
    fact_batch_id: batch.batchId,
    normalization_run_id: content.source.normalizationRunId,
    provider_decoded_row_id: content.source.providerDecodedRowId,
    achievement_candidate_id: content.achievementCandidateId,
    identity_candidate_id: content.player.identityCandidateId,
    player_resolution_decision_id: content.player.decision.id,
    player_assignment_decision_id: content.player.assignment?.decisionId ?? null,
    player_identity_id: content.player.playerIdentityId,
    player_id: content.player.playerId,
    club_scope_kind: clubScopeKind,
    club_resolution_decision_id: clubResolutionDecisionId,
    club_assignment_decision_id: clubAssignmentDecisionId,
    club_identity_id: clubIdentityId,
    club_id: clubId,
    club_scope_decision_id: clubScopeDecisionId,
    club_scope_reason_code: clubScopeReasonCode,
    competition: content.competition,
    season_year: content.seasonYear,
    achievement_code: content.achievementCode,
    availability:
      content.availability.state === 'affirmed' ? 'measured' : content.availability.state,
    evidence_value: content.availability.evidenceValue,
    reason_code: content.availability.reasonCode,
    effective_at: content.effectiveAt,
    recorded_at: content.recordedAt,
    candidate_sha256: content.source.candidateDigests.achievement,
    candidate_digests_json: canonicalizeAflTradeJson(content.source.candidateDigests),
    fact_sha256: fact.factSha256,
    fact_json: canonicalizeAflTradeJson(content),
  };
}

async function insertIssueClosures(
  transaction: AflOutcomeSqlTransaction,
  batch: AflTradeSourceFactBatch
) {
  const rows: Array<{
    fact_batch_id: string;
    provider_decoded_row_id: string;
    issue_id: string;
    closure_decision_id: string;
    closure_decision_sha256: string;
  }> = [];
  for (const row of batch.content.rowAccounting) {
    for (const closure of row.blockingIssueClosures) {
      rows.push({
        fact_batch_id: batch.batchId,
        provider_decoded_row_id: row.providerDecodedRowId,
        issue_id: closure.issueId,
        closure_decision_id: closure.decision.id,
        closure_decision_sha256: closure.decision.sha256,
      });
    }
  }
  if (rows.length === 0) return;
  await transaction.query(
    `INSERT INTO outcome_provider_fact_issue_closure
      (fact_batch_id,provider_decoded_row_id,issue_id,closure_decision_id,closure_decision_sha256)
     SELECT r.fact_batch_id, r.provider_decoded_row_id, r.issue_id,
            r.closure_decision_id, r.closure_decision_sha256
       FROM jsonb_to_recordset($1::jsonb) AS r(
         fact_batch_id text,
         provider_decoded_row_id text,
         issue_id text,
         closure_decision_id text,
         closure_decision_sha256 text
       )`,
    [JSON.stringify(rows)]
  );
}
