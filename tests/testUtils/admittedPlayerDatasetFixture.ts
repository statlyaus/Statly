import { createAflTradeByteArtifactRef } from '@/server/aflTradeIntelligence/artifacts/artifactReference';
import { createAflTradeContentAddress } from '@/server/aflTradeIntelligence/artifacts/contentAddress';
import {
  AFL_TRADE_VALUATION_DATASET_CANDIDATE_SCHEMA_VERSION,
  AFL_TRADE_VALUATION_DATASET_ROW_SCHEMA_VERSION,
  createAflTradeValuationDatasetAdmissionReceipt,
  createAflTradeValuationDatasetCandidate,
  createAflTradeValuationDatasetRow,
  createAflTradeValuationDatasetSpecification,
} from '@/server/aflTradeIntelligence/artifacts/valuationDatasetAdmissionContracts';
import {
  AFL_TRADE_ACQUISITION_SPELL_METRIC_AUTHORITY_BOUNDARY,
  AFL_TRADE_ACQUISITION_SPELL_METRIC_SCHEMA_VERSION,
  createAflTradeAcquisitionSpellMetric,
  type AflTradeAcquisitionSpellMetric,
} from '@/server/aflTradeIntelligence/outcomes/acquisitionSpellMetricContracts';
import {
  createAflTradeReconciledFactualMetric,
  createAflTradeReconciledSubjectKey,
} from '@/server/aflTradeIntelligence/outcomes/factualReconciliationContracts';
import { createAflTradeGate0AReceipt } from '@/server/aflTradeIntelligence/source/gate0aReceipt';
import { aflTradeSourceRightsProposalSchema } from '@/server/aflTradeIntelligence/source/sourceRights';

import { createAflTradeGateDecisionFixture } from '../fixtures/aflDraftTradeOutcomeReleaseFixture';

const digest = (character: string) => character.repeat(64);

function artifact(character: string) {
  return createAflTradeByteArtifactRef(
    new TextEncoder().encode(`fixture-artifact-${character}`),
    'application/json',
    '2026-08-10T00:00:00.000Z'
  );
}

const outcomeMetricCodes = ['brownlow_votes', 'coaches_votes', 'games', 'goals'] as const;
type FixtureEnvironment = 'test_fixture' | 'non_production';

function exactReference(prefix: string, marker: string) {
  const sha256 = digest(marker);
  return { id: `${prefix}:${sha256}`, sha256 };
}

