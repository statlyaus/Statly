import { venueLabel } from '@/lib/aflFixtureView';

export interface CalendarMatch {
  readonly matchUid: string;
  readonly homeTeam: string;
  readonly awayTeam: string;
  readonly venue: string;
  readonly startTimeUtc: Date;
  readonly lastUpdatedAt: Date;
  /** The match's page. */
  readonly url: string;
}

/** An AFL match with its breaks. */
const MATCH_LENGTH_MS = 160 * 60_000;

const stamp = (date: Date) => date.toISOString().replace(/[-:]|\.\d{3}/g, '');
// RFC 5545 TEXT: backslash, semicolon and comma are escaped. No name here holds a line break.
const text = (value: string) => value.replace(/[\\;,]/g, (char) => `\\${char}`);

/**
 * AFL matches as an iCalendar file (RFC 5545). A calendar app that subscribes to the address asks for
 * it again, and finds a moved match by its UID.
 */
export function aflCalendarFile(name: string, matches: readonly CalendarMatch[]): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Statly//AFL fixture//EN',
    'METHOD:PUBLISH',
    `NAME:${text(name)}`,
    `X-WR-CALNAME:${text(name)}`,
    'REFRESH-INTERVAL;VALUE=DURATION:PT12H',
    'X-PUBLISHED-TTL:PT12H',
    ...matches.flatMap((match) => [
      'BEGIN:VEVENT',
      `UID:${match.matchUid}@statly.com.au`,
      `DTSTAMP:${stamp(match.lastUpdatedAt)}`,
      `DTSTART:${stamp(match.startTimeUtc)}`,
      `DTEND:${stamp(new Date(match.startTimeUtc.getTime() + MATCH_LENGTH_MS))}`,
      `SUMMARY:${text(`${match.homeTeam} v ${match.awayTeam}`)}`,
      `LOCATION:${text(venueLabel(match.venue))}`,
      `URL:${match.url}`,
      'END:VEVENT',
    ]),
    'END:VCALENDAR',
  ];
  return `${lines.join('\r\n')}\r\n`;
}

/** The answer to a request for a calendar file. */
export function calendarResponse(filename: string, contents: string): Response {
  return new Response(contents, {
    headers: {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Content-Disposition': `inline; filename="${filename}.ics"`,
      'Cache-Control': 'public, max-age=0, s-maxage=3600',
    },
  });
}
