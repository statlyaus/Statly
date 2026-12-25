import { type NextRequest, NextResponse } from 'next/server';

import { logger } from '@/lib/logger';
import { unsubscribeFromLeagueEmails } from '@/server/notifications/emailUnsubscribe';

export const runtime = 'nodejs';

const noStore = { 'Cache-Control': 'no-store' };

/** Relative, so it stays on the host the coach is on: behind Cloud Run the request URL is internal. */
function redirectToPage(token: string, failed = false): NextResponse {
  return new NextResponse(null, {
    status: 303,
    headers: {
      ...noStore,
      Location: `/unsubscribe?token=${encodeURIComponent(token)}${failed ? '&failed=1' : ''}`,
    },
  });
}

/**
 * Links in emails sent before the unsubscribe page existed. Opening a link must change nothing:
 * mail scanners open every link in an email.
 */
export function GET(request: NextRequest): NextResponse {
  return redirectToPage(request.nextUrl.searchParams.get('token') ?? '');
}

/**
 * The unsubscribe page's button (`from=page`), and the mail app's own unsubscribe button (RFC 8058),
 * which must get an answer and never a redirect.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  const token = request.nextUrl.searchParams.get('token') ?? '';
  const form = await request.formData().catch(() => null);
  const isPage = form?.get('from') === 'page';

  let updatedLeagues: number | null;
  try {
    updatedLeagues = await unsubscribeFromLeagueEmails(token);
  } catch (error) {
    logger.error('Failed to turn league emails off', {
      error: error instanceof Error ? error.message : String(error),
    });
    if (isPage) return redirectToPage(token, true);
    return NextResponse.json(
      { error: 'Failed to turn league emails off.' },
      { status: 500, headers: noStore }
    );
  }
  if (isPage) return redirectToPage(token);

  if (updatedLeagues === null) {
    return NextResponse.json(
      { error: 'Invalid or expired unsubscribe link.' },
      { status: 400, headers: noStore }
    );
  }
  return NextResponse.json({ ok: true, updatedLeagues }, { headers: noStore });
}
