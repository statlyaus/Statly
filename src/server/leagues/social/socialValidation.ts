import { z } from 'zod';

import { SOCIAL_MESSAGE_MAX_LENGTH, SOCIAL_REACTIONS } from '@/types/social';

export const SOCIAL_POST_TITLE_MAX_LENGTH = 150;
export const SOCIAL_POST_BODY_MAX_LENGTH = 10_000;
export const SOCIAL_REPLY_MAX_LENGTH = 10_000;
export const SOCIAL_PAGE_MAX_SIZE = 100;
export const SOCIAL_PAGE_DEFAULT_SIZE = 40;

const idempotencyKeySchema = z
  .string()
  .trim()
  .min(8)
  .max(128)
  .regex(/^[A-Za-z0-9._:-]+$/);

// Characters that render as nothing or reorder the text around them: control characters other than
// tab and line breaks, zero-width space, word joiner, byte-order mark, and the bidirectional
// embedding, override and isolate controls. They allow blank-looking messages and text that reads
// differently from what was typed. Zero-width joiner and non-joiner stay: emoji sequences and
// several scripts need them.
const INVISIBLE_CHARACTERS = /(?![\t\n\r])[\p{Cc}\u200B\u2060\uFEFF\u202A-\u202E\u2066-\u2069]/gu;

export function stripInvisibleCharacters(value: string): string {
  return value.replace(INVISIBLE_CHARACTERS, '');
}

const visibleText = () => z.string().overwrite(stripInvisibleCharacters);

// Trim before the length check so padding does not count against the limit.
const nonEmptyText = (maxLength: number) =>
  visibleText().trim().min(1, 'Content cannot be empty').max(maxLength);

const socialMessageText = visibleText().trim().max(SOCIAL_MESSAGE_MAX_LENGTH);

export const socialGifSchema = z
  .object({
    provider: z.literal('giphy'),
    id: z
      .string()
      .trim()
      .min(1)
      .max(128)
      .regex(/^[A-Za-z0-9]+$/),
  })
  .strict();

const socialContextMetadataSchema = z
  .record(
    z
      .string()
      .trim()
      .min(1)
      .max(40)
      .regex(/^[A-Za-z0-9_-]+$/),
    z.string().trim().min(1).max(200)
  )
  .refine((value) => Object.keys(value).length <= 6, 'Context metadata is limited to 6 fields');

export const socialDiscussionContextSchema = z
  .object({
    type: z.enum(['player', 'trade', 'activity']),
    id: z.string().trim().min(1).max(128),
    title: nonEmptyText(150),
    subtitle: nonEmptyText(300).optional(),
    metadata: socialContextMetadataSchema.optional(),
  })
  .strict();

const createMessageShape = {
  content: socialMessageText,
  context: socialDiscussionContextSchema.optional(),
  gif: socialGifSchema.optional(),
  idempotencyKey: idempotencyKeySchema,
};

function requireContentOrGif<T extends { content: string; gif?: unknown }>(
  value: T,
  context: z.core.$RefinementCtx<T>
): void {
  if (!value.content && !value.gif) {
    context.addIssue({
      code: 'custom',
      path: ['content'],
      message: 'A message or GIF is required',
    });
  }
}

export const createMessageSchema = z
  .object(createMessageShape)
  .strict()
  .superRefine(requireContentOrGif);

/** A league member or conversation id. */
const socialIdSchema = z.string().trim().min(1).max(128);

/** A DM's first message (or any message to a coach): to their league member id, not a conversation. */
export const createDirectMessageSchema = z
  .object({ ...createMessageShape, memberId: socialIdSchema })
  .strict()
  .superRefine(requireContentOrGif);

export const conversationIdParamSchema = socialIdSchema;

/** Blocking a coach, by their league member id. */
export const blockCoachSchema = z.object({ memberId: socialIdSchema }).strict();

/** Reopening an existing DM with a coach, by their league member id. */
export const openDirectConversationSchema = z.object({ memberId: socialIdSchema }).strict();

export const markConversationReadSchema = z
  .object({ sequence: z.number().int().nonnegative().optional() })
  .strict();

export const editMessageSchema = z.object({
  content: nonEmptyText(SOCIAL_MESSAGE_MAX_LENGTH),
});

export const messageReactionSchema = z
  .object({ emoji: z.enum(SOCIAL_REACTIONS), reacted: z.boolean() })
  .strict();

export const createPostSchema = z.object({
  categoryId: z.string().trim().min(1).max(128),
  title: nonEmptyText(SOCIAL_POST_TITLE_MAX_LENGTH),
  body: nonEmptyText(SOCIAL_POST_BODY_MAX_LENGTH),
  isAnnouncement: z.boolean().optional().default(false),
  idempotencyKey: idempotencyKeySchema,
});

