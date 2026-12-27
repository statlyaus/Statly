import 'server-only';

import { Pool } from 'pg';

import { createPostgresDraftTradeReadRepository } from '@/lib/draftTrades/postgres';
import type { DraftTradeReadRepository } from '@/lib/draftTrades/read';

import { createPostgresAflTradeGateDecisionLedgerRepository } from '../governance/postgresGateDecisionLedgerRepository';
import {
  createAflDraftHistoryReadService,
  type AflDraftHistoryReadService,
} from '../outcomes/draftHistoryReadService';
import { assertOutcomeDatabaseIdentity } from '../outcomes/outcomeDatabaseIdentity';
import type { AflDraftTradeOutcomeReadService } from '../outcomes/outcomeReadService';
import { createPgAflOutcomeSqlClient } from '../outcomes/pgOutcomeSqlClient';
import { createAflTradePromotionBackedArchiveSelector } from '../outcomes/promotionBackedArchiveSelection';
import { createPostgresAflDraftHistoryRepository } from '../outcomes/postgresDraftHistoryReadRepository';
import { PostgresAflTradePromotionBackedGate2Repository } from '../outcomes/postgresPromotionBackedGate2Repository';
import { createPostgresAflTradePromotionBackedPublicArchiveReadRepository } from '../outcomes/postgresPromotionBackedPublicArchiveReadRepository';
import { createPostgresAflDraftTradeOutcomeReadService } from '../outcomes/postgresOutcomeProjectionReadRepository';
import { PostgresAflDraftTradeOutcomeRegistrySnapshotStore } from '../outcomes/postgresOutcomeReleaseRepository';
import { aflDraftTradePrePublicationOutcomeReadService } from '../outcomes/prePublicationOutcomeReadService';
import {
  aflTradePrePublicationMethodologyReadService,
  type AflTradeMethodologyReadService,
} from '../publication/methodologyReadService';
import { aflTradePrePublicationValueReadService } from '../publication/prePublicationValueReadService';
import type { AflTradeValueReadService } from '../publication/valueReadService';
import { parseAflTradePublicReadConfig, type AflTradePublicReadConfig } from './publicReadConfig';

export interface AflTradePublicReadRuntime {
  readonly mode: 'disabled' | 'postgres';
  readonly outcomeReadService: AflDraftTradeOutcomeReadService;
  readonly valueReadService: AflTradeValueReadService;
  readonly methodologyReadService: AflTradeMethodologyReadService;
  readonly archiveReadRepository: DraftTradeReadRepository;
  readonly draftHistoryReadService: AflDraftHistoryReadService;
  close(): Promise<void>;
}

type PostgresConfig = Extract<AflTradePublicReadConfig, { mode: 'postgres' }>;

type GlobalWithLocalOutcomePool = typeof globalThis & {
  __statlyAflTradeLocalOutcomePool?: Pool;
};

export function createAflTradePublicReadPoolOptions(config: PostgresConfig): {
  readonly connectionString: string;
  readonly max?: number;
} {
  return config.environment === 'test_fixture'
    ? { connectionString: config.databaseUrl, max: 1 }
    : { connectionString: config.databaseUrl };
}

