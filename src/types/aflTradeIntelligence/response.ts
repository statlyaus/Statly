import { z } from 'zod';

import {
  addAflTradeUniqueArrayIssue,
  aflTradeIsoDateTimeSchema,
  aflTradePublicationRefSchema,
  aflTradePublicWarningSchema,
  aflTradeScopeDescriptionSchema,
} from './shared';

export const aflTradeProjectionBuildIdSchema = z.string().regex(/^projection:[a-f0-9]{64}$/);

export const aflTradeConsistencyEnvelopeSchema = z
  .object({
    contractVersion: z.literal('afl-trade-value/v2'),
    selection: z.enum(['active', 'explicit_historical', 'none']),
    publication: aflTradePublicationRefSchema.nullable(),
    registryRevision: z.number().int().nonnegative(),
    projectionBuildId: aflTradeProjectionBuildIdSchema.nullable(),
    servedAt: aflTradeIsoDateTimeSchema,
    calculationAsOf: aflTradeIsoDateTimeSchema.nullable(),
    knowledgeCutoffAt: aflTradeIsoDateTimeSchema.nullable(),
    freshness: z.enum(['current', 'stale', 'withdrawn', 'unavailable']),
    supportedScope: z.array(aflTradeScopeDescriptionSchema).max(100),
    excludedScope: z.array(aflTradeScopeDescriptionSchema).max(100),
    warnings: z.array(aflTradePublicWarningSchema).max(20),
  })
  .strict()
  .superRefine((value, context) => {
    addAflTradeUniqueArrayIssue(
      value.supportedScope,
      context,
      'Supported scope entries must be unique.',
      ['supportedScope']
    );
    addAflTradeUniqueArrayIssue(
      value.excludedScope,
      context,
      'Excluded scope entries must be unique.',
      ['excludedScope']
    );
    const overlap = value.supportedScope.filter((entry) => value.excludedScope.includes(entry));
    if (overlap.length > 0) {
      context.addIssue({
        code: 'custom',
        path: ['excludedScope'],
        message: 'A scope cannot be both supported and excluded.',
      });
    }

    if (value.selection === 'none') {
      if (
        value.publication !== null ||
        value.projectionBuildId !== null ||
        value.calculationAsOf !== null ||
        value.knowledgeCutoffAt !== null ||
        value.freshness !== 'unavailable'
      ) {
        context.addIssue({
          code: 'custom',
          message: 'No-publication selection cannot contain publication calculation metadata.',
        });
      }
      return;
    }

    if (
      value.publication === null ||
      value.projectionBuildId === null ||
      value.calculationAsOf === null ||
      value.knowledgeCutoffAt === null
    ) {
      context.addIssue({
        code: 'custom',
        message: 'Selected publications require complete consistency metadata.',
      });
      return;
    }
    if (value.selection === 'active' && value.publication.state !== 'published') {
      context.addIssue({
        code: 'custom',
        path: ['publication', 'state'],
        message: 'The active selection must reference a published publication.',
      });
    }
    if (value.freshness === 'withdrawn' && value.publication.state !== 'withdrawn') {
      context.addIssue({
        code: 'custom',
        path: ['freshness'],
        message: 'Withdrawn freshness requires a withdrawn publication.',
      });
    }
    if (value.publication.state === 'withdrawn' && value.freshness !== 'withdrawn') {
      context.addIssue({
        code: 'custom',
        path: ['freshness'],
        message: 'A withdrawn publication must be served with withdrawn freshness.',
      });
    }
    const servedAt = Date.parse(value.servedAt);
    const calculationAsOf = Date.parse(value.calculationAsOf);
    const knowledgeCutoffAt = Date.parse(value.knowledgeCutoffAt);
    const publishedAt = Date.parse(value.publication.publishedAt);
    if (calculationAsOf > servedAt || publishedAt > servedAt) {
      context.addIssue({
        code: 'custom',
        path: ['servedAt'],
        message: 'A response cannot be served before its calculation or publication.',
      });
    }
    if (knowledgeCutoffAt > calculationAsOf) {
      context.addIssue({
        code: 'custom',
        path: ['knowledgeCutoffAt'],
        message: 'The publication knowledge cutoff cannot follow its calculation as-of time.',
      });
    }
  });

export type AflTradeConsistencyEnvelope = z.infer<typeof aflTradeConsistencyEnvelopeSchema>;
