import { createHmac, timingSafeEqual } from 'node:crypto';

/** What a link turns off when it is not league emails. */
export type UnsubscribeTopic = 'tipping';

export interface UnsubscribeTokenPayload {
  userId: string;
  leagueId?: string;
  topic?: UnsubscribeTopic;
  /** Expiry in Unix epoch seconds. */
  exp: number;
}

const DEFAULT_TTL_SECONDS = 30 * 24 * 60 * 60; // 30 days

function resolveSigningSecret(explicitSecret?: string): string {
  const secret = (
    explicitSecret ??
    process.env.NOTIFICATION_UNSUBSCRIBE_SECRET ??
    process.env.CRON_SECRET ??
    ''
  ).trim();
  if (!secret) {
    throw new Error('NOTIFICATION_UNSUBSCRIBE_SECRET is not configured');
  }
  return secret;
}

function signPayload(encodedPayload: string, secret: string): string {
  return createHmac('sha256', secret).update(encodedPayload).digest('base64url');
}

export function createUnsubscribeToken(
  input: {
    userId: string;
    leagueId?: string;
    topic?: UnsubscribeTopic;
    ttlSeconds?: number;
    nowMs?: number;
  },
  explicitSecret?: string
): string {
  const secret = resolveSigningSecret(explicitSecret);
  const nowSeconds = Math.floor((input.nowMs ?? Date.now()) / 1000);
  const payload: UnsubscribeTokenPayload = {
    userId: input.userId,
    ...(input.leagueId ? { leagueId: input.leagueId } : {}),
    ...(input.topic ? { topic: input.topic } : {}),
    exp: nowSeconds + (input.ttlSeconds ?? DEFAULT_TTL_SECONDS),
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = signPayload(encodedPayload, secret);
  return `${encodedPayload}.${signature}`;
}

export function verifyUnsubscribeToken(
  token: string,
  options: { secret?: string; nowMs?: number } = {}
): UnsubscribeTokenPayload | null {
  const trimmed = token.trim();
  const dotIndex = trimmed.indexOf('.');
  if (dotIndex <= 0 || dotIndex !== trimmed.lastIndexOf('.')) return null;

  let secret: string;
  try {
    secret = resolveSigningSecret(options.secret);
  } catch {
    return null;
  }

  const encodedPayload = trimmed.slice(0, dotIndex);
  const providedSig = trimmed.slice(dotIndex + 1);
  const expectedSig = signPayload(encodedPayload, secret);

  const providedBuf = Buffer.from(providedSig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (providedBuf.length !== expectedBuf.length || !timingSafeEqual(providedBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(
      Buffer.from(encodedPayload, 'base64url').toString('utf8')
    ) as Partial<UnsubscribeTokenPayload>;
    if (typeof parsed.userId !== 'string' || !parsed.userId.trim()) return null;
    if (typeof parsed.exp !== 'number' || !Number.isFinite(parsed.exp)) return null;
    if (parsed.leagueId !== undefined && typeof parsed.leagueId !== 'string') return null;
    if (parsed.topic !== undefined && parsed.topic !== 'tipping') return null;

    const nowSeconds = Math.floor((options.nowMs ?? Date.now()) / 1000);
    if (parsed.exp < nowSeconds) return null;

    return {
      userId: parsed.userId.trim(),
      ...(parsed.leagueId ? { leagueId: parsed.leagueId } : {}),
      ...(parsed.topic ? { topic: parsed.topic } : {}),
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}
