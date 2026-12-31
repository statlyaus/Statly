# AFL ETL

Statly's ETL package fetches the AFL fixture, match results, and AFL match statistics from Footywire
through fitzRoy, streams normalized rows through TypeScript, and writes them to PostgreSQL
(`AflMatch`, `AflMatchResult`, and `PlayerMatchStat`). Protected league/draft ownership remains in
the same Prisma-managed PostgreSQL schema, while the ETL runtime connects directly via `pg`.

There is one supported source path and there is no mock-data fallback.

## Pipeline

```text
fetch_fw_fixture.R → NDJSON stdout → fetchPipeline.ts → fixtureIngest.ts → processFixtureData.ts → PostgreSQL AflMatch
fetch_fw_round.R   → NDJSON stdout → fetchPipeline.ts → normalizePlayerRow.ts → processFootywireData.ts → PostgreSQL PlayerMatchStat
fetch_fw_results.R → NDJSON stdout → fetchPipeline.ts → resultIngest.ts → processResultData.ts → PostgreSQL AflMatchResult
```

- `fetch_fw_fixture.R` reads a season's Footywire fixture with `fetch_fixture(source = "footywire")`
  and counts the games Footywire has posted match stats for on that same page, so a refresh is one
  request. It emits one JSON row per game.
- `fixtureIngest.ts` turns those rows into `AflMatch` rows (`matchUid`
  `<season>-R<round>-<HOME>-<AWAY>`, `season`, `roundNumber`, `homeTeam`, `awayTeam`, `venue`,
  `startTimeUtc`, `status`, `confirmedByeTeamsJson`). Lineup locks, competition round timing, live
  matchup totals, the AFL fixture (`/fixture`) and Match Centre (`/matches`), `liveGuard.ts` and the
  stats processor's live gate all read this table.
  - Footywire prints start times in the venue's local time (fitzRoy labels them UTC). Each venue maps
    to its time zone; an unknown venue fails the run.
  - `status` is `final` for the first N games of the season, where N is Footywire's posted-stats count
    (Footywire posts match stats in fixture order), `in_progress` for a game that has started without
    posted stats, and `scheduled` otherwise. A count larger than the number of started games fails the
    run.
  - A stored game whose start has passed keeps that start when a later refresh pushes it back (a
    delayed bounce), and stays at least `in_progress` (`holdStartedMatches`), so tips and lineups
    that locked at the bounce stay locked. A start moved earlier is taken as listed, and so is
    one pushed back more than 6 hours (`DELAYED_BOUNCE_HOLD_MS`), which is a postponement.
  - Home-and-away rounds keep Footywire's number (`Round 0` is the Opening Round). Footywire names
    finals instead of numbering them, so each finals week is numbered on from the season's last
    home-and-away round, as the AFL does: Qualifying and Elimination Finals are last + 1, Semi Finals
    - 2, Preliminary Finals + 3 and the Grand Final + 4 (2025: Round 24, then finals rounds 25 to 28,
      so the Grand Final is `2025-R28-<HOME>-<AWAY>`). `fetch_fw_round.R` numbers stats rows by the same
      rule, so a final's stats carry the fixture's `match_uid`. Any other round label fails the run.
  - Clubs with no game in a round are its `confirmed_bye_teams`; in a finals round that is every club
    not playing that week.
  - A match that moves to another home-and-away round, or has home and away swapped, leaves its old
    row behind. The next whole-season write sets that row's `dataSource` to `footywire_fitzroy_unlisted`
    (`leftoverMatches`) and readers skip it. Rows are never deleted, and a short page (clubs
    with unequal numbers of matches), a finals rematch, or a match that has started or has a result or stats marks nothing
    ([rules](../docs/domain/tipping.md#fixture-rows-the-afl-no-longer-lists)).
  - Every row is checked before the first write, and only rows whose stored fields changed are written.

- `fetch_fw_round.R` loads Footywire data through fitzRoy and emits one JSON row per line. Finals are
  numbered by the fixture rule above; an unknown round label fails the fetch. It has two modes:
  - The live guard names the matches it wants. The script reads Footywire's season match list and the
    fixture, then only those matches' pages (two each, through fitzRoy's own parser). A match
    Footywire has not posted yet is reported in the end-of-stats line, not as an error. The fetch
    fails if the match list and the fixture disagree about a posted match, or if a requested match is
    not in the fixture.
  - Backfills and `npm run test-r` name a round, or none for the season's latest. That goes through
    `fetch_player_stats`, which downloads fitzRoy's all-seasons data file (about 4 MB) and then two
    pages for every match of the season missing from it, so it is too slow to repeat in a live window.
- `fetch_fw_results.R` emits one JSON row per match: Footywire's match id, round label, clubs, score and
  the last home-and-away round, from which `resultIngest.ts` numbers finals. It has two modes:
  - The live guard names the matches it wants. The script finds them as `fetch_fw_round.R` does (it
    loads that file, so run it from `etl/`), reads one page for each posted one, then reads the match
    list again and fails if it changed meanwhile. Matches not posted yet are named in the
    end-of-results line. One fetch costs three pages plus one per posted match, or two if none is.
  - With no matches named it reads the whole season, or its last N matches if a count is given: one page
    per match plus four. `fetch_results` does not return match ids, so the ids come from the match list,
    and the fetch fails if that changed while it ran.
- `processResultData.ts` checks the batch and stores it in one transaction. When the live guard named the
  matches, the rows must be exactly the posted ones. A changed result supersedes the stored row.
- `fetchPipeline.ts` resolves the same assets from source and compiled runtimes. It **streams the R
  fetcher output directly** into the compiled processor and propagates process/pipe failures.
- `normalizePlayerRow.ts` validates required identity fields and converts supported numeric values into
  the canonical row shape without initializing a database client or performing writes. League scoring reads
  these stored names (`stats.hit_outs`, `stats.tog_pct`, ...) through the category aliases in
  `src/server/leagues/liveStatsAdapter.ts`; a new or renamed field needs an alias there, and
  `tests/unit/liveStatsAdapter.test.ts` fails until it has one.
  `disposal_efficiency` (the `disposalEffPct` category) is Footywire's own `DE` column, a percentage
  from 0 to 100; the fetch fails if fitzRoy stops returning it. A player with no disposals has no
  efficiency, so the value is dropped and stored as `null`, never 0. A value outside 0 to 100 fails
  the row.
- `processFootywireData.ts` consumes normalized rows, adds deterministic identifiers and checksums, and
  upserts `PlayerMatchStat` rows atomically in PostgreSQL. A row's `matchUid` is the fixture's `<HOME>-<AWAY>` match for
  its two clubs, whichever club the row belongs to (the stats feed lists the player's own club first).
  A row whose game is not in the loaded fixture fails and is not written; load the fixture first.
  Live runs store a game's stats while it is `in_progress` or `final` (Footywire posts match stats
  after full time, when the fixture marks the game final) and skip a `scheduled`, unknown or missing
  status. Backfill (`BACKFILL_MODE=true`) stores historical games whatever their status.
  When the live guard named the matches, the batch must hold exactly the posted ones, with both clubs
  and at least 22 players each; otherwise nothing is written.
- `liveGuard.ts` refreshes the fixture when it is due, then fetches stats and results for the matches
  that are due (`statsRefresh.ts`). The two are tracked separately. A failed fixture refresh skips the
  cycle.
  - The fixture is refreshed every `FIXTURE_REFRESH_MS` (default 15 minutes) while a game is about to
    start, has started since the last refresh, or has gone 2 to 12 hours without a posted result.
    Otherwise it is refreshed hourly (`fixtureRefresh.ts`).
  - A match is due when it has no stored stats (or no current `AflMatchResult`) and the fixture marks it
    `final`, or it started more than 4 hours ago. Both therefore land up to about 15 minutes after
    Footywire posts them. A match
    that failed, or that Footywire had not posted, waits 10 minutes; one that failed is retried on its
    own, so it cannot hold up the others.
  - The evening run also re-reads, once, each stored match that started 12 hours to 7 days ago, which
    is how a Footywire correction arrives. Unchanged rows are not rewritten.
  - The Monday and Thursday evening runs also re-read the whole season's results once
    (`resultRefresh.ts`), outside a live window and only if a game started in the last 7 days. That picks
    up a correction to a result older than 7 days, and a score posted for a game recorded as abandoned.
    A failed sweep is tried again after 3 hours.
  - A run ends as soon as it has nothing to wait for: no game starts in its first 6 hours, no live
    window is open (a game is `in_progress`, or one that started in the last 6 hours is `final`) and
    nothing it fetched failed. On a day with no games that is right after the fixture refresh and any
    rechecks. Otherwise the noon run ends after 6 hours, and the evening run, the day's last, stays while a live window is
    open, 11 hours at most. After a noon run that ended early, a change to that day's fixture is not
    seen until 18:00.
  - A run fails if a match it tried never succeeded. One match that can never be read (a game moved to
    another round after its stored start, say) therefore keeps each run going to its limit and fails it, until the row
    is corrected.
- `liveScores.ts` runs inside the live guard and stores the score of each game being played in
  `AflLiveScore`, and each change of score to `AflLiveScoreChange`, from [Squiggle's event stream](https://api.squiggle.com.au/). It is off unless
  `SQUIGGLE_CONTACT_EMAIL` is set, and a failure in it never stops the stats import. The scores are for
  display only: results, tips and fantasy points still come from Footywire.
- `liveStats.ts` runs there too. While a listed game is being played, it reads both clubs' player stats once
  a minute from the API behind afl.com.au and stores them whole in `AflLiveStats`. It is off unless
  `AFL_LIVE_STATS` is `on`. It asks about a game from its scheduled start until the full-time numbers are
  saved, Footywire has posted its stats, or 5 hours have passed, and it sends nothing when no game is on. A
  response with fewer than 22 players a side, another club or an impossible number is logged and not stored.
  When the AFL refuses, it asks less and less often, down to every 10 minutes. The numbers are for display
  only; see the [live stats runbook](../docs/runbooks/afl-live-stats.md).
- `backfill.ts` loads each season's fixture, then uses the same shared pipeline for historical
  seasons. With no rounds given it loads every round, the Opening Round (0) and finals included. It
  fails the command if the fixture or any requested round fails.
- `validateMatchData.ts` checks match and player-stat invariants.

## Requirements

- Node.js 22 and npm
- R 4.5.1 or a newer compatible release, with `fitzRoy`, `jsonlite`, `janitor`, `dplyr`, `stringr`,
  and `data.table`
- a PostgreSQL database migrated with Statly's Prisma schema (`DATABASE_URL`) for remote writes

Install the package:

```sh
cd etl
npm ci
npm run lint
npm run typecheck
npm test
npm run build
```

The R dependencies come from `etl/Dockerfile`, which pins fitzRoy to `FITZROY_VERSION`; use that image
or an R environment with the same pinned versions.

## Environment

`liveGuard.ts` and backfill load an ignored `etl/.env` through `dotenv`. Start from the safe root
example and keep all real values untracked:

```sh
cp ../.env.example .env
```

Required for PostgreSQL access:

- `DATABASE_URL`: PostgreSQL connection string for the migrated fantasy database.

Optional live selection:

- `SEASON`: defaults to the current year.
- `ROUND`: limits the live guard's player stats to that round's matches. A direct `fetch_fw_round.R` run without it
  keeps the season's latest round.

`fetch_fw_round.R` uses these only when its own season or round argument is missing or empty, so they
never override a backfill's seasons and rounds. An empty value counts as unset.

Optional live scores:

- `SQUIGGLE_CONTACT_EMAIL`: contact address sent to Squiggle with each connection, as its terms ask.
  Empty keeps live scores off.

Optional live player stats:

- `AFL_LIVE_STATS`: `on` reads player stats during games. Anything else keeps them off.

Do not commit `.env`, raw/encoded keys, downloaded service-account JSON, NDJSON output, or temporary key
files. Prefer workload identity or deployment secret management when supported.

## Commands

```sh
# Lint JavaScript, TypeScript, tests, and package configuration, then parse the R fetcher
npm run lint

# Parse the R fetcher without loading packages or accessing Footywire
npm run lint:r

# Type-check without emitting build output
npm run typecheck

# Build and run deterministic tests: they need R with jsonlite and fitzRoy, but no database or website
npm test

# Compile TypeScript
npm run build

# Verify that the R fetcher can run for a bounded round (external read)
npm run test-r

# Load the current season's fixture into PostgreSQL AflMatch (writes to DATABASE_URL)
npm run fixture

# Run the complete fetch/process path (writes to DATABASE_URL)
npm run test-pipeline

# Start the live-window guard
npm start

# Backfill every round of a season, Opening Round and finals included
npm run backfill -- 2024 2024

# Backfill a bounded range of rounds (round 0 is the Opening Round)
npm run backfill -- 2024 2024 0 24

# Validate already-ingested match rows
npm run validate -- 2025-R18-ADE-COL
```

Commands that write to PostgreSQL are data operations. Confirm the target database without printing
credentials, use the narrowest season/round, and do not run them against production without explicit
authorization.

## Identity and schema

The processor creates deterministic match/player identifiers and retains source checksum/evidence.
External names are weak evidence: ambiguous rows must be reported, not used to merge canonical
protected player ownership silently. Stats reach a Statly player only through a reviewed `footywire`
identity link (`npm run player-identity:footywire`, see `docs/runbooks/player-identity.md`).

A `PlayerMatchStat` row contains season, round, clubs, normalized player identity, optional verified
canonical `playerId`, supported numeric stats, source checksum, source label, and update time.
Category keys must stay aligned with `src/types/fantasyCategories.ts`, including the real-data
nine-category preset.

## Failure policy

- Missing R or required packages blocks the pipeline.
- Fetch, stream, parse, validation, and PostgreSQL write failures produce a failed exit.
- A fixture row with an unknown club, venue or start time, or a posted-stats count the fixture cannot
  explain, fails the fixture run before any write.
- Live cycles may retry after their configured delay, but a failed cycle is never reported as success.
- Backfill reports every failed season/round and exits non-zero.
- There is no alternate Python scraper, browser scraper, or mock production source.

## Deployment

`Dockerfile` builds the ETL runtime: Node 22 for the live guard and processor, and R 4.5.1 with
fitzRoy 1.7.0 on the same pinned base and CRAN snapshot as the trade capture image. The ETL CI job
builds it on every change and checks that Node, the R packages and `fetch_fw_round.R` are present.
`deploy.sh` is the explicit deployment command. It builds, verifies R packages and deploys the image
as a Cloud Run **Job** (`statly-etl`), not a service: the live guard is a long-running loop with no
HTTP listener, so a service could never pass its readiness check, and a job has no public URL. One
task runs the loop for a bounded AFL game window and exits 0, or 1 if it never managed one fixture
refresh and window check or could not store a match's stats or result, so a failed execution means a
real failure. `--task-timeout 43200s` (12 hours) is only the backstop. A Cloud Scheduler trigger starts executions on AFL match days. The
database credential comes from Secret
Manager (`--set-secrets`): `statly-fantasy-database-url` for `DATABASE_URL` (override the name with
`ETL_DATABASE_URL_SECRET`); the job's service account needs `roles/secretmanager.secretAccessor` on
it. The script refuses to deploy when the secret is missing. Deploying does not run the job. It is
not called by the repository's GitHub Actions and must not be treated as an automatic deployment;
run it only at go-live.

`Dockerfile` is the only ETL image definition; the stale `Dockerfile.backup` and `Dockerfile.new` copies
have been removed. Do not use one-off upload/debug scripts as production source of truth.

## Verification

For ETL code or documentation changes, run:

```sh
cd etl
npm ci
npm run lint
npm run typecheck
npm test
npm run build
cd ..
npm run test:unit -- tests/unit/etlSourceOfTruth.test.ts
npm run docs:check
```

External fetch and database write verification requires explicit target and credential authorization.
Report it as skipped when those prerequisites are unavailable; do not replace it with fabricated
evidence. The required `lint:r` check is intentionally limited to deterministic source parsing,
while `test-r` and `test-pipeline` remain opt-in external checks.