export const editPostSchema = z.object({
  title: nonEmptyText(SOCIAL_POST_TITLE_MAX_LENGTH).optional(),
  body: nonEmptyText(SOCIAL_POST_BODY_MAX_LENGTH).optional(),
  isPinned: z.boolean().optional(),
  isLocked: z.boolean().optional(),
});

export const createReplySchema = z.object({
  body: nonEmptyText(SOCIAL_REPLY_MAX_LENGTH),
  idempotencyKey: idempotencyKeySchema,
});

export const editReplySchema = z.object({
  body: nonEmptyText(SOCIAL_REPLY_MAX_LENGTH),
});

export const markReadSchema = z.object({
  channel: z.enum(['chat', 'board', 'activity']),
  sequence: z.number().int().nonnegative().optional(),
});

export const reportContentSchema = z.object({
  contentType: z.enum(['message', 'post', 'reply', 'member']),
  contentId: z.string().trim().min(1).max(128),
  reason: z.enum(['harassment', 'hate', 'spam', 'threats', 'unsafe-link', 'other']),
  details: z.string().trim().max(2_000).optional(),
});

export const resolveReportCaseSchema = z
  .object({
    contentType: z.enum(['message', 'post', 'reply', 'member']),
    contentId: z.string().trim().min(1).max(128),
    action: z.enum(['remove', 'dismiss']),
    note: z.string().trim().max(2_000).optional(),
  })
  .strict();

export const socialPreferencesSchema = z.object({
  chatInApp: z.boolean(),
  boardPosts: z.boolean(),
  ownPostReplies: z.boolean(),
  announcements: z.boolean(),
  tradeDiscussions: z.boolean(),
  mentions: z.boolean(),
  systemActivityInApp: z.boolean(),
});

export const moderationActionSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('remove'),
    contentType: z.enum(['message', 'post', 'reply']),
    contentId: z.string().trim().min(1).max(128),
    reason: z.string().trim().min(1).max(2_000),
  }),
  z.object({
    action: z.literal('restore'),
    contentType: z.enum(['message', 'post', 'reply']),
    contentId: z.string().trim().min(1).max(128),
    reason: z.string().trim().min(1).max(2_000),
  }),
  z.object({
    action: z.literal('mute'),
    userId: z.string().trim().min(1).max(128),
    until: z.iso.datetime(),
    reason: z.string().trim().min(1).max(2_000),
  }),
  z.object({
    action: z.literal('unmute'),
    userId: z.string().trim().min(1).max(128),
    reason: z.string().trim().min(1).max(2_000),
  }),
]);

export interface SocialPageCursor {
  createdAt: string;
  id: string;
}

export function encodeSocialCursor(cursor: SocialPageCursor): string {
  return Buffer.from(JSON.stringify(cursor), 'utf8').toString('base64url');
}

/** Rows after the cursor in the newest-first (createdAt, id) order social pages use. */
export function afterSocialCursor(cursor: SocialPageCursor) {
  const createdAt = new Date(cursor.createdAt);
  return { OR: [{ createdAt: { lt: createdAt } }, { createdAt, id: { lt: cursor.id } }] };
}

/** One page of rows read newest first with `take: limit + 1`; the extra row only says there are more. */
export function toSocialPage<T extends { createdAt: Date; id: string }>(
  rows: readonly T[],
  limit: number
): { records: T[]; nextCursor: string | null } {
  const records = rows.slice(0, limit);
  const oldest = records.at(-1);
  return {
    records,
    nextCursor:
      rows.length > limit && oldest
        ? encodeSocialCursor({ createdAt: oldest.createdAt.toISOString(), id: oldest.id })
        : null,
  };
}

export function decodeSocialCursor(value: string | null): SocialPageCursor | null {
  if (!value) return null;

  try {
    const parsed = JSON.parse(Buffer.from(value, 'base64url').toString('utf8')) as Record<
      string,
      unknown
    >;
    if (
      typeof parsed.createdAt !== 'string' ||
      Number.isNaN(new Date(parsed.createdAt).getTime()) ||
      typeof parsed.id !== 'string' ||
      !parsed.id
    ) {
      return null;
    }
    return { createdAt: parsed.createdAt, id: parsed.id };
  } catch {
    return null;
  }
}

export function parseSocialPageSize(value: string | null): number {
  if (!value) return SOCIAL_PAGE_DEFAULT_SIZE;
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed) || parsed < 1) return SOCIAL_PAGE_DEFAULT_SIZE;
  return Math.min(parsed, SOCIAL_PAGE_MAX_SIZE);
}

export const markNotificationsReadSchema = z.union([
  z.object({ ids: z.array(z.string().trim().min(1).max(128)).min(1).max(100) }).strict(),
  z.object({ all: z.literal(true) }).strict(),
]);
