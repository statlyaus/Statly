/**
 * Statly Value Layer 1's input contract and match design (docs/architecture/afl-statly-value-method.md).
 * The read model is stage 1's player-match stat read model; this module refuses anything that read
 * model's rules would refuse, then builds one row per match from what each fielded player had done
 * before that match. Pure and deterministic.
 */

export const STATLY_VALUE_EXPECTATION_RULES = {
  /** Weight of each earlier match in a player's expected rates, per match back. */
  expectationDecay: 0.97,
  /** Matches' worth of his role's rates that a player's own rates are shrunk towards. */
  roleShrinkMatches: 4,
} as const;
const RULES = STATLY_VALUE_EXPECTATION_RULES;

export interface StatlyValueMatch {
  matchId: string;
  season: number;
  round: number;
  /** Finals count as neutral ground. */
  final: boolean;
  homeClubId: string;
  awayClubId: string;
  /** Home score minus away score. */
  margin: number;
}

export interface StatlyValuePlayerMatch {
  matchId: string;
  playerId: string;
  clubId: string;
  /** Index into the read model's roles. Stage 1 assigns it; this engine never infers a role. */
  role: number;
  /** Share of a full match on the ground (1 = every minute). */
  timeOnGround: number;
  /** Counts in the read model's stat order. */
  stats: readonly number[];
}

export interface StatlyValuePlayerMatchReadModel {
  /** The read model's own content address; the fit carries it as its input identity. */
  readModelId: string;
  statKeys: readonly string[];
  roles: readonly string[];
  /** In play order: by season, then round, then match id. */
  matches: readonly StatlyValueMatch[];
  rows: readonly StatlyValuePlayerMatch[];
}

const byId = (left: string, right: string) => (left < right ? -1 : left > right ? 1 : 0);
const compareMatches = (left: StatlyValueMatch, right: StatlyValueMatch) =>
  left.season - right.season || left.round - right.round || byId(left.matchId, right.matchId);

/** Validates the read model and groups its rows by match, in play order, club then player. */
export function statlyValueMatchesInPlayOrder(model: StatlyValuePlayerMatchReadModel) {
  const { readModelId, statKeys, roles, matches, rows } = model;
  if (!/^[a-z][a-z0-9-]*:[a-f0-9]{64}$/.test(readModelId))
    throw new Error('The read model needs a content-addressed id.');
  if (statKeys.length === 0 || new Set(statKeys).size !== statKeys.length)
    throw new Error('The read model needs distinct stat keys.');
  if (roles.length === 0 || new Set(roles).size !== roles.length)
    throw new Error('The read model needs distinct roles.');
  const byMatch = new Map<string, { match: StatlyValueMatch; rows: StatlyValuePlayerMatch[] }>();
  matches.forEach((match, index) => {
    if (index > 0 && compareMatches(matches[index - 1]!, match) >= 0)
      throw new Error(`Match ${match.matchId} is out of play order or repeated.`);
    if (
      !Number.isInteger(match.season) ||
      !Number.isInteger(match.round) ||
      !Number.isInteger(match.margin) ||
      match.homeClubId === match.awayClubId
    )
      throw new Error(
        `Match ${match.matchId} needs a whole season, round and margin, and two clubs.`
      );
    byMatch.set(match.matchId, { match, rows: [] });
  });
  const seen = new Set<string>();
  for (const row of rows) {
    const where = `Row ${row.playerId} in ${row.matchId}`;
    const entry = byMatch.get(row.matchId);
    if (!entry) throw new Error(`${where} names an unknown match.`);
    if (seen.has(`${row.matchId}|${row.playerId}`)) throw new Error(`${where} is repeated.`);
    seen.add(`${row.matchId}|${row.playerId}`);
    if (row.clubId !== entry.match.homeClubId && row.clubId !== entry.match.awayClubId)
      throw new Error(`${where} plays for neither side.`);
    if (!Number.isInteger(row.role) || row.role < 0 || row.role >= roles.length)
      throw new Error(`${where} has no valid role.`);
    if (!(row.timeOnGround > 0 && row.timeOnGround <= 1.5))
      throw new Error(`${where} has an impossible time on ground.`);
    if (
      row.stats.length !== statKeys.length ||
      !row.stats.every((v) => Number.isInteger(v) && v >= 0)
    )
      throw new Error(`${where} needs one whole, non-negative count per stat.`);
    entry.rows.push(row);
  }
  return [...byMatch.values()].map(({ match, rows: fielded }) => {
    for (const club of [match.homeClubId, match.awayClubId])
      if (!fielded.some((row) => row.clubId === club))
        throw new Error(`Match ${match.matchId} has no players for ${club}.`);
    return {
      match,
      rows: fielded.sort((a, b) => byId(a.clubId, b.clubId) || byId(a.playerId, b.playerId)),
    };
  });
}

