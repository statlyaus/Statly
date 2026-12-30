# Runtime and data platform

- Status: live on managed PostgreSQL 16 (Cloud SQL `statly-fantasy-pg16`)
- Last verified against source: 2026-12-26

## Current state

Statly is a modular Next.js application with separate process entry points for web/API, Socket.IO,
workers, and ETL. Production, development, tests, and CI run on PostgreSQL 16; see the
[PostgreSQL cutover runbook](../runbooks/postgresql-cutover.md).

## Ownership map

| Concern                                                                           | Owner                                       | Boundary                                                                   |
| --------------------------------------------------------------------------------- | ------------------------------------------- | -------------------------------------------------------------------------- |
| User identity and tokens                                                          | Firebase Authentication                     | Server code verifies identity before domain authorization.                 |
| Leagues, seasons, membership, drafts, rosters, lineups, matchups, trades, waivers | Prisma services                             | Canonical protected state; every operation is league- and season-scoped.   |
| Live AFL stat evidence                                                            | Footywire/fitzRoy ETL into PostgreSQL       | Written to `AflMatch` and `PlayerMatchStat`; fails closed.                 |
| AFL match results                                                                 | Prisma `AflMatchResult`, written by the ETL | Season-scoped shared data; supersede, never update; fails closed.          |
| AFL live scores                                                                   | Prisma `AflLiveScore*`, written by the ETL  | Display only; a result, tip or fantasy point never reads it.               |
| AFL live player stats                                                             | Prisma `AflLiveStats`, written by the ETL   | Signed-in league pages only; nothing scored ever reads it.                 |
| Player season stat totals                                                         | Prisma `PlayerSeasonStat`, filled from ETL  | Canonical `Player.id` by reviewed Footywire link; unlinked rows reported.  |
| AFL injury list                                                                   | Prisma snapshots of the Footywire list      | Append-only, 48-hour freshness, exact name-and-club identity match only.   |
| NBA reference data for fantasy basketball                                         | Prisma `Nba*` tables, written by NBA ingest | Provider-ID identity only; bounded jobs fail closed; licensing guard.      |
| Compatibility projections                                                         | Firestore, temporarily                      | Rebuild from canonical relational state; never reverse ownership silently. |
| Queues, locks, caches, rate limits, Pub/Sub                                       | Redis                                       | Ephemeral coordination only, never durable fantasy truth.                  |
| Bidirectional realtime delivery                                                   | Socket.IO                                   | Transport for server-authoritative events and commands.                    |
| Delayed/background work                                                           | BullMQ draft worker                         | Idempotent jobs with durable results written through domain services.      |
| Web-vitals telemetry                                                              | Structured logs                             | Logged by `/api/analytics/performance`; zero Redis queue or Firestore IO.  |

Waiver settings, including the FAAB budget, are part of Prisma's league settings; Firestore holds no
waiver settings.

League chat is Prisma-owned too. Every coach message belongs to a `SocialConversation` of one league
season: the league chat (`kind` `LEAGUE`, `uniqueKey` `league`, created on first use), a DM between
two coaches (`uniqueKey` `dm:<memberId>:<memberId>`, ids sorted) or a group. DMs and groups list
their coaches in `SocialConversationMember`, each with its own read position, left date and mute;
league chat has no member rows and keeps its per-season `SocialReadState`. Conversations reset each
season. Activity items (`SocialMessage.type` `SYSTEM`) sit in no conversation. A message may link
the message it quotes (`replyToMessageId`) and carry emoji reactions (`SocialMessageReaction`). A
report keeps the reported text in `SocialReport.retainedContentJson`, so a later edit or delete
cannot change what the commissioner reviews. `SocialReport.status` is `OPEN` until a manager removes
the content (`REMOVED`) or dismisses the report (`DISMISSED`), or the season ends (`CLOSED`). The
tables arrived in league chat stage 2. DMs are created from stage 3b, by their first message and
only between two active coaches of the league. Only the DM's two coaches can read it; once the other
coach leaves the league it is read-only, and a coach who rejoins gets the same DM back because
rejoining reuses their member row. A coach hides a DM by setting their own `leftAt`; either coach
sending clears it on both rows. Each coach's unread count comes from their own `lastReadSequence`,
which only moves forward. Groups come later.

