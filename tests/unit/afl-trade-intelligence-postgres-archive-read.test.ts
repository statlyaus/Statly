import { describe, expect, it, vi } from 'vitest';

import type { AflTradePromotionBackedArchiveSelection } from '@/server/aflTradeIntelligence/outcomes/promotionBackedArchiveSelection';
import { sha256AflTradeCanonicalJson } from '@/server/aflTradeIntelligence/artifacts/contentAddress';
import {
  AFL_TRADE_PROMOTION_BACKED_PUBLIC_ARCHIVE_RECORD_SCHEMA_VERSION,
  type AflTradePromotionBackedPublicArchiveRecordInput,
} from '@/server/aflTradeIntelligence/outcomes/promotionBackedPublicArchiveContracts';
import { createPostgresAflTradePromotionBackedPublicArchiveReadRepository } from '@/server/aflTradeIntelligence/outcomes/postgresPromotionBackedPublicArchiveReadRepository';
import type { AflOutcomeSqlClient } from '@/server/aflTradeIntelligence/outcomes/postgresOutcomeReleaseRepository';

const hash = (value: string) => value.repeat(64);
const selection = {
  schemaVersion: 'afl-trade-promotion-backed-archive-selection/v1',
  registryRevision: 4,
  scopeKey: 'public-afl-draft-trade-outcomes',
  environment: 'production',
  competition: 'AFLM',
  validFromSeason: 2025,
  validThroughSeason: 2025,
  releaseId: `outcome-release:${hash('a')}`,
  projectionId: `outcome-projection:${hash('b')}`,
  publicArchiveId: `public-factual-archive:${hash('c')}`,
  factualCandidateId: `factual-release-candidate:${hash('d')}`,
  corpusId: `corpus:${hash('e')}`,
  lineageId: `corpus-factual-lineage:${hash('f')}`,
  gate2AdmissionId: `corpus-factual-lineage-admission:${hash('1')}`,
  gate2DecisionId: `gate-decision:${hash('2')}`,
  sourceMemberSetSha256: hash('3'),
  canonicalMemberSetSha256: hash('4'),
  publicRecordSetSha256: hash('5'),
  publicRecordCount: 7,
  effectiveThrough: '2025-12-31T00:00:00.000Z',
  publishedAt: '2026-01-01T00:00:00.000Z',
  capturedAt: '2026-01-01T00:01:00.000Z',
} satisfies AflTradePromotionBackedArchiveSelection;

const carlton = { clubId: 'club-carlton', name: 'Carlton', abbreviation: 'CARL' };
const fremantle = { clubId: 'club-fremantle', name: 'Fremantle', abbreviation: 'FRE' };
const transaction = {
  recordKind: 'transaction',
  recordId: 'event-version-1',
  eventId: 'trade-1',
  eventVersionId: 'event-version-1',
  seasonYear: 2025,
  occurredOn: '2025-10-09',
  officialName: '2025 Trade for Liam Reidy',
  transactionType: 'trade',
  parties: [
    { club: carlton, role: 'party', ordinal: 1 },
    { club: fremantle, role: 'party', ordinal: 2 },
  ],
} satisfies AflTradePromotionBackedPublicArchiveRecordInput;
describe('PostgreSQL AFL draft and trade archive reads', () => {
  it('keyset-pages every matching immutable archive record without truncation', async () => {
    const transactions = [1, 2, 3].map(
      (ordinal) =>
        ({
          ...transaction,
          recordId: `event-version-${ordinal}`,
          eventId: `trade-${ordinal}`,
          eventVersionId: `event-version-${ordinal}`,
          officialName: `Trade ${ordinal}`,
        }) satisfies AflTradePromotionBackedPublicArchiveRecordInput
    );
    const cursors: number[] = [];
    const client = {
      query: vi.fn(async (sql: string, params: readonly unknown[] = []) => {
        if (sql.includes('FROM outcome_public_factual_archive archive')) {
          return {
            rows: [
              {
                archive_id: selection.publicArchiveId,
                release_id: selection.releaseId,
                candidate_id: selection.factualCandidateId,
                corpus_id: selection.corpusId,
                environment: selection.environment,
                scope_key: selection.scopeKey,
                competition: selection.competition,
                source_member_set_sha256: selection.sourceMemberSetSha256,
                canonical_member_set_sha256: selection.canonicalMemberSetSha256,
                record_count: selection.publicRecordCount,
                record_set_sha256: selection.publicRecordSetSha256,
                status: 'approved',
                finalized_at: selection.publishedAt,
              },
            ],
          };
        }
        const afterOrdinal = Number(params[7]);
        cursors.push(afterOrdinal);
        const page = transactions.slice(afterOrdinal, afterOrdinal + 2);
        return {
          rows: page.map((record, index) => {
            const ordinal = afterOrdinal + index + 1;
            const canonicalRecordSha256 = hash('c');
            return {
              ordinal,
              record_json: {
                ordinal,
                canonicalRecordSha256,
                recordSha256: sha256AflTradeCanonicalJson({
                  schemaVersion: AFL_TRADE_PROMOTION_BACKED_PUBLIC_ARCHIVE_RECORD_SCHEMA_VERSION,
                  recordKind: record.recordKind,
                  canonicalRecordSha256,
                  record,
                }),
                record,
              },
            };
          }),
        };
      }),
    } as unknown as AflOutcomeSqlClient;
    const repository = createPostgresAflTradePromotionBackedPublicArchiveReadRepository({
      client,
      pageSize: 2,
    });

    await expect(
      repository.listAllRecords(selection, { recordKinds: ['transaction'] })
    ).resolves.toEqual(transactions);
    expect(cursors).toEqual([0, 2]);
  });
});
