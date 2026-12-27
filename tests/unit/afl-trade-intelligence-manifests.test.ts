import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import {
  createAflTradeCanonicalJsonArtifactRef,
  doesAflTradeArtifactRefMatchCanonicalJson,
} from '@/server/aflTradeIntelligence/artifacts/artifactReference';
import { aflTradeDatasetManifestSchema } from '@/server/aflTradeIntelligence/artifacts/datasetManifest';
import { createAflTradeContentAddress } from '@/server/aflTradeIntelligence/artifacts/contentAddress';

const digest = (character: string) => character.repeat(64);

function artifact(character: string, createdAt = '2026-08-01T00:00:00.000Z') {
  const contentSha256 = digest(character);
  return {
    artifactId: `artifact:${contentSha256}`,
    contentSha256,
    storageUri: `artifact://sha256/${contentSha256}`,
    mediaType: 'application/json',
    byteLength: 1024,
    createdAt,
  };
}

function datasetContent() {
  return {
    schemaVersion: 'afl-trade-dataset/v1' as const,
    environment: 'test_fixture' as const,
    createdAt: '2026-08-04T00:00:00.000Z',
    corpusId: `corpus:${digest('1')}`,
    gate2DecisionId: `gate-decision:${digest('2')}`,
    sourceRegisterIds: ['fixture-source-v1'],
    knowledgeCutoffAt: '2026-08-03T00:00:00.000Z',
    effectiveFrom: '2021-01-01T00:00:00.000Z',
    effectiveTo: '2026-01-01T00:00:00.000Z',
    rowCount: 1000,
    includedCohorts: ['resolved-fixture-assets'],
    excludedCohorts: ['unresolved-fixture-assets'],
    featureDefinitionArtifacts: [artifact('3')],
    featureSchemaArtifact: artifact('4'),
    targetDefinitionArtifact: artifact('5'),
    splitAssignmentArtifact: artifact('6'),
    datasetArtifact: artifact('7'),
  };
}

function dataset(content = datasetContent()) {
  return aflTradeDatasetManifestSchema.parse({
    datasetId: createAflTradeContentAddress('dataset', content),
    content,
  });
}

describe('AFL trade-intelligence canonical JSON artifact references', () => {
  it('uses canonical JSON digests and UTF-8 byte lengths for non-ASCII content', () => {
    const value = { note: 'Kulin Nation 🏉', club: 'Walyalup' };
    const canonicalJson = '{"club":"Walyalup","note":"Kulin Nation 🏉"}';
    const expectedDigest = createHash('sha256').update(canonicalJson, 'utf8').digest('hex');

    const reference = createAflTradeCanonicalJsonArtifactRef(value, '2026-08-01T00:00:00.000Z');

    expect(reference).toEqual({
      artifactId: `artifact:${expectedDigest}`,
      contentSha256: expectedDigest,
      storageUri: `artifact://sha256/${expectedDigest}`,
      mediaType: 'application/json',
      byteLength: Buffer.byteLength(canonicalJson, 'utf8'),
      createdAt: '2026-08-01T00:00:00.000Z',
    });
    expect(doesAflTradeArtifactRefMatchCanonicalJson(reference, value)).toBe(true);
  });

  it('treats reordered object keys as the same canonical JSON bytes', () => {
    const first = {
      zeta: 'last',
      nested: { second: 2, first: 1 },
      alpha: 'first',
    };
    const reordered = {
      alpha: 'first',
      nested: { first: 1, second: 2 },
      zeta: 'last',
    };
    const createdAt = '2026-08-01T00:00:00.000Z';
    const reference = createAflTradeCanonicalJsonArtifactRef(first, createdAt);

    expect(createAflTradeCanonicalJsonArtifactRef(reordered, createdAt)).toEqual(reference);
    expect(doesAflTradeArtifactRefMatchCanonicalJson(reference, reordered)).toBe(true);
  });

  it('rejects tampered digest, identity, URI, media type, byte length, and payload', () => {
    const payload = { schemaVersion: 'fixture/v1', label: 'canonical' };
    const reference = createAflTradeCanonicalJsonArtifactRef(payload, '2026-08-01T00:00:00.000Z');
    const alternateDigest = 'f'.repeat(64);
    const tamperedReferences = [
      { ...reference, contentSha256: alternateDigest },
      { ...reference, artifactId: `artifact:${alternateDigest}` },
      { ...reference, storageUri: `artifact://sha256/${alternateDigest}` },
      { ...reference, mediaType: 'application/octet-stream' },
      { ...reference, byteLength: reference.byteLength + 1 },
    ];

    for (const tampered of tamperedReferences) {
      expect(doesAflTradeArtifactRefMatchCanonicalJson(tampered, payload)).toBe(false);
    }
    expect(
      doesAflTradeArtifactRefMatchCanonicalJson(reference, { ...payload, label: 'tampered' })
    ).toBe(false);
  });

  it('returns false for cyclic, hostile, and revoked references or payloads', () => {
    const payload = { kind: 'fixture' };
    const reference = createAflTradeCanonicalJsonArtifactRef(payload, '2026-08-01T00:00:00.000Z');
    const cyclic: { self?: unknown } = {};
    cyclic.self = cyclic;
    const hostileReference = new Proxy(
      {},
      {
        get() {
          throw new Error('hostile reference');
        },
      }
    );
    const hostilePayload = new Proxy(
      {},
      {
        getPrototypeOf() {
          throw new Error('hostile payload');
        },
      }
    );
    const revokedReference = Proxy.revocable(reference, {});
    const revokedPayload = Proxy.revocable(payload, {});
    revokedReference.revoke();
    revokedPayload.revoke();

    expect(doesAflTradeArtifactRefMatchCanonicalJson(reference, cyclic)).toBe(false);
    expect(doesAflTradeArtifactRefMatchCanonicalJson(hostileReference, payload)).toBe(false);
    expect(doesAflTradeArtifactRefMatchCanonicalJson(reference, hostilePayload)).toBe(false);
    expect(doesAflTradeArtifactRefMatchCanonicalJson(revokedReference.proxy, payload)).toBe(false);
    expect(doesAflTradeArtifactRefMatchCanonicalJson(reference, revokedPayload.proxy)).toBe(false);
  });

  it('rejects construction with an invalid creation timestamp', () => {
    expect(() =>
      createAflTradeCanonicalJsonArtifactRef({ valid: true }, 'not-a-timestamp')
    ).toThrow();
  });
});

describe('AFL trade-intelligence dataset manifest', () => {
  it('rejects a cohort included and excluded by the same dataset', () => {
    const content = datasetContent();
    content.excludedCohorts = [...content.excludedCohorts, content.includedCohorts[0]];

    expect(
      aflTradeDatasetManifestSchema.safeParse({
        datasetId: createAflTradeContentAddress('dataset', content),
        content,
      }).success
    ).toBe(false);
  });

  it('rejects dataset content altered after hashing', () => {
    const featureDataset = dataset();

    expect(
      aflTradeDatasetManifestSchema.safeParse({
        ...featureDataset,
        content: { ...featureDataset.content, rowCount: 999 },
      }).success
    ).toBe(false);
  });
});
