import { headers } from 'next/headers';

import { toSafeRedirect } from '@/lib/safeRedirect';
import { STATLY_TIPPING_ORIGIN } from '@/lib/statlyOrigins';

const TIPPING_HOST = new URL(STATLY_TIPPING_ORIGIN).host;

function first(value?: string | string[]): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/**
 * Where a sign-in, sign-up or password-reset page sends the visitor next, and which product it is
 * for. On the Tipping site a visitor with no destination goes to the tipping hub: the default is
 * `/dashboard`, which that host redirects to Fantasy, where they are not signed in.
 */
export async function readAuthEntry(
  searchParams?: Promise<Record<string, string | string[] | undefined>>
): Promise<{ nextUrl: string | undefined; isTipping: boolean }> {
  const params = (await searchParams) ?? {};
  const requested = toSafeRedirect(first(params.callbackUrl)) ?? toSafeRedirect(first(params.next));
  const requestHeaders = await headers();
  const host = (requestHeaders.get('x-forwarded-host') ?? requestHeaders.get('host') ?? '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  const nextUrl = requested ?? (host === TIPPING_HOST ? '/tipping/hub' : undefined);
  return { nextUrl, isTipping: /^\/tipping(?:[/?#]|$)/.test(nextUrl ?? '') };
}
