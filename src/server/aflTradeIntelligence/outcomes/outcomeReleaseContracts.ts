import { z } from 'zod';

import {
  AFL_DRAFT_TRADE_OUTCOME_PUBLIC_ASSET_BOUNDARY,
  aflDraftTradeOutcomeMetricDefinitionSchema,
  aflDraftTradeOutcomeSourceNativeIdSchema,
} from '@/types/aflDraftTradeOutcomes';

import { aflTradeArtifactRefSchema } from '../artifacts/artifactReference';
import {
  addAflTradeContentAddressIssue,
  aflTradeContentAddressedIdSchema,
  aflTradeSha256Schema,
  createAflTradeContentAddress,
} from '../artifacts/contentAddress';
import { AFL_TRADE_DECISION_ENVIRONMENTS } from '../governance/gateDecisionTypes';
import { aflTradeGate0AReceiptSchema } from '../source/gate0aReceipt';
import { aflTradeSourceRightsProposalSchema } from '../source/sourceRights';

const isoDateTimeSchema = z.iso.datetime({ offset: true });
const boundedScopeTextSchema = z.string().trim().min(1).max(500);

const metricDefinitionsSchema = z
  .array(aflDraftTradeOutcomeMetricDefinitionSchema)
  .min(1)
  .max(4)
  .superRefine((definitions, context) => {
    const metricCodes = definitions.map(({ metric }) => metric);
    const definitionIds = definitions.map(({ metricDefinitionId }) => metricDefinitionId);
    const registryVersions = definitions.map(({ metricRegistryVersion }) => metricRegistryVersion);
    if (new Set(metricCodes).size !== metricCodes.length) {
      context.addIssue({ code: 'custom', message: 'Metric codes must be unique.' });
    }
    if (new Set(definitionIds).size !== definitionIds.length) {
      context.addIssue({ code: 'custom', message: 'Metric definition IDs must be unique.' });
    }
    if (new Set(registryVersions).size !== 1) {
      context.addIssue({ code: 'custom', message: 'One release must use one metric registry.' });
    }
    if (metricCodes.some((metric, index) => index > 0 && metricCodes[index - 1] > metric)) {
      context.addIssue({ code: 'custom', message: 'Metric definitions must be sorted by code.' });
    }
  });

const sourceRightsBindingSchema = z
  .object({
    sourceUseBoundary: z
      .literal('private_derived_feature_and_model_training_no_public_release')
      .optional(),
    sourceSnapshotId: aflTradeContentAddressedIdSchema('source-snapshot'),
    sourceRightsArtifactId: aflTradeContentAddressedIdSchema('source-rights'),
    gateDecisionId: aflTradeContentAddressedIdSchema('gate-decision'),
    sourceRightsProposal: aflTradeSourceRightsProposalSchema,
    gate0aReceipt: aflTradeGate0AReceiptSchema,
    consumedSourceFields: z.array(z.string().trim().min(1).max(200)).min(1).max(1000),
  })
  .strict()
  .superRefine((binding, context) => {
    const { request, result } = binding.gate0aReceipt.content;
    const privateModeling = binding.sourceUseBoundary !== undefined;
    const requiredOperations = privateModeling
      ? (['raw_evidence_retention', 'derived_feature_creation', 'model_training'] as const)
      : (['raw_evidence_retention', 'public_derived_output', 'public_fact_display'] as const);
    if (
      result.status !== 'mechanically_eligible' ||
      result.decisionId !== binding.gateDecisionId ||
      binding.sourceRightsProposal.rightsArtifactId !== binding.sourceRightsArtifactId ||
      request.rightsArtifactId !== binding.sourceRightsArtifactId ||
      result.rightsArtifactId !== binding.sourceRightsArtifactId
    ) {
      context.addIssue({
        code: 'custom',
        path: ['gate0aReceipt'],
        message: 'The Gate 0A receipt must approve this exact source-rights binding.',
      });
    }
    const consumedFields = binding.consumedSourceFields;
    const evaluatedFields = [...new Set(request.fieldUses.map(({ sourceField }) => sourceField))];
    if (
      new Set(consumedFields).size !== consumedFields.length ||
      consumedFields.some((field, index) => index > 0 && consumedFields[index - 1] > field) ||
      consumedFields.length !== evaluatedFields.length ||
      consumedFields.some((field) => !evaluatedFields.includes(field))
    ) {
      context.addIssue({
        code: 'custom',
        path: ['consumedSourceFields'],
        message: 'Consumed source fields must be unique, sorted, and exactly match the receipt.',
      });
    }
    if (requiredOperations.some((operation) => !request.operations.includes(operation))) {
      context.addIssue({
        code: 'custom',
        path: ['gate0aReceipt', 'content', 'request', 'operations'],
        message: 'Public releases require raw retention, derived output, and fact display rights.',
      });
    }
    const expectedUses = privateModeling
      ? (['derived_feature', 'model_training'] as const)
      : (['public_display'] as const);
    const expectedFieldUses = consumedFields.flatMap((sourceField) =>
      expectedUses.map((use) => `${sourceField}\u0000${use}`)
    );
    const actualFieldUses = request.fieldUses
      .map(({ sourceField, use }) => `${sourceField}\u0000${use}`)
      .sort();
    if (
      actualFieldUses.length !== expectedFieldUses.length ||
      actualFieldUses.some((value, index) => value !== expectedFieldUses.sort()[index]) ||
      (privateModeling &&
        request.operations.some(
          (operation) =>
            operation === 'public_derived_output' || operation === 'public_fact_display'
        ))
    ) {
      context.addIssue({
        code: 'custom',
        path: ['gate0aReceipt', 'content', 'request', 'fieldUses'],
        message: privateModeling
          ? 'Every consumed field must have exact private derived-feature and model-training uses.'
          : 'Every consumed field must have exactly one public-display use.',
      });
    }
  });

