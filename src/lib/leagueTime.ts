/**
 * League-scheduled times (draft starts, lineup locks, matchup starts, waiver runs, picks) are shown
 * in the league's own timezone with its abbreviation, never silently in the viewer's zone.
 */
const LEAGUE_TIME_OPTIONS = {
  full: { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' },
  time: { hour: 'numeric', minute: '2-digit' },
  day: { weekday: 'short', hour: 'numeric', minute: '2-digit' },
} as const satisfies Record<string, Intl.DateTimeFormatOptions>;

function formatIn(
  date: Date,
  timeZone: string | undefined,
  options: Intl.DateTimeFormatOptions
): string {
  try {
    return new Intl.DateTimeFormat('en-AU', { ...options, timeZone }).format(date);
  } catch {
    return new Intl.DateTimeFormat('en-AU', { ...options, timeZone: 'UTC' }).format(date);
  }
}

/** Format an instant in the league's timezone, e.g. "Sat, 3 Oct, 7:30 pm AEST" or "7:30 pm AEST". */
export function formatLeagueTime(
  value: string | Date,
  timeZone: string | undefined,
  style: keyof typeof LEAGUE_TIME_OPTIONS = 'full'
): string {
  return formatIn(new Date(value), timeZone, {
    ...LEAGUE_TIME_OPTIONS[style],
    timeZoneName: 'short',
  });
}

/** The day alone, e.g. "Sat 3 Oct", for a page that puts the time and its zone on the next line. */
export function formatLeagueDate(value: string | Date, timeZone: string | undefined): string {
  const options = { weekday: 'short', day: 'numeric', month: 'short' } as const;
  return formatIn(new Date(value), timeZone, options).replace(',', '');
}

/** A league time inside a sentence: "Saturday 6 March at 7:30 pm AEDT", "Sunday 7 March at midday AEDT". */
export function formatLeagueDayAndTime(value: string | Date, timeZone = 'UTC'): string {
  const date = new Date(value);
  const day = formatIn(date, timeZone, { weekday: 'long', day: 'numeric', month: 'long' });
  const time = formatLeagueTime(date, timeZone, 'time')
    .replace(/^12:00\sam/, 'midnight')
    .replace(/^12:00\spm/, 'midday');
  return `${day.replace(',', '')} at ${time}`;
}
