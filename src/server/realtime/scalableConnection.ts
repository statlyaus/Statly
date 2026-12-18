import { Redis, Cluster } from 'ioredis';

import { logger } from '../../lib/logger';
import { shouldDisableRedisClients } from '../../lib/redisConfig';

import type {
  Redis as IORedisClient,
  Cluster as IORedisCluster,
  ClusterOptions,
  RedisOptions,
} from 'ioredis';

// Lightweight interface describing the methods we use from ioredis clients
type RedisLike = { ping: () => Promise<string>; quit: () => Promise<void> };

interface ScalableRedisConfig {
  cluster?: {
    nodes: Array<{ host: string; port: number }>;
    options?: Record<string, unknown>;
  };
  standalone?: {
    host: string;
    port: number;
    username?: string;
    password?: string;
    db?: number;
    tls?: Record<string, unknown>;
  };
  poolSize?: number;
  maxRetries?: number;
  retryDelayOnFailover?: number;
  enableHealthCheck?: boolean;
  healthCheckIntervalMs?: number;
}

interface ConnectionHealth {
  isHealthy: boolean;
  lastCheck: Date;
  consecutiveFailures: number;
  latency?: number;
  error?: string;
}

const TRANSIENT_REDIS_ERROR_CODES = new Set(['ECONNRESET', 'EPIPE', 'ETIMEDOUT']);
export const TRANSIENT_REDIS_ERROR_ESCALATION_THRESHOLD = 3;
export const REDIS_HEALTH_CHECK_ERROR_ESCALATION_THRESHOLD = 2;

export function isTransientRedisSocketError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const code = (err as NodeJS.ErrnoException).code;
  if (typeof code === 'string' && TRANSIENT_REDIS_ERROR_CODES.has(code)) {
    return true;
  }
  return /\b(ECONNRESET|EPIPE|ETIMEDOUT)\b/.test(err.message);
}

/**
 * Logs transient Redis socket resets as `warn` while `ioredis` reconnects, and escalates to
 * `error` (forwarding the `Error` instance to Sentry) after `threshold` consecutive failures
 * without a `ready` event — or immediately for non-transient errors.
 */
export function createTransientRedisErrorLogger(
  threshold = TRANSIENT_REDIS_ERROR_ESCALATION_THRESHOLD
): {
  logError: (message: string, err: Error, context?: Record<string, unknown>) => void;
  reset: () => void;
} {
  let consecutiveTransientErrors = 0;

  return {
    logError(message, err, context = {}) {
      const code = (err as NodeJS.ErrnoException).code;
      if (isTransientRedisSocketError(err)) {
        consecutiveTransientErrors += 1;
        const meta = {
          ...context,
          ...(code ? { code } : {}),
          consecutiveTransientErrors,
        };
        if (consecutiveTransientErrors < threshold) {
          logger.warn(message, { ...meta, error: err.message });
          return;
        }
        logger.error(message, err, meta);
        return;
      }

      consecutiveTransientErrors = 0;
      logger.error(message, err, { ...context, ...(code ? { code } : {}) });
    },
    reset() {
      consecutiveTransientErrors = 0;
    },
  };
}

function isNextProductionBuild(): boolean {
  return shouldDisableRedisClients();
}

function createDisabledRedisClient(): IORedisClient {
  const client = {
    status: 'end',
    ping: async () => 'PONG',
    publish: async () => 0,
    psubscribe: async () => 0,
    subscribe: async () => 0,
    on: () => client,
    quit: async () => undefined,
    disconnect: () => undefined,
    duplicate: () => client,
  };

  return client as unknown as IORedisClient;
}

class ScalableRedisConnection {
  private static instance: ScalableRedisConnection | undefined;

  // Per-role ioredis clients (created lazily)
  private publisherClient?: IORedisClient | IORedisCluster;
  private workerClient?: IORedisClient | IORedisCluster;
  private queueEventsClient?: IORedisClient | IORedisCluster;
  private genericClient?: IORedisClient | IORedisCluster;
  private subscriberClient?: IORedisClient | IORedisCluster; // dedicated Pub/Sub client