async function createPostgresRuntime(config: PostgresConfig): Promise<AflTradePublicReadRuntime> {
  const globalWithLocalPool = globalThis as GlobalWithLocalOutcomePool;
  const ownsPool = config.environment !== 'test_fixture';
  const pool = ownsPool
    ? new Pool(createAflTradePublicReadPoolOptions(config))
    : (globalWithLocalPool.__statlyAflTradeLocalOutcomePool ??= new Pool(
        createAflTradePublicReadPoolOptions(config)
      ));
  try {
    const client = createPgAflOutcomeSqlClient(pool);
    // Fail closed before serving anything if the URL points at a database that is not this
    // application's outcomes database at the schema format this code reads.
    await assertOutcomeDatabaseIdentity(client);
    const gateRepository = createPostgresAflTradeGateDecisionLedgerRepository(client);
    const now = () => new Date().toISOString();
    const factualRegistryStore = new PostgresAflDraftTradeOutcomeRegistrySnapshotStore(client);
    const gate2Repository = new PostgresAflTradePromotionBackedGate2Repository(client);
    const promotionArchiveSelector = createAflTradePromotionBackedArchiveSelector({
      loadRegistry: () => factualRegistryStore.load(),
      loadGateDecisionLedger: async () => (await gateRepository.load()).ledger,
      loadGate2Authority: (releaseId) => gate2Repository.loadCurrentAuthority(releaseId),
      expectedEnvironment: config.environment,
      now,
    });
    const publicArchiveRepository =
      createPostgresAflTradePromotionBackedPublicArchiveReadRepository({ client });
    const archiveReadRepository = createPostgresDraftTradeReadRepository({
      archiveSelector: promotionArchiveSelector,
      archiveRepository: publicArchiveRepository,
    });

    return {
      mode: 'postgres',
      outcomeReadService: createPostgresAflDraftTradeOutcomeReadService({
        client,
        cursorSecret: config.cursorSecret,
        expectedEnvironment: config.environment,
        loadSourceRightsDecisionLedger: async () => (await gateRepository.load()).ledger,
        now,
      }),
      valueReadService: aflTradePrePublicationValueReadService,
      methodologyReadService: aflTradePrePublicationMethodologyReadService,
      archiveReadRepository,
      draftHistoryReadService: createAflDraftHistoryReadService({
        archiveSelector: promotionArchiveSelector,
        repository: createPostgresAflDraftHistoryRepository({
          archiveRepository: publicArchiveRepository,
        }),
        now,
      }),
      async close() {
        if (ownsPool) await pool.end();
      },
    };
  } catch (error) {
    await pool.end();
    if (!ownsPool && globalWithLocalPool.__statlyAflTradeLocalOutcomePool === pool) {
      delete globalWithLocalPool.__statlyAflTradeLocalOutcomePool;
    }
    throw error;
  }
}

const disabledRuntime: AflTradePublicReadRuntime = Object.freeze({
  mode: 'disabled',
  outcomeReadService: aflDraftTradePrePublicationOutcomeReadService,
  valueReadService: aflTradePrePublicationValueReadService,
  methodologyReadService: aflTradePrePublicationMethodologyReadService,
  archiveReadRepository: {
    async listTradesByYear() {
      return [];
    },
    async listYears() {
      return [];
    },
    async getById() {
      return null;
    },
    async listRefsByClub() {
      return [];
    },
    async listClubs() {
      return [];
    },
    async searchTrades() {
      return [];
    },
    async releaseAvailability() {
      return 'no_active_release' as const;
    },
  },
  draftHistoryReadService: createAflDraftHistoryReadService({
    archiveSelector: {
      async capture() {
        return {
          registryRevision: 0,
          selection: null,
          unavailabilityReason: 'no_active_release',
        };
      },
    },
    repository: {
      async listYears() {
        throw new Error('No approved AFL draft-history release is active.');
      },
      async readYear() {
        throw new Error('No approved AFL draft-history release is active.');
      },
    },
  }),
  async close() {},
});

export async function createAflTradePublicReadRuntime(
  config: AflTradePublicReadConfig,
  dependencies: {
    createPostgres?: (config: PostgresConfig) => Promise<AflTradePublicReadRuntime>;
  } = {}
): Promise<AflTradePublicReadRuntime> {
  if (config.mode === 'disabled') return disabledRuntime;
  return (dependencies.createPostgres ?? createPostgresRuntime)(config);
}

export function createAflTradePublicReadRuntimeLoader(input: {
  loadConfig: () => AflTradePublicReadConfig;
  createRuntime: (config: AflTradePublicReadConfig) => Promise<AflTradePublicReadRuntime>;
}) {
  let current: Promise<AflTradePublicReadRuntime> | null = null;
  return {
    async get() {
      if (current !== null) return current;
      const starting = input.createRuntime(input.loadConfig());
      current = starting;
      try {
        return await starting;
      } catch (error) {
        if (current === starting) current = null;
        throw error;
      }
    },
    async shutdown() {
      const running = current;
      current = null;
      if (running !== null) await (await running).close();
    },
  };
}

const processRuntime = createAflTradePublicReadRuntimeLoader({
  loadConfig: () => parseAflTradePublicReadConfig(process.env),
  createRuntime: createAflTradePublicReadRuntime,
});

export const getPublicAflTradeReadRuntime = () => processRuntime.get();
export const shutdownPublicAflTradeReadRuntime = () => processRuntime.shutdown();
