import 'server-only';

import { headers } from 'next/headers';

/** Whether the browser says it is a phone. A guess, so use it only to choose what to send early. */
export async function isPhoneRequest(): Promise<boolean> {
  return /Mobi/.test((await headers()).get('user-agent') ?? '');
}