function spellMetricFixture(input: {
  environment: FixtureEnvironment;
  index: number;
  season: number;
  playerId: string;
  clubId: string;
  spellId: string;
  spellVersionId: string;
  metricCode: (typeof outcomeMetricCodes)[number];
  numericValue: string;
  recordedAt: string;
}): AflTradeAcquisitionSpellMetric {
  const marker = (input.index % 16).toString(16);
  const definition = exactReference('metric-definition', marker);
  const sourceFact = exactReference('source-fact', marker);
  const result = createAflTradeReconciledFactualMetric({
    resultKind: input.metricCode === 'games' ? 'derived_games' : 'source_metric',
    grain: 'match',
    playerId: input.playerId,
    clubScope: { kind: 'resolved_single_club', clubId: input.clubId },
    matchId: `afl-match:${input.season}:${input.index}`,
    competition: 'AFLM',
    seasonYear: input.season,
    metricCode: input.metricCode,
    definitionVersion: input.metricCode === 'games' ? 'games/v1' : `${input.metricCode}/v1`,
    definition,
    unit: input.metricCode,
    availability: { state: 'measured', numericValue: input.numericValue, reasonCode: null },
    coverageNumerator: 1,
    coverageDenominator: 1,
    effectiveThrough: `${input.season}-12-31T00:00:00.000Z`,
    recordedAt: input.recordedAt,
    ...(input.metricCode === 'games'
      ? {
          appearanceMembers: [
            {
              sourceFactId: sourceFact.id,
              sourceFactSha256: sourceFact.sha256,
              priority: 1,
              provider: 'fixture-provider',
              capabilityId: 'fixture-player-appearance',
              availability: 'measured',
              numericValue: input.numericValue,
            },
          ],
          selectedAppearanceFactIds: [sourceFact.id],
          matchUniverseFactIds: [sourceFact.id],
          selectedMatchUniverseFactIds: [sourceFact.id],
        }
      : {
          members: [
            {
              sourceFactId: sourceFact.id,
              sourceFactSha256: sourceFact.sha256,
              priority: 1,
              provider: 'fixture-provider',
              capabilityId: 'fixture-player-stats',
              availability: 'measured',
              numericValue: input.numericValue,
            },
          ],
          selectedMemberIds: [sourceFact.id],
        }),
  });
  const policy = exactReference('acquisition-spell-metric-policy', marker);
  const rule = exactReference('acquisition-spell-rule', marker);
  const factualRunId = `factual-reconciliation-run:${digest(marker)}`;
  const finalizationId = createAflTradeContentAddress('factual-reconciliation-finalization', {
    factualRunId,
    runSha256: digest(marker),
    finalizedAt: input.recordedAt,
  });
  const subjectKey = createAflTradeReconciledSubjectKey({
    environment: input.environment,
    competition: result.content.competition,
    seasonYear: result.content.seasonYear,
    playerId: result.content.playerId,
    clubScope: result.content.clubScope,
    matchId: result.content.matchId,
    metricCode: result.content.metricCode,
    definitionVersion: result.content.definitionVersion,
  });
  return createAflTradeAcquisitionSpellMetric({
    schemaVersion: AFL_TRADE_ACQUISITION_SPELL_METRIC_SCHEMA_VERSION,
    publicAssetBoundary: 'source_native_afl_assets_no_user_or_fantasy_ownership',
    authorityBoundary: AFL_TRADE_ACQUISITION_SPELL_METRIC_AUTHORITY_BOUNDARY,
    publicationEligible: false,
    environment: input.environment,
    competition: 'AFLM',
    policyId: policy.id,
    policySha256: policy.sha256,
    spell: {
      spellVersionId: input.spellVersionId,
      spellId: input.spellId,
      version: 1,
      playerId: input.playerId,
      clubId: input.clubId,
      startEventVersionId: `event-version:${input.index}`,
      startAssetVersionId: `asset-version:${input.index}`,
      startDate: `${input.season}-01-02`,
      endDate: null,
      rule,
      status: 'approved',
      recordedAt: `${input.season}-01-02T00:00:00.000Z`,
    },
    rule: {
      metricCode: input.metricCode,
      definitionVersion: result.content.definitionVersion,
      definition,
      unit: input.metricCode,
      sourceGrain: 'match',
      aggregation: 'sum_non_negative_integer',
      attribution: 'exact_player_real_club_and_effective_date_inside_spell',
      noEvidenceSemantics: 'unavailable_never_zero',
      conflictSemantics: 'preserve_conflict_and_withhold_numeric_total',
    },
    availability: { state: 'complete', numericValue: input.numericValue, reasonCode: null },
    coverageNumerator: 1,
    coverageDenominator: 1,
    observationCount: 1,
    effectiveThrough: `${input.season}-12-31`,
    members: [
      {
        factualRunId,
        factualRunSha256: digest(marker),
        environment: input.environment,
        finalization: {
          id: finalizationId,
          sha256: finalizationId.slice('factual-reconciliation-finalization:'.length),
        },
        finalizedAt: input.recordedAt,
        subjectKey,
        headRevision: 1,
        result,
      },
    ],
    recordedAt: input.recordedAt,
  });
}

interface AdmittedPlayerFactualParent {
  readonly scopeKey: string;
  readonly factualReleaseId: string;
  readonly factualCandidateId: string;
  readonly sourceMemberSetSha256: string;
  readonly metricRegistryVersion: string;
  readonly acquisitionSpellRuleId: string;
  readonly factualEffectiveThrough: string;
}

