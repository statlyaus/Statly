import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { seedLocalAflTradeOutcomeArchive } from '@/server/aflTradeIntelligence/development/postgresLocalOutcomeArchiveSeed';
import { createPostgresAflTradeGateDecisionLedgerRepository } from '@/server/aflTradeIntelligence/governance/postgresGateDecisionLedgerRepository';
import { createPgAflOutcomeSqlClient } from '@/server/aflTradeIntelligence/outcomes/pgOutcomeSqlClient';
import { createPostgresAflDraftTradeOutcomeReadService } from '@/server/aflTradeIntelligence/outcomes/postgresOutcomeProjectionReadRepository';
import { PostgresAflDraftTradeOutcomeRegistrySnapshotStore } from '@/server/aflTradeIntelligence/outcomes/postgresOutcomeReleaseRepository';
import { AFL_DRAFT_TRADE_PUBLIC_OUTCOME_SCOPE } from '@/server/aflTradeIntelligence/outcomes/outcomeReadService';
import { PostgresAflTradePromotionBackedGate2Repository } from '@/server/aflTradeIntelligence/outcomes/postgresPromotionBackedGate2Repository';
import { createPostgresAflTradePromotionBackedPublicArchiveReadRepository } from '@/server/aflTradeIntelligence/outcomes/postgresPromotionBackedPublicArchiveReadRepository';
import { createAflTradePromotionBackedArchiveSelector } from '@/server/aflTradeIntelligence/outcomes/promotionBackedArchiveSelection';
import { registerOutcomesSchema } from './outcomesSchemaHarness';

const { pool: outcomesPool } = registerOutcomesSchema('afl_local_seed', { max: 1 });

describe('local source-native AFL archive seed', () => {
  it('is idempotent and serves 783 local trades through the governed archive reader', async () => {
    const client = createPgAflOutcomeSqlClient(outcomesPool);
    const first = await seedLocalAflTradeOutcomeArchive(client);
    const replay = await seedLocalAflTradeOutcomeArchive(client);

    expect(first.idempotentReplay).toBe(false);
    expect(replay).toEqual({ ...first, idempotentReplay: true });

    const gateRepository = createPostgresAflTradeGateDecisionLedgerRepository(client);
    const registryStore = new PostgresAflDraftTradeOutcomeRegistrySnapshotStore(client);
    const gate2Repository = new PostgresAflTradePromotionBackedGate2Repository(client);
    const selector = createAflTradePromotionBackedArchiveSelector({
      loadRegistry: () => registryStore.load(),
      loadGateDecisionLedger: async () => (await gateRepository.load()).ledger,
      loadGate2Authority: (releaseId) => gate2Repository.loadCurrentAuthority(releaseId),
      expectedEnvironment: 'test_fixture',
      now: () => '2026-08-10T00:01:00.000Z',
    });
    const { selection } = await selector.capture(AFL_DRAFT_TRADE_PUBLIC_OUTCOME_SCOPE);
    if (selection === null) throw new Error('The seeded archive was not selected.');
    const archive = createPostgresAflTradePromotionBackedPublicArchiveReadRepository({ client });

    const transactions = (
      await archive.listAllRecords(selection, { recordKinds: ['transaction'] })
    ).filter((record) => record.recordKind === 'transaction' && record.transactionType === 'trade');
    const tradesIn = (year: number) =>
      transactions.filter(
        (record) => record.recordKind === 'transaction' && record.seasonYear === year
      );
    expect(transactions).toHaveLength(783);
    expect(tradesIn(2025)).toHaveLength(21);
    expect(tradesIn(1988)).toHaveLength(20);
    expect(tradesIn(1988)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ officialName: 'Synthetic local trade 1988-001' }),
      ])
    );

    const outcomeService = createPostgresAflDraftTradeOutcomeReadService({
      client,
      cursorSecret: Buffer.from('local-outcomes-integration-cursor-secret'),
      expectedEnvironment: 'test_fixture',
      loadSourceRightsDecisionLedger: async () => (await gateRepository.load()).ledger,
      now: () => '2026-08-09T10:00:00.000Z',
    });
    const outcomes = await outcomeService.list({
      scopeKey: AFL_DRAFT_TRADE_PUBLIC_OUTCOME_SCOPE,
      year: 2025,
      club: '',
      q: '',
      metric: null,
      status: null,
      limit: 25,
      cursor: null,
    });
    expect(outcomes).toMatchObject({
      items: [],
      page: { total: null, nextCursor: null },
      consistency: { selection: 'none', freshness: 'unavailable' },
    });

    const publicationCount = await outcomesPool.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count FROM outcome_valuation_active_publication`
    );
    expect(publicationCount.rows[0]?.count).toBe('0');
    const provenance = await outcomesPool.query<{ provider: string }>(
      `SELECT DISTINCT provider FROM outcome_source_capture ORDER BY provider`
    );
    const registry = await outcomesPool.query<{ registry: string }>(
      `SELECT registry_json::text AS registry FROM outcome_registry_head`
    );
    expect(provenance.rows).toEqual([{ provider: 'statly_local_fixture' }]);
    expect(registry.rows[0]?.registry).not.toMatch(/draftguru|official_afl|workbook/i);
    expect(first).toEqual(
      expect.objectContaining({
        releaseId: expect.stringMatching(/^outcome-release:/),
        projectionId: expect.stringMatching(/^outcome-projection:/),
        publicArchiveId: expect.stringMatching(/^public-factual-archive:/),
        corpusId: expect.stringMatching(/^corpus:/),
        sourceCandidateId: expect.stringMatching(/^external-reconciliation:/),
        promotionId: expect.stringMatching(/^external-canonical-promotion:/),
        archivedTradeCount: 783,
      })
    );
  }, 240_000);
});
