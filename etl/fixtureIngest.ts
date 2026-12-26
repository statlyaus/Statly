/**
 * AFL fixture ingest: turns the rows `fetch_fw_fixture.R` reads from Footywire through fitzRoy into
 * the PostgreSQL `AflMatch` rows that lineup locks, competition timing, live scoring and the
 * stats processor's live gate read. Pure: no database client here, so it is tested without credentials.
 *
 * Every rule fails closed. A row with an unknown club, venue or start time, or a completed-match
 * count the fixture cannot explain, rejects the whole batch before anything is written.
 */

export type FixtureSourceRow = {
  season: number;
  season_game: number;
  round_label: string;
  home_team: string;
  away_team: string;
  venue: string;
  /** Venue-local wall clock, `YYYY-MM-DD HH:MM[:SS]`. fitzRoy labels it UTC; it is not. */
  local_start: string;
  /** How many of the season's games Footywire has posted match stats for. */
  completed_match_count: number;
};

export type FixtureMatchStatus = 'scheduled' | 'in_progress' | 'final';

/**
 * `dataSource` of a stored match the source no longer lists because the game is now in another round,
 * or has home and away swapped (`leftoverMatches`). The row stays, with its tips; readers leave it
 * out (src/server/etl/listedAflMatches.ts), and it counts again if the source lists it again.
 */
export const UNLISTED_DATA_SOURCE = 'footywire_fitzroy_unlisted';

export type FixtureMatch = {
  match_uid: string;
  season: number;
  round_number: number;
  round: number;
  home_team: string;
  away_team: string;
  venue: string;
  start_time_utc: string;
  status: FixtureMatchStatus;
  confirmed_bye_teams: string[];
  data_source: 'footywire_fitzroy' | typeof UNLISTED_DATA_SOURCE;
};

const CLUBS: Record<string, { name: string; abbr: string }> = {
  Adelaide: { name: 'Adelaide', abbr: 'ADE' },
  'Brisbane Lions': { name: 'Brisbane Lions', abbr: 'BRL' },
  Carlton: { name: 'Carlton', abbr: 'CAR' },
  Collingwood: { name: 'Collingwood', abbr: 'COL' },
  Essendon: { name: 'Essendon', abbr: 'ESS' },
  Fremantle: { name: 'Fremantle', abbr: 'FRE' },
  Geelong: { name: 'Geelong', abbr: 'GEE' },
  'Gold Coast': { name: 'Gold Coast', abbr: 'GCS' },
  GWS: { name: 'GWS', abbr: 'GWS' },
  Hawthorn: { name: 'Hawthorn', abbr: 'HAW' },
  Melbourne: { name: 'Melbourne', abbr: 'MEL' },
  'North Melbourne': { name: 'North Melbourne', abbr: 'NTH' },
  'Port Adelaide': { name: 'Port Adelaide', abbr: 'PTA' },
  Richmond: { name: 'Richmond', abbr: 'RIC' },
  'St Kilda': { name: 'St Kilda', abbr: 'STK' },
  Sydney: { name: 'Sydney', abbr: 'SYD' },
  'West Coast': { name: 'West Coast', abbr: 'WCE' },
  'Western Bulldogs': { name: 'Western Bulldogs', abbr: 'WBD' },
  // Footywire's fixture still calls the Bulldogs Footscray.
  Footscray: { name: 'Western Bulldogs', abbr: 'WBD' },
};

const ALL_CLUB_NAMES = [...new Set(Object.values(CLUBS).map((club) => club.name))].sort();

// Footywire venue names, as its fixture prints them, to the venue's time zone.
const VENUE_TIME_ZONES: Record<string, string> = {
  'Adelaide Oval': 'Australia/Adelaide',
  'Barossa Park': 'Australia/Adelaide',
  'Norwood Oval': 'Australia/Adelaide',
  Carrara: 'Australia/Brisbane',
  Gabba: 'Australia/Brisbane',
  "Cazaly's Stadium": 'Australia/Brisbane',
  'Riverway Stadium': 'Australia/Brisbane',
  Docklands: 'Australia/Melbourne',
  'Eureka Stadium': 'Australia/Melbourne',
  'Kardinia Park': 'Australia/Melbourne',
  'M.C.G.': 'Australia/Melbourne',
  'Mars Stadium': 'Australia/Melbourne',
  'Hands Oval': 'Australia/Perth',
  'Perth Stadium': 'Australia/Perth',
  Subiaco: 'Australia/Perth',
  'Manuka Oval': 'Australia/Sydney',
  'S.C.G.': 'Australia/Sydney',
  'Stadium Australia': 'Australia/Sydney',
  'Sydney Showground': 'Australia/Sydney',
  'Marrara Oval': 'Australia/Darwin',
  'TIO Stadium': 'Australia/Darwin',
  'Traeger Park': 'Australia/Darwin',
  'Bellerive Oval': 'Australia/Hobart',
  'Ninja Stadium': 'Australia/Hobart',
  'York Park': 'Australia/Hobart',
  'UTAS Stadium': 'Australia/Hobart',
};