  private healthStatus: ConnectionHealth;
  private healthCheckInterval?: ReturnType<typeof setInterval>;
  private healthChecksStarted = false;
  private clientForHealth?: RedisLike;
  private connectionType: 'cluster' | 'standalone';

  private constructor() {
    this.healthStatus = {
      isHealthy: false,
      lastCheck: new Date(),
      consecutiveFailures: 0,
    };

    this.connectionType = process.env.REDIS_CLUSTER_NODES ? 'cluster' : 'standalone';

    // Validate minimum configuration
    if (this.connectionType === 'cluster' && !process.env.REDIS_CLUSTER_NODES) {
      throw new Error('REDIS_CLUSTER_NODES is required for cluster mode');
    }
    if (this.connectionType === 'standalone' && !process.env.REDIS_HOST && !process.env.REDIS_URL) {
      logger.warn('REDIS_HOST and REDIS_URL not set, defaulting to localhost');
    }
    // Do NOT create any clients here — creation is lazy via getters
  }

  /**
   * Build the configuration object from environment variables.
   * Made static and public so tests can call it without creating the singleton.
   */
  static buildScalableRedisConfig(): ScalableRedisConfig {
    const clusterNodesRaw = process.env.REDIS_CLUSTER_NODES;
    const cluster = clusterNodesRaw
      ? (() => {
          try {
            return {
              nodes: JSON.parse(clusterNodesRaw) as Array<{ host: string; port: number }>,
              options: {
                enableOfflineQueue: false,
                retryDelayOnFailover: 100,
                lazyConnect: true,
                enableReadyCheck: true,
                // BullMQ requires maxRetriesPerRequest=null; set in RedisOptions where it's allowed
                redisOptions: {
                  family: 4,
                  keepAlive: 30000,
                  connectTimeout: 10000,
                  commandTimeout: 5000,
                  maxRetriesPerRequest: null,
                },
              },
            } as ScalableRedisConfig['cluster'];
          } catch (error) {
            logger.error('Invalid REDIS_CLUSTER_NODES JSON', {
              value: clusterNodesRaw,
              error: error instanceof Error ? error.message : String(error),
            });
            throw new Error('Failed to parse REDIS_CLUSTER_NODES configuration');
          }
        })()
      : undefined;

    const parsedUrl = (() => {
      const rawUrl = process.env.REDIS_URL?.trim();
      if (!rawUrl) return null;
      try {
        const url = new URL(rawUrl);
        if (url.protocol !== 'redis:' && url.protocol !== 'rediss:') {
          logger.warn('Unsupported REDIS_URL protocol; ignoring REDIS_URL', {
            protocol: url.protocol,
          });
          return null;
        }
        const pathnameDb = url.pathname.replace(/^\/+/, '');
        const parsedDb = pathnameDb.length > 0 ? Number(pathnameDb) : undefined;
        return {
          host: url.hostname || undefined,
          port: url.port ? Number(url.port) : undefined,
          username: url.username ? decodeURIComponent(url.username) : undefined,
          password: url.password ? decodeURIComponent(url.password) : undefined,
          db:
            parsedDb !== undefined && Number.isInteger(parsedDb) && parsedDb >= 0
              ? parsedDb
              : undefined,
          tls: url.protocol === 'rediss:' ? {} : undefined,
        };
      } catch (error) {
        logger.warn('Invalid REDIS_URL; falling back to REDIS_HOST/REDIS_PORT', {
          error: error instanceof Error ? error.message : String(error),
        });
        return null;
      }
    })();

    const standalone = {
      host: process.env.REDIS_HOST ?? parsedUrl?.host ?? 'localhost',
      port: process.env.REDIS_PORT ? Number(process.env.REDIS_PORT) : (parsedUrl?.port ?? 6379),
      username: process.env.REDIS_USERNAME ?? parsedUrl?.username,
      password: process.env.REDIS_PASSWORD ?? parsedUrl?.password,
      db: process.env.REDIS_DB ? Number(process.env.REDIS_DB) : parsedUrl?.db,
      ...(parsedUrl?.tls ? { tls: parsedUrl.tls } : {}),
    };

    // Parse health check interval from env, accepting ms or seconds for small values
    const defaultIntervalMs = 30_000;
    const rawInterval = process.env.REDIS_HEALTH_CHECK_INTERVAL;
    let healthCheckIntervalMs = defaultIntervalMs;
    if (rawInterval && rawInterval.trim().length > 0) {
      const n = Number(rawInterval);
      if (!Number.isNaN(n) && n > 0) {
        healthCheckIntervalMs = n >= 1000 ? Math.round(n) : Math.round(n * 1000);
      } else {
        // Support units: "30s", "5000ms", "1m"
        const match = rawInterval.match(/^(\d+(?:\.\d+)?)(ms|s|m)?$/i);
        if (match) {
          const value = parseFloat(match[1]);
          const unit = match[2]?.toLowerCase() || 'ms';
          const multipliers: Record<string, number> = { ms: 1, s: 1000, m: 60000 };
          healthCheckIntervalMs = Math.round(value * (multipliers[unit] ?? 1));
        } else {
          logger.warn('Invalid REDIS_HEALTH_CHECK_INTERVAL; falling back to default 30s', {
            value: rawInterval,
          });
        }
      }
    }

    return {
      cluster,
      standalone,
      poolSize: Number(process.env.REDIS_POOL_SIZE) || 10,
      maxRetries: Number(process.env.REDIS_MAX_RETRIES) || 3,
      retryDelayOnFailover: Number(process.env.REDIS_RETRY_DELAY) || 100,
      enableHealthCheck: !isNextProductionBuild() && process.env.REDIS_HEALTH_CHECK !== 'false',
      healthCheckIntervalMs,
    } as ScalableRedisConfig;
  }

