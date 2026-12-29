import { describe, expect, it } from 'vitest';

import {
  aflTradeConsistencyEnvelopeSchema,
  type AflTradeConsistencyEnvelope,
} from '@/types/aflTradeIntelligence';

const publication = {
  publicationId: `publication:${'a'.repeat(64)}`,
  state: 'published' as const,
  valuationBundleId: `valuation-bundle:${'b'.repeat(64)}`,
  valueUnitId: 'contribution-above-replacement-v1',
  publishedAt: '2026-01-01T12:00:00.000Z',
};

function consistency(): AflTradeConsistencyEnvelope {
  return {
    contractVersion: 'afl-trade-value/v2' as const,
    selection: 'active' as const,
    publication,
    registryRevision: 8,
    projectionBuildId: `projection:${'c'.repeat(64)}`,
    servedAt: '2026-01-02T00:00:00.000Z',
    calculationAsOf: '2026-01-01T13:00:00.000Z',
    knowledgeCutoffAt: '2026-01-01T11:00:00.000Z',
    freshness: 'current' as const,
    supportedScope: ['Fabricated AFL trades with resolved identities'],
    excludedScope: ['Unresolved fabricated trade assets'],
    warnings: [],
  };
}

function noPublicationConsistency(): AflTradeConsistencyEnvelope {
  return {
    contractVersion: 'afl-trade-value/v2' as const,
    selection: 'none' as const,
    publication: null,
    registryRevision: 0,
    projectionBuildId: null,
    servedAt: '2026-01-02T00:00:00.000Z',
    calculationAsOf: null,
    knowledgeCutoffAt: null,
    freshness: 'unavailable' as const,
    supportedScope: [],
    excludedScope: [],
    warnings: [],
  };
}

describe('AFL trade-intelligence response contracts', () => {
  it('accepts active and no-publication consistency envelopes from the public barrel', () => {
    expect(aflTradeConsistencyEnvelopeSchema.parse(consistency()).selection).toBe('active');
    expect(aflTradeConsistencyEnvelopeSchema.parse(noPublicationConsistency()).selection).toBe(
      'none'
    );
  });

  it('requires content-addressed projection build identities', () => {
    expect(
      aflTradeConsistencyEnvelopeSchema.safeParse({
        ...consistency(),
        projectionBuildId: 'projection:fixture-v1',
      }).success
    ).toBe(false);
    expect(
      aflTradeConsistencyEnvelopeSchema.safeParse({
        ...consistency(),
        projectionBuildId: `projection:${'A'.repeat(64)}`,
      }).success
    ).toBe(false);
  });

  it('requires the v2 bundle publication identity instead of legacy single-model metadata', () => {
    expect(
      aflTradeConsistencyEnvelopeSchema.safeParse({
        ...consistency(),
        contractVersion: 'afl-trade-value/v1',
      }).success
    ).toBe(false);

    const {
      valuationBundleId: _valuationBundleId,
      valueUnitId: _valueUnitId,
      ...legacyBase
    } = publication;
    expect(
      aflTradeConsistencyEnvelopeSchema.safeParse({
        ...consistency(),
        publication: {
          ...legacyBase,
          modelId: 'afl-contribution-model',
          modelVersion: '1.0.0',
          datasetId: `dataset:${'b'.repeat(64)}`,
        },
      }).success
    ).toBe(false);
  });

  it('requires active selection to reference a published publication', () => {
    expect(
      aflTradeConsistencyEnvelopeSchema.safeParse({
        ...consistency(),
        publication: { ...publication, state: 'superseded' },
      }).success
    ).toBe(false);
  });

  it('rejects calculation metadata when no publication is selected', () => {
    expect(
      aflTradeConsistencyEnvelopeSchema.safeParse({
        ...noPublicationConsistency(),
        projectionBuildId: `projection:${'d'.repeat(64)}`,
      }).success
    ).toBe(false);
  });

  it('serves after calculation/publication and calculates after the knowledge cutoff', () => {
    expect(
      aflTradeConsistencyEnvelopeSchema.safeParse({
        ...consistency(),
        servedAt: '2025-12-01T00:00:00.000Z',
      }).success
    ).toBe(false);
    expect(
      aflTradeConsistencyEnvelopeSchema.safeParse({
        ...consistency(),
        knowledgeCutoffAt: '2026-01-01T14:00:00.000Z',
      }).success
    ).toBe(false);
  });

  it('rejects duplicate or overlapping public scope declarations', () => {
    expect(
      aflTradeConsistencyEnvelopeSchema.safeParse({
        ...consistency(),
        supportedScope: ['same-scope', 'same-scope'],
      }).success
    ).toBe(false);
    expect(
      aflTradeConsistencyEnvelopeSchema.safeParse({
        ...consistency(),
        supportedScope: ['same-scope'],
        excludedScope: ['same-scope'],
      }).success
    ).toBe(false);
  });

  it('serves a withdrawn publication only with withdrawn freshness', () => {
    const withdrawn = {
      ...consistency(),
      selection: 'explicit_historical',
      publication: { ...publication, state: 'withdrawn' },
      freshness: 'withdrawn',
    };
    expect(aflTradeConsistencyEnvelopeSchema.safeParse(withdrawn).success).toBe(true);
    expect(
      aflTradeConsistencyEnvelopeSchema.safeParse({ ...withdrawn, freshness: 'current' }).success
    ).toBe(false);
  });
});