export type StatlyValuePlayedMatch = ReturnType<typeof statlyValueMatchesInPlayOrder>[number];

/**
 * One design row per match: [home flag, K stat differentials, R role-time differentials], home minus
 * away. Each player's expected line uses only matches before this one (or, with
 * `freezeAtSeasonStart`, only earlier seasons: the like-for-like comparison with season PAV). Role
 * rates, the shrinkage target, come from earlier seasons only, so the read model's first season is
 * burn-in with no design rows. After it, a match fielding a role with no earlier-season sample is
 * refused rather than dropped, so a missing role cannot quietly thin the training set.
 */
export function statlyValueMatchDesign(
  played: readonly StatlyValuePlayedMatch[],
  shape: { stats: number; roles: number },
  options: { freezeAtSeasonStart?: boolean } = {}
) {
  const { stats: K, roles: R } = shape;
  type History = { stats: Float64Array; tog: number; count: number };
  const empty = (): History => ({ stats: new Float64Array(K), tog: 0, count: 0 });
  const roleRunning = {
    stats: new Float64Array(R * K),
    tog: new Float64Array(R),
    count: new Float64Array(R),
  };
  let roleBefore = {
    stats: roleRunning.stats.slice(),
    tog: roleRunning.tog.slice(),
    count: roleRunning.count.slice(),
  };
  const live = new Map<string, History>();
  let frozen = new Map<string, History>();
  let season = Number.NaN;
  const firstSeason = played[0]?.match.season;
  const out = {
    matchIds: [] as string[],
    x: [] as number[][],
    y: [] as number[],
    seasons: [] as number[],
  };
  for (const { match, rows } of played) {
    if (match.season !== season) {
      season = match.season;
      roleBefore = {
        stats: roleRunning.stats.slice(),
        tog: roleRunning.tog.slice(),
        count: roleRunning.count.slice(),
      };
      if (options.freezeAtSeasonStart)
        frozen = new Map([...live].map(([id, h]) => [id, { ...h, stats: h.stats.slice() }]));
    }
    const rolesKnown = rows.every((row) => roleBefore.count[row.role]! > 0);
    if (!rolesKnown && match.season !== firstSeason)
      throw new Error(`Match ${match.matchId} fields a role with no earlier-season matches.`);
    if (rolesKnown) {
      const design = new Array<number>(1 + K + R).fill(0);
      design[0] = match.final ? 0 : 1;
      for (const row of rows) {
        const sign = row.clubId === match.homeClubId ? 1 : -1;
        const h = (options.freezeAtSeasonStart ? frozen : live).get(row.playerId) ?? empty();
        const roleTog = roleBefore.tog[row.role]!;
        const roleRateTog = roleTog / roleBefore.count[row.role]!;
        const pseudo = RULES.roleShrinkMatches;
        const expectedTog = (h.tog + pseudo * roleRateTog) / (h.count + pseudo);
        for (let k = 0; k < K; k++) {
          const roleRate = roleBefore.stats[row.role * K + k]! / roleTog;
          const rate =
            (h.stats[k]! + pseudo * roleRateTog * roleRate) / (h.tog + pseudo * roleRateTog);
          design[1 + k]! += sign * rate * expectedTog;
        }
        design[1 + K + row.role]! += sign * expectedTog;
      }
      out.matchIds.push(match.matchId);
      out.x.push(design);
      out.y.push(match.margin);
      out.seasons.push(match.season);
    }
    for (const row of rows) {
      const h = live.get(row.playerId) ?? empty();
      for (let k = 0; k < K; k++) h.stats[k] = h.stats[k]! * RULES.expectationDecay + row.stats[k]!;
      h.tog = h.tog * RULES.expectationDecay + row.timeOnGround;
      h.count = h.count * RULES.expectationDecay + 1;
      live.set(row.playerId, h);
      roleRunning.tog[row.role]! += row.timeOnGround;
      roleRunning.count[row.role]! += 1;
      for (let k = 0; k < K; k++) roleRunning.stats[row.role * K + k]! += row.stats[k]!;
    }
  }
  return out;
}
