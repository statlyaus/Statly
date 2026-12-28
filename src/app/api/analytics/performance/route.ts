import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { logger } from '@/lib/logger';
import { countRateLimitHit, getTrustedClientIp } from '@/lib/rateLimit';
import { isRedisConfigured } from '@/lib/redisConfig';
import { WEB_VITAL_NAMES, WEB_VITAL_NAVIGATION_TYPES } from '@/lib/webVitalsContract';
import crypto from 'node:crypto';
import { getPublisherClient } from '@/server/realtime/scalableConnection';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

const RATE_LIMIT_WINDOW_SECONDS = 60;
const RATE_LIMIT_MAX_REQUESTS = 60;

// Allowed metric names and navigation types
const MetricNameEnum = z.enum(WEB_VITAL_NAMES);
const NavigationTypeEnum = z.enum(WEB_VITAL_NAVIGATION_TYPES);

const performanceMetricSchema = z.object({
  name: MetricNameEnum,
  value: z.number().finite(),
  rating: z.enum(['good', 'needs-improvement', 'poor']),
  delta: z.number().finite().optional(),
  id: z.string().min(1).max(128),
  navigationType: NavigationTypeEnum.optional(),
  sessionId: z.string().min(1).max(128),
  timestamp: z
    .number()
    .int()
    .refine((ts) => Number.isFinite(ts), { message: 'timestamp must be finite' })
    .refine((ts) => Math.abs(Date.now() - ts) < 1000 * 60 * 60 * 24 * 7, {
      message: 'timestamp too far from current time',
    }),
  url: z.string().url(),
});

const DEDUP_TTL_MS = Number(process.env.METRICS_DEDUP_TTL_MS || 2 * 60 * 1000);
const DEDUP_MAX_SIZE = Number(process.env.METRICS_DEDUP_MAX_SIZE || 10_000);

/** The metrics this process has seen, with when it may forget each one. */
const recentIds = new Map<string, number>();

function seenInThisProcess(key: string): boolean {
  const now = Date.now();
  if ((recentIds.get(key) ?? 0) > now) return true;
  recentIds.set(key, now + DEDUP_TTL_MS);
  if (recentIds.size > DEDUP_MAX_SIZE) {
    for (const [id, expiresAt] of recentIds) if (expiresAt <= now) recentIds.delete(id);
    for (const id of recentIds.keys()) {
      if (recentIds.size <= DEDUP_MAX_SIZE) break;
      recentIds.delete(id);
    }
  }
  return false;
}

// Redis tells other instances; without it, each instance ignores only its own duplicates.
async function isDuplicateKey(key: string): Promise<boolean> {
  if (seenInThisProcess(key)) return true;
  if (!isRedisConfigured()) return false;
  try {
    const claimed = await getPublisherClient().set(
      `metrics:dedup:${key}`,
      '1',
      'PX',
      DEDUP_TTL_MS,
      'NX'
    );
    return claimed === null;
  } catch (e) {
    logger.warn('Distributed de-dup unavailable; falling back to local', {
      error: e instanceof Error ? e.message : String(e),
    });
    return false;
  }
}

function cleanUrl(raw: string): string {
  try {
    const u = new URL(raw);
    return `${u.origin}${u.pathname}`; // strip query/hash
  } catch {
    return 'invalid-url';
  }
}

function noStore(json: unknown, init?: ResponseInit) {
  return NextResponse.json(json, {
    ...init,
    headers: {
      'cache-control': 'no-store',
      ...(init?.headers ?? {}),
    },
  });
}

function getRequestOrigin(req: NextRequest): string | undefined {
  const o = req.headers.get('origin') ?? req.headers.get('referer');
  if (!o) return undefined;
  try {
    return new URL(o).origin;
  } catch {
    return undefined;
  }
}

function isOriginAllowed(req: NextRequest): boolean {
  const declared = process.env.METRICS_ALLOWED_ORIGINS || process.env.NEXT_PUBLIC_APP_ORIGIN || '';
  if (!declared) return true; // nothing configured -> allow
  const allowed = declared
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const incoming = getRequestOrigin(req);
  if (!incoming) return false;
  return allowed.includes(incoming);
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const contentType = request.headers.get('content-type') || '';
  if (!contentType.toLowerCase().includes('application/json')) {
    return noStore({ success: false, error: 'Unsupported Media Type' }, { status: 415 });
  }

  if (!isOriginAllowed(request)) {
    return noStore({ success: false, error: 'Forbidden' }, { status: 403 });
  }

  const body = await request.json().catch(() => null);
  const parsed = performanceMetricSchema.safeParse(body);
  if (!parsed.success) {
    logger.warn('Invalid performance metric payload', { issues: parsed.error.issues });
    return noStore(
      { success: false, error: 'Invalid metric data', issues: parsed.error.issues },
      { status: 400 }
    );
  }
  const metric = parsed.data;

  // Compute hashed session id for logs (privacy-friendly)
  const sessionIdHash = crypto
    .createHash('sha256')
    .update(metric.sessionId)
    .digest('hex')
    .slice(0, 12);

  // Rate limit per trusted client IP (shared 'unknown' bucket when no trusted IP): 60 per minute
  // on the shared Redis counter, counted in this process while Redis is unavailable. Never key on
  // client-controlled headers (sessionId or User-Agent), which callers could rotate for fresh quota.
  const ua = request.headers.get('user-agent') ?? 'unknown';
  const identifier = getTrustedClientIp(request.headers) ?? 'unknown';
  const idHash = crypto.createHash('sha256').update(identifier).digest('hex').slice(0, 16);
  const { count } = await countRateLimitHit({
    key: `rate-limit:web-vitals:${idHash}`,
    windowSeconds: RATE_LIMIT_WINDOW_SECONDS,
    whenRedisUnavailable: 'memory',
  });
  if (count > RATE_LIMIT_MAX_REQUESTS) {
    return noStore({ success: false, error: 'Too Many Requests' }, { status: 429 });
  }

  // De-dup by (sessionId, id)
  const dedupKey = `${metric.sessionId}:${metric.id}`;
  if (await isDuplicateKey(dedupKey)) {
    logger.info('Duplicate performance metric ignored', {
      metric: metric.name,
      id: metric.id,
      sessionIdHash,
    });
    return noStore({ success: true, message: 'Duplicate metric ignored' }, { status: 202 });
  }

  const sanitizedUrl = cleanUrl(metric.url);

  // Structured JSON log captured by Cloud Logging.
  logger.info('Performance metric received', {
    metric: metric.name,
    value: metric.value,
    rating: metric.rating,
    navigationType: metric.navigationType,
    url: sanitizedUrl,
    sessionIdHash,
    userAgent: ua,
    timestamp: new Date(metric.timestamp).toISOString(),
  });

  return new NextResponse(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
}
