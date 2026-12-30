import { z } from 'zod';

import { aflTradePublicIdSchema } from './aflTradeIntelligence/shared';

export const AFL_DRAFT_TRADE_OUTCOME_PUBLIC_ASSET_BOUNDARY =
  'source_native_afl_assets_no_user_or_fantasy_ownership' as const;

export const AFL_DRAFT_TRADE_OUTCOME_METRICS = [
  'games',
  'goals',
  'coaches_votes',
  'brownlow_votes',
] as const;

const aflDraftTradeOutcomeMetricSchema = z.enum(AFL_DRAFT_TRADE_OUTCOME_METRICS);
export const aflDraftTradeOutcomeSourceNativeIdSchema = aflTradePublicIdSchema.superRefine(
  (identifier, context) => {
    if (
      /^(?:user|fantasy|league|roster|membership|member|owner|firebase)(?:[._:-]|$)/i.test(
        identifier
      )
    ) {
      context.addIssue({
        code: 'custom',
        message: 'A public AFL outcome identifier cannot identify fantasy or user-owned state.',
      });
    }
  }
);

export const aflDraftTradeOutcomeMetricDefinitionSchema = z
  .object({
    metricDefinitionId: z.string().regex(/^metric-definition:[a-f0-9]{64}$/),
    metricRegistryVersion: aflDraftTradeOutcomeSourceNativeIdSchema,
    metric: aflDraftTradeOutcomeMetricSchema,
    label: z.string().trim().min(1).max(80),
    unit: z.string().trim().min(1).max(80),
    description: z.string().trim().min(1).max(500),
    comparisonBasis: z.string().trim().min(1).max(500),
  })
  .strict();

export type AflDraftTradeOutcomeMetricDefinition = z.infer<
  typeof aflDraftTradeOutcomeMetricDefinitionSchema
>;
