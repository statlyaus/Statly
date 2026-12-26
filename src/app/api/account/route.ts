import { type NextRequest, NextResponse } from 'next/server';
import { PRIVATE_NO_STORE_HEADERS } from '@/lib/apiResponse';
import { SESSION_COOKIE_NAME } from '@/lib/authConstants';
import { DEVELOPMENT_AUTH_COOKIE } from '@/lib/devAuth';
import { isSameOriginRequest } from '@/lib/requestOrigin';
import { getAuthenticatedUserId } from '@/lib/serverAuth';
import { ACCOUNT_DELETED } from '@/server/account/accountRow';
import { deleteAccountForUser } from '@/server/account/deleteAccount';
import { saveAccountDisplayName } from '@/server/account/saveDisplayName';
import { containsObjectionableWord } from '@/server/moderation/objectionableWords';

const isProduction = process.env.NODE_ENV === 'production';
const MIN_DISPLAY_NAME_LENGTH = 2;
const MAX_DISPLAY_NAME_LENGTH = 60;

function hasInvalidBrowserOrigin(request: NextRequest): boolean {
  const hasOriginHeader = request.headers.get('origin') !== null;
  const usesLegacyCookieOnly =
    !request.headers.get('authorization') &&
    Boolean(request.cookies.get(SESSION_COOKIE_NAME)?.value);
  if (!hasOriginHeader && !usesLegacyCookieOnly) return false;
  return !isSameOriginRequest(request);
}

/**
 * Updates the authenticated caller's profile display name.
 * Identity is always derived from the verified request credential.
 */
export async function PATCH(request: NextRequest): Promise<NextResponse> {
  try {
    if (hasInvalidBrowserOrigin(request)) {
      return NextResponse.json(
        { error: 'Invalid request origin' },
        { status: 403, headers: PRIVATE_NO_STORE_HEADERS }
      );
    }

    const userId = await getAuthenticatedUserId(request);
    if (!userId) {
      return NextResponse.json(
        { error: 'Sign in to update your account.' },
        { status: 401, headers: PRIVATE_NO_STORE_HEADERS }
      );
    }

    const body = (await request.json().catch(() => null)) as { displayName?: unknown } | null;
    const rawName = typeof body?.displayName === 'string' ? body.displayName.trim() : '';
    if (rawName.length < MIN_DISPLAY_NAME_LENGTH || rawName.length > MAX_DISPLAY_NAME_LENGTH) {
      return NextResponse.json(
        {
          error: `Display name must be between ${MIN_DISPLAY_NAME_LENGTH} and ${MAX_DISPLAY_NAME_LENGTH} characters.`,
        },
        { status: 400, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    if (containsObjectionableWord(rawName)) {
      return NextResponse.json(
        { error: 'That name has a word Statly does not allow. Choose another name.' },
        { status: 400, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const displayName = await saveAccountDisplayName(userId, rawName);
    if (displayName === null) {
      return NextResponse.json(
        { error: ACCOUNT_DELETED.message, code: ACCOUNT_DELETED.code },
        { status: 403, headers: PRIVATE_NO_STORE_HEADERS }
      );
    }

    return NextResponse.json(
      { ok: true, displayName },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (error) {
    console.error('Account profile update failed:', error);
    return NextResponse.json(
      { error: 'Display name could not be updated. Try again.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}

/**
 * Deletes the authenticated caller's Statly account.
 * Identity is always derived from the verified request credential, never from request parameters.
 */
export async function DELETE(request: NextRequest): Promise<NextResponse> {
  try {
    if (hasInvalidBrowserOrigin(request)) {
      return NextResponse.json(
        { error: 'Invalid request origin' },
        { status: 403, headers: PRIVATE_NO_STORE_HEADERS }
      );
    }

    const userId = await getAuthenticatedUserId(request);
    if (!userId) {
      return NextResponse.json(
        { error: 'Sign in to delete your account.' },
        { status: 401, headers: PRIVATE_NO_STORE_HEADERS }
      );
    }

    const result = await deleteAccountForUser(userId);
    if (result.prismaOutcome === 'draft-running') {
      return NextResponse.json(
        { error: result.message, code: 'draft-running' },
        { status: 409, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    // The session cookies stay, so the caller can ask again and finish the deletion.
    if (result.signInRemains) {
      return NextResponse.json(
        {
          error:
            'Your Statly data is deleted, but your sign-in is not. Choose Delete account again to finish.',
          code: 'sign-in-remains',
        },
        { status: 502, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    const response = NextResponse.json(
      { ok: true },
      { status: 200, headers: { 'Cache-Control': 'no-store' } }
    );
    response.cookies.set(SESSION_COOKIE_NAME, '', {
      httpOnly: true,
      secure: isProduction,
      sameSite: 'lax',
      path: '/',
      maxAge: 0,
    });
    response.cookies.set(DEVELOPMENT_AUTH_COOKIE, '', {
      httpOnly: false,
      secure: isProduction,
      sameSite: 'lax',
      path: '/',
      maxAge: 0,
    });
    return response;
  } catch (error) {
    console.error('Account deletion failed:', error);
    return NextResponse.json(
      { error: 'Account could not be deleted. Try again.' },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
