import { aflTradeFactualReconciliationRunSchema } from '@/server/aflTradeIntelligence/outcomes/factualReconciliationContracts';
import { reconcileAflTradeFactualFacts } from '@/server/aflTradeIntelligence/outcomes/factualReconciliationService';
import { PostgresAflTradeFactualReconciliationRepository } from '@/server/aflTradeIntelligence/outcomes/postgresFactualReconciliationRepository';
import { Pool } from 'pg';
import { afterAll, beforeAll, expect, it } from 'vitest';
import {
  canonicalizeAflTradeJson,
  createAflTradeContentAddress,
  sha256AflTradeCanonicalJson,
} from '@/server/aflTradeIntelligence/artifacts/contentAddress';
import {
  prepareLocalAflTradeFitzRoyFactualReleaseCandidate,
  prepareLocalAflTradeFitzRoyMatchEvidence,
} from '@/server/aflTradeIntelligence/development/localFitzRoyFactualRehearsal';
import { createLocalAflTradeFitzRoyFactualRehearsalFixture } from '@/server/aflTradeIntelligence/development/localFitzRoyFactualRehearsalFixture';
import { PostgresAflTradeHpnPavInputRepository } from '@/server/aflTradeIntelligence/modeling/postgresHpnPavInputRepository';
import { createAflTradeByteArtifactRef } from '@/server/aflTradeIntelligence/artifacts/artifactReference';
import { createAflTradeHpnPavMethod } from '@/server/aflTradeIntelligence/modeling/hpnPlayerApproximateValue';
import {
  createAflTradeFinalizedHpnPavCalculationService,
  type AflTradeFinalizedHpnPavCalculation,
} from '@/server/aflTradeIntelligence/modeling/hpnPavCalculationService';
import { PostgresAflTradeHpnPavCalculationRepository } from '@/server/aflTradeIntelligence/modeling/postgresHpnPavCalculationRepository';
import type { AflOutcomeSqlTransaction } from '@/server/aflTradeIntelligence/outcomes/postgresOutcomeReleaseRepository';
import { createPgAflOutcomeSqlClient } from '@/server/aflTradeIntelligence/outcomes/pgOutcomeSqlClient';
import {
  createAflTradeAcquisitionSpellRegistration,
  createAflTradeAcquisitionSpellRegistrationRule,
} from '@/server/aflTradeIntelligence/outcomes/acquisitionSpellRegistrationContracts';
import { PostgresAflTradeAcquisitionSpellRegistrationRepository } from '@/server/aflTradeIntelligence/outcomes/postgresAcquisitionSpellRegistrationRepository';
import { createSyntheticAcquisitionPlayerPromotion } from '../testUtils/acquisitionPlayerPromotionFixture';
import { bindTestEvidenceStore } from '../testUtils/testEvidenceStore';
import { stageLocalAflTradeFitzRoyFixture } from '../testUtils/localFitzRoyStagingFixture';
import { registerSourceFirstHpnPlayerMapFixture } from '../testUtils/sourceFirstHpnPlayerMapFixture';
import { registerSourceFirstHpnResultsMapFixture } from '../testUtils/sourceFirstHpnResultsMapFixture';
import { deployOutcomesHistoryBefore } from './outcomesPreMigrationWorkspace';
import { appendRehearsalSourceAuthority } from '../testUtils/rehearsalSourceAuthority';

