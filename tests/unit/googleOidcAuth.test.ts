import { generateKeyPairSync, sign } from 'node:crypto';

import { NextRequest } from 'next/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { isCronOrSchedulerAuthorized } from '@/lib/cronAuth';
import { clearGoogleOidcKeyCacheForTest, verifyGoogleOidcToken } from '@/lib/googleOidcAuth';

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const publicJwk = { ...publicKey.export({ format: 'jwk' }), kid: 'test-kid-1' };

function signJwt(
  payload: Record<string, unknown>,
  header: Record<string, unknown> = { alg: 'RS256', typ: 'JWT', kid: 'test-kid-1' }
): string {
  const encodedHeader = Buffer.from(JSON.stringify(header)).toString('base64url');
  const encodedPayload = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = sign(
    'RSA-SHA256',
    Buffer.from(`${encodedHeader}.${encodedPayload}`, 'utf8'),
    privateKey
  ).toString('base64url');
  return `${encodedHeader}.${encodedPayload}.${signature}`;
}

const NOW_MS = Date.parse('2026-12-13T10:00:00.000Z');
const NOW_SEC = Math.floor(NOW_MS / 1000);
const EXPECTED_EMAIL = 'statly-fantasy-scheduler@statly-4cbed.iam.gserviceaccount.com';
const EXPECTED_AUD = 'https://fantasy.statly.com.au';

afterEach(() => {
  clearGoogleOidcKeyCacheForTest();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('verifyGoogleOidcToken', () => {
  it('accepts a valid Google-signed RS256 OIDC token matching email and audience', async () => {
    const token = signJwt({
      iss: 'https://accounts.google.com',
      aud: EXPECTED_AUD,
      email: EXPECTED_EMAIL,
      email_verified: true,
      iat: NOW_SEC - 10,
      exp: NOW_SEC + 300,
    });

    const ok = await verifyGoogleOidcToken({
      token,
      expectedEmail: EXPECTED_EMAIL,
      expectedAudience: EXPECTED_AUD,
      nowMs: NOW_MS,
      resolvePublicKey: async (kid) => (kid === 'test-kid-1' ? publicKey : null),
    });

    expect(ok).toBe(true);
  });

  it('rejects tokens with wrong email, wrong audience, unverified email, expiry, or tampered signature', async () => {
    const base = {
      iss: 'https://accounts.google.com',
      aud: EXPECTED_AUD,
      email: EXPECTED_EMAIL,
      email_verified: true,
      iat: NOW_SEC - 10,
      exp: NOW_SEC + 300,
    };

    const resolvePublicKey = async (kid: string) => (kid === 'test-kid-1' ? publicKey : null);

    const cases = [
      signJwt({ ...base, email: 'attacker@other.iam.gserviceaccount.com' }),
      signJwt({ ...base, email_verified: false }),
      signJwt({ ...base, aud: 'https://evil.example' }),
      signJwt({ ...base, iss: 'https://evil.example' }),
      signJwt({ ...base, exp: NOW_SEC - 120 }),
      `${signJwt(base).slice(0, -4)}AAAA`,
      'not-a-jwt',
    ];

    for (const token of cases) {
      await expect(
        verifyGoogleOidcToken({
          token,
          expectedEmail: EXPECTED_EMAIL,
          expectedAudience: EXPECTED_AUD,
          nowMs: NOW_MS,
          resolvePublicKey,
        })
      ).resolves.toBe(false);
    }
  });

  it('loads and caches Google JWKS over fetch', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      headers: new Headers({ 'cache-control': 'public, max-age=600' }),
      json: async () => ({ keys: [publicJwk] }),
    });
    const token = signJwt({
      iss: 'https://accounts.google.com',
      aud: EXPECTED_AUD,
      email: EXPECTED_EMAIL,
      email_verified: true,
      iat: NOW_SEC - 5,
      exp: NOW_SEC + 300,
    });

    expect(
      await verifyGoogleOidcToken({
        token,
        expectedEmail: EXPECTED_EMAIL,
        expectedAudience: EXPECTED_AUD,
        nowMs: NOW_MS,
        fetchFn: fetchMock as unknown as typeof fetch,
      })
    ).toBe(true);
    expect(
      await verifyGoogleOidcToken({
        token,
        expectedEmail: EXPECTED_EMAIL,
        expectedAudience: EXPECTED_AUD,
        nowMs: NOW_MS + 10_000,
        fetchFn: fetchMock as unknown as typeof fetch,
      })
    ).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('isCronOrSchedulerAuthorized', () => {
  it('accepts CRON_SECRET without calling Google JWKS and fails closed in production when unconfigured', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('CRON_SECRET', '');
    vi.stubEnv('CRON_SCHEDULER_SERVICE_ACCOUNT', '');
    vi.stubEnv('CRON_OIDC_AUDIENCE', '');

    const unconfiguredReq = new NextRequest('https://fantasy.statly.com.au/api/cron/waivers', {
      method: 'POST',
    });
    expect(await isCronOrSchedulerAuthorized(unconfiguredReq)).toBe(false);

    vi.stubEnv('CRON_SECRET', 'top-secret-cron');
    const validSecretReq = new NextRequest('https://fantasy.statly.com.au/api/cron/waivers', {
      method: 'POST',
      headers: { authorization: 'Bearer top-secret-cron' },
    });
    expect(await isCronOrSchedulerAuthorized(validSecretReq)).toBe(true);

    const badSecretReq = new NextRequest('https://fantasy.statly.com.au/api/cron/waivers', {
      method: 'POST',
      headers: { authorization: 'Bearer wrong' },
    });
    expect(await isCronOrSchedulerAuthorized(badSecretReq)).toBe(false);
  });

  it('accepts a valid Google OIDC token when scheduler env vars are configured', async () => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('CRON_SECRET', 'different-secret');
    vi.stubEnv('CRON_SCHEDULER_SERVICE_ACCOUNT', EXPECTED_EMAIL);
    vi.stubEnv('CRON_OIDC_AUDIENCE', EXPECTED_AUD);
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        headers: new Headers({ 'cache-control': 'public, max-age=600' }),
        json: async () => ({ keys: [publicJwk] }),
      })
    );

    const nowSec = Math.floor(Date.now() / 1000);
    const token = signJwt({
      iss: 'https://accounts.google.com',
      aud: EXPECTED_AUD,
      email: EXPECTED_EMAIL,
      email_verified: true,
      iat: nowSec - 10,
      exp: nowSec + 300,
    });

    const req = new NextRequest('https://fantasy.statly.com.au/api/cron/waivers', {
      method: 'POST',
      headers: { authorization: `Bearer ${token}` },
    });
    expect(await isCronOrSchedulerAuthorized(req)).toBe(true);
  });
});
