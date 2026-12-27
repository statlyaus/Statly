import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';
import { z } from 'zod';

import { PRIVATE_NO_STORE_HEADERS } from '@/lib/apiResponse';
import { logger } from '@/lib/logger';
import { createRateLimit, withRateLimit } from '@/lib/rateLimit';
import { getAuthenticatedUserId } from '@/lib/serverAuth';
import {
  MigrationScreenshotError,
  parseMigrationScreenshot,
  SCREENSHOT_IMPORT_UNAVAILABLE_MESSAGE,
} from '@/server/leagues/migrationScreenshotParser';

export const runtime = 'nodejs';

const MAX_REQUEST_BODY_BYTES = 6 * 1024 * 1024;
const TOO_LARGE_MESSAGE =
  'That screenshot is over 4 MB. Crop closer to the ladder or paste the team list.';

const checkScreenshotRateLimit = withRateLimit(
  createRateLimit({
    name: 'migration-screenshot',
    windowMs: 60 * 60 * 1000,
    maxRequests: 10,
  })
);

const BodySchema = z.object({
  imageDataUrl: z.string().min(1),
});

function fail(
  error: string,
  status: number,
  code?: string,
  extraHeaders?: Record<string, string>
): NextResponse {
  return NextResponse.json(
    { success: false, error, ...(code ? { code } : {}) },
    { status, headers: { ...PRIVATE_NO_STORE_HEADERS, ...extraHeaders } }
  );
}

async function readBoundedBodyText(
  request: NextRequest,
  maxBytes: number
): Promise<{ ok: true; text: string } | { ok: false }> {
  const declaredLength = Number(request.headers.get('content-length'));
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    return { ok: false };
  }
  if (!request.body) {
    const fallback = await request.text();
    if (Buffer.byteLength(fallback, 'utf8') > maxBytes) return { ok: false };
    return { ok: true, text: fallback };
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        totalBytes += value.byteLength;
        if (totalBytes > maxBytes) {
          await reader.cancel().catch(() => undefined);
          return { ok: false };
        }
        chunks.push(value);
      }
    }
  } finally {
    reader.releaseLock();
  }

  return { ok: true, text: Buffer.concat(chunks, totalBytes).toString('utf8') };
}

// POST /api/leagues/migration-screenshot - Extract league name & ladder teams from a screenshot.
export async function POST(request: NextRequest): Promise<NextResponse> {
  try {
    const userId = await getAuthenticatedUserId(request);
    if (!userId) return fail('Unauthorized', 401);

    const declaredLength = Number(request.headers.get('content-length'));
    if (Number.isFinite(declaredLength) && declaredLength > MAX_REQUEST_BODY_BYTES) {
      return fail(TOO_LARGE_MESSAGE, 413, 'IMAGE_TOO_LARGE');
    }

    if (!process.env.GEMINI_API_KEY?.trim()) {
      return fail(SCREENSHOT_IMPORT_UNAVAILABLE_MESSAGE, 503, 'SCREENSHOT_IMPORT_UNAVAILABLE');
    }

    const limit = await checkScreenshotRateLimit(request, { userId });
    if (!limit.success) {
      const message =
        limit.status === 503
          ? 'Could not read that screenshot right now. Paste your team list instead.'
          : 'Too many screenshot uploads this hour. Paste your team list directly or try again later.';
      return fail(
        message,
        limit.status,
        limit.status === 503 ? 'RATE_LIMIT_UNAVAILABLE' : 'RATE_LIMITED',
        limit.headers
      );
    }

    const bodyRead = await readBoundedBodyText(request, MAX_REQUEST_BODY_BYTES);
    if (!bodyRead.ok) {
      return fail(TOO_LARGE_MESSAGE, 413, 'IMAGE_TOO_LARGE');
    }

    let jsonBody: unknown = null;
    try {
      jsonBody = JSON.parse(bodyRead.text);
    } catch {
      return fail('Provide a valid JSON request body.', 400, 'INVALID_BODY');
    }

    const parsed = BodySchema.safeParse(jsonBody);
    if (!parsed.success) {
      return fail('Upload a PNG, JPEG, or WebP screenshot.', 400, 'INVALID_IMAGE');
    }

    const data = await parseMigrationScreenshot(parsed.data.imageDataUrl);
    return NextResponse.json({ success: true, data }, { headers: PRIVATE_NO_STORE_HEADERS });
  } catch (error) {
    if (error instanceof MigrationScreenshotError) {
      return fail(error.message, error.status, error.code);
    }
    logger.apiError('POST', '/api/leagues/migration-screenshot', error);
    return fail('Could not read that screenshot right now. Paste your team list instead.', 500);
  }
}
