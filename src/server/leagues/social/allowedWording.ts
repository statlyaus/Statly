import { containsObjectionableWord } from '@/server/moderation/objectionableWords';

import { SocialError } from './socialErrors';

/** What each refusal says happened; the reason is always the same. */
const REFUSED = {
  message: 'That message was not sent.',
  post: 'That post was not published.',
  reply: 'That reply was not sent.',
  edit: 'Your changes were not saved.',
} as const;

/**
 * Refuses writing that has a word Statly never allows. It takes the parsed input whole, so every
 * piece of text in it is read: a title, a body, and the card a message can carry.
 */
export function requireAllowedWording(kind: keyof typeof REFUSED, input: unknown): void {
  if (textsIn(input).some(containsObjectionableWord)) {
    throw new SocialError('VALIDATION', `${REFUSED[kind]} It has a word Statly does not allow.`);
  }
}

function textsIn(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  return value && typeof value === 'object' ? Object.values(value).flatMap(textsIn) : [];
}