function valuationDatasetFixture(
  environment: FixtureEnvironment,
  factualParent: AdmittedPlayerFactualParent
) {
  const datasetCreatedAt = '2026-08-12T00:08:00.000Z';
  const knowledgeCutoffAt = '2026-08-12T00:07:00.000Z';
  const partitions = [
    { role: 'train' as const, season: 2011, prediction: '2011-01-01T00:00:00.000Z' },
    { role: 'train' as const, season: 2011, prediction: '2011-01-01T00:00:00.000Z' },
    { role: 'calibration' as const, season: 2014, prediction: '2014-01-08T00:00:00.000Z' },
    { role: 'validation' as const, season: 2017, prediction: '2017-01-08T00:00:00.000Z' },
    { role: 'final_test' as const, season: 2020, prediction: '2020-01-08T00:00:00.000Z' },
  ];
  const rows = partitions.map(({ role, season, prediction }, index) => {
    const targetFrom = `${season}-01-${role === 'train' ? '02' : '09'}`;
    const playerId = index < 2 ? 'afl-player:shared' : `afl-player:${index + 1}`;
    const clubId = `afl-club:${index + 1}`;
    const spellId = `acquisition-spell:${index + 1}`;
    const rowDigest = (index + 1).toString(16).repeat(64);
    const featureDigest = (index + 5).toString(16).repeat(64);
    const spellVersionId = `acquisition-spell-version:${rowDigest}`;
    const recordedAt = `${season + 1}-01-01T00:00:00.000Z`;
    const rowMetrics = outcomeMetricCodes.map((metricCode, metricIndex) =>
      spellMetricFixture({
        environment,
        index: index + 1,
        season,
        playerId,
        clubId,
        spellId,
        spellVersionId,
        metricCode,
        numericValue: metricCode === 'games' ? '1' : String((index + 1) * (metricIndex + 1)),
        recordedAt,
      })
    );
    const featureSpellVersionId = `acquisition-spell-version:${featureDigest}`;
    const featureMetrics = outcomeMetricCodes.map((metricCode, metricIndex) =>
      spellMetricFixture({
        environment,
        index: index + 25 + metricIndex * 25,
        season: season - 1,
        playerId,
        clubId,
        spellId: `feature-spell:${index + 1}`,
        spellVersionId: featureSpellVersionId,
        metricCode,
        numericValue: metricCode === 'games' ? '1' : '0',
        recordedAt: prediction,
      })
    );
    const targetInputs = rowMetrics
      .map((metric) => ({
        kind: 'acquisition_spell_metric' as const,
        memberId: metric.spellMetricVersionId,
        recordSha256: metric.factSha256,
        headRevision: 1,
        effectiveFrom: targetFrom,
        effectiveThrough: metric.content.effectiveThrough,
        recordedAt: metric.content.recordedAt,
        state: 'complete' as const,
        playerId,
        clubId,
        spellVersionId,
        metricCode: metric.content.rule.metricCode,
      }))
      .sort((left, right) => left.memberId.localeCompare(right.memberId));
    return createAflTradeValuationDatasetRow({
      schemaVersion: AFL_TRADE_VALUATION_DATASET_ROW_SCHEMA_VERSION,
      ordinal: index + 1,
      rowKey: `row:${index + 1}`,
      competition: 'AFLM',
      seasonYear: season,
      cohortIds: ['era:modern', 'role:unknown'],
      predictionOriginAt: prediction,
      featureKnownThrough: prediction,
      targetFrom: `${targetFrom}T00:00:00.000Z`,
      targetThrough: `${season}-12-31T00:00:00.000Z`,
      splitRole: role,
      leakageGroups: { acquisition_spell: spellId, event: `event:${index + 1}`, player: playerId },
      identity: {
        playerId,
        playerResolutionDecisionId: `provider-resolution-decision:${rowDigest}`,
        playerAssignmentRevision: 1,
        clubId,
        clubResolutionDecisionId: `provider-resolution-decision:${featureDigest}`,
        clubAssignmentRevision: 1,
      },
      lineage: {
        eventId: `event:${index + 1}`,
        eventVersionId: `event-version:${index + 1}`,
        acquisitionSpellId: spellId,
        acquisitionSpellVersionId: spellVersionId,
        lineageEdgeIds: [],
      },
      featureInputs: featureMetrics
        .map((metric) => ({
          kind: 'acquisition_spell_metric' as const,
          memberId: metric.spellMetricVersionId,
          recordSha256: metric.factSha256,
          headRevision: 1,
          effectiveFrom: `${season - 1}-01-01`,
          effectiveThrough: metric.content.effectiveThrough,
          recordedAt: metric.content.recordedAt,
          state: 'complete' as const,
          playerId,
          clubId,
          spellVersionId: metric.content.spell.spellVersionId,
          metricCode: metric.content.rule.metricCode,
        }))
        .sort((left, right) => left.memberId.localeCompare(right.memberId)),
      targetInputs,
    });
  });
  const specification = createAflTradeValuationDatasetSpecification({
    schemaVersion: 'afl-trade-valuation-dataset-specification/v1',
    environment,
    scopeKey: factualParent.scopeKey,
    competition: 'AFLM',
    modelKind: 'player_contribution_and_availability',
    createdAt: datasetCreatedAt,
    rowGrain: 'player_acquisition_spell_prediction',
    featurePolicy: {
      knowledgeJoin: 'point_in_time_as_known_at_prediction_cutoff',
      correctionAvailability: 'only_after_known_from',
      unknownAndZero: 'distinct',
      targetDerivedFeatures: 'prohibited',
      postOutcomeFeatures: 'prohibited',
    },
    targetPolicy: {
      targetKind: 'future_real_club_contribution',
      targetStarts: 'strictly_after_prediction_origin',
      activeCareerTreatment: 'right_censored',
      unavailableObservationTreatment: 'explicit_unavailable_not_zero',
    },
    splits: [
      { role: 'train', from: '2010-01-01', to: '2013-01-01' },
      { role: 'calibration', from: '2013-01-08', to: '2016-01-01' },
      { role: 'validation', from: '2016-01-08', to: '2019-01-01' },
      { role: 'final_test', from: '2019-01-08', to: '2022-01-01' },
    ],
    embargoDays: 7,
    leakageGroupKinds: ['acquisition_spell', 'event', 'player'],
    featureDefinitions: [artifact('1')],
    targetDefinition: artifact('2'),
    valueUnitDefinition: artifact('3'),
    roleTaxonomy: artifact('4'),
    eraDefinition: artifact('5'),
    censoringDefinition: artifact('6'),
    inclusionPolicy: artifact('7'),
  });
  const candidate = createAflTradeValuationDatasetCandidate({
    schemaVersion: AFL_TRADE_VALUATION_DATASET_CANDIDATE_SCHEMA_VERSION,
    authorityBoundary:
      'private_factual_feature_dataset_no_model_fit_grade_publication_or_fantasy_ownership',
    publicationEligible: false,
    environment,
    scopeKey: factualParent.scopeKey,
    competition: 'AFLM',
    createdAt: datasetCreatedAt,
    knowledgeCutoffAt,
    factualParent: {
      corpusId: `corpus:${digest('1')}`,
      corpusToCandidateLineageId: `corpus-factual-lineage:${digest('2')}`,
      factualReleaseId: factualParent.factualReleaseId,
      factualCandidateId: factualParent.factualCandidateId,
      sourceMemberSetSha256: factualParent.sourceMemberSetSha256,
      archiveDatasetId: `archive-dataset:${digest('6')}`,
      sourceSnapshotSetId: `source-snapshot-set:${digest('7')}`,
      metricRegistryVersion: factualParent.metricRegistryVersion,
      acquisitionSpellRuleId: factualParent.acquisitionSpellRuleId,
      factualEffectiveThrough: factualParent.factualEffectiveThrough,
      releaseRecordStateId: `outcome-release-record-state:${digest('9')}`,
      releaseApprovalEventId: `outcome-release-event:${digest('a')}`,
      releaseRegistryRevision: 1,
    },
    specification,
    requiredSourceUses: {
      operations: ['derived_feature_creation', 'model_training'],
      fieldUses: ['derived_feature', 'model_training'],
      publicDerivedOutput: 'not_authorized_by_dataset_admission',
      revalidateAtModelRunStart: true,
    },
    includedCohorts: ['era:modern', 'role:unknown'],
    excludedCohorts: [],
    rows,
    exclusionReport: artifact('8'),
    datasetArtifact: artifact('9'),
    extractor: { codeArtifact: artifact('a'), configurationArtifact: artifact('b') },
  });
  return candidate;
}

