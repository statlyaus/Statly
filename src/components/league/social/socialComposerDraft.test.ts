// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  SOCIAL_COMPOSER_DRAFT_TTL_MS,
  clearSocialComposerDraft,
  createSocialComposerAttemptKey,
  getSocialComposerDraftKey,
  readSocialComposerDraft,
  writeSocialComposerDraft,
} from './socialComposerDraft';

describe('socialComposerDraft', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('isolates league, draft-room, and contextual drafts', () => {
    const base = {
      userId: 'user-1',
      leagueId: 'league-1',
      leagueSeasonId: 'season-1',
    };

    const leagueKey = getSocialComposerDraftKey({
      ...base,
      surface: { type: 'league-chat' },
    });
    const draftKey = getSocialComposerDraftKey({
      ...base,
      surface: { type: 'draft-chat', draftId: 'draft-1' },
    });
    const contextualKey = getSocialComposerDraftKey({
      ...base,
      surface: { type: 'league-chat' },
      discussion: { type: 'player', id: 'player-1' },
    });

    const directKey = getSocialComposerDraftKey({
      ...base,
      surface: { type: 'direct-message', memberId: 'same-id' },
    });
    const otherDirectKey = getSocialComposerDraftKey({
      ...base,
      surface: { type: 'direct-message', memberId: 'other-id' },
    });
    const replyKey = getSocialComposerDraftKey({
      ...base,
      surface: { type: 'post-reply', postId: 'same-id' },
    });

    expect(
      new Set([leagueKey, draftKey, contextualKey, directKey, otherDirectKey, replyKey]).size
    ).toBe(6);
  });

  it('round-trips a draft and its stable retry key', () => {
    writeSocialComposerDraft(
      localStorage,
      'composer-key',
      { value: 'Unfinished message', attemptKey: 'chat:attempt-1' },
      100
    );

    expect(readSocialComposerDraft(localStorage, 'composer-key', 200)).toEqual({
      value: 'Unfinished message',
      attemptKey: 'chat:attempt-1',
      updatedAt: 100,
    });
  });

  it('expires abandoned drafts and removes empty drafts', () => {
    writeSocialComposerDraft(localStorage, 'expired', { value: 'Old draft' }, 100);
    expect(
      readSocialComposerDraft(localStorage, 'expired', 100 + SOCIAL_COMPOSER_DRAFT_TTL_MS + 1)
    ).toBeNull();
    expect(localStorage.getItem('expired')).toBeNull();

    localStorage.setItem('empty', 'stale');
    writeSocialComposerDraft(localStorage, 'empty', { value: '' });
    expect(localStorage.getItem('empty')).toBeNull();
  });

  it('creates server-compatible attempt keys', () => {
    vi.stubGlobal('crypto', { randomUUID: () => 'attempt-uuid' });
    expect(createSocialComposerAttemptKey('chat')).toBe('chat:attempt-uuid');
    vi.unstubAllGlobals();
  });

  it('swallows storage quota and security errors on read, write, and clear', () => {
    const failingStorage = {
      getItem: () => {
        throw new DOMException('Blocked', 'SecurityError');
      },
      setItem: () => {
        throw new DOMException('Quota exceeded', 'QuotaExceededError');
      },
      removeItem: () => {
        throw new DOMException('Blocked', 'SecurityError');
      },
    };

    expect(readSocialComposerDraft(failingStorage, 'k')).toBeNull();
    expect(() =>
      writeSocialComposerDraft(failingStorage, 'k', { value: 'hello', attemptKey: 'chat:1' })
    ).not.toThrow();
    expect(() => clearSocialComposerDraft(failingStorage, 'k')).not.toThrow();
  });
});