/** A Footywire fixture club label to its canonical name and abbreviation, or throws. */
export function footywireClub(name: string): { name: string; abbr: string } {
  const found = CLUBS[String(name ?? '').trim()];
  if (!found) throw new Error(`Unknown Footywire club "${name}"`);
  return found;
}

/**
 * Footywire names finals instead of numbering them. Each finals week is numbered on from the
 * season's last home-and-away round (the AFL's own numbering: 2025's Round 24 is followed by
 * finals rounds 25 to 28). etl/fetch_fw_round.R numbers the stats rows by the same rule, so a
 * final's stats carry the fixture's match_uid.
 */
export const FINALS_WEEK: Readonly<Record<string, number>> = {
  'Wildcard Final': 1,
  'Qualifying Final': 1,
  'Elimination Final': 1,
  'Semi Final': 2,
  'Preliminary Final': 3,
  'Grand Final': 4,
};

function homeAndAwayRound(label: string): number | null {
  const match = /^Round (\d+)$/.exec(String(label ?? '').trim());
  return match ? Number(match[1]) : null;
}

/** Numbers every round label, or throws on one it cannot number. */
function roundNumbers(labels: readonly string[]): number[] {
  const trimmed = labels.map((label) => String(label ?? '').trim());
  const numbered = trimmed.map(homeAndAwayRound);
  const homeAndAway = numbered.filter((round): round is number => round !== null);
  return trimmed.map((label, index) => {
    const round = numbered[index];
    if (round !== null) return round;
    const week = FINALS_WEEK[label];
    if (week === undefined) throw new Error(`Unknown Footywire round "${label}"`);
    if (homeAndAway.length === 0) {
      throw new Error('Footywire fixture has finals but no numbered home-and-away round');
    }
    return Math.max(...homeAndAway) + week;
  });
}

function zoneOffsetMs(utcMs: number, timeZone: string): number {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-AU', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
      .formatToParts(new Date(utcMs))
      .map((part) => [part.type, part.value])
  );
  const wallMs = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(parts.hour),
    Number(parts.minute),
    Number(parts.second)
  );
  return wallMs - utcMs;
}

function parseExtraVenueTimeZones(
  raw: string | undefined,
  explicit?: Readonly<Record<string, string>>
): Record<string, string> {
  const combined: Record<string, string> = {};
  const addEntry = (venue: string, timeZone: unknown) => {
    const trimmedVenue = venue.trim();
    const trimmedZone = typeof timeZone === 'string' ? timeZone.trim() : '';
    if (!trimmedVenue || !trimmedZone) {
      throw new Error(`Invalid ETL_EXTRA_VENUE_TIME_ZONES entry for venue "${venue}"`);
    }
    try {
      new Intl.DateTimeFormat('en-AU', { timeZone: trimmedZone });
    } catch {
      throw new Error(
        `Invalid IANA time zone "${trimmedZone}" in ETL_EXTRA_VENUE_TIME_ZONES for venue "${trimmedVenue}"`
      );
    }
    combined[trimmedVenue] = trimmedZone;
  };

  if (raw && raw.trim() !== '') {
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new Error(
        'ETL_EXTRA_VENUE_TIME_ZONES must be a valid JSON object mapping venue names to IANA time zones'
      );
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error(
        'ETL_EXTRA_VENUE_TIME_ZONES must be a JSON object mapping venue names to IANA time zones'
      );
    }
    for (const [venue, timeZone] of Object.entries(parsed)) {
      addEntry(venue, timeZone);
    }
  }

  if (explicit) {
    for (const [venue, timeZone] of Object.entries(explicit)) {
      addEntry(venue, timeZone);
    }
  }

  return combined;
}

