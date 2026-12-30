/**
 * Player stats while matches are played, from the API behind afl.com.au (the one fitzRoy's
 * `fetch_player_stats_afl` reads), written to `AflLiveStats` for signed-in league pages. For display
 * only: Footywire posts the final numbers after full time, and every score, standing and ranking comes
 * from those (`PlayerMatchStat`).
 *
 * Off unless `AFL_LIVE_STATS` is `on`. The AFL gives a token to anyone who asks but has not agreed to
 * this use, and its website terms restrict public reuse, so these numbers stay off public pages. A
 * refusal is taken as one: it is logged, and we ask less and less often. A failure here never stops the
 * stats import.
 */
import { footywireClub } from './fixtureIngest';
import { wait } from './liveScores';
import type { WindowMatch } from './liveScoreStore';
import type { LiveStatsStore, LiveStatsWrite } from './liveStatsStore';
import type { ProcessedStats } from './normalizePlayerRow';

const TOKEN_URL = 'https://api.afl.com.au/cfs/afl/WMCTok';
const STATS_URL = 'https://api.afl.com.au/cfs/afl/playerStats/match/';
const MATCHES_URL = 'https://aflapi.afl.com.au/afl/v2/matches';
/** The men's competition. */
const AFL_COMPETITION_ID = '1';

const DAY_MS = 24 * 60 * 60_000;
const POLL_MS = 60_000;
const BACK_OFF_MAX_MS = 10 * 60_000;
const REQUEST_TIMEOUT_MS = 20_000;
const CLOSES_AFTER_MS = 5 * 60 * 60_000;
const SAME_MATCH_MS = 36 * 60 * 60_000;
/** Every club names at least this many players. */
const MIN_PLAYERS_PER_CLUB = 22;

/**
 * The AFL's club ids, to the names the fixture stores. Its club names are no use for this: some clubs
 * play the Indigenous round under another name.
 */
const AFL_CLUBS: Readonly<Record<string, string>> = {
  CD_T10: 'Adelaide',
  CD_T20: 'Brisbane Lions',
  CD_T30: 'Carlton',
  CD_T40: 'Collingwood',
  CD_T50: 'Essendon',
  CD_T60: 'Fremantle',
  CD_T70: 'Geelong',
  CD_T80: 'Hawthorn',
  CD_T90: 'Melbourne',
  CD_T100: 'North Melbourne',
  CD_T110: 'Port Adelaide',
  CD_T120: 'Richmond',
  CD_T130: 'St Kilda',
  CD_T140: 'Western Bulldogs',
  CD_T150: 'West Coast',
  CD_T160: 'Sydney',
  CD_T1000: 'Gold Coast',
  CD_T1010: 'GWS',
};

/** One player's stats so far. Stat names are the ones `PlayerMatchStat.statsJson` uses. */
export type PlayerLine = {
  aflPlayerId: string;
  name: string;
  team: string;
  teamAbbr: string;
  /** Null where the AFL reports nothing. */
  stats: ProcessedStats;
};

export type ListedMatch = {
  id: string;
  clubs: [string, string];
  startMs: number;
  concluded: boolean;
};

/** The value at a path in parsed JSON, or undefined where the path ends early. */
const at = (value: unknown, ...path: string[]): unknown =>
  path.reduce<unknown>(
    (inner, key) =>
      typeof inner === 'object' && inner !== null
        ? (inner as Record<string, unknown>)[key]
        : undefined,
    value
  );

const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

/** Where the AFL keeps each stat, under `playerStats.stats`. */
const STAT_PATHS: Omit<Record<keyof ProcessedStats, string[]>, 'minutes' | 'tog_pct'> = {
  kicks: ['kicks'],
  handballs: ['handballs'],
  disposals: ['disposals'],
  marks: ['marks'],
  tackles: ['tackles'],
  goals: ['goals'],
  behinds: ['behinds'],
  hit_outs: ['hitouts'],
  clearances: ['clearances', 'totalClearances'],
  inside_50s: ['inside50s'],
  rebound_50s: ['rebound50s'],
  clangers: ['clangers'],
  contested_possessions: ['contestedPossessions'],
  uncontested_possessions: ['uncontestedPossessions'],
  frees_for: ['freesFor'],
  frees_against: ['freesAgainst'],
  one_percenters: ['onePercenters'],
  goal_assists: ['goalAssists'],
  turnovers: ['turnovers'],
  intercepts: ['intercepts'],
  metres_gained: ['metresGained'],
  contested_marks: ['contestedMarks'],
  effective_disposals: ['extendedStats', 'effectiveDisposals'],
  disposal_efficiency: ['disposalEfficiency'],
  score_involvements: ['scoreInvolvements'],
};
const PERCENTAGES = new Set(['disposal_efficiency', 'tog_pct']);

