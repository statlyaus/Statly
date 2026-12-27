// cspell:words Bazza Bontempelli Daicos Lachie Tommo
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mockGetAuthenticatedUserId = vi.fn();
const mockRedisMultiExec = vi.fn();

vi.mock('@/lib/serverAuth', () => ({
  getAuthenticatedUserId: (...args: unknown[]) => mockGetAuthenticatedUserId(...args),
}));

vi.mock('@/lib/redis', () => ({
  redisClient: {
    getClient: () => ({
      status: 'ready',
      multi: () => ({
        incr: () => ({
          expire: () => ({
            exec: (...args: unknown[]) => mockRedisMultiExec(...args),
          }),
        }),
      }),
    }),
  },
}));

import { POST } from '@/app/api/leagues/migration-screenshot/route';
import {
  MigrationScreenshotError,
  parseMigrationScreenshot,
} from '@/server/leagues/migrationScreenshotParser';

const VALID_PNG_BASE64 = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
]).toString('base64');
const VALID_PNG_DATA_URL = `data:image/png;base64,${VALID_PNG_BASE64}`;

describe('migrationScreenshotParser & POST /api/leagues/migration-screenshot', () => {
  const originalGeminiKey = process.env.GEMINI_API_KEY;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.GEMINI_API_KEY = 'test-env-gemini-key';
    mockRedisMultiExec.mockResolvedValue([
      [null, 1],
      [null, 1],
    ]);
  });

  afterEach(() => {
    if (originalGeminiKey === undefined) {
      delete process.env.GEMINI_API_KEY;
    } else {
      process.env.GEMINI_API_KEY = originalGeminiKey;
    }
  });

  it('rejects unauthenticated 401, unconfigured 503 without spending quota, oversized Content-Length 413, and over-quota 429', async () => {
    mockGetAuthenticatedUserId.mockResolvedValueOnce(null);
    const unauthRes = await POST(
      new NextRequest('http://localhost/api/leagues/migration-screenshot', {
        method: 'POST',
        body: JSON.stringify({ imageDataUrl: VALID_PNG_DATA_URL }),
      })
    );
    expect(unauthRes.status).toBe(401);

    // Unconfigured GEMINI_API_KEY returns 503 before touching rate-limit counter
    delete process.env.GEMINI_API_KEY;
    mockGetAuthenticatedUserId.mockResolvedValueOnce('user-1');
    const unconfiguredRes = await POST(
      new NextRequest('http://localhost/api/leagues/migration-screenshot', {
        method: 'POST',
        body: JSON.stringify({ imageDataUrl: VALID_PNG_DATA_URL }),
      })
    );
    expect(unconfiguredRes.status).toBe(503);
    expect(mockRedisMultiExec).not.toHaveBeenCalled();

    // Oversized Content-Length returns 413 before spending quota
    process.env.GEMINI_API_KEY = 'test-env-gemini-key';
    mockGetAuthenticatedUserId.mockResolvedValueOnce('user-1');
    const tooLargeRes = await POST(
      new NextRequest('http://localhost/api/leagues/migration-screenshot', {
        method: 'POST',
        headers: { 'content-length': String(10 * 1024 * 1024) },
        body: JSON.stringify({ imageDataUrl: VALID_PNG_DATA_URL }),
      })
    );
    expect(tooLargeRes.status).toBe(413);
    expect(mockRedisMultiExec).not.toHaveBeenCalled();

    // Over-quota returns 429
    mockGetAuthenticatedUserId.mockResolvedValueOnce('user-1');
    mockRedisMultiExec.mockResolvedValueOnce([
      [null, 11],
      [null, 1],
    ]);
    const limitedRes = await POST(
      new NextRequest('http://localhost/api/leagues/migration-screenshot', {
        method: 'POST',
        body: JSON.stringify({ imageDataUrl: VALID_PNG_DATA_URL }),
      })
    );
    expect(limitedRes.status).toBe(429);
    expect(limitedRes.headers.get('Retry-After')).toBeTruthy();

    // Fail-closed 503 when Redis MULTI errors
    mockGetAuthenticatedUserId.mockResolvedValueOnce('user-1');
    mockRedisMultiExec.mockRejectedValueOnce(new Error('Redis connection refused'));
    const redisDownRes = await POST(
      new NextRequest('http://localhost/api/leagues/migration-screenshot', {
        method: 'POST',
        body: JSON.stringify({ imageDataUrl: VALID_PNG_DATA_URL }),
      })
    );
    expect(redisDownRes.status).toBe(503);
  });

  it('rejects forged magic bytes, unsupported MIME types, and missing GEMINI_API_KEY cleanly', async () => {
    const fakePng = `data:image/png;base64,${Buffer.from('not-a-real-png-header').toString('base64')}`;

    await expect(
      parseMigrationScreenshot(fakePng, { apiKey: 'test-key', fetchFn: vi.fn() })
    ).rejects.toMatchObject({
      code: 'INVALID_IMAGE',
      status: 400,
    } satisfies Partial<MigrationScreenshotError>);

    await expect(
      parseMigrationScreenshot('data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=', {
        apiKey: 'test-key',
        fetchFn: vi.fn(),
      })
    ).rejects.toMatchObject({
      code: 'INVALID_IMAGE',
      status: 400,
    } satisfies Partial<MigrationScreenshotError>);

    await expect(
      parseMigrationScreenshot(VALID_PNG_DATA_URL, { apiKey: '', fetchFn: vi.fn() })
    ).rejects.toMatchObject({
      code: 'SCREENSHOT_IMPORT_UNAVAILABLE',
      status: 503,
    } satisfies Partial<MigrationScreenshotError>);
  });

  it('extracts and normalizes league name and ladder teams while disabling thinkingBudget and skipping thought parts', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        candidates: [
          {
            finishReason: 'STOP',
            content: {
              parts: [
                { thought: true, text: 'Internal thinking trace that is not JSON' },
                {
                  text: JSON.stringify({
                    leagueName: 'Bayside SuperCoach Draft',
                    teams: [
                      { rank: 1, teamName: 'Daicos & Chill', coachName: 'Lachie' },
                      { rank: 2, teamName: 'Bontempelli FC', coachName: 'Bazza' },
                      { rank: 3, teamName: 'Spoon Collectors', coachName: 'Tommo' },
                    ],
                  }),
                },
              ],
            },
          },
        ],
      }),
    });

    const parsed = await parseMigrationScreenshot(VALID_PNG_DATA_URL, {
      apiKey: 'secret-gemini-key',
      fetchFn: fetchMock as unknown as typeof fetch,
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [calledUrl, calledInit] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(calledUrl).not.toContain('secret-gemini-key');
    expect((calledInit.headers as Record<string, string>)['x-goog-api-key']).toBe(
      'secret-gemini-key'
    );
    const sentBody = JSON.parse(calledInit.body as string) as {
      generationConfig: { maxOutputTokens: number; thinkingConfig?: { thinkingBudget: number } };
    };
    expect(sentBody.generationConfig.maxOutputTokens).toBe(4096);
    expect(sentBody.generationConfig.thinkingConfig).toEqual({ thinkingBudget: 0 });

    expect(parsed).toEqual({
      leagueName: 'Bayside SuperCoach Draft',
      slots: [
        {
          teamName: 'Daicos & Chill',
          placeholderCoach: 'Lachie',
          prevFinishRank: 1,
          legacyBadge: 'REIGNING_PREMIER',
        },
        {
          teamName: 'Bontempelli FC',
          placeholderCoach: 'Bazza',
          prevFinishRank: 2,
          legacyBadge: null,
        },
        {
          teamName: 'Spoon Collectors',
          placeholderCoach: 'Tommo',
          prevFinishRank: 3,
          legacyBadge: 'WOODEN_SPOON',
        },
      ],
    });
  });
});