function venueLocalToUtc(
  localStart: string,
  venue: string,
  extraVenueTimeZones: Readonly<Record<string, string>> = {}
): Date {
  const trimmedVenue = String(venue ?? '').trim();
  const timeZone = extraVenueTimeZones[trimmedVenue] ?? VENUE_TIME_ZONES[trimmedVenue];
  if (!timeZone) throw new Error(`Unknown Footywire venue "${venue}"`);

  const match = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/.exec(
    String(localStart ?? '').trim()
  );
  if (!match) throw new Error(`Unreadable Footywire start time "${localStart}"`);
  const [, year, month, day, hour, minute, second = '0'] = match;
  const wallMs = Date.UTC(+year, +month - 1, +day, +hour, +minute, +second);

  let utcMs = wallMs - zoneOffsetMs(wallMs, timeZone);
  utcMs = wallMs - zoneOffsetMs(utcMs, timeZone);
  return new Date(utcMs);
}

export function buildFixtureMatches(
  rows: readonly FixtureSourceRow[],
  now: Date,
  options: { round?: number; extraVenueTimeZones?: Readonly<Record<string, string>> } = {}
): FixtureMatch[] {
  if (rows.length === 0) throw new Error('Footywire returned no fixture rows');

  const extraVenueTimeZones = parseExtraVenueTimeZones(
    process.env.ETL_EXTRA_VENUE_TIME_ZONES,
    options.extraVenueTimeZones
  );

  const season = Number(rows[0].season);
  const completedCount = Number(rows[0].completed_match_count);
  if (!Number.isInteger(season)) throw new Error(`Unreadable fixture season "${rows[0].season}"`);
  if (!Number.isInteger(completedCount) || completedCount < 0) {
    throw new Error(`Unreadable completed-match count "${rows[0].completed_match_count}"`);
  }

  const rounds = roundNumbers(rows.map((row) => row.round_label));
  const placed = rows.map((row, index) => {
    if (Number(row.season) !== season) throw new Error('Fixture rows span more than one season');
    if (Number(row.completed_match_count) !== completedCount) {
      throw new Error('Fixture rows disagree on the completed-match count');
    }
    if (!Number.isInteger(Number(row.season_game))) {
      throw new Error(`Unreadable season game "${row.season_game}"`);
    }
    return {
      seasonGame: Number(row.season_game),
      round: rounds[index],
      home: footywireClub(row.home_team),
      away: footywireClub(row.away_team),
      venue: String(row.venue).trim(),
      startsAt: venueLocalToUtc(row.local_start, row.venue, extraVenueTimeZones),
    };
  });

  // Footywire posts match stats in fixture order, so the first `completedCount` games of the
  // season (finals included) are the completed ones. A count the clock cannot explain is refused.
  const bySeasonGame = [...placed].sort((a, b) => a.seasonGame - b.seasonGame);
  const started = placed.filter((game) => game.startsAt.getTime() <= now.getTime()).length;
  if (completedCount > started) {
    throw new Error(
      `Footywire reports ${completedCount} completed matches but the fixture has ${started} started`
    );
  }
  const completed = new Set(bySeasonGame.slice(0, completedCount));
  for (const game of completed) {
    if (game.startsAt.getTime() > now.getTime()) {
      throw new Error(`Footywire reports season game ${game.seasonGame} complete before its start`);
    }
  }

  const clubsByRound = new Map<number, Set<string>>();
  for (const game of placed) {
    const clubs = clubsByRound.get(game.round) ?? new Set<string>();
    clubs.add(game.home.name).add(game.away.name);
    clubsByRound.set(game.round, clubs);
  }

  const seen = new Set<string>();
  const matches = placed.flatMap((game): FixtureMatch[] => {
    if (options.round !== undefined && game.round !== options.round) return [];

    const matchUid = `${season}-R${game.round}-${game.home.abbr}-${game.away.abbr}`;
    if (seen.has(matchUid)) throw new Error(`Duplicate fixture match ${matchUid}`);
    seen.add(matchUid);

    const playing = clubsByRound.get(game.round)!;
    return [
      {
        match_uid: matchUid,
        season,
        round_number: game.round,
        round: game.round,
        home_team: game.home.name,
        away_team: game.away.name,
        venue: game.venue,
        start_time_utc: game.startsAt.toISOString(),
        status: completed.has(game)
          ? 'final'
          : game.startsAt.getTime() <= now.getTime()
            ? 'in_progress'
            : 'scheduled',
        confirmed_bye_teams: ALL_CLUB_NAMES.filter((name) => !playing.has(name)),
        data_source: 'footywire_fitzroy',
      },
    ];
  });

  if (options.round !== undefined && matches.length === 0) {
    throw new Error(`Footywire returned no fixture rows for round ${options.round}`);
  }
  return matches;
}

