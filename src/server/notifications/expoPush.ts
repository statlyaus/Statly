const EXPO_SEND_URL = 'https://exp.host/--/api/v2/push/send';
const EXPO_RECEIPTS_URL = 'https://exp.host/--/api/v2/push/getReceipts';
const EXPO_TIMEOUT_MS = 10_000;

/** Expo refuses a request with more messages than this. */
export const EXPO_MAX_MESSAGES = 100;

export interface ExpoPushMessage {
  to: string;
  title: string;
  body: string;
  data: Record<string, string>;
  /** The Android channel, whose sound and importance the coach sets. Other phones ignore it. */
  channelId?: string;
  sound: 'default';
  priority: 'high';
  /** Seconds a phone that is off may still be sent it. */
  ttl: number;
  /** The same id again replaces the notification on the phone instead of adding a second one. */
  collapseId: string;
  tag: string;
}

/** What Expo says about one message, first as a ticket and about 15 minutes later as a receipt. */
export type ExpoPushOutcome =
  | { status: 'ok'; id?: string }
  | { status: 'error'; message?: string; details?: { error?: string } };

/** Expo refused the whole request, so none of its messages were sent. */
export class ExpoRequestRefusedError extends Error {}

export interface ExpoPushOptions {
  accessToken?: string;
  fetchImpl?: typeof fetch;
}

async function postToExpo(url: string, body: unknown, options: ExpoPushOptions): Promise<unknown> {
  const accessToken = (options.accessToken ?? process.env.EXPO_ACCESS_TOKEN ?? '').trim();
  const response = await (options.fetchImpl ?? fetch)(url, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
    },
    signal: AbortSignal.timeout(EXPO_TIMEOUT_MS),
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    // Only the code: Expo's message can quote phone tokens, and this is stored on the row.
    const answer = (await response.json().catch(() => null)) as {
      errors?: Array<{ code?: unknown }>;
    } | null;
    const code = answer?.errors?.[0]?.code;
    const message = `Expo push error ${response.status}${typeof code === 'string' ? `: ${code}` : ''}`;
    throw response.status === 400 ? new ExpoRequestRefusedError(message) : new Error(message);
  }
  return ((await response.json()) as { data?: unknown }).data;
}

/** Sends up to `EXPO_MAX_MESSAGES` messages. Returns one ticket for each, in the same order. */
export async function sendExpoMessages(
  messages: readonly ExpoPushMessage[],
  options: ExpoPushOptions
): Promise<ExpoPushOutcome[]> {
  const tickets = await postToExpo(EXPO_SEND_URL, messages, options);
  if (!Array.isArray(tickets) || tickets.length !== messages.length) {
    throw new Error('Expo push answer had the wrong number of tickets');
  }
  return tickets as ExpoPushOutcome[];
}

/** The receipts Expo has for these tickets, by ticket id. */
export async function getExpoReceipts(
  ticketIds: readonly string[],
  options: ExpoPushOptions
): Promise<Record<string, ExpoPushOutcome>> {
  const receipts = await postToExpo(EXPO_RECEIPTS_URL, { ids: ticketIds }, options);
  return receipts && typeof receipts === 'object'
    ? (receipts as Record<string, ExpoPushOutcome>)
    : {};
}