/** A stat, null when it is not reported. Throws on anything that cannot be that stat. */
function readStat(value: unknown, field: string): number | null {
  if (value === null || value === undefined) return null;
  const possible =
    typeof value === 'number' &&
    Number.isFinite(value) &&
    (PERCENTAGES.has(field)
      ? value >= 0 && value <= 100
      : Number.isInteger(value) && (value >= 0 || field === 'metres_gained'));
  if (!possible) throw new Error(`${field} cannot be ${JSON.stringify(value)}`);
  return value;
}

function readPlayerLine(entry: unknown, clubs: readonly string[]): PlayerLine {
  const teamId = String(at(entry, 'teamId'));
  const team = AFL_CLUBS[teamId];
  if (!team || !clubs.includes(team)) throw new Error(`${teamId} is not playing in this match`);
  const player = at(entry, 'player', 'player', 'player');
  const aflPlayerId = at(player, 'playerId');
  const surname = at(player, 'playerName', 'surname');
  if (typeof aflPlayerId !== 'string' || !aflPlayerId || typeof surname !== 'string') {
    throw new Error('a player has no id or name');
  }
  const given = at(player, 'playerName', 'givenName');
  const reported = at(entry, 'playerStats', 'stats');
  const stats = Object.fromEntries(
    Object.entries(STAT_PATHS).map(([field, path]) => [
      field,
      readStat(at(reported, ...path), field),
    ])
  ) as ProcessedStats;
  // As for a Footywire row: a player with no disposals has no efficiency, rather than 0%.
  if (stats.disposals === 0) stats.disposal_efficiency = null;
  return {
    aflPlayerId,
    name: `${typeof given === 'string' ? given : ''} ${surname}`.trim(),
    team,
    teamAbbr: footywireClub(team).abbr,
    stats: {
      ...stats,
      minutes: null,
      tog_pct: readStat(at(entry, 'playerStats', 'timeOnGroundPercentage'), 'tog_pct'),
    },
  };
}

/** Both clubs' players from a stats response. Throws unless it is a whole match between these clubs. */
export function readPlayerLines(body: unknown, clubs: readonly [string, string]): PlayerLine[] {
  const lines = [
    ...list(at(body, 'homeTeamPlayerStats')),
    ...list(at(body, 'awayTeamPlayerStats')),
  ].map((entry) => readPlayerLine(entry, clubs));
  for (const club of clubs) {
    const count = lines.filter(({ team }) => team === club).length;
    if (count < MIN_PLAYERS_PER_CLUB) throw new Error(`${club} has ${count} players`);
  }
  if (new Set(lines.map(({ aflPlayerId }) => aflPlayerId)).size !== lines.length) {
    throw new Error('a player is listed twice');
  }
  return lines;
}

export interface AflApi {
  /** The matches starting within two days of either time. */
  listMatches(fromMs: number, toMs: number): Promise<ListedMatch[]>;
  /** A match's stats response, or null while the AFL has no teams for it. */
  playerStats(id: string): Promise<unknown>;
}

const get = (url: string, init: RequestInit = {}) =>
  fetch(url, { ...init, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });

async function json(response: Response, what: string): Promise<unknown> {
  if (!response.ok) throw new Error(`The AFL answered HTTP ${response.status} for ${what}`);
  return response.json();
}

