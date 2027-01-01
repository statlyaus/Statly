import type { SocialMessage } from '@/types/social';

const BOTTOM_THRESHOLD_PX = 72;
const MESSAGE_GROUP_WINDOW_MS = 5 * 60 * 1000;

/**
 * On a wide screen a full-page timeline stops growing here, so it scrolls in place, opens at the
 * newest item and leaves room for the message box: 38rem is what the page needs around it.
 */
export const TIMELINE_PAGE_HEIGHT = 'min-h-64 md:max-h-[max(24rem,calc(100dvh-38rem))]';

export function isNearBottom(element: HTMLElement): boolean {
  return element.scrollHeight - element.scrollTop - element.clientHeight <= BOTTOM_THRESHOLD_PX;
}

/** The day heading over a run of messages: Today, Yesterday, then the date, with its year if not this one. */
export function messageDay(value: string, now = new Date()): string {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return 'Unknown date';
  if (parsed.toDateString() === now.toDateString()) return 'Today';
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (parsed.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return new Intl.DateTimeFormat('en-AU', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    ...(parsed.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }),
  }).format(parsed);
}

/** When a conversation last moved, short enough for a list: the time today, else the day or the date. */
export function messageWhen(value: string, now = new Date()): string {
  const day = messageDay(value, now);
  const parsed = new Date(value);
  if (day === 'Today') {
    return new Intl.DateTimeFormat('en-AU', { timeStyle: 'short' }).format(parsed);
  }
  if (day === 'Yesterday' || Number.isNaN(parsed.getTime())) return day;
  return new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'short' }).format(parsed);
}

function messageAuthorKey(message: SocialMessage): string {
  return (
    message.author?.userId ??
    `${message.author?.displayName ?? 'former-member'}:${message.author?.teamName ?? ''}`
  );
}

/** Whether a message joins the one above it: same coach, same day, within five minutes. */
export function isMessageContinuation(message: SocialMessage, previous?: SocialMessage): boolean {
  if (!previous || messageDay(message.createdAt) !== messageDay(previous.createdAt)) return false;
  if (messageAuthorKey(message) !== messageAuthorKey(previous)) return false;
  const currentTime = new Date(message.createdAt).getTime();
  const previousTime = new Date(previous.createdAt).getTime();
  return (
    Number.isFinite(currentTime) &&
    Number.isFinite(previousTime) &&
    currentTime >= previousTime &&
    currentTime - previousTime <= MESSAGE_GROUP_WINDOW_MS
  );
}

/** Whether a message starts after a pause, so its time is worth showing even on the coach's own. */
export function followsPause(message: SocialMessage, previous?: SocialMessage): boolean {
  const gap =
    new Date(message.createdAt).getTime() - new Date(previous?.createdAt ?? Number.NaN).getTime();
  return !(gap <= MESSAGE_GROUP_WINDOW_MS);
}
