import { describe, expect, it } from 'vitest';

import { draftCalendarFile } from '@/lib/draftCalendarFile';

const now = new Date('2026-02-01T09:30:00.000Z');

describe('draftCalendarFile', () => {
  it('builds a calendar event with CRLF lines and the draft start in UTC', () => {
    const file = draftCalendarFile(
      { id: 'league-1', name: 'Premier', draftDate: '2026-03-01T08:00:00.000Z' },
      now
    );

    expect(file.contents.split('\r\n')).toEqual([
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Statly//EN',
      'BEGIN:VEVENT',
      'UID:league-1-draft@statly',
      'DTSTAMP:20260201T093000Z',
      'DTSTART:20260301T080000Z',
      'SUMMARY:Premier draft',
      'DESCRIPTION:Draft for Premier',
      'END:VEVENT',
      'END:VCALENDAR',
      '',
    ]);
  });

  it('escapes league names so commas, semicolons and backslashes cannot garble the event', () => {
    const file = draftCalendarFile(
      { id: 'league-1', name: 'Mates, Work; A\\B', draftDate: '2026-03-01T08:00:00.000Z' },
      now
    );

    expect(file.contents).toContain('SUMMARY:Mates\\, Work\\; A\\\\B draft\r\n');
  });

  it('accepts a draft time written without milliseconds', () => {
    const file = draftCalendarFile(
      { id: 'league-1', name: 'Premier', draftDate: '2026-03-01T08:00:00Z' },
      now
    );

    expect(file.contents).toContain('DTSTART:20260301T080000Z\r\n');
  });

  it('names the file after the league in plain words, without characters files cannot hold', () => {
    expect(
      draftCalendarFile({ id: 'l', name: 'Premier League', draftDate: '2026-03-01T08:00:00Z' }, now)
        .filename
    ).toBe('Premier League draft.ics');
    expect(
      draftCalendarFile({ id: 'l', name: 'A/B: "C"?', draftDate: '2026-03-01T08:00:00Z' }, now)
        .filename
    ).toBe('AB C draft.ics');
  });
});