export function createAflApi(): AflApi {
  let token: string | null = null;
  const readToken = async () => {
    const value = at(await json(await get(TOKEN_URL, { method: 'POST' }), 'a token'), 'token');
    if (typeof value !== 'string' || !value) throw new Error('The AFL sent no token');
    return value;
  };
  const requestStats = async (id: string) => {
    token ??= await readToken();
    return get(STATS_URL + encodeURIComponent(id), { headers: { 'x-media-mis-token': token } });
  };

  return {
    async listMatches(fromMs, toMs) {
      const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
      const query = new URLSearchParams({
        competitionId: AFL_COMPETITION_ID,
        startDate: day(fromMs - 2 * DAY_MS),
        endDate: day(toMs + 2 * DAY_MS),
        pageSize: '300',
      });
      const body = await json(await get(`${MATCHES_URL}?${query}`), 'its matches');
      return list(at(body, 'matches')).flatMap((match): ListedMatch[] => {
        const id = at(match, 'providerId');
        const home = AFL_CLUBS[String(at(match, 'home', 'team', 'providerId'))];
        const away = AFL_CLUBS[String(at(match, 'away', 'team', 'providerId'))];
        // The AFL writes "+0000", which not every date parser takes.
        const startMs = Date.parse(String(at(match, 'utcStartTime')).replace(/\+0000$/, 'Z'));
        if (typeof id !== 'string' || !home || !away || Number.isNaN(startMs)) return [];
        const concluded = at(match, 'status') === 'CONCLUDED';
        return [{ id, clubs: [home, away], startMs, concluded }];
      });
    },
    async playerStats(id) {
      let response = await requestStats(id);
      if (response.status === 401) {
        token = null;
        response = await requestStats(id);
      }
      if (response.status === 404) return null;
      return json(response, `the stats of ${id}`);
    },
  };
}

/** The AFL's listing of one of our matches: the same two clubs, about the same time. */
export function findListedMatch(
  match: Pick<WindowMatch, 'homeTeam' | 'awayTeam' | 'startMs'>,
  listed: readonly ListedMatch[]
): ListedMatch | undefined {
  return listed.find(
    ({ clubs, startMs }) =>
      clubs.includes(match.homeTeam) &&
      clubs.includes(match.awayTeam) &&
      Math.abs(startMs - match.startMs) < SAME_MATCH_MS
  );
}

/**
 * Keeps `AflLiveStats` current while a match is on. Returns a function that stops it. The caller owns
 * the store's database connection.
 */
export function startLiveStats({
  store,
  enabled = process.env.AFL_LIVE_STATS === 'on',
}: {
  store: LiveStatsStore;
  enabled?: boolean;
}): () => Promise<void> {
  if (!enabled) {
    console.log('Live player stats are off: AFL_LIVE_STATS is not "on".');
    return async () => undefined;
  }
  const stopped = new AbortController();
  const api = createAflApi();
  /** Matches whose full-time numbers are saved. */
  const finished = new Set<string>();

  /** Saves every match being played. False when the AFL would not answer for any of them. */
  const poll = async (): Promise<boolean> => {
    const now = Date.now();
    const matches = (await store.readMatches(now - CLOSES_AFTER_MS, now)).filter(
      ({ matchUid }) => !finished.has(matchUid)
    );
    if (matches.length === 0) return true;
    const starts = matches.map(({ startMs }) => startMs);
    const listed = await api.listMatches(Math.min(...starts), Math.max(...starts));

    let answered = 0;
    for (const match of matches) {
      if (stopped.signal.aborted) return true;
      const found = findListedMatch(match, listed);
      if (!found) {
        console.warn(`The AFL does not list ${match.matchUid}, so it has no live stats`);
        answered += 1;
        continue;
      }
      try {
        const body = await api.playerStats(found.id);
        answered += 1;
        if (body === null) continue;
        const row: LiveStatsWrite = {
          matchUid: match.matchUid,
          players: readPlayerLines(body, [match.homeTeam, match.awayTeam]),
          checkedAt: new Date(),
        };
        await store.write([row]);
        if (found.concluded) finished.add(match.matchUid);
      } catch (error) {
        console.error(`Live stats of ${match.matchUid} were not saved:`, error);
      }
    }
    return answered > 0;
  };

  const run = async () => {
    let waitMs = POLL_MS;
    while (!stopped.signal.aborted) {
      const healthy = await poll().catch((error) => {
        console.error('Live stats were not read:', error);
        return false;
      });
      waitMs = healthy ? POLL_MS : Math.min(waitMs * 2, BACK_OFF_MAX_MS);
      await wait(waitMs, stopped.signal);
    }
  };

  const running = run();
  return async () => {
    stopped.abort();
    await running;
  };
}
