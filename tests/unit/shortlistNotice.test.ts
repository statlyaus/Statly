import { describe, expect, it } from 'vitest';

import { shortlistNotice } from '@/components/league/players/shortlistNotice';

const now = new Date('2026-12-30T00:00:00.000Z');
const notice = (draftDate?: string) =>
  shortlistNotice({ draftDate, timeZone: 'Australia/Melbourne' }, now);

describe('why the watchlist and queue are not open yet', () => {
  it('waits for the commissioner while no draft time is set', () => {
    expect(notice()).toBe(
      'Your watchlist and queue open once your commissioner sets the draft time.'
    );
  });

  it('names the saved time and waits for a second team', () => {
    expect(notice('2026-12-31T08:00:00.000Z')).toMatch(
      /^The draft starts on Thursday 31 December at 7:00\spm AEDT\. .* once a second team joins\.$/u
    );
  });

  it('asks for a new time once the saved one has passed', () => {
    expect(notice('2026-12-29T08:00:00.000Z')).toMatch(/^The draft time has passed\./u);
  });
});
