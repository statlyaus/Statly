import { describe, expect, it } from 'vitest';

import { generateDeterministicMemberId } from './memberId';

describe('generateDeterministicMemberId', () => {
  it('produces deterministic URL-safe ids for a (leagueId, userId) pair', () => {
    const first = generateDeterministicMemberId('league/1+a', 'user:2=b');
    const second = generateDeterministicMemberId('league/1+a', 'user:2=b');
    const different = generateDeterministicMemberId('league/1+a', 'user:3=b');

    expect(first).toBe(second);
    expect(first).not.toBe(different);
    expect(first).toMatch(/^[A-Za-z0-9_-]+_[A-Za-z0-9_-]+$/);
  });

  it('rejects empty inputs', () => {
    expect(() => generateDeterministicMemberId('', 'user-1')).toThrow(/leagueId/);
    expect(() => generateDeterministicMemberId('league-1', '')).toThrow(/userId/);
  });
});