/** One admitted player dataset and its admission receipt, bound to the caller's factual parent. */
export function admittedPlayerDatasetFixture(
  environment: FixtureEnvironment,
  factualParent: AdmittedPlayerFactualParent
) {
  const datasetCreatedAt = '2026-08-12T00:08:00.000Z';
  const admittedAt = '2026-08-12T00:09:00.000Z';
  const datasetCandidate = valuationDatasetFixture(environment, factualParent);
  const rightsContent = {
    schemaVersion: 'afl-trade-source-rights/v2' as const,
    registerId: 'fixture-model-source',
    provider: 'Fixture provider',
    dataset: 'Fixture admitted model facts',
    datasetVersion: 'fixture-v1',
    intendedPurpose: 'Verify the pre-fit admitted-model authority boundary.',
    scope: {
      competitions: ['AFLM'],
      seasonRanges: [{ from: 2026, to: 2026 }],
      accessMechanism: 'manual_review' as const,
    },
    acquisition: {
      kind: 'provided_artifact' as const,
      mediaType: 'application/json',
      deliveryMethod: 'Fabricated fixture evidence',
    },
    operations: {
      bounded_evaluation_capture: 'blocked' as const,
      raw_evidence_retention: 'blocked' as const,
      metadata_hash_retention: 'allowed' as const,
      internal_quality_evaluation: 'allowed' as const,
      model_training: 'allowed' as const,
      derived_feature_creation: 'allowed' as const,
      public_derived_output: 'blocked' as const,
      public_fact_display: 'blocked' as const,
      raw_field_redistribution: 'blocked' as const,
    },
    automatedAccess: {
      permitted: false,
      identification: null,
      rateLimit: null,
      cache: { permitted: false, maximumSeconds: null },
    },
    retention: {
      rawEvidence: {
        disposition: 'prohibited' as const,
        maximumDays: null,
        deleteOnWithdrawal: true,
        basis: 'Fixture raw bytes are not retained.',
      },
      hashesAndMetadata: {
        disposition: 'retained' as const,
        maximumDays: 365,
        deleteOnWithdrawal: true,
        basis: 'Fixture evidence only.',
      },
      derivedArtifacts: {
        disposition: 'retained' as const,
        maximumDays: 365,
        deleteOnWithdrawal: true,
        basis: 'Fixture evidence only.',
      },
    },
    redistribution: { rawFieldsPermitted: false, publicDerivedOutputPermitted: false },
    attribution: { required: false, text: null, placement: null },
    restrictions: { geographic: [], commercial: [], audience: [] },
    fields: [
      {
        sourceField: 'games',
        normalizedField: 'games',
        uses: {
          archive_fact: 'allowed' as const,
          model_training: 'allowed' as const,
          derived_feature: 'allowed' as const,
          public_display: 'blocked' as const,
        },
        attributionRequired: false,
        notes: null,
      },
    ],
    conditions: [],
    rightsEvidenceIds: [`artifact:${digest('4')}`],
    termsEffectiveAt: '2026-08-01T00:00:00.000Z',
    termsExpireAt: '2027-08-01T00:00:00.000Z',
    withdrawalDuties: {
      stopCollection: true,
      stopNewDerivedWork: true,
      reassessPublishedOutputs: true,
      deletionInstructions: 'Delete fixture derivatives.',
      retainableAuditMaterial: 'Retain fixture hashes only.',
    },
    proposedAt: '2026-08-01T00:00:00.000Z',
    proposedBy: 'fixture-owner',
    proposalOrigin: 'human_authored' as const,
  };
  const rights = aflTradeSourceRightsProposalSchema.parse({
    rightsArtifactId: createAflTradeContentAddress('source-rights', rightsContent),
    content: rightsContent,
  });
  const decisionKey = 'fixture-admitted-model-rights';
  const gate = createAflTradeGateDecisionFixture({
    gate: 'gate_0a_permission_to_evaluate',
    environment,
    decisionKey,
    decidedAt: '2026-08-10T00:00:00.000Z',
    revalidateAt: '2027-08-01T00:00:00.000Z',
    affectedArtifacts: [{ kind: 'source_rights', artifactId: rights.rightsArtifactId }],
    scopeDimensions: [
      { name: 'source_rights_artifact', values: [rights.rightsArtifactId] },
      { name: 'competition', values: ['AFLM'] },
      { name: 'season', values: ['2026'] },
      { name: 'access_mechanism', values: ['manual_review'] },
      { name: 'geography', values: ['fixture'] },
      { name: 'commercial_context', values: ['fixture'] },
      { name: 'audience', values: ['internal_fixture'] },
      { name: 'operation', values: ['derived_feature_creation', 'model_training'] },
    ],
  });
  const gate2DecisionKey = 'fixture-admitted-model-corpus';
  const gate2 = createAflTradeGateDecisionFixture({
    gate: 'gate_2_corpus_lineage',
    environment,
    decisionKey: gate2DecisionKey,
    decidedAt: '2026-08-10T00:00:00.000Z',
    revalidateAt: '2027-08-01T00:00:00.000Z',
    affectedArtifacts: [
      { kind: 'corpus_manifest', artifactId: datasetCandidate.content.factualParent.corpusId },
      {
        kind: 'corpus_factual_lineage',
        artifactId: datasetCandidate.content.factualParent.corpusToCandidateLineageId,
      },
      {
        kind: 'factual_release',
        artifactId: datasetCandidate.content.factualParent.factualReleaseId,
      },
      {
        kind: 'factual_release_candidate',
        artifactId: datasetCandidate.content.factualParent.factualCandidateId,
      },
    ],
    scopeDimensions: [
      { name: 'scope', values: [datasetCandidate.content.scopeKey] },
      { name: 'competition', values: [datasetCandidate.content.competition] },
    ],
  });
  const request = {
    decisionKey,
    environment,
    rightsArtifactId: rights.rightsArtifactId,
    competition: 'AFLM',
    season: 2026,
    accessMechanism: 'manual_review' as const,
    capabilityId: null,
    geography: 'fixture',
    commercialContext: 'fixture',
    audience: 'internal_fixture',
    operations: ['derived_feature_creation', 'model_training'] as const,
    fieldUses: [
      { sourceField: 'games', use: 'derived_feature' as const },
      { sourceField: 'games', use: 'model_training' as const },
    ],
    rawRetentionDays: null,
    metadataRetentionDays: 365,
    cacheSeconds: null,
  };
  const derivationReceipt = createAflTradeGate0AReceipt(
    gate.ledger,
    rights,
    { ...request, evaluatedAt: datasetCreatedAt },
    datasetCreatedAt
  );
  const admissionEvaluationReceipt = createAflTradeGate0AReceipt(
    gate.ledger,
    rights,
    { ...request, evaluatedAt: admittedAt },
    admittedAt
  );
  const datasetId = datasetCandidate.datasetId;
  const admission = createAflTradeValuationDatasetAdmissionReceipt({
    schemaVersion: 'afl-trade-dataset-admission/v3',
    authorityBoundary: 'dataset_admission_only_no_model_fit_grade_publication_or_fantasy_ownership',
    publicationEligible: false,
    environment,
    admittedAt,
    datasetCreatedAt,
    datasetId,
    datasetSha256: datasetId.slice('dataset:'.length),
    factualReleaseId: datasetCandidate.content.factualParent.factualReleaseId,
    factualCandidateId: datasetCandidate.content.factualParent.factualCandidateId,
    sourceMemberSetSha256: datasetCandidate.content.factualParent.sourceMemberSetSha256,
    corpusId: datasetCandidate.content.factualParent.corpusId,
    corpusToCandidateLineageId: datasetCandidate.content.factualParent.corpusToCandidateLineageId,
    gate2Decision: {
      decisionId: gate2.ledger.decisions[0]!.decisionId,
      state: 'approved',
      effectiveAt: '2026-08-10T00:00:00.000Z',
      evaluatedAt: admittedAt,
      revalidateAt: '2027-08-01T00:00:00.000Z',
      pinnedCorpusId: datasetCandidate.content.factualParent.corpusId,
      pinnedCorpusToCandidateLineageId:
        datasetCandidate.content.factualParent.corpusToCandidateLineageId,
      pinnedFactualReleaseId: datasetCandidate.content.factualParent.factualReleaseId,
      pinnedFactualCandidateId: datasetCandidate.content.factualParent.factualCandidateId,
    },
    sourceRightsEvaluations: [
      {
        captureId: 'fixture-capture',
        sourceSnapshotId: `source-snapshot:${digest('b')}`,
        consumedFieldSetId: `consumed-field-set:${digest('c')}`,
        proposalId: rights.rightsArtifactId,
        derivationDecisionId: derivationReceipt.content.result.decisionId!,
        derivationEvaluationReceiptId: derivationReceipt.receiptId,
        derivationEvaluatedAt: derivationReceipt.content.request.evaluatedAt,
        admissionDecisionId: admissionEvaluationReceipt.content.result.decisionId!,
        admissionEvaluationReceiptId: admissionEvaluationReceipt.receiptId,
        admissionEvaluatedAt: admissionEvaluationReceipt.content.request.evaluatedAt,
        consumedFieldSetSha256: digest('d'),
        operations: ['derived_feature_creation', 'model_training'],
        fieldUses: ['derived_feature', 'model_training'],
        status: 'approved',
        termsValidThrough: '2027-08-01T00:00:00.000Z',
      },
    ],
    analyticalAuthorityReceiptId: `architecture-operation-receipt:${digest('e')}`,
    operationalAuthorizationReceiptId: `architecture-operation-receipt:${digest('f')}`,
  });
  return { datasetCandidate, admission };
}
