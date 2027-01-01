import { describe, expect, it } from 'vitest';

import { messageDay } from './socialTimelineHelpers';

describe('messageDay', () => {
  const now = new Date(2027, 0, 1, 9);

  it.each([
    [new Date(2027, 0, 1, 0, 5), 'Today'],
    [new Date(2026, 11, 31, 23, 55), 'Yesterday'],
    [new Date(2026, 11, 30, 12), 'Wednesday 30 December 2026'],
    [new Date(2027, 0, 20, 12), 'Wednesday 20 January'],
  ])('names the day of %s', (sent, label) => {
    expect(messageDay(sent.toISOString(), now)).toBe(label);
  });

  it('says so when there is no readable date', () => {
    expect(messageDay('soon', now)).toBe('Unknown date');
  });
});