const databaseUrl = process.env.AFL_OUTCOMES_TEST_DATABASE_URL;
if (!databaseUrl) throw new Error('A disposable AFL_OUTCOMES_TEST_DATABASE_URL is required.');
const schemaName = `afl_fitzroy_factual_rehearsal_${process.pid}_${Date.now()}`;
const admin = new Pool({ connectionString: databaseUrl, max: 2 });
const pool = new Pool({
  connectionString: databaseUrl,
  options: `-c search_path=${schemaName}`,
  max: 4,
});
const client = createPgAflOutcomeSqlClient(pool);
// Since migration 0248 season statistics bind season spells only, so this suite runs on the history
// before 0248 to keep reviewed-spell input sets covered, then applies 0248 and pins what changes.
const SEASON_SPELL_BINDING = '0248_hpn_season_spell_binding';
let migration: Awaited<ReturnType<typeof deployOutcomesHistoryBefore>>;
beforeAll(async () => {
  await admin.query(`CREATE SCHEMA "${schemaName}"`);
  const scoped = new URL(databaseUrl);
  scoped.searchParams.set('schema', schemaName);
  migration = await deployOutcomesHistoryBefore(SEASON_SPELL_BINDING, scoped.toString(), pool);
}, 300_000);
afterAll(async () => {
  await migration?.cleanup();
  await pool.end();
  try {
    await admin.query(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`);
  } finally {
    await admin.end();
  }
});
const instant = async () => {
  await new Promise((resolve) => setTimeout(resolve, 3));
  return (
    await pool.query<{ at: string }>(
      `SELECT to_char(clock_timestamp() AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS at`
    )
  ).rows[0]!.at;
};

/** Direct SQL is the adversarial writer; all owning triggers remain enabled. */
async function insertForgedCalculation(
  transaction: AflOutcomeSqlTransaction,
  calculation: AflTradeFinalizedHpnPavCalculation
) {
  const content = calculation.content;
  await transaction.query(
    `INSERT INTO outcome_hpn_pav_calculation
    (calculation_id,calculation_sha256,schema_version,input_set_id,method_id,environment,
     competition,season_year,effective_through,calculated_at,value_unit,status,team_count,
     player_count,calculation_canonical_json,calculation_json,finalized_at)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'building',$12,$13,$14,$15::jsonb,NULL)`,
    [
      calculation.calculationId,
      sha256AflTradeCanonicalJson(content),
      content.schemaVersion,
      content.inputSetId,
      content.methodId,
      content.environment,
      content.competition,
      content.seasonYear,
      content.effectiveThrough,
      content.calculatedAt,
      content.valueUnit,
      content.teams.length,
      content.players.length,
      canonicalizeAflTradeJson(content),
      canonicalizeAflTradeJson(calculation),
    ]
  );
  for (const [ordinal, team] of content.teams.entries()) {
    await transaction.query(
      `INSERT INTO outcome_hpn_pav_calculation_team
      (calculation_id,team_id,ordinal,team_sha256,offensive_pav,midfield_pav,defensive_pav,total_pav,team_canonical_json)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [
        calculation.calculationId,
        team.teamId,
        ordinal,
        sha256AflTradeCanonicalJson(team),
        team.offensivePav,
        team.midfieldPav,
        team.defensivePav,
        team.totalPav,
        canonicalizeAflTradeJson(team),
      ]
    );
  }
  for (const [ordinal, player] of content.players.entries()) {
    await transaction.query(
      `INSERT INTO outcome_hpn_pav_calculation_player
      (calculation_id,spell_version_id,player_id,team_id,ordinal,player_sha256,offensive_pav,
       midfield_pav,defensive_pav,total_pav,player_canonical_json)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      [
        calculation.calculationId,
        player.spellVersionId,
        player.playerId,
        player.teamId,
        ordinal,
        sha256AflTradeCanonicalJson(player),
        player.offensivePav,
        player.midfieldPav,
        player.defensivePav,
        player.totalPav,
        canonicalizeAflTradeJson(player),
      ]
    );
  }
}

// Synthetic upstream bytes and reviews; all source, identity, factual, projection,
// promotion, spell and HPN owners execute without replacing database guards.
it('builds and reloads a source-first HPN input with a registered spell and rejects withdrawn current authority', async () => {
  const sources = [];
  const primaryRuns: string[] = [];
  for (const provider of ['footywire', 'afl_tables'] as const) {
    for (const hpnPlayerSide of ['home', 'away'] as const) {
      const options = { provider, profile: 'hpn_player_stats' as const, hpnPlayerSide };
      const fixture = createLocalAflTradeFitzRoyFactualRehearsalFixture(options);
      const source = fixture.command.capture;
      if (hpnPlayerSide === 'home') await appendRehearsalSourceAuthority(client, source);
      const staged = await stageLocalAflTradeFitzRoyFixture(client, options);
      const factual = await prepareLocalAflTradeFitzRoyFactualReleaseCandidate(client, {
        provider,
        hpnPlayerStats: true,
        hpnPlayerSide,
      });
      if (provider === 'footywire') primaryRuns.push(factual.receipt.factualRunId);
      const map = await registerSourceFirstHpnPlayerMapFixture(
        client,
        staged,
        provider,
        hpnPlayerSide
      );
      sources.push({
        normalizationRunId: staged.staging.normalization.normalizationRunId,
        fieldMapId: map.fieldMapId,
        inputKind: 'player_match_stats',
        role: provider === 'footywire' ? 'primary' : 'corroborating',
      });
    }
  }
  const resultSource = createLocalAflTradeFitzRoyFactualRehearsalFixture({
    provider: 'afl_tables',
    profile: 'match_only',
  }).command.capture;
  await appendRehearsalSourceAuthority(client, resultSource);
  const results = await prepareLocalAflTradeFitzRoyMatchEvidence(client);
  const resultMap = await registerSourceFirstHpnResultsMapFixture(client, results);
  sources.push({
    normalizationRunId: results.ingestion.staging.normalization.normalizationRunId,
    fieldMapId: resultMap.fieldMapId,
    inputKind: 'completed_match_result',
    role: null,
  });
  const storedRuns = await pool.query(
    'SELECT COALESCE(receipt_canonical_json::jsonb,receipt_json) AS receipt_json FROM outcome_factual_reconciliation_run WHERE factual_run_id=ANY($1::text[])',
    [primaryRuns]
  );
  const runs = storedRuns.rows.map(({ receipt_json }) =>
    aflTradeFactualReconciliationRunSchema.parse(receipt_json)
  );
  expect(runs).toHaveLength(2);
  const heads = await pool.query<{ subject_key: string; revision: number }>(
    'SELECT subject_key,revision FROM outcome_reconciled_factual_metric_head'
  );
  const combined = reconcileAflTradeFactualFacts({
    policy: runs[0]!.content.policy,
    sourceMemberships: runs.flatMap((run) => run.content.sourceMemberships),
    currentHeadRevisions: heads.rows.map((row) => ({
      subjectKey: row.subject_key,
      revision: row.revision,
    })),
    startedAt: await instant(),
    completedAt: await instant(),
  });
  await new PostgresAflTradeFactualReconciliationRepository(client).persistRun(combined, {
    environment: 'non_production',
  });
  const factualRunId = combined.factualRunId;
  const promoted = await createSyntheticAcquisitionPlayerPromotion(pool, {
    environment: 'non_production',
    completeCaptureReceipts: true,
    draftSessions: true,
    existingDraftTargets: [
      {
        playerId: 'afl-player:local-rehearsal',
        playerName: 'Player One',
        clubId: 'afl-club:local-rehearsal',
        clubName: 'Carlton',
      },
      {
        playerId: 'afl-player:local-rehearsal-away',
        playerName: 'Player Two',
        clubId: 'afl-club:local-rehearsal-away',
        clubName: 'Fremantle',
      },
    ],
    existingTargets: {
      playerId: 'afl-player:local-rehearsal',
      playerName: 'Player One',
      fromClubId: 'afl-club:local-rehearsal-away',
      fromClubName: 'Fremantle',
      toClubId: 'afl-club:local-rehearsal',
      toClubName: 'Carlton',
    },
  });
  const approve = async (type: string, subject: string, content: unknown) => {
    const id = `synthetic-hpn-registration-review:${subject}`;
    await pool.query(
      `INSERT INTO outcome_review_decision(decision_id,subject_type,subject_id,decision,rationale,evidence_json,decided_by,decided_at)
      VALUES($1,$2,$3,'approved','Synthetic complete HPN input regression',$4::jsonb,'synthetic-reviewer',$5)`,
      [id, type, subject, canonicalizeAflTradeJson(content), await instant()]
    );
    return id;
  };
  const scope = { environment: 'non_production' as const, competition: 'AFLM' as const };
  const spells = new PostgresAflTradeAcquisitionSpellRegistrationRepository(
    client,
    {
      read: async (reference) => {
        const artifact = promoted.retainedArtifacts.get(reference.artifactId);
        if (!artifact) throw new Error('Missing exact retained fixture artifact.');
        return artifact.bytes;
      },
    },
    await bindTestEvidenceStore(pool)
  );
  const rule = createAflTradeAcquisitionSpellRegistrationRule({
    ...scope,
    ruleVersion: 'synthetic-complete-hpn-v1',
    evidence: [promoted.sourceArtifact],
    createdAt: await instant(),
  });
  await spells.registerReviewedRule(
    rule,
    await approve('acquisition_spell_rule', rule.ruleId, rule),
    scope
  );
  let spell = createAflTradeAcquisitionSpellRegistration({
    ...scope,
    playerId: promoted.playerId,
    clubId: promoted.clubId,
    entry: promoted.entry,
    departure: null,
    ruleId: rule.ruleId,
    version: 1,
    supersedesSpellVersionId: null,
    observedThrough: '2026-03-19',
    continuityEvidence: promoted.entry.evidence,
    createdAt: await instant(),
  });
  let approval = await approve('acquisition_spell_registration', spell.spellVersionId, spell);
  await spells.registerReviewedSpell(spell, approval, scope);
  const awaySpell = createAflTradeAcquisitionSpellRegistration({
    ...spell.content,
    playerId: 'afl-player:local-rehearsal-away',
    clubId: 'afl-club:local-rehearsal-away',
    entry: promoted.draftEntries[1]!.entry,
    observedThrough: '2026-03-20',
    continuityEvidence: promoted.draftEntries[1]!.entry.evidence,
    createdAt: await instant(),
  });
  await spells.registerReviewedSpell(
    awaySpell,
    await approve('acquisition_spell_registration', awaySpell.spellVersionId, awaySpell),
    scope
  );
  const repository = new PostgresAflTradeHpnPavInputRepository(client);
  const methodBytes = new TextEncoder().encode(
    '<html>Explicit synthetic HPN method fixture</html>'
  );
  const methodArtifact = createAflTradeByteArtifactRef(methodBytes, 'text/html', await instant());
  await pool.query(
    `INSERT INTO outcome_artifact_custody
      (artifact_id,content_sha256,storage_uri,media_type,byte_length,created_at,verified_at,environment,artifact_class,custody_json)
     VALUES($1,$2,$3,$4,$5,$6,$7,'non_production','raw_source','{}'::jsonb)`,
    [
      methodArtifact.artifactId,
      methodArtifact.contentSha256,
      methodArtifact.storageUri,
      methodArtifact.mediaType,
      methodArtifact.byteLength,
      methodArtifact.createdAt,
      await instant(),
    ]
  );
  const method = createAflTradeHpnPavMethod({
    sourceArtifact: methodArtifact,
    sourceBytes: methodBytes,
    capturedAt: methodArtifact.createdAt,
  });
  const methodAuthority = { loadExact: async () => ({ method, sourceBytes: methodBytes }) };
  const calculations = new PostgresAflTradeHpnPavCalculationRepository(client, methodAuthority);
  await calculations.registerMethod(method, scope);
  const request = {
    ...scope,
    seasonYear: 2026,
    methodId: method.methodId,
    factualRunId,
    effectiveThrough: '2026-03-20T23:59:59.999Z',
    sources,
    knowledgePolicy: 'retrospective_as_recorded_by_input_creation',
    knowledgeCutoffAt: await instant(),
  };
  await expect(repository.buildAndPersistSeasonInputSet(request, scope)).rejects.toMatchObject({
    code: 'RESOLUTION_NOT_CURRENT',
  });
  spell = createAflTradeAcquisitionSpellRegistration({
    ...spell.content,
    version: 2,
    supersedesSpellVersionId: spell.spellVersionId,
    observedThrough: '2026-03-20',
    createdAt: await instant(),
  });
  approval = await approve('acquisition_spell_registration', spell.spellVersionId, spell);
  await spells.registerReviewedSpell(spell, approval, scope);
  request.knowledgeCutoffAt = await instant();
  const built = await repository.buildAndPersistSeasonInputSet(request, scope);
  expect(built.idempotentReplay).toBe(false);
  expect(built.inputSet.content.rows).toHaveLength(5);
  const players = built.inputSet.content.rows.filter((row) => row.kind === 'player_match_stats');
  expect(players).toHaveLength(4);
  expect(
    players.every(
      (row) =>
        row.acquisitionSpell.spellVersionId ===
        (row.player.canonicalId === 'afl-player:local-rehearsal'
          ? spell.spellVersionId
          : awaySpell.spellVersionId)
    )
  ).toBe(true);
  const read = {
    ...scope,
    seasonYear: 2026,
    methodId: request.methodId,
    inputSetId: built.inputSet.inputSetId,
  };
  await expect(repository.loadCurrentFinalizedSeasonInputSet(read, scope)).resolves.toEqual(
    built.inputSet
  );
  await expect(repository.buildAndPersistSeasonInputSet(request, scope)).resolves.toEqual({
    inputSet: built.inputSet,
    idempotentReplay: true,
  });
  await expect(
    client.transaction(async (transaction) => {
      const timestamp = await transaction.query<{ now: string }>(
        `SELECT to_char(transaction_timestamp() AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS now`
      );
      const authentic = await createAflTradeFinalizedHpnPavCalculationService({
        inputRepository: repository,
        methodAuthority,
        clock: { now: () => timestamp.rows[0]!.now },
      }).calculate(read, scope);
      const content = structuredClone(authentic.content);
      content.teams[0]!.source.pointsFor += 1;
      const forged = {
        calculationId: createAflTradeContentAddress('hpn-pav-season', content),
        content,
      };
      await insertForgedCalculation(transaction, forged);
      await transaction.query(
        `UPDATE outcome_hpn_pav_calculation SET status='finalized',finalized_at=calculated_at WHERE calculation_id=$1`,
        [forged.calculationId]
      );
    })
  ).rejects.toThrow('HPN PAV team source values do not match finalized inputs');
  const finalized = await calculations.calculateAndPersist(read, scope);
  await expect(
    pool.query(
      'UPDATE outcome_hpn_pav_calculation_player SET total_pav=total_pav+1 WHERE calculation_id=$1',
      [finalized.calculation.calculationId]
    )
  ).rejects.toThrow();
  await pool.query(
    `INSERT INTO outcome_review_decision(decision_id,subject_type,subject_id,decision,supersedes_decision_id,rationale,evidence_json,decided_by,decided_at)
    VALUES('synthetic-full-hpn-revocation','acquisition_spell_registration',$1,'rejected',$2,'Synthetic withdrawal',$3::jsonb,'synthetic-reviewer',$4)`,
    [spell.spellVersionId, approval, canonicalizeAflTradeJson(spell), await instant()]
  );
  await expect(repository.loadCurrentFinalizedSeasonInputSet(read, scope)).rejects.toMatchObject({
    code: 'RESOLUTION_NOT_CURRENT',
  });
  await expect(repository.buildAndPersistSeasonInputSet(request, scope)).rejects.toMatchObject({
    code: 'RESOLUTION_NOT_CURRENT',
  });
  await expect(repository.loadFinalizedSeasonInputSet(read, scope)).resolves.toEqual(
    built.inputSet
  );
  await expect(
    calculations.loadFinalizedCalculation(
      {
        calculationId: finalized.calculation.calculationId,
        environment: scope.environment,
      },
      scope
    )
  ).resolves.toEqual(finalized.calculation);

  // Migration 0248: the still-current reviewed away spell stops being a binding candidate for season
  // statistics, while the retained input set and calculation stay readable as retained records.
  const awayBinding = async () =>
    (
      await pool.query<{ current: boolean }>(
        `SELECT bool_and(outcome_hpn_acquisition_spell_source_current($2,row.provider_decoded_row_id,
            row.normalization_run_id,run.projected_field_map_id,match.effective_at::DATE,
            outcome_acquisition_spell_registration_current($2,clock_timestamp()))) AS current
           FROM outcome_hpn_pav_input_row row
           JOIN outcome_hpn_pav_input_run run
             ON run.input_set_id=row.input_set_id AND run.normalization_run_id=row.normalization_run_id
           JOIN outcome_hpn_pav_input_match match
             ON match.input_set_id=row.input_set_id
            AND match.match_id=row.row_json#>>'{match,canonicalId}'
          WHERE row.input_set_id=$1 AND row.row_kind='player_match_stats'
            AND row.row_json#>>'{player,canonicalId}'='afl-player:local-rehearsal-away'`,
        [built.inputSet.inputSetId, awaySpell.spellVersionId]
      )
    ).rows[0]!.current;
  expect(await awayBinding()).toBe(true);
  await pool.query(migration.migrationSql);
  expect(await awayBinding()).toBe(false);
  await expect(repository.loadFinalizedSeasonInputSet(read, scope)).resolves.toEqual(
    built.inputSet
  );
  await expect(
    calculations.loadFinalizedCalculation(
      {
        calculationId: finalized.calculation.calculationId,
        environment: scope.environment,
      },
      scope
    )
  ).resolves.toEqual(finalized.calculation);
}, 120_000);