const sourceRightsBindingsSchema = z
  .array(sourceRightsBindingSchema)
  .min(1)
  .max(500)
  .superRefine((bindings, context) => {
    const snapshotIds = bindings.map(({ sourceSnapshotId }) => sourceSnapshotId);
    if (new Set(snapshotIds).size !== snapshotIds.length) {
      context.addIssue({ code: 'custom', message: 'Source snapshots must be bound exactly once.' });
    }
    if (
      snapshotIds.some(
        (sourceSnapshotId, index) => index > 0 && snapshotIds[index - 1] > sourceSnapshotId
      )
    ) {
      context.addIssue({ code: 'custom', message: 'Source-rights bindings must be sorted.' });
    }
  });

export const AFL_DRAFT_TRADE_OUTCOME_RELEASE_SCHEMA_VERSION =
  'afl-draft-trade-outcome-release/v1' as const;
export const AFL_DRAFT_TRADE_OUTCOME_FACTUAL_RELEASE_SCHEMA_VERSION =
  'afl-draft-trade-outcome-release/v2' as const;

export const aflDraftTradeOutcomeReleaseManifestContentSchema = z
  .object({
    schemaVersion: z.literal(AFL_DRAFT_TRADE_OUTCOME_RELEASE_SCHEMA_VERSION),
    publicAssetBoundary: z.literal(AFL_DRAFT_TRADE_OUTCOME_PUBLIC_ASSET_BOUNDARY),
    environment: z.enum(AFL_TRADE_DECISION_ENVIRONMENTS),
    scopeKey: aflDraftTradeOutcomeSourceNativeIdSchema,
    createdAt: isoDateTimeSchema,
    effectiveThrough: isoDateTimeSchema,
    archiveDatasetId: aflTradeContentAddressedIdSchema('archive-dataset'),
    sourceSnapshotSetId: aflTradeContentAddressedIdSchema('source-snapshot-set'),
    outcomeEvaluationSetId: aflTradeContentAddressedIdSchema('outcome-evaluation'),
    acquisitionSpellRuleId: aflTradeContentAddressedIdSchema('acquisition-spell-rule'),
    metricRegistryVersion: aflDraftTradeOutcomeSourceNativeIdSchema,
    metricDefinitions: metricDefinitionsSchema,
    sourceRightsBindings: sourceRightsBindingsSchema,
    reconciliationReportArtifact: aflTradeArtifactRefSchema,
    exceptionReportArtifact: aflTradeArtifactRefSchema,
    supportedScope: z.array(boundedScopeTextSchema).max(100),
    excludedScope: z.array(boundedScopeTextSchema).max(100),
    outcomeRecordCount: z.number().int().nonnegative(),
    exceptionCount: z.number().int().nonnegative(),
    unresolvedIdentityCount: z.number().int().nonnegative(),
    unresolvedLineageCount: z.number().int().nonnegative(),
  })
  .strict()
  .superRefine((content, context) => {
    if (Date.parse(content.effectiveThrough) > Date.parse(content.createdAt)) {
      context.addIssue({
        code: 'custom',
        path: ['createdAt'],
        message: 'A release candidate cannot predate its evidence cutoff.',
      });
    }
    if (
      content.metricDefinitions.some(
        ({ metricRegistryVersion }) => metricRegistryVersion !== content.metricRegistryVersion
      )
    ) {
      context.addIssue({
        code: 'custom',
        path: ['metricDefinitions'],
        message: 'Every metric definition must belong to the declared registry.',
      });
    }
    if (
      Date.parse(content.reconciliationReportArtifact.createdAt) > Date.parse(content.createdAt) ||
      Date.parse(content.exceptionReportArtifact.createdAt) > Date.parse(content.createdAt)
    ) {
      context.addIssue({
        code: 'custom',
        path: ['createdAt'],
        message: 'A release candidate cannot predate its validation evidence.',
      });
    }
    if (
      content.sourceRightsBindings.some(
        ({ gate0aReceipt }) =>
          gate0aReceipt.content.request.environment !== content.environment ||
          Date.parse(gate0aReceipt.content.request.evaluatedAt) > Date.parse(content.createdAt) ||
          Date.parse(gate0aReceipt.content.recordedAt) > Date.parse(content.createdAt)
      )
    ) {
      context.addIssue({
        code: 'custom',
        path: ['sourceRightsBindings'],
        message: 'Every Gate 0A receipt must match the release environment and predate it.',
      });
    }
    if (new Set(content.supportedScope).size !== content.supportedScope.length) {
      context.addIssue({
        code: 'custom',
        path: ['supportedScope'],
        message: 'Scope must be unique.',
      });
    }
    if (new Set(content.excludedScope).size !== content.excludedScope.length) {
      context.addIssue({
        code: 'custom',
        path: ['excludedScope'],
        message: 'Scope must be unique.',
      });
    }
    const excludedScope = new Set(content.excludedScope);
    if (content.supportedScope.some((scope) => excludedScope.has(scope))) {
      context.addIssue({
        code: 'custom',
        path: ['excludedScope'],
        message: 'Supported and excluded scope must not overlap.',
      });
    }
  });

