/** A league's draft as an .ics calendar file (RFC 5545) the browser can save. */
export function draftCalendarFile(
  league: { id: string; name: string; draftDate: string },
  now: Date = new Date()
): { filename: string; contents: string } {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Statly//EN',
    'BEGIN:VEVENT',
    `UID:${league.id}-draft@statly`,
    `DTSTAMP:${utcStamp(now)}`,
    `DTSTART:${utcStamp(new Date(league.draftDate))}`,
    `SUMMARY:${escapeText(`${league.name} draft`)}`,
    `DESCRIPTION:${escapeText(`Draft for ${league.name}`)}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ];
  const safeName = league.name
    .replace(/[/\\:*?"<>|]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return {
    filename: `${safeName || 'League'} draft.ics`,
    contents: `${lines.join('\r\n')}\r\n`,
  };
}

function utcStamp(date: Date): string {
  return date
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}/, '');
}

// RFC 5545 TEXT: backslash, semicolon, comma and newline must be escaped.
function escapeText(value: string): string {
  return value.replace(/[\\;,]/g, (char) => `\\${char}`).replace(/\r?\n/g, '\\n');
}