  static getInstance(): ScalableRedisConnection {
    if (!ScalableRedisConnection.instance) {
      ScalableRedisConnection.instance = new ScalableRedisConnection();
    }
    return ScalableRedisConnection.instance;
  }

  static async shutdownInstance(): Promise<void> {
    const instance = ScalableRedisConnection.instance;
    if (!instance) {
      return;
    }

    await instance.shutdown();
    if (ScalableRedisConnection.instance === instance) {
      ScalableRedisConnection.instance = undefined;
    }
  }

  private createClientInstance(
    role: 'publisher' | 'worker' | 'queueEvents' | 'generic' | 'subscriber'
  ): IORedisClient | IORedisCluster {
    if (isNextProductionBuild()) {
      return createDisabledRedisClient();
    }

    const config = ScalableRedisConnection.buildScalableRedisConfig();
    const isBlockingRole = role === 'worker' || role === 'queueEvents';
    const commandTimeout = isBlockingRole ? undefined : 5000;

    if (config.cluster) {
      logger.info(`Creating Redis cluster client for role=${role}`, {
        nodeCount: config.cluster.nodes.length,
        poolSize: config.poolSize,
      });

      const nodes = config.cluster.nodes.map((n) => ({ host: n.host, port: n.port }));

      const clusterOptions: ClusterOptions = {
        ...(config.cluster.options ?? {}),
        slotsRefreshTimeout: 2000,
        clusterRetryStrategy: (times: number) => {
          const delay = Math.min(times * 50, 2000);
          logger.warn(`Redis cluster retry attempt ${times}, delaying ${delay}ms`);
          return delay;
        },
        redisOptions: {
          ...(((config.cluster.options as Record<string, unknown>)?.redisOptions as Record<
            string,
            unknown
          >) ?? {}),
          maxRetriesPerRequest: null,
          lazyConnect: true,
          connectTimeout: 10000,
          keepAlive: 30000,
          ...(commandTimeout ? { commandTimeout } : {}),
        },
      };

      const cluster = new Cluster(nodes, clusterOptions);
      const errorLogger = createTransientRedisErrorLogger();
      cluster.on('ready', () => errorLogger.reset());
      cluster.on('error', (err: Error) => {
        errorLogger.logError(`Redis Cluster error (role=${role})`, err);
      });

      this.setupHealthAndHandlers(cluster);
      return cluster as unknown as IORedisCluster;
    }

    // Standalone client
    const standalone = config.standalone ?? {
      host: 'localhost',
      port: 6379,
      db: 0,
    };

    logger.info(`Creating Redis standalone client for role=${role}`, {
      host: standalone.host,
      port: standalone.port,
      db: standalone.db,
      poolSize: config.poolSize,
    });

    const redisOptions: RedisOptions = {
      host: standalone.host,
      port: standalone.port,
      username: standalone.username,
      password: standalone.password,
      db: standalone.db,
      ...(standalone.tls ? { tls: standalone.tls } : {}),
      // BullMQ requires this to be null
      maxRetriesPerRequest: null,
      lazyConnect: true,
      family: 4,
      keepAlive: 30000,
      connectTimeout: 10000,
      enableAutoPipelining: true,
      ...(commandTimeout ? { commandTimeout } : {}),
    };

    const client = new Redis(redisOptions);
    const errorLogger = createTransientRedisErrorLogger();
    client.on('ready', () => errorLogger.reset());
    client.on('error', (err: Error) => {
      errorLogger.logError(`Redis client error (role=${role})`, err);
    });

    this.setupHealthAndHandlers(client);
    return client as unknown as IORedisClient;
  }

