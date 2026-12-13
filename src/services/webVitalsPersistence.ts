import { logger } from '@/lib/logger';
import type { WebVitalName, WebVitalNavigationType } from '@/lib/webVitalsContract';

// Lightweight interfaces to avoid explicit any and to support optional deps
type BulkWriterLike = { create: (ref: unknown, data: unknown) => void; close: () => Promise<void> };
type PgPoolLike = { query: (sql: string, params?: unknown[]) => Promise<unknown> };
export type WebVitalRecord = {
  name: WebVitalName;
  value: number;
  rating: 'good' | 'needs-improvement' | 'poor';
  delta?: number;
  id: string;
  navigationType?: WebVitalNavigationType;
  sessionId: string;
  timestamp: number; // epoch ms
  url: string; // sanitized origin + pathname
  sessionIdHash: string; // privacy-friendly hash for logs
  userAgent: string;
};

export interface WebVitalsWriter {
  write: (record: WebVitalRecord) => Promise<void>;
  writeMany?: (records: WebVitalRecord[]) => Promise<void>;
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Type guard for Firestore BulkWriter support
function supportsBulkWriter(db: unknown): db is { bulkWriter: () => BulkWriterLike } {
  if (typeof db !== 'object' || db === null) return false;
  const maybe = db as { bulkWriter?: unknown };
  return typeof maybe.bulkWriter === 'function';
}

function createFirestoreWriter(): WebVitalsWriter {
  const collectionName = process.env.METRICS_COLLECTION || 'analytics_web_vitals';
  // Loaded on first write: importing Firebase Admin throws without a project id, and that must not
  // stop the worker from starting, or a Postgres-backed worker from running at all.
  const getAdminDb = async () => (await import('@/lib/firebaseAdmin')).adminDb;

  async function write(record: WebVitalRecord) {
    const day = new Date(record.timestamp).toISOString().slice(0, 10); // YYYY-MM-DD
    const adminDb = await getAdminDb();
    await adminDb.collection(collectionName).add({
      ...record,
      day,
      createdAt: new Date(),
    });
  }

  return {
    async write(record: WebVitalRecord) {
      // Simple retry with exponential backoff
      let attempt = 0;
      const maxAttempts = Number(process.env.METRICS_WRITE_RETRIES || 3);
      let lastErr: unknown;
      while (attempt < maxAttempts) {
        try {
          await write(record);
          return;
        } catch (err) {
          lastErr = err;
          attempt += 1;
          const backoff = Math.min(2000, 100 * 2 ** attempt);
          logger.warn('Firestore write failed, retrying', {
            attempt,
            backoff,
            error: err instanceof Error ? err.message : String(err),
          });
          await sleep(backoff);
        }
      }
      logger.error('Firestore write failed after retries', {
        error: lastErr instanceof Error ? lastErr.message : String(lastErr),
      });
      throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
    },
    async writeMany(records: WebVitalRecord[]) {
      if (records.length === 0) return;
      // If BulkWriter is available, use it; otherwise parallel writes
      const adminDb = await getAdminDb();
      const bulkWriter = supportsBulkWriter(adminDb) ? adminDb.bulkWriter() : null;
      if (bulkWriter) {
        for (const r of records) {
          const day = new Date(r.timestamp).toISOString().slice(0, 10);
          const ref = adminDb.collection(collectionName).doc();
          bulkWriter.create(ref, { ...r, day, createdAt: new Date() });
        }
        await bulkWriter.close();
        return;
      }
      await Promise.all(records.map((r) => write(r)));
    },
  };
}

function createTimescaleWriter(): WebVitalsWriter {
  let pool: PgPoolLike | undefined; // lazy
  let poolPromise: Promise<PgPoolLike> | undefined;
  const init = async (): Promise<PgPoolLike> => {
    if (pool) return pool;
    if (!poolPromise) {
      poolPromise = (async () => {
        const pgModuleName = 'pg';
        const mod = (await import(pgModuleName)) as unknown as {
          Pool: new (opts?: unknown) => PgPoolLike;
        };
        const { Pool } = mod;
        pool = new Pool({
          connectionString: process.env.TIMESCALE_URL || process.env.DATABASE_URL,
          max: Number(process.env.TIMESCALE_POOL_MAX || 10),
        });
        return pool;
      })().catch((err) => {
        poolPromise = undefined;
        throw err;
      });
    }
    return poolPromise;
  };

  const singleSql =
    'INSERT INTO web_vitals (ts, session_id_hash, name, value, rating, delta, id, nav_type, url, user_agent) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)';

  return {
    async write(record: WebVitalRecord) {
      const p = await init();
      await p.query(singleSql, [
        new Date(record.timestamp),
        record.sessionIdHash,
        record.name,
        record.value,
        record.rating,
        record.delta ?? null,
        record.id,
        record.navigationType ?? null,
        record.url,
        record.userAgent,
      ]);
    },
    async writeMany(records: WebVitalRecord[]) {
      if (records.length === 0) return;
      const p = await init();
      const cols = [
        'ts',
        'session_id_hash',
        'name',
        'value',
        'rating',
        'delta',
        'id',
        'nav_type',
        'url',
        'user_agent',
      ];
      const values: unknown[] = [];
      const placeholders: string[] = [];
      records.forEach((r, i) => {
        const base = i * cols.length;
        placeholders.push(
          `(${Array.from({ length: cols.length }, (_, j) => `$${base + j + 1}`).join(',')})`
        );
        values.push(
          new Date(r.timestamp),
          r.sessionIdHash,
          r.name,
          r.value,
          r.rating,
          r.delta ?? null,
          r.id,
          r.navigationType ?? null,
          r.url,
          r.userAgent
        );
      });
      const sql = `INSERT INTO web_vitals (${cols.join(',')}) VALUES ${placeholders.join(',')}`;
      await p.query(sql, values);
    },
  };
}

export function getWebVitalsWriter(): WebVitalsWriter {
  const backend = (process.env.METRICS_BACKEND || 'firestore').toLowerCase();
  try {
    if (backend === 'timescale' || backend === 'timescaledb' || backend === 'postgres') {
      return createTimescaleWriter();
    }
    return createFirestoreWriter();
  } catch (err) {
    logger.error('Falling back to Firestore web-vitals writer', {
      backend,
      error: err instanceof Error ? err.message : String(err),
    });
    return createFirestoreWriter();
  }
}

export interface WebVitalsBatcher {
  add: (record: WebVitalRecord) => Promise<void>;
  flush: () => Promise<void>;
}

export function createWebVitalsBatcher(writer: WebVitalsWriter): WebVitalsBatcher {
  const batchSize = Number(process.env.METRICS_BATCH_SIZE || 50);
  const intervalMs = Number(process.env.METRICS_BATCH_INTERVAL_MS || 1000);
  const buffer: WebVitalRecord[] = [];
  let timer: NodeJS.Timeout | null = null;
  let inFlight: Promise<void> | null = null;

  // Overlapping callers share the write in flight rather than returning early, so flush() can wait
  // for records a timer flush has already taken off the buffer.
  function doFlush(): Promise<void> {
    if (!inFlight) {
      inFlight = drainBuffer().finally(() => {
        inFlight = null;
      });
    }
    return inFlight;
  }

  async function drainBuffer() {
    if (buffer.length === 0) return;
    const toWrite = buffer.splice(0, buffer.length);

    const writeBatch = async (records: WebVitalRecord[]) => {
      if (writer.writeMany) {
        await writer.writeMany(records);
      } else {
        await Promise.all(records.map((r) => writer.write(r)));
      }
    };

    try {
      await writeBatch(toWrite);
    } catch (err) {
      logger.error('Batch write failed', {
        error: err instanceof Error ? err.message : String(err),
        size: toWrite.length,
      });

      const maxRetries = Number(process.env.METRICS_BATCH_RETRIES ?? 3);
      const baseDelay = Number(process.env.METRICS_BATCH_RETRY_BASE_MS ?? 150);
      let success = false;
      let lastError: unknown = err;

      for (let attempt = 1; attempt <= maxRetries; attempt++) {
        const backoff = Math.min(5000, baseDelay * 2 ** (attempt - 1));
        const jitter = Math.floor(Math.random() * 100);
        logger.warn('Retrying batch write', { attempt, backoff, jitter, size: toWrite.length });
        await sleep(backoff + jitter);
        try {
          await writeBatch(toWrite);
          success = true;
          break;
        } catch (err2) {
          lastError = err2;
          logger.warn('Batch write retry failed', {
            attempt,
            error: err2 instanceof Error ? err2.message : String(err2),
          });
        }
      }

      if (!success) {
        logger.error('Batch write failed after retries; data may be lost', {
          attempts: maxRetries,
          size: toWrite.length,
        });
        throw lastError instanceof Error ? lastError : new Error(String(lastError));
      }
    }
  }

  function schedule() {
    if (timer) return;
    timer = setTimeout(() => {
      timer = null;
      void doFlush().catch(() => undefined);
    }, intervalMs);
  }

  return {
    async add(record: WebVitalRecord) {
      buffer.push(record);
      if (buffer.length >= batchSize) {
        await doFlush();
      }
      if (buffer.length > 0) {
        schedule();
      }
    },
    async flush() {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      // Keep draining until nothing is buffered or in flight, so records added during a write are kept.
      while (inFlight || buffer.length > 0) {
        await doFlush();
      }
    },
  };
}
