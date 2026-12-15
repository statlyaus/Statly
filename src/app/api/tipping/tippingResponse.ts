import { NextResponse } from 'next/server';

import { PRIVATE_NO_STORE_HEADERS } from '@/lib/apiResponse';
import type { CompCommandCode } from '@/server/tipping/compCommands';
import type { SaveTipsResult } from '@/server/tipping/tipCommands';

type FailureCode = CompCommandCode | Extract<SaveTipsResult, { ok: false }>['code'];

const STATUS: Record<FailureCode, number> = {
  'invalid-input': 400,
  'invalid-margin': 400,
  'margin-not-allowed': 400,
  'not-found': 404,
  'not-member': 404,
  'not-owner': 403,
  'already-member': 409,
  'comp-full': 409,
  'too-many-comps': 409,
  'rules-locked': 409,
  'owner-cannot-leave': 409,
};

export function tippingJson(body: unknown, status = 200): NextResponse {
  return NextResponse.json(body, { status, headers: PRIVATE_NO_STORE_HEADERS });
}

export function tippingUnauthorized(): NextResponse {
  return tippingJson({ success: false, error: 'Sign in to tip.' }, 401);
}

export function tippingFailure(result: { code: FailureCode; message: string }): NextResponse {
  return tippingJson(
    { success: false, error: result.message, code: result.code },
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