  // Attach health-handling and common wiring for a newly created client. Starts health checks once.
  private setupHealthAndHandlers(client: IORedisClient | IORedisCluster) {
    // Use the first client created as the health-check target
    if (!this.healthChecksStarted) {
      const preferredClient = (this.workerClient ?? client) as unknown as RedisLike;
      this.clientForHealth = preferredClient;
      // Start periodic health checks only if enabled in config
      const cfg = ScalableRedisConnection.buildScalableRedisConfig();
      if (cfg.enableHealthCheck) {
        void this.initializeHealthChecks();
        this.healthChecksStarted = true;
        logger.info('Health checks initialized', {
          role:
            preferredClient === (this.workerClient as unknown as RedisLike) ? 'worker' : 'other',
        });
      }
    }
  }

  // Role-specific lazy getters
  getPublisherClient(): IORedisClient | IORedisCluster {
    if (!this.publisherClient) {
      this.publisherClient = this.createClientInstance('publisher');
    }
    return this.publisherClient;
  }

  getWorkerClient(): IORedisClient | IORedisCluster {
    if (!this.workerClient) {
      this.workerClient = this.createClientInstance('worker');
    }
    return this.workerClient;
  }

  getQueueEventsClient(): IORedisClient | IORedisCluster {
    if (!this.queueEventsClient) {
      this.queueEventsClient = this.createClientInstance('queueEvents');
    }
    return this.queueEventsClient;
  }

  getSubscriberClient(): IORedisClient | IORedisCluster {
    if (!this.subscriberClient) {
      this.subscriberClient = this.createClientInstance('subscriber');
    }
    return this.subscriberClient;
  }

  // Generic getter for places still using a single client
  getConnection(): IORedisClient | IORedisCluster {
    if (!this.genericClient) {
      this.genericClient = this.createClientInstance('generic');
    }
    return this.genericClient;
  }

  // Resolve interval from config (env-driven) with validation and sensible default
  private resolveHealthCheckIntervalMs(): number {
    const cfg = ScalableRedisConnection.buildScalableRedisConfig();
    const ms = cfg.healthCheckIntervalMs;
    if (typeof ms === 'number' && Number.isFinite(ms) && ms > 0) {
      return Math.round(ms);
    }
    return 30_000; // default 30s
  }

