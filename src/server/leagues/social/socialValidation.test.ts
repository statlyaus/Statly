import { describe, expect, it } from 'vitest';

import {
  SOCIAL_REPLY_MAX_LENGTH,
  afterSocialCursor,
  createDirectMessageSchema,
  createMessageSchema,
  decodeSocialCursor,
  editMessageSchema,
  editReplySchema,
  markConversationReadSchema,
  openDirectConversationSchema,
  toSocialPage,
} from './socialValidation';

describe('social text validation', () => {
  it('trims padding before applying the length limit', () => {
    const body = `   ${'a'.repeat(SOCIAL_REPLY_MAX_LENGTH)}   `;

    const parsed = editReplySchema.safeParse({ body });

    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.body).toHaveLength(SOCIAL_REPLY_MAX_LENGTH);
    }
  });

  it('still rejects text that is too long once trimmed', () => {
    const parsed = editReplySchema.safeParse({ body: 'a'.repeat(SOCIAL_REPLY_MAX_LENGTH + 1) });

    expect(parsed.success).toBe(false);
  });

  it('rejects whitespace-only text', () => {
    expect(editReplySchema.safeParse({ body: '     ' }).success).toBe(false);
  });

  it('rejects a message made only of invisible characters', () => {
    const blank = '\u200B\u2060\uFEFF \u0000';
    expect(editMessageSchema.safeParse({ content: blank }).success).toBe(false);
    expect(
      createMessageSchema.safeParse({ content: blank, idempotencyKey: 'message-key-1' }).success
    ).toBe(false);
  });

  it('removes bidirectional overrides and control characters but keeps line breaks and emoji joiners', () => {
    const family = '\u{1F468}\u200D\u{1F469}\u200D\u{1F467}';
    const parsed = editMessageSchema.parse({
      content: `safe\u202Etxt.exe\u202C\nline two\u0007 ${family}`,
    });
    expect(parsed.content).toBe(`safetxt.exe\nline two ${family}`);
  });
});

describe('direct message validation', () => {
  const message = { content: 'Trade?', idempotencyKey: 'direct-key-1' };

  it('needs the coach to send to, and the same text rules as league chat', () => {
    expect(createDirectMessageSchema.safeParse({ ...message, memberId: 'member-1' }).success).toBe(
      true
    );
    expect(createDirectMessageSchema.safeParse(message).success).toBe(false);
    expect(
      createDirectMessageSchema.safeParse({ ...message, memberId: 'member-1', content: '\u200B' })
        .success
    ).toBe(false);
    expect(
      createDirectMessageSchema.safeParse({
        memberId: 'member-1',
        content: '',
        gif: { provider: 'giphy', id: 'abc123' },
        idempotencyKey: 'direct-key-1',
      }).success
    ).toBe(true);
  });

  it('refuses unknown fields, so a conversation id cannot ride along', () => {
    expect(
      createDirectMessageSchema.safeParse({ ...message, memberId: 'm', conversationId: 'c' })
        .success
    ).toBe(false);
    expect(createMessageSchema.safeParse({ ...message, memberId: 'member-1' }).success).toBe(false);
  });

  it('opens a DM by member id alone', () => {
    expect(openDirectConversationSchema.safeParse({ memberId: 'member-1' }).success).toBe(true);
    expect(openDirectConversationSchema.safeParse({ memberId: ' ' }).success).toBe(false);
    expect(openDirectConversationSchema.safeParse({}).success).toBe(false);
    expect(
      openDirectConversationSchema.safeParse({ memberId: 'member-1', content: 'hi' }).success
    ).toBe(false);
  });

  it('takes an optional whole, non-negative read sequence', () => {
    expect(markConversationReadSchema.safeParse({}).success).toBe(true);
    expect(markConversationReadSchema.safeParse({ sequence: 12 }).success).toBe(true);
    expect(markConversationReadSchema.safeParse({ sequence: -1 }).success).toBe(false);
    expect(markConversationReadSchema.safeParse({ sequence: 1.5 }).success).toBe(false);
    expect(markConversationReadSchema.safeParse({ channel: 'chat' }).success).toBe(false);
  });
});

describe('social paging', () => {
  const rows = ['c', 'b', 'a'].map((id, index) => ({
    id,
    createdAt: new Date(Date.UTC(2026, 0, 3 - index)),
  }));

  it('drops the extra row and points the cursor at the oldest row kept', () => {
    const { records, nextCursor } = toSocialPage(rows, 2);

    expect(records.map((row) => row.id)).toEqual(['c', 'b']);
    expect(decodeSocialCursor(nextCursor)).toEqual({
      createdAt: '2026-01-02T00:00:00.000Z',
      id: 'b',
    });
  });

  it('has no cursor on the last page or an empty one', () => {
    expect(toSocialPage(rows, 3)).toEqual({ records: rows, nextCursor: null });
    expect(toSocialPage([], 3)).toEqual({ records: [], nextCursor: null });
  });

  it('continues after the cursor, with the id settling equal times', () => {
    const createdAt = '2026-01-02T00:00:00.000Z';
    expect(afterSocialCursor({ createdAt, id: 'b' })).toEqual({
      OR: [
        { createdAt: { lt: new Date(createdAt) } },
        { createdAt: new Date(createdAt), id: { lt: 'b' } },
      ],
    });
  });
});