export const aflDraftTradeOutcomeReleaseManifestSchema = z
  .object({
    releaseId: aflTradeContentAddressedIdSchema('outcome-release'),
    content: aflDraftTradeOutcomeReleaseManifestContentSchema,
  })
  .strict()
  .superRefine((release, context) => {
    addAflTradeContentAddressIssue('outcome-release', release.releaseId, release.content, context, [
      'releaseId',
    ]);
  });

export const aflDraftTradeOutcomeFactualReleaseManifestContentSchema = z
  .object({
    ...aflDraftTradeOutcomeReleaseManifestContentSchema.shape,
    schemaVersion: z.literal(AFL_DRAFT_TRADE_OUTCOME_FACTUAL_RELEASE_SCHEMA_VERSION),
    factualCandidateSchemaVersion: z.literal('afl-trade-factual-release-candidate/v3'),
    sourceMemberSetSha256: aflTradeSha256Schema,
  })
  .strict()
  .superRefine((release, context) => {
    const {
      factualCandidateSchemaVersion: _candidateSchemaVersion,
      sourceMemberSetSha256: _sourceMemberSetSha256,
      ...legacyFields
    } = release;
    const legacyCompatible = aflDraftTradeOutcomeReleaseManifestContentSchema.safeParse({
      ...legacyFields,
      schemaVersion: AFL_DRAFT_TRADE_OUTCOME_RELEASE_SCHEMA_VERSION,
    });
    if (!legacyCompatible.success) {
      context.addIssue({
        code: 'custom',
        message: 'Factual release must satisfy every legacy release evidence invariant.',
      });
    }
  });

export const aflDraftTradeOutcomeFactualReleaseManifestSchema = z
  .object({
    releaseId: aflTradeContentAddressedIdSchema('outcome-release'),
    content: aflDraftTradeOutcomeFactualReleaseManifestContentSchema,
  })
  .strict()
  .superRefine((release, context) => {
    addAflTradeContentAddressIssue('outcome-release', release.releaseId, release.content, context, [
      'releaseId',
    ]);
  });

export type AflDraftTradeOutcomeReleaseManifest = z.infer<
  typeof aflDraftTradeOutcomeReleaseManifestSchema
>;
export type AflDraftTradeOutcomeFactualReleaseManifest = z.infer<
  typeof aflDraftTradeOutcomeFactualReleaseManifestSchema
>;
export function createAflDraftTradeOutcomeReleaseManifest(
  content: z.input<typeof aflDraftTradeOutcomeReleaseManifestContentSchema>
): AflDraftTradeOutcomeReleaseManifest {
  const parsedContent = aflDraftTradeOutcomeReleaseManifestContentSchema.parse(content);
  return aflDraftTradeOutcomeReleaseManifestSchema.parse({
    releaseId: createAflTradeContentAddress('outcome-release', parsedContent),
    content: parsedContent,
  });
}

export function createAflDraftTradeOutcomeFactualReleaseManifest(
  content: z.input<typeof aflDraftTradeOutcomeFactualReleaseManifestContentSchema>
): AflDraftTradeOutcomeFactualReleaseManifest {
  const parsedContent = aflDraftTradeOutcomeFactualReleaseManifestContentSchema.parse(content);
  return aflDraftTradeOutcomeFactualReleaseManifestSchema.parse({
    releaseId: createAflTradeContentAddress('outcome-release', parsedContent),
    content: parsedContent,
  });
}