  private async initializeHealthChecks(): Promise<void> {
    if (!this.clientForHealth) return;

    const intervalMs = this.resolveHealthCheckIntervalMs();

    // Initial health check (non-blocking)
    try {
      await this.performHealthCheck();
    } catch (error) {
      logger.warn('Initial health check failed', {
        error: error instanceof Error ? error.message : String(error),
      });
    }

    // Set up periodic health checks based on resolved interval
    this.healthCheckInterval = setInterval(() => {
      void this.performHealthCheck();
    }, intervalMs);
    this.healthCheckInterval.unref?.();

    logger.info('Redis health checks initialized', {
      intervalMs,
      intervalSeconds: Math.round(intervalMs / 1000),
      enabled: true,
    });
  }

  private async performHealthCheck(): Promise<void> {
    const start = Date.now();

    try {
      if (!this.clientForHealth) throw new Error('No Redis client available for health checks');
      await this.clientForHealth.ping();

      const latency = Date.now() - start;

      this.healthStatus = {
        isHealthy: true,
        lastCheck: new Date(),
        consecutiveFailures: 0,
        latency,
      };
    } catch (error) {
      this.healthStatus = {
        isHealthy: false,
        lastCheck: new Date(),
        consecutiveFailures: this.healthStatus.consecutiveFailures + 1,
        error: error instanceof Error ? error.message : 'Unknown error',
      };

      if (this.healthStatus.consecutiveFailures < REDIS_HEALTH_CHECK_ERROR_ESCALATION_THRESHOLD) {
        logger.warn('Redis health check failed', {
          consecutiveFailures: this.healthStatus.consecutiveFailures,
          error: this.healthStatus.error,
        });
      } else {
        logger.error('Redis health check failed', error, {
          consecutiveFailures: this.healthStatus.consecutiveFailures,
          ...(error instanceof Error ? {} : { error: this.healthStatus.error }),
        });
      }
    }
  }

  getHealthStatus(): ConnectionHealth {
    return { ...this.healthStatus };
  }

  async forceHealthCheck(): Promise<ConnectionHealth> {
    await this.performHealthCheck();
    return this.getHealthStatus();
  }

  async healthCheck(): Promise<{ healthy: boolean; latency?: number; error?: string }> {
    const healthStatus = await this.forceHealthCheck();
    return {
      healthy: healthStatus.isHealthy,
      latency: healthStatus.latency,
      error: healthStatus.error,
    };
  }

  async shutdown(): Promise<void> {
    logger.info('Shutting down Redis connection manager');

    if (this.healthCheckInterval) {
      clearInterval(this.healthCheckInterval);
      this.healthCheckInterval = undefined;
    }

    const closeIfExists = async (c?: IORedisClient | IORedisCluster, role?: string) => {
      if (!c) return;
      try {
        const r = c as unknown as RedisLike;
        await r.quit();
      } catch (err) {
        logger.warn('Error closing Redis client', {
          role,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    };

    await Promise.allSettled([
      closeIfExists(this.publisherClient, 'publisher'),
      closeIfExists(this.workerClient, 'worker'),
      closeIfExists(this.queueEventsClient, 'queueEvents'),
      closeIfExists(this.genericClient, 'generic'),
      closeIfExists(this.subscriberClient, 'subscriber'),
    ]);

    logger.info('Redis connection manager shutdown complete');
  }
}

// Exports
export { ScalableRedisConnection };
export const buildScalableRedisConfig = ScalableRedisConnection.buildScalableRedisConfig;

// Role-specific convenience getters — prefer these over calling getInstance() in call sites
export function getPublisherClient(): IORedisClient | IORedisCluster {
  return ScalableRedisConnection.getInstance().getPublisherClient();
}
export function getWorkerClient(): IORedisClient | IORedisCluster {
  return ScalableRedisConnection.getInstance().getWorkerClient();
}
export function getQueueEventsClient(): IORedisClient | IORedisCluster {
  return ScalableRedisConnection.getInstance().getQueueEventsClient();
}
export function getSubscriberClient(): IORedisClient | IORedisCluster {
  return ScalableRedisConnection.getInstance().getSubscriberClient();
}
export function getRedisConnection(): IORedisClient | IORedisCluster {
  return ScalableRedisConnection.getInstance().getConnection();
}

// Default export kept for backward-compatibility
export default getRedisConnection;
