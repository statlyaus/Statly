import { type NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';

import { PRIVATE_NO_STORE_HEADERS } from '@/lib/apiResponse';
import { logger } from '@/lib/logger';
import { rateLimitConfigs, withRateLimit } from '@/lib/rateLimit';
import { getAuthenticatedUserId } from '@/lib/serverAuth';
import { registerPushDevice, removePushDevice } from '@/server/notifications/pushDevices';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const checkRateLimit = withRateLimit(rateLimitConfigs.api);

const token = z.string().regex(/^Expo(nent)?PushToken\[[\w-]{1,100}\]$/);
const registerSchema = z.object({ token, platform: z.enum(['ios', 'android']) });
const removeSchema = z.object({ token });

function answer(body: object, status: number, headers: Record<string, string> = {}): NextResponse {
  return NextResponse.json(body, { status, headers: { ...headers, ...PRIVATE_NO_STORE_HEADERS } });
}

async function handle<T>(
  request: NextRequest,
  schema: z.ZodType<T>,
  run: (userId: string, input: T) => Promise<void>
): Promise<NextResponse> {
  try {
    const userId = await getAuthenticatedUserId(request);
    if (!userId) return answer({ error: 'Sign in to change phone notifications.' }, 401);

    const limit = await checkRateLimit(request, { userId });
    if (!limit.success) {
      const error =
        limit.status === 503
          ? 'Phone notifications have not changed. Something is wrong at our end. Try again shortly.'
          : 'Too many requests. Wait a moment, then try again.';
      return answer({ error }, limit.status, limit.headers);
    }

    const parsed = schema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return answer({ error: 'This phone could not be recognised.' }, 400);
    }
    await run(userId, parsed.data);
    return answer({ ok: true }, 200);
  } catch (error) {
    logger.apiError(request.method, '/api/account/push-devices', error);
    return answer({ error: 'Phone notifications have not changed. Try again.' }, 500);
  }
}

/** Sends the signed-in coach's notifications to this phone. */
export async function POST(request: NextRequest): Promise<NextResponse> {
  return handle(request, registerSchema, (userId, input) =>
    registerPushDevice({ userId, ...input })
  );
}

/** Stops the signed-in coach's notifications to this phone. */
export async function DELETE(request: NextRequest): Promise<NextResponse> {
  return handle(request, removeSchema, (userId, input) => removePushDevice({ userId, ...input }));
}