const COMPARED_FIELDS: (keyof FixtureMatch)[] = [
  'season',
  'round_number',
  'round',
  'home_team',
  'away_team',
  'venue',
  'start_time_utc',
  'status',
  'confirmed_bye_teams',
  'data_source',
];

export function changedFixtureMatches(
  matches: readonly FixtureMatch[],
  stored: ReadonlyMap<string, Record<string, unknown>>
): FixtureMatch[] {
  return matches.filter((match) => {
    const existing = stored.get(match.match_uid);
    if (!existing) return true;
    return COMPARED_FIELDS.some(
      (field) => JSON.stringify(existing[field]) !== JSON.stringify(match[field])
    );
  });
}

/**
 * A match locks for tipping once its stored start has passed, and other tipsters' picks and the tip
 * split show from then on. A later refresh that pushes the start back (a delayed bounce) must not
 * reopen it, so a match whose stored start has passed keeps that start and stays at least
 * `in_progress`. A start moved earlier is taken as listed, and so is a postponement: a start pushed
 * back by more than `DELAYED_BOUNCE_HOLD_MS` is a different game day, and holding it would keep the
 * live stats window open and close the final one before the replay ends.
 */
export const DELAYED_BOUNCE_HOLD_MS = 6 * 3_600_000;

export function holdStartedMatches(
  matches: readonly FixtureMatch[],
  stored: ReadonlyMap<string, Record<string, unknown>>,
  now: Date
): FixtureMatch[] {
  return matches.map((match) => {
    const storedStart = stored.get(match.match_uid)?.start_time_utc;
    if (typeof storedStart !== 'string') return match;
    const storedMs = Date.parse(storedStart);
    const delayMs = Date.parse(match.start_time_utc) - storedMs;
    if (storedMs > now.getTime() || delayMs <= 0 || delayMs > DELAYED_BOUNCE_HOLD_MS) return match;
    return {
      ...match,
      start_time_utc: storedStart,
      status: match.status === 'final' ? 'final' : 'in_progress',
    };
  });
}

/** Tips open well before this, and a match must never be missing when its round is played. */
const HOLD_BACK_LIMIT_MS = 7 * 24 * 3_600_000;

const clubPair = (match: Pick<FixtureMatch, 'home_team' | 'away_team'>) =>
  [match.home_team, match.away_team].sort().join('|');

/**
 * Stored matches that a whole-season page has replaced: the same two clubs are newly listed in
 * another home and away round, or in the same round with home and away swapped. They come back
 * marked `UNLISTED_DATA_SOURCE`, never deleted.
 *
 * A short page must not take a match away, so this marks nothing unless the page accounts for every
 * stored match still to be played or already final. Two clubs' other meeting is no evidence, because
 * it was stored before, and nor is a final between them. A match that has started stays as it is.
 *
 * Being newly listed is the only evidence of a move, and storing the new row uses it up. So when the
 * page is short, the new rows of pairs with a missing match come back in `heldBack`, to be stored by the
 * next page that accounts for everything. A match due within `HOLD_BACK_LIMIT_MS` is never held back.
 */
