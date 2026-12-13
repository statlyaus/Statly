import { type NextRequest, NextResponse } from 'next/server';
import { SESSION_COOKIE_NAME } from '@/lib/authConstants';
import { DEVELOPMENT_AUTH_COOKIE } from '@/lib/devAuth';
import { getAuthenticatedUserId } from '@/lib/serverAuth';
import { deleteAccountForUser } from '@/server/account/deleteAccount';

const isProduction = process.env.NODE_ENV === 'production';

/**
 * Deletes the authenticated caller's Statly account.
 * Identity is always derived from the verified request credential, never from request parameters.
 */
export async function DELETE(request: NextRequest): Promise<NextResponse> {
  try {
    const userId = await getAuthenticatedUserId(request);
    if (!userId) {
      return NextResponse.json(
        { error: 'Sign in to delete your account.' },
        { status: 401, headers: { 'Cache-Control': 'no-store' } }
      );
    }

    await deleteAccountForUser(userId);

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
