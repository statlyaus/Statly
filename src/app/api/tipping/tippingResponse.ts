import { NextResponse } from 'next/server';

import { PRIVATE_NO_STORE_HEADERS } from '@/lib/apiResponse';
import type { CompCommandCode } from '@/server/tipping/compCommands';
import type { GauntletCommandCode } from '@/server/tipping/gauntlet';
import type { JokerCommandCode } from '@/server/tipping/jokerCommands';
import type { TipReminderCode } from '@/server/tipping/tipReminders';
import type { SaveTipsResult } from '@/server/tipping/tipCommands';

type FailureCode =
  | CompCommandCode
  | GauntletCommandCode
  | JokerCommandCode
  | TipReminderCode
  | Extract<SaveTipsResult, { ok: false }>['code'];

const STATUS: Record<FailureCode, number> = {
  'invalid-input': 400,
  'invalid-margin': 400,
  'margin-not-allowed': 400,
  'own-tips-off': 409,
  'not-found': 404,
  'not-member': 404,
  'not-owner': 403,
  'already-member': 409,
  'comp-full': 409,
  'too-many-comps': 409,
  'rules-locked': 409,
  'owner-cannot-leave': 409,
  'season-not-over': 409,
  'season-over': 409,
  'name-taken': 409,
  'already-renewed': 409,
  'comp-renewed': 409,
  'name-required': 409,
  'account-deleted': 403,
  'email-unverified': 409,
  'no-email': 409,
  'entries-closed': 409,
  'enter-first': 409,
  finished: 409,
  eliminated: 409,
  'club-already-used': 409,
  'match-locked': 409,
  'pick-locked': 409,
  'round-locked': 409,
  'joker-locked': 409,
};

export function tippingJson(body: unknown, status = 200): NextResponse {
  return NextResponse.json(body, { status, headers: PRIVATE_NO_STORE_HEADERS });
}

export function tippingUnauthorized(): NextResponse {
  return tippingJson({ success: false, error: 'Sign in to tip.' }, 401);
}

export function tippingFailure(result: {
  code: FailureCode;
  message: string;
  compId?: string;
}): NextResponse {
  return tippingJson(
    {
      success: false,
      error: result.message,
      code: result.code,
      ...(result.compId && { compId: result.compId }),
    },
    STATUS[result.code]
  );
}

export async function readJsonBody(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const body: unknown = await request.json();
    return body && typeof body === 'object' && !Array.isArray(body)
      ? (body as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

export function badBody(): NextResponse {
  return tippingJson({ success: false, error: 'The request body must be a JSON object.' }, 400);
}

/**
 * The answer to a request the rate limiter refused. A 503 means the limiter itself is down, so the
 * wait is not the person's doing; `tooMany` is only for someone over the limit.
 */
export function tippingRateLimited(
  limit: { status: number; headers: Record<string, string> },
  tooMany: string
): NextResponse {
  const response = tippingJson(
    {
      success: false,
      error: limit.status === 503 ? 'Something is wrong at our end. Try again shortly.' : tooMany,
    },
    limit.status
  );
  for (const [name, value] of Object.entries(limit.headers)) response.headers.set(name, value);
  return response;
}