export function leftoverMatches(
  matches: readonly FixtureMatch[],
  stored: ReadonlyMap<string, Record<string, unknown>>,
  lastHomeAndAwayRound: number,
  now: Date
): { leftovers: FixtureMatch[]; heldBack: ReadonlySet<string> } {
  const current = [...(stored as ReadonlyMap<string, FixtureMatch>).values()].filter(
    (match) => match.data_source !== UNLISTED_DATA_SOURCE
  );
  const known = new Set(current.map((match) => match.match_uid));
  const listed = new Set(matches.map((match) => match.match_uid));
  const arrivals = matches.filter(
    (match) => !known.has(match.match_uid) && match.round <= lastHomeAndAwayRound
  );
  const toPlay = (match: FixtureMatch) => Date.parse(match.start_time_utc) > now.getTime();
  const missing = current.filter(
    (match) => !listed.has(match.match_uid) && (match.status === 'final' || toPlay(match))
  );
  const accountedFor = missing.every((match) => {
    const samePair = (other: FixtureMatch) => clubPair(other) === clubPair(match);
    const arrived = arrivals.filter(samePair);
    const swapped = (other: FixtureMatch) => arrived.some(({ round }) => round === other.round);
    const moved = missing.filter((other) => samePair(other) && !swapped(other));
    return moved.length <= arrived.length;
  });
  if (!accountedFor) {
    const missingPairs = new Set(missing.map(clubPair));
    const held = arrivals.filter(
      (match) =>
        missingPairs.has(clubPair(match)) &&
        Date.parse(match.start_time_utc) - now.getTime() > HOLD_BACK_LIMIT_MS
    );
    return { leftovers: [], heldBack: new Set(held.map((match) => match.match_uid)) };
  }
  return {
    leftovers: missing
      .filter((match) => match.status === 'scheduled' && toPlay(match))
      .map((match) => ({ ...match, data_source: UNLISTED_DATA_SOURCE })),
    heldBack: new Set(),
  };
}

export async function ingestFixtureRows(
  rows: readonly FixtureSourceRow[],
  deps: {
    now: Date;
    round?: number;
    readStored: (season: number) => Promise<Map<string, Record<string, unknown>>>;
    write: (matches: FixtureMatch[]) => Promise<void>;
  }
): Promise<{ matches: number; written: number }> {
  const matches = buildFixtureMatches(rows, deps.now, { round: deps.round });
  const stored = await deps.readStored(matches[0].season);
  let changed = changedFixtureMatches(holdStartedMatches(matches, stored, deps.now), stored);
  // Only a whole-season page can show that a match has left its round.
  if (deps.round === undefined) {
    const lastRound = Math.max(...rows.map((row) => homeAndAwayRound(row.round_label) ?? 0));
    const { leftovers, heldBack } = leftoverMatches(matches, stored, lastRound, deps.now);
    changed = [...changed.filter((match) => !heldBack.has(match.match_uid)), ...leftovers];
  }
  if (changed.length > 0) await deps.write(changed);
  return { matches: matches.length, written: changed.length };
}

/**
 * The fixture match two clubs play in, whichever of them is listed first. The stats feed lists each
 * player's own club first, so an away club's rows name the game AWAY-HOME; the fixture's HOME-AWAY
 * match is the one id both clubs' stats must carry.
 */
export function findFixtureMatch<T extends Pick<FixtureMatch, 'home_team' | 'away_team'>>(
  matches: readonly T[],
  teamAbbr: string,
  oppAbbr: string
): T | undefined {
  const clubs = [teamAbbr, oppAbbr].sort().join('|');
  return matches.find(
    (match) =>
      [footywireClub(match.home_team).abbr, footywireClub(match.away_team).abbr]
        .sort()
        .join('|') === clubs
  );
}

/**
 * Whether the stats processor may store a game's stats. Footywire posts match stats after full time,
 * when the fixture marks the game final, so live and final games are stored. A game that has not
 * started, or whose status is unknown or missing, is skipped. Backfill stores historical games
 * whatever their stored status.
 */
export function shouldStoreMatchStats(status: unknown, backfill: boolean): boolean {
  return backfill || status === 'in_progress' || status === 'final';
}

/** How long after the first bounce a final game keeps the live stats window open. */
export const FINAL_STATS_WINDOW_MS = 6 * 60 * 60 * 1000;

/**
 * Whether liveGuard should run the stats pipeline: a game is in progress, or a game that started in
 * the last FINAL_STATS_WINDOW_MS is final. Without the second case the last game of a window turns
 * final (its stats just posted) with nothing left in progress, and its stats are never fetched.
 */
export function statsWindowOpen(
  matches: readonly Pick<FixtureMatch, 'status' | 'start_time_utc'>[],
  now: Date
): boolean {
  return matches.some((match) => {
    if (match.status === 'in_progress') return true;
    const startedAgo = now.getTime() - Date.parse(match.start_time_utc);
    return match.status === 'final' && startedAgo >= 0 && startedAgo <= FINAL_STATS_WINDOW_MS;
  });
}