`SocialBlock` holds one row per blocker and blocked account, with no league, because a block holds in
every league. It has no foreign key to `User`, so `deleteAccount` removes an account's blocks in both
directions, along with its `PushDevice` rows.

Authentication is not authorization. A valid Firebase UID does not imply membership, commissioner
rights, roster ownership, draft participation, or waiver eligibility.

## Relational target

Production Prisma workloads run on managed PostgreSQL. The provider must supply
encrypted connections, automated backups, point-in-time recovery, monitoring, and a rehearsed restore
path.

- `DATABASE_URL` is the pooled application connection for web, Socket.IO, and workers.
- `DIRECT_DATABASE_URL` is the direct migration/administrative connection.
- Connection budgets include every process class, not only the web tier.
- The live website runs in Sydney and the database in Melbourne, so a page's speed depends on how many
  queries wait for each other. Start independent reads together with `Promise.all`. The Prisma schema
  turns on `relationJoins`, a preview feature, so an `include` normally reads its relations in the same query.
  With it on, a `findMany` given more than about 32,000 values fails (P2029) instead of being split:
  send a list that could grow that long in batches, or set `relationLoadStrategy: 'query'` on it.
- The PostgreSQL baseline preserves IDs, relationships, enums, timestamps, and current string-JSON
  semantics. JSON columns move to `jsonb` in cohorts (#955), keeping their `...Json` names. The
  `LeagueSettings` columns (`positionLimitsJson`, `lineupSlotsJson`,
  `categoryDirectionsJson`, `competitionRulesJson`) are `jsonb`: write plain objects, never
  `JSON.stringify` output, which would store a JSON string. Their normalizers (`normalizeLineupSlots`,
  `normalizeCategoryDirections`, `normalizeCompetitionRules`, `normalizeDraftPositionLimits`)
  remain the shape authority. Each cohort's migration fails on any
  unparseable stored value, listing the row ids, and carries its manual rollback SQL in a comment.
  Cohort 2 converted `League.categoriesJson`, `LeagueMember.notificationSettingsJson` and
  `LeagueMatchupScore.categoriesJson` the same way. Category readers pass the stored value to
  `normalizeFantasyCategoryKeys`, each with its own fallback (an empty list for drafts, `goals` for
  competition, the nine-category preset elsewhere). Cohort 3 converted the outbox, audit and
  command payload columns (`LeagueCompetitionAudit.payloadJson`, `SocialMessage.contextJson`,
  `SocialModerationRecord.retainedContentJson`, `SocialCommand.responseJson`,
  `SocialOutboxEvent.payloadJson`, `LeagueTradeEvent.payloadJson`, `LeagueTradeCommand.responseJson`,
  `LeagueTradeOutboxEvent.payloadJson`). Write SQL `NULL` to a nullable one with `Prisma.DbNull`.
  Prisma cannot substring-filter jsonb, so the player-identity planner matches those columns' text
  form in raw SQL. The competition route's audit `payload` is now an object, not a string. Cohort 4
  converted `TeamAction.details` (waiver claims, drops and trades), `DraftEvent.payload` and
  `LobbyActivity.details`. Filter a jsonb field with a Prisma JSON path filter
  (`details: { path: ['playerId'], equals: id }`), never a text match: jsonb's text form puts a
  space after each colon. The planner's pending-action blocker reads `TeamAction.details` as text in
  raw SQL too.

The migration history starts at a reviewed PostgreSQL baseline. No user data existed on SQLite, so
there is no transfer. The earlier SQLite migration history lives only in git history and must never
be replayed.

### Database identity

The AFL trade outcomes database states which application and schema format it satisfies.
`outcome_database_identity` holds a single CHECK-enforced row — `application_id`
(`statly-afl-trade-outcomes`) and `schema_format` — mirroring the way SQLite's file header records an
application id and a schema format number so a reader can refuse a file written for a different
contract instead of misreading it. The migration that writes the row asserts it before committing,
and `afl-outcomes-postgres.test.ts` checks the deployed row.

Bump `schema_format` only when a reader built for the previous format would misread a database at the
new one; it is a compatibility decision, not a refactor. The applied migration head is deliberately
not duplicated in the row, because `_prisma_migrations` already reports it and a copy would rot.

## Firebase boundaries

Firebase Authentication remains the identity provider. Firebase Admin credentials are server-only,
must come from the deployment secret manager or local ignored environment, and must be validated
against the expected project.

Browser Firebase code is split by capability instead of passing through a combined SDK entry point:

- the app boundary owns configuration validation and the single default Firebase app;
- the authentication boundary (`src/lib/firebase/clientAuth.ts`) initializes Auth as soon as it
  loads so session restoration can subscribe immediately, preferring IndexedDB persistence before
  browser-local persistence and preserving the popup/redirect resolver.

Signed-in pages load that boundary through `loadClientAuth()`, after the page is usable. The sign-in
form imports it directly, because Safari blocks a sign-in pop-up that opens after a download. Code
that must know nobody is signed in waits for `auth.authStateReady()` first.

On the server, `src/lib/firebaseAdmin.ts` holds Auth only. Scripts that still use Firestore import
`adminDb` from `src/lib/firebaseAdminFirestore.ts`, so web requests never load the Firestore SDK.

No page loads Google Analytics or Firebase Analytics, because the
[privacy policy](../../src/app/%28public%29/privacy/page.tsx) says Statly uses no third-party
analytics. Change the policy in the same pull request as any analytics tag.

Authentication emulator setup must finish before auth listeners or sign-in commands run. The
authentication service worker is a separate JavaScript realm and intentionally performs its own Auth
initialization with IndexedDB persistence; it must not import the browser boundary.

`src/lib/etlIntegration.ts` holds only the ETL record types and the transform into the legacy
player-stat format; it no longer reads Firestore. Server ETL reads go through PostgreSQL
(`AflMatch`, `AflMatchResult`, and `PlayerMatchStat`) via `src/server/etl/etlRoundData.ts`, and the
Match Centre (`/matches`) reads live player stats from `GET /api/matches/live` over the same module.
Its matches and scores are the AFL fixture's (`src/server/aflFixture/loadFixture.ts`).

League pages reuse an AFL round's stats, matches and player links between requests, in each web
process (`src/server/leagues/reusedRoundEtlData.ts`). Every use first asks PostgreSQL whether those
exact rows are still there, by each row's `xmin`, so any write to them, however it is made, is read by
the next request. A new table or filter in that read must also go into its version query. After restoring
the database to an earlier point, restart the web processes: `xmin` values can then repeat.

Firestore is not the long-term authority for transactional fantasy state. Every remaining fallback or
dual-write path needs an owner, parity check, removal condition, and failure policy. A projection
failure must not cause the application to treat stale Firestore state as canonical.

## Realtime and workers

Socket.IO remains the realtime transport because draft and social flows are bidirectional,
room-oriented, and require reconnect recovery. Multi-instance production uses the official Redis
adapter and appropriate load-balancer affinity. Production startup must fail closed if required Redis
coordination is unavailable.

BullMQ owns draft delays and background jobs. Timers use idempotent IDs, bounded retention, startup
reconciliation, graceful shutdown, and queue monitoring. Scheduled jobs may enqueue coarse work but
must not become a second authoritative draft clock.

The draft worker (`src/server/workers/enhancedDraftWorker.ts`) runs as a separate BullMQ process
owning draft timers. Core Web Vitals posted to `/api/analytics/performance` are validated,
rate-limited, deduplicated, and emitted as structured JSON logs with no background worker or Firestore writes. See the
[monitoring runbook](../runbooks/monitoring-and-alerts.md#web-vitals-telemetry) for details.

See [realtime delivery](realtime.md) for command and catch-up invariants.

### Rate limits

HTTP rate limits (`src/lib/rateLimit.ts`) and league social limits
(`src/server/leagues/social/socialRateLimit.ts`) share one fixed-window counter: Redis `INCR` plus
`EXPIRE` in one `MULTI`, keyed by limiter, caller, and window. Every web instance therefore spends the
same budget, and a restart does not reset it.

The caller is the authenticated user id when the route passes one. Otherwise it is the client IP read
from trusted headers only: `x-nf-client-connection-ip` when `NETLIFY=true` (Netlify's edge overwrites
it), else the `x-forwarded-for` hop `RATE_LIMIT_TRUSTED_PROXY_COUNT` entries from the right (default
1). Hops further left are client-written and ignored, so a spoofed header cannot move a caller into
another bucket. A request with no trustworthy IP shares the `unknown` bucket.

When Redis is missing, reconnecting, erroring, or takes over 500 ms to answer, the behaviour is set
per limiter:

| Limiter                | Redis unavailable                       | Why                                                                                           |
| ---------------------- | --------------------------------------- | --------------------------------------------------------------------------------------------- |
| `auth`, `api`, `heavy` | Fail closed: HTTP 503, `Retry-After: 5` | These guard credentials and expensive work; an unenforced limit is worse than a short outage. |
| `public`               | Count in this process only              | Anonymous reads stay available, and each instance still caps a single caller instead of none. |
| League social actions  | Count in this process only              | Unchanged from before: these callers are authenticated and keyed per user and league.         |
| `/api/metrics`         | Count in this process only              | 10 per minute per credential fingerprint; it counted in process memory before Redis.          |
| Web Vitals ingestion   | Count in this process only              | 60 per minute per trusted client IP; dropped analytics are harmless, so it stays available.   |

Either fallback logs one warning per minute while it lasts. League and comp joins fail closed too, and
their 503 says the problem is at our end instead of blaming the person for too many tries.

### When Redis stalls

A stalled Redis accepts connections and never answers. The shared client (`src/lib/redis.ts`) gives
up on a connection or a command after 5 seconds. It must never carry a blocking or subscribe command:
BullMQ, Pub/Sub and the Socket.IO adapter use `ScalableRedisConnection`, whose blocking roles have no
command limit. Request metrics (`withMetrics`) are written after the reply without waiting for them.
`/api/health` and the Socket.IO server's `/health` allow each Redis check 2 seconds, then answer 503
`unhealthy`.

## ETL and player identity

The supported source is Footywire through fitzRoy. The pipeline streams source rows through TypeScript
normalization and writes match stats to PostgreSQL (`PlayerMatchStat`). Fetch, parse, validation, or
write failure fails the cycle; production does not substitute mock data.

The live guard fetches a match's stats once Footywire has posted them and the database has none, then
re-reads it in each evening run for 7 days to pick up corrections (`etl/statsRefresh.ts`). It does not use
fitzRoy's all-seasons data file, which can go months without an update; every match missing from that
file is scraped again on each call.

Player identity may be tolerant at read boundaries, but canonical repairs are explicit data
operations. Firestore match-stat evidence must not create or merge protected player ownership by
guessing. Use the [player identity runbook](../runbooks/player-identity.md) for reviewed consolidation.

### AFL match results

The No Losers format (epic #1290) scores a player by his club's official result, so the ETL stores
every AFL match result in the fantasy PostgreSQL table `AflMatchResult`. Results are season-scoped
shared data: one row serves every league, and no league id is on it.

`etl/fetch_fw_results.R` reads them through fitzRoy's Footywire results reader, at the same pin as the
stats fetch: the matches the live guard names, one page each, or the whole season. fitzRoy does not
return Footywire's match id, so the script takes the ids from Footywire's season match list, reads that
list before and after the fetch, and refuses the run if it changed. Finals are numbered on from the
season's last home-and-away
round, as the fixture and stats are. `etl/resultIngest.ts` validates the batch, and
`etl/resultStore.ts` writes it in one transaction under a per-season advisory lock. The ETL image has
no Prisma client, so the store writes SQL through `pg`; the schema is Prisma's, and an integration
test runs the store against the migrated database. The live guard (`etl/liveGuard.ts`) runs
the ingest on the same schedule as player stats (`etl/statsRefresh.ts`): for a match with no current
result once the fixture marks it final, or 4 hours after its start, and again in each evening run for 7
days to pick up corrections. Results land within about 15 minutes of Footywire posting them.

A correction to an older game comes with the season sweep (#1315), which re-reads every match in the
Monday and Thursday evening runs (`etl/resultRefresh.ts`). In the off-season and other breaks of more
than 7 days it does not run (owner decision 2026-11-15).

Each row records season, round, Footywire match id (`matchId`), the fixture's `matchUid` (the id
player stat rows carry, so a stat row resolves to its own game's result; the join is by season,
round and the two clubs in either order, `src/server/etl/aflMatchJoinKey.ts`), home and away club,
points, margin (home minus away), status (`FINAL`, or `ABANDONED` with no scores) and `fetchedAt`,
plus a sha256 `contentHash` of the stored fields. A hash may repeat within a match's history.

A result never changes in place. When Footywire's score for a match changes, the current row is
marked `supersededById` the new row with a `supersedeReason` naming both scores, then the new row is
inserted; the current result of a match is the one row nothing supersedes (a partial unique index).
Re-ingesting an unchanged result writes nothing. Only the current row is compared, so a change back to
an earlier version (A, then B, then A) supersedes B with a third row; the old row is never revived
(#1295). A No Losers round scored on a result that is later superseded is re-scored by the hourly
scoring job ([league competition rules](../product/league-competition-rules.md#standings-and-finals)).

Ingestion fails closed. A fitzRoy failure, a missing column, an unknown club or round, a score that
is not a whole number, a duplicate match, a result for a match that was not asked for, one missing that
was posted, or output that ends before the script's end-of-results line rejects the whole batch and
writes nothing. There is no mock or fallback source. Footywire posts a
match page only for a played match, so every ingested row is `FINAL`; an abandoned game is recorded
by an operator with `npm run record-abandoned` in `etl/`, under a match id of its own. A score that
Footywire posts for the game later is matched to that row by season, round and clubs, and supersedes it.
A result still missing 6 hours after a game's scheduled end raises a Sentry error from the
hourly `/api/cron/afl-results` check, as does a stored result that no fixture game joins (see the
[monitoring runbook](../runbooks/monitoring-and-alerts.md#missing-afl-match-result), which also says
how to re-run the ingest).

### AFL fixture and live scores

`src/server/aflFixture` reads `AflMatch`, `AflMatchResult` and `AflLiveScore` for the public fixture page
(`/fixture`), the home page and the tipping hub. An official result always replaces a live score.

`etl/liveScores.ts` runs inside the live guard, so scores arrive only while the stats import is on. It
listens to Squiggle's event stream, matches a game to the fixture by its two clubs and start time, and
keeps one row per match in `AflLiveScore`. The same statement adds a row to `AflLiveScoreChange` when the
points change or a quarter or break begins, which draws the score graph and quarter scores on a match page. They can only be recorded
while a match is played: a match the feed joined late says so, and one whose finish it missed has no
graph (`src/lib/aflScoreTimeline.ts`). Browsers ask `/api/afl-scores` every 30 seconds while a game
may be in play, and `/api/afl-scores/<match>` when the score on an open match page moves; each answer is
shared from the CDN for 20 seconds, and no browser calls Squiggle. A score
not confirmed for 3 minutes is labelled "Score delayed". Squiggle is a hobby service with no warranty,
so nothing scored or locked may depend on it.

`src/server/aflFixture/loadMatch.ts` serves the pages under it: a match (`/fixture/2027-r1-syd-gee`, the
`matchUid` in lower case), a club's season (`/fixture/clubs/geelong`) and the ladder (`/fixture/ladder`).
A match page shows both clubs as they stood before that match, so its own result never appears in its
form or ladder figures. The ladder is worked out from `AflMatchResult`, and is last season's until the
new season has a result. `calendar.ics` under a club or a match is a calendar file; a club's leaves out
matches without a time, and a failed read answers 503 so that a subscribed calendar keeps what it has.

The visitor's club and "Hide scores" are kept in the browser's local storage only
(`src/components/aflFixture/fixturePreferences.ts`). Scores stay invisible until that choice is read, so
a visitor who hides them never sees one flash up. Times are in the visitor's own zone, which the page
names.

A round of five or more matches listed on one day is shown without days or times: that is how a source
lists a round the AFL has not timed yet.

### AFL live player stats

`etl/liveStats.ts` also runs inside the live guard, off unless `AFL_LIVE_STATS` is `on`. It stores each
game's players in one `AflLiveStats` row, replaced whole each minute. `src/server/leagues/liveRoundStats.ts`
reads the row for a league's matchup, and only while Footywire has no stats for that game and it was
not abandoned. The numbers reach every page built on `loadLeagueMatchupReadModel`: matchups, lineups, the
league overview, the ladder's live scores, the manager's home page and the companion. All of them need a
signed-in league member, and no public page may show these numbers.

`recalculateLeagueRoundMatchups` never asks for them, so a round is scored, and autosubs are made, from
Footywire alone. If live stats cannot be read, pages show the final numbers they have. The AFL uses its own
player ids, linked to `Player` through reviewed `afl` rows in `PlayerExternalIdentity`; a player without one
shows no live stats. The [live stats runbook](../runbooks/afl-live-stats.md) covers linking players and
turning it on.

### Injury list snapshots

The Footywire injury list is the only source of lineup availability. Cloud Scheduler
(`infrastructure/fantasy-production/scheduler.tf`) calls `/api/cron/injuries` every six hours; the
route does nothing outside 1 January to 7 October
Melbourne time (`src/server/injuries/injuryListSchedule.ts`), so the off-season holds the last
in-season snapshot until it ages out. In season, `src/server/injuries/injuryListIngestion.ts` fetches,
parses and matches the list, then stores it as an `InjuryListSnapshot` with one `InjuryListEntry`
per row. A snapshot is identified by a hash of the parsed source rows together with each row's
player link, so a fetch that repeats a stored list only advances that snapshot's `confirmedAt`,
while a list whose rows or player links differ (a player imported since the last run, for example)
is a new snapshot. Stored snapshots and entries are never rewritten, which keeps the record of which
links were in force when a default lineup was filled.

Ingestion fails closed. A fetch error or timeout, a page with no club tables or no rows, or more
than 600 rows writes nothing. Each row is matched to a `Player` on exact normalized name and club
only; a row with no match or more than one match is stored with no `playerId` and its match status,
never guessed. Injuries are not league- or season-scoped data.

Readers use `src/server/injuries/injuryListReadModel.ts`, which returns the latest snapshot only
while it was confirmed within the last 48 hours; otherwise it reports `none` or `stale`. Default
lineups and the lineup page then treat every player as available and log a warning. A `TEST` return
estimate is shown but does not block selection; every other status does. The player page says "No injury
listed" only when it read a current list; with none, it says there is no current injury list.

### NBA stats (fantasy basketball)

The [fantasy basketball](../domain/basketball.md) section reads global NBA reference tables that only
`src/server/basketball/ingest` writes. A provider port (`nbaStatsProvider.ts`) hides the source; the
one adapter today, `espn/`, reads ESPN's public site API, validates every response with zod and
converts it to provider-neutral values: standard team codes (GSW, NYK, SAS, NOP, UTA, WAS), seconds
played, a did-not-play reason enum and US Eastern game dates. It sends at most four requests at a
time. Only regular-season games are stored; the NBA Cup final, preseason, play-in and playoff games
are dropped by the adapter. That invariant rests on where box scores come from: a box score
(`summary`) carries no competition type, so it cannot tell a Cup final from a standard game.
Box-score candidates come only from the filtered schedule and scoreboard. Do not add a path that
fetches box scores by event id from anywhere else.

`/api/cron/nba?job=…` runs one bounded job per call. Nothing schedules it: the four Netlify scheduled
functions were removed on 2026-11-15 (owner decision) because the only provider is unlicensed and
every production run was rejected. The schedules they had are kept here for when a licensed feed
exists:

| Job         | Function                 | Schedule (UTC)   | Writes                                                                     |
| ----------- | ------------------------ | ---------------- | -------------------------------------------------------------------------- |
| `boxscores` | `cron-nba-boxscores.mts` | every 30 minutes | game status from yesterday's and today's scoreboards; at most 8 box scores |
| `injuries`  | `cron-nba-injuries.mts`  | hourly at :17    | `NbaPlayerInjury`, replaced as a whole list in one transaction             |
| `players`   | `cron-nba-players.mts`   | daily at 08:47   | `NbaTeam` by code, `NbaPlayer` and `NbaPlayerIdentity`                     |
| `schedule`  | `cron-nba-schedule.mts`  | daily at 09:27   | `NbaGame` by provider and external ID, new or changed games only           |

Box scores are fetched for FINAL games never ingested (oldest first), then once more at least 12
hours after the first ingest to pick up stat corrections (`boxScoreFinalisedAt`); a game first
ingested more than 24 hours after tip-off is final at once. Each game is one transaction: the game
row, any player the provider has not seen before (created from the box score; identity is the
provider ID, never a name match) and the game's complete set of player lines. A write that clashes
with an overlapping run on a unique key is left to that run and listed as `concurrent_write`. A game
skipped (for any other reason) by two runs in the last 24 hours is deferred, not fetched, until one
of those skips is a day old, so a box score that keeps failing cannot use up every run's budget; the
run summary counts it as `deferred`. The players job creates new players and their identities in a
few batched statements inside one transaction.

Each injury row keeps the status (`OUT` or `DAY_TO_DAY`), side and type, return date, the
provider's one-line note and its own fantasy status code, and a `seasonEnding` flag the adapter
derives from that code (`OFS` on ESPN), so a season-ending injury with no real return date is not read
as a short absence.
The fields and the flag's rule are in [fantasy basketball](../domain/basketball.md#injury-report).

Ingestion fails closed. Every fetch and check runs before the first write, and a rejected run
(`fetch_failed`, `parse_failed`, `out_of_bounds`, `unlicensed_provider`) writes only its
`NbaIngestRun` row. Bounds: exactly 30 teams and 300 to 700 rostered players; 1,100 to 1,300
regular-season games (1,230 in a full season); at most 400 injury rows, and at least 20 while the
season is on. Box scores reject the run when a scoreboard cannot be read, every fetch fails, or the
provider answers 401, 403 or 429; one game that cannot be fetched or parsed, or fails its sanity
check (both teams present, 8 to 20 listed players each), is skipped and listed in the run summary.
Injury rows whose athlete has no `NbaPlayerIdentity` are skipped and counted, and so is a box-score
row with no player identity at all that records nothing (no stats, or all zeros; ESPN lists some
unsigned two-way players that way); a row with real numbers but no identity fails its game.

Licensing guard: ESPN's terms allow personal, non-commercial use only, so its adapter is flagged
`commercialUseLicensed: false`. Every job, from the cron route or the scripts, refuses such a
provider with `unlicensed_provider` when `NODE_ENV=production` unless
`NBA_STATS_ALLOW_UNLICENSED_PROVIDER=true` is set deliberately. A licensed feed is an owner decision
before any public launch; until then the basketball section itself is private to an allow-list
(see [authorization](authorization.md)). Netlify's access to ESPN is untested.

Every invocation writes an `NbaIngestRun` row first and sets `finishedAt` and `outcome` when it ends.
A row with `finishedAt` still null more than an hour after `startedAt` means the function was killed
part-way, almost always by the hosting time limit; whatever it wrote before then is complete per
game or per list, and the next run carries on.

Production is seeded once, before the Netlify schedules are enabled, from an operator's machine:
`npm run nba:sync -- --job players --allow-remote`, then `--job schedule`, with `DATABASE_URL` and
`DIRECT_DATABASE_URL` naming the production database. The scripts treat any remote database as
production, so the licensing guard applies: `NBA_STATS_ALLOW_UNLICENSED_PROVIDER=true` is needed
while the provider is unlicensed. The scheduled box-score runs then catch up eight games at a
time.

Season backfills run locally through `npm run nba:backfill` (see
[testing](../development/testing.md#secured-endpoint-testing)), never through cron. They reuse the
same jobs at one request per second, then compare the stored points, rebounds and assists of ESPN's
top 50 scorers with ESPN's own season totals and fail on any difference. `--tolerance N` accepts a
difference of up to N per stat, for when ESPN's totals feed disagrees with its own box scores: in
2026-27 it is one assist off for RJ Barrett and Kyshawn George after game 401909846, whose box score
and game logs match the stored rows. The default is 0.

The [role outlook](../domain/basketball.md#read-model-roleoutlookts) reads earlier seasons too:
the 3 seasons before the current one for back-to-back records and up to 13 for each player's career
rates. Backfill those 3 (for 2026-27, `--season 2026`, `--season 2025` and `--season 2024`); older
seasons barely change the projections. Its computed output is cached in the Next.js data cache per
season, keyed by the latest successful box-score ingest, the injury report's fetch time and the
Eastern date; no table stores it.

## Rejected alternatives

- Production SQLite on local or network storage: insufficient concurrency and failover behavior.
- Firestore as the only database: poor fit for relational authorization, joins, uniqueness, and
  cross-aggregate transactions.
- Immediate Firestore removal: unsafe without migration and parity evidence.
- Firebase Functions as the draft clock: unsuitable as the sole sub-second timer authority.
- Microservices or full event sourcing now: additional failure modes without independent domain
  ownership or replay operations to justify them.

## Completion criteria for PostgreSQL

Production is on PostgreSQL only after the managed database is provisioned, all process classes use
the managed connections, backup/restore evidence exists, and domain validation and smoke checks pass.
Until then, documentation and deployment reports must describe the managed database as a target, not
current production state.
