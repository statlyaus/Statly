import { REQUEST_FAILED_MESSAGE } from '@/lib/api';
import type { SocialMessage } from '@/types/social';

/** The `data` of a social API answer; anything else throws the server's own message. */
export async function readApiData<T>(response: Response): Promise<T> {
  const body = (await response.json().catch(() => null)) as {
    success?: boolean;
    data?: T;
    error?: string | { message?: string };
  } | null;

  if (!response.ok || body?.success !== true || body.data === undefined) {
    const errorMessage =
      typeof body?.error === 'string' ? body.error : body?.error?.message || REQUEST_FAILED_MESSAGE;
    throw new Error(errorMessage);
  }

  return body.data;
}

/** Oldest first. */
export function sortMessages(messages: SocialMessage[]): SocialMessage[] {
  return [...messages].sort(
    (left, right) => new Date(left.createdAt).getTime() - new Date(right.createdAt).getTime()
  );
}
