# Testing and verification

## Supported checks

Before each commit, run the changed-file check. It is the default pre-commit check for agents; do not
chain Prettier, ESLint, `tsc` and Vitest by hand:

```sh
npm run check:changed            # against the merge base with origin/main
npm run check:changed -- <base>  # against another commit or branch
```

It takes every file changed since the merge base (committed, staged, unstaged and untracked; deleted
files excluded) and runs `prettier --check`, ESLint with the CI rules on changed JS/TS files,
`npm run typecheck` once if application TypeScript changed, `npm run typecheck:tests` once if test
TypeScript changed, and `vitest related --run` with the unit config. Files under `etl/` get
Prettier only; that package owns its own checks. It prints a pass/FAIL/skip line per
step and exits non-zero if any step failed. A Prettier failure is fixed with
`npx prettier --write <file>`. `npm run lint:changed -- <base-sha>` remains the narrower zero-warning
ESLint ratchet on changed `src` files.

`npm run lint:ci` enables no rule that reads types, so it loads none. Only the advisory rules do, and
they run in `npm run lint` and `npm run lint:changed`. A type-aware rule added to the CI set needs
`project` back in `eslint.config.js`, and lint would then take several times as long.

Run the narrowest check while editing, then the complete relevant set before publishing:

```sh
npm run docs:check
npm run spell
npm run format:check
npm run lint:ci
npm run typecheck
npm run typecheck:tests
npm run test:unit
npm run test:int
npm run test:e2e
npm run test:e2e:draft-worker
npm run build
```

For the sourced AFL transaction/draft boundary, run the focused, offline contract set while editing:

```sh
npm run test:unit -- \
  tests/unit/afl-trade-intelligence-approved-external-sources.test.ts \
  tests/unit/afl-trade-intelligence-external-provider-ingestion.test.ts \
  tests/unit/afl-trade-intelligence-external-ingestion.test.ts \
  tests/unit/afl-trade-intelligence-external-discovery-contracts.test.ts \
  tests/unit/afl-trade-intelligence-postgres-external-discovery.test.ts \
  tests/unit/afl-trade-intelligence-external-historical-discovery-command.test.ts \
  tests/unit/afl-trade-intelligence-external-historical-plan-runner.test.ts \
  tests/unit/afl-trade-intelligence-external-historical-completion-contracts.test.ts \
  tests/unit/afl-trade-intelligence-postgres-external-historical-completion.test.ts \
  tests/unit/afl-trade-intelligence-external-historical-completion-command.test.ts \
  tests/unit/afl-trade-intelligence-external-reconciliation-source-authority.test.ts \
  tests/unit/afl-trade-intelligence-external-historical-reconciliation-preparation.test.ts \
  tests/unit/afl-trade-intelligence-postgres-external-historical-reconciliation-source.test.ts \
  tests/unit/afl-trade-intelligence-external-identity-review-contracts.test.ts \
  tests/unit/afl-trade-intelligence-external-identity-review-work-builder.test.ts \
  tests/unit/afl-trade-intelligence-external-identity-review-service.test.ts \
  tests/unit/afl-trade-intelligence-postgres-external-identity-review.test.ts \
  tests/unit/afl-trade-intelligence-external-identity-review-command.test.ts \
  tests/unit/afl-trade-intelligence-external-canonical-promotion-review-contracts.test.ts \
  tests/unit/afl-trade-intelligence-external-canonical-promotion-review-service.test.ts \
  tests/unit/afl-trade-intelligence-postgres-external-canonical-promotion-review.test.ts \
  tests/unit/afl-trade-intelligence-external-canonical-promotion-review-command.test.ts \
  tests/unit/afl-trade-intelligence-prepare-external-historical-reconciliation-command.test.ts \
  tests/unit/afl-trade-intelligence-external-evidence-reconciliation.test.ts \
  tests/unit/afl-trade-intelligence-external-reconciliation-command.test.ts \
  tests/unit/afl-trade-intelligence-postgres-external-reconciliation.test.ts
```

These tests make no network request and grant no source authority. The disposable PostgreSQL outcomes
job remains mandatory for migration triggers, append-only custody/reconciliation behavior and
concurrency. Its external-discovery lifecycle also exercises exact plan completion, `304` prior-batch
reuse, governed identity review, current-head resolution loading and post-finalization child rejection.
Production source commands additionally require reviewed
JSON, durable Gate records, Redis admission and isolated KMS-backed object custody.

For the current valuation evidence coordinator, run the focused unit and disposable PostgreSQL
boundaries while editing:

```sh
npx vitest run --config vitest.config.unit.ts --coverage.enabled=false \
  tests/unit/afl-trade-intelligence-current-valuation-evidence-orchestration.test.ts \
  tests/unit/afl-trade-intelligence-local-egress-signing-authority.test.ts \
  tests/unit/afl-trade-intelligence-private-valuation-worker.test.ts

AFL_OUTCOMES_TEST_DATABASE_URL='<owned-disposable-loopback-postgresql>' \
  npx vitest run --config vitest.config.outcomes-int.ts \
  tests/outcomes-integration/afl-current-valuation-evidence-orchestration-postgres.test.ts
```

The PostgreSQL proof applies the complete migration history and runs all seven exact source lanes
through the real Gate resolver, cryptographically signed capture receipt, artifact custody, source
snapshot, contract-faithful offline fixture decoder, normalizer, stage-receipt, and
reconciliation-fence boundaries. Only the external fitzRoy/network execution and decoded provider
rows are bounded no-network fixtures. The scenario first retains the missing-reconciliation stop,
then supplies explicit fixture-owned human review markers, retains the reviewed-authority stop, and
uses a bounded reviewed-bundle assembler. With production SQL guards still enabled, it first proves
that this incomplete fixture is rejected and leaves no reviewed bundle, decision, or head. It then
expands a disposable corpus containing 48,769 historical candidates and 12 official candidates with
all 146,343 current decisions. The fixture temporarily suppresses immutable-ledger triggers only
while expanding already-finalized normalization runs; normal trigger behavior is restored before
reviewed-evidence evaluation. The scenario proves the real
`outcome_private_reviewed_evidence_is_current()` result and exercises the real `recordDecision`
transaction, head persistence, and private factual-refresh authority through the unchanged production
exact-set admission guard. It also proves new operation keys reuse the seven effective
normalizations, the captured lineage reaches the private factual head without duplicate normalization
runs, and the public active release and registry remain unchanged. Production construction does not
inject the fixture assembler; it uses the complete exact reviewed-provider evidence loader and the
same unchanged SQL guards.

The three distinct operation keys each retain seven fresh observed captures. Because the fixture raw
bytes and governing authority are unchanged, all three operations converge on seven effective
normalization claims and create only seven finalized normalization runs. The test also covers restart
after observed-capture custody and verifies that a later receipt may intentionally bind a new observed
capture to a historical effective capture and normalization.

`npm run test:all` runs lint, application and test typechecks, unit, integration, and browser tests. Its integration stage
includes the persisted 12-team, 22-player-roster, 264-pick draft convergence contract. CI exposes
these boundaries as stable merge checks so a failure identifies its owning verification stage. The
standard browser command excludes tests tagged `@draft-worker`; CI runs those separately with the real
draft worker enabled.

## Local full stack

`npm run dev:full:local` starts the normal local web, Socket.IO, draft-worker and Firebase emulator
boundaries plus a persistent loopback-only PGlite service for the isolated AFL outcomes schema. The
launcher refuses an already-occupied outcomes port and authenticates its newly spawned database through
a per-launch nonce stored inside a local-only identity schema before it deploys migrations or seed data.
While it is running, the database process also writes that nonce to the mode-`0600`, ignored
`.statly-local/afl-trade-outcomes-runtime-nonce` handoff and removes the file on shutdown. A separately
invoked seed can therefore authenticate the same exact loopback process without printing the nonce.
It then deploys all outcomes migrations, exact-replays a deterministic `test_fixture` factual release,
and rehearses a separately governed synthetic valuation publication before Next starts. PostgreSQL and
content-addressed artifact bytes live under ignored `.statly-local/`; they are never a production
database, durable hosted custody, real AFL evidence, or source authority.

The `0045_fixture_filesystem_custody_assurance` migration deliberately stops describing local files as
provider-managed storage. A disposable outcomes store created before that migration contains immutable
legacy fixture receipts and must not be rewritten in place. Preserve or remove only the ignored
`.statly-local/afl-trade-outcomes-pgdata` and `.statly-local/afl-trade-artifacts` directories once, then
restart the stack to create honest fixture-filesystem evidence. Never apply this reset to a shared or
hosted database.

Migration `0081_corrected_local_review_lineage` has the same no-rewrite rule for the separately
reviewed local provider lane. A disposable database that already contains decisions under the
superseded historical evidence digest cannot migrate in place. Preserve that database and its private
artifact roots read-only. Retained artifact bytes cannot authenticate corrected pre-capture Gate
lineage and must not be relabeled as a new capture. In a new empty loopback
`statly_outcomes_test` database, deploy the complete migration history and use the current-evidence
coordinator to create the replacement governed capture and normalization chain. It stops at the
separately retained human reconciliation and reviewed-head authorities before continuing. The exact
hard stop, preservation,
seven-capture/three-rights preflight, and retirement conditions are
in [AFL trade intelligence operations](../runbooks/afl-trade-intelligence-operations.md#inspecting-the-governed-five-season-workbook-evaluation).
Never use this replacement procedure for shared or hosted state.

The local AFL fixture is generated code rather than workbook-backed. It contains 783 deterministic
archive trades across 1988–2025: one source-shaped 2025 GWS–Western Bulldogs pick exchange and 782
records whose titles, clubs, players and source references explicitly identify them as synthetic local
volume data. The source-shaped member includes nominal Pick 14 resolving through a typed draft
selection to Harry Kyle and one unresolved 2026 future pick. The valuation fixture fabricates baseline
and replacement values only for that governed rehearsal trade, activates both in sequence, rolls back,
withdraws to the original empty value scope, and leaves the recovered replacement active. Synthetic
archive-only trades must remain `not_calculated` even while that valuation publication is active. Every
fixture artifact remains `test_fixture`, `productionEligible: false`, and independent of Draftguru
model-training rights.

Both generated evidence batches are persisted under provider `statly_local_fixture` with
`fixture://statly/` source references. They never claim Draftguru, Footywire or official-AFL
provenance, and the live provider-ingestion boundary rejects `statly_local_fixture` entirely.

### Waiver walk-through

`tests/e2e/waivers-faab.test.ts` covers one FAAB run in the browser. For a fuller walk-through by
hand, use the local full stack. With the fantasy `DATABASE_URL` pointing at a development database
(the stack applies migrations at start-up), run
`npm run dev:seed:waivers` once the stack is up. It refuses anything but a loopback database and the
Firebase Auth emulator, and re-running it resets the scenario. It creates **Waiver Test League**: a
completed two-team draft, a FAAB budget of $100 each, one open roster spot each, and two free players.
Like a league made through the app, it has an active season, so the same two managers can also
trade with each other from the Trades tab.
Sign in as `admin@statly.dev` (commissioner) and `rival@statly.dev` in two browser profiles; both use
the local development phrase (`STATLY_LOCAL_AUTH_PHRASE`, or the default in `src/lib/devAuth.ts`).

1. As each manager, bid on Free Agent Alpha with different amounts.
2. Run `npm run dev:seed:waivers -- --make-due`; claims otherwise become due only after 24 hours.
3. As commissioner, process waivers. A second overlapping run is refused with 409.
4. Expect the higher bid to own the player and be debited once, the lower claim to fail, both outcomes
   in the league's Activity tab, and neither bid visible to the other manager before processing.

### Private workbook evaluation lane

Use the separate workbook evaluation launcher when product testing needs the historical transaction
volume in a privately held workbook. This lane is development-only, production-disabled and excluded
from every factual-release, public API, export and archive-reader boundary. It evaluates recorded
transactions and Statly's local model outputs; it never treats workbook `Expected`, `Actual` or grade
cells as source evidence or a publication value.

The route deliberately presents two independent lanes:

- the factual-evidence lane retains reconciled acquisition-spell observations and remains unavailable
  when reviewed evidence is missing, ambiguous or incomplete; and
- the synthetic-scenario lane sends each structurally valid workbook trade through the same lineage,
  joint-draw, realized-ledger, four-view, snapshot and explanation machinery used by the valuation
  kernel. Its component numbers are deterministic fabricated test evidence, not AFL observations,
  calibrated estimates or release facts.

Workbook rows identify the receiving club but not the sending club for each asset. A two-party
scenario explicitly assumes that the other party sent the asset. A multi-party scenario uses the
versioned deterministic fixture transfer map. Both assumptions are content-addressed and rendered in
the detail page. They must never be silently promoted into transaction facts.

Pin the exact private file for each run without adding its path or digest to repository configuration:

```sh
export AFL_OUTCOMES_DATABASE_URL="postgresql://<local-user>:<local-password>@127.0.0.1:<port>/statly_outcomes_test?sslmode=disable"
npm run dev:outcomes:authenticate
npm run dev:outcomes:review-afl-tables-2021-2025
npm run dev:outcomes:review-official-2026
export AFL_OUTCOMES_DEV_WORKBOOK_PATH="/absolute/private/path/to/workbook.xlsx"
export AFL_OUTCOMES_DEV_WORKBOOK_SHA256="<64-character-sha256>"
export DATABASE_URL="postgresql://<local-user>:<local-password>@127.0.0.1:<port>/statly_workbook_scratch"
npm run dev:full:workbook-evaluation
```

`DATABASE_URL` must name a disposable fantasy database, never the development one. The launcher
points `DIRECT_DATABASE_URL` at the same database so the fantasy migrations and seed cannot fall back
to the `.env` connection.

The authentication command first requires the exact loopback database name and installs a private
runtime nonce. Capture staging and the launcher must re-authenticate that nonce before mutation or
reuse. Neither review command performs capture. The five-season command pins 48,769 reviewable
appearances from the exact 2021–2025 candidate set, records identity, match and player-match receipts
in bounded transactions, and exposes them only after one complete-set admission decision. It retains
32,883 ambiguous zero-like goals rows as quarantined. The official command atomically records 12
identity, 12 match and 12 player-match approvals for the exact pinned Sam Flanders match/date set.
The launcher then fails closed in production mode, verifies the workbook digest and structure, and
runs `Scripts/dev/verify-local-workbook-synthetic-valuations.ts`. That verifier requires every
projected workbook trade to produce finite received, given-up and net values across all four views;
it also rejects any scenario that is not publication-prohibited. A malformed trade or unsupported
asset stops launch instead of receiving a made-up zero. The launcher then selects only the local
`test_fixture` public-read adapter, enables the private reader for the child stack, and starts the same
disposable local services as `dev:full:local`. Sign in through the Firebase Auth emulator as
`admin@statly.dev` using the local password printed by the stack, then open
`http://localhost:3000/dev/afl-trade-evaluation` to filter the private archive and review each trade's
scenario-ready state and synthetic net for at-trade, realized, remaining and current views, then open
a detail to inspect each view's received, given-up and net values. Every page must label fabricated test
evidence, show production authority `none` and publication authority `none`, and retain the separate
asset-level factual evidence state. The route requires that verified emulator session before it reads
the workbook or disposable outcomes database; the credential-free development-auth fallback is not
accepted. Missing or rejected credentials return not found. No export or activation control exists in
this route.

To prove withdrawal, stop the launcher and explicitly override any local environment-file value:

```sh
AFL_OUTCOMES_DEV_WORKBOOK_READ_ENABLED=false \
DATABASE_URL="file:$PWD/.statly-local/statly-app.db" \
npm run dev:full:local
```

The `/dev/afl-trade-evaluation` route must return not found while the governed fixture archive, APIs,
projections and exports retain their prior local release identity. This removes only private evaluation
access; it does not activate, roll back or alter a factual release. Unsetting variables alone is not a
withdrawal proof because Next development environment files may supply a configured value.

The private trade page (statlyaus/Statly#789) has its own switch. Set `STATLY_ENABLE_DEV_TOOLS=true`
and `AFL_TRADE_STORY_READER_ENABLED=true` for the web process, sign in through the Firebase Auth
emulator as `admin@statly.dev`, and open `http://localhost:3000/dev/afl-trade-stories`. It lists the
sample stories (the Jeremy Cameron chain and the Geelong ⇄ Western Bulldogs 2021 swap with Sam Darcy's
matched bid). Check each page at 390 pixels: the scarf scrolls sideways,
nothing else does, and every lineage trade button opens its trade in the map. The route is not found in
production, with either switch off, or for any other user.

After `npm run dev:full:local` reports that the web process is ready, open
`http://localhost:3000/draft/trades`. Verify the 38 year filters, the 783-trade archive, the 21 trades
in 2025, and the 20 trades in 1988. Then compare the governed 2025 trade detail page with:

- `GET /api/draft-trades/valuations?tradeId=<tradeId>&view=current&limit=1`;
- `GET /api/draft-trades/<tradeId>/valuation`;
- `GET /api/draft-trades/<tradeId>/export`; and
- `GET /api/draft-trades/export?year=2025`.

The valuation APIs and detail page must name one publication/projection pair; both CSV routes must
retain the same factual trade identity. Open an archive-only synthetic trade and confirm its factual
detail still renders while its valuation API and UI display `not_calculated` against that same active
publication. That fallback is permitted only after the trade is found in the active governed factual
archive; an unknown trade ID must remain `TRADE_NOT_IN_PROJECTION`. Run the seed again with
`npm run dev:outcomes:seed` to prove an idempotent replay. Run the
database or seed independently with `npm run dev:outcomes-db` and `npm run dev:outcomes:seed`; the
standalone database command generates its own local identity nonce, while the full-stack launcher
supplies the nonce it subsequently authenticates before writes. The seed always targets the fixed
loopback URL on port `55432`; it rejects an absent or mismatched nonce and does not accept a
caller-supplied database URL.

PGlite's PostgreSQL socket compatibility layer is for local development only and is serialized through
a one-connection `test_fixture` read pool. Migration triggers and concurrent repository behavior remain
owned by the disposable real-PostgreSQL outcomes integration job described below.

## Secured endpoint testing

Some endpoints require a credential by design and fail closed when it is absent:

- `/api/admin/*` requires the `x-admin-secret` header carrying `ADMIN_SECRET`.
- `/api/cron/*` requires `Authorization: Bearer $CRON_SECRET` (`src/lib/cronAuth.ts`). An unset
  `CRON_SECRET` denies every request outside `NODE_ENV=development`.
- `/api/leagues` derives the user from a verified identity and lists the caller's Prisma league
  memberships. In local development the scripted identity is accepted when both
  `STATLY_ENABLE_DEV_AUTH` and `NEXT_PUBLIC_STATLY_ENABLE_DEV_AUTH` are `true` and the process is
  not running in production mode.
- `/basketball` and `/api/basketball/*` answer 404 to anyone not in `BASKETBALL_ALLOWED_USER_IDS`
  (comma-separated Firebase user ids). Unset, they are open to any signed-in user outside production,
  which covers `npm run dev` and e2e; set it to someone else's id to see the gate locally.

Set local values in `.env.local`, which is ignored and never committed. Generate one value per
secret so no two environments share a credential:

```sh
ADMIN_SECRET=<paste the output of: openssl rand -hex 32>
CRON_SECRET=<paste a different output of: openssl rand -hex 32>
```

`Scripts/dev/curl-admin.sh` loads those values without printing them and forwards them as headers:

```sh
Scripts/dev/curl-admin.sh admin /api/admin/queue
Scripts/dev/curl-admin.sh cron /api/cron/daily
Scripts/dev/curl-admin.sh user /api/leagues
```

`Scripts/dev/curl-admin.sh cron /api/cron/injuries` fetches the Footywire injury list once and stores
it as a snapshot; the response reports `created` or `unchanged` and that run's row, matched,
unmatched and ambiguous counts. A fetch failure, a parse failure or more than 600 rows returns 500 and writes
nothing. From 8 October to 31 December (Melbourne time) the route reports `skipped: 'off-season'`
and does not fetch.

`Scripts/dev/curl-admin.sh cron '/api/cron/nba?job=boxscores'` runs one NBA ingest job (`boxscores`,
`schedule`, `players` or `injuries`) for the current season and returns `{ ok, job, runId, summary }`.
Any other `job` returns 400. A rejected run returns 422 with its `reason` (`fetch_failed`,
`parse_failed`, `out_of_bounds` or `unlicensed_provider`) and writes only its `NbaIngestRun` row;
any other failure returns 500. With `NODE_ENV=production` the ESPN adapter is refused unless
`NBA_STATS_ALLOW_UNLICENSED_PROVIDER=true`.

To load NBA data locally, use a database of your own, never the development or test database, and
set both URLs so Prisma does not fall back to `.env`. Run the players and schedule jobs before the
box scores:

```sh
createdb -h 127.0.0.1 statly_bball_local
export DATABASE_URL=postgresql://$USER@127.0.0.1:5432/statly_bball_local
export DIRECT_DATABASE_URL=$DATABASE_URL
npx prisma migrate deploy
npm run nba:sync -- --job players
npm run nba:sync -- --job schedule
npm run nba:sync -- --job injuries
npm run nba:sync -- --job boxscores --limit 20
npm run nba:backfill -- --season 2026            # dry run: what is stored
npm run nba:backfill -- --season 2026 --apply    # 2025-26, about 1,300 requests at 1 per second
```

The backfill is resumable and exits non-zero if ESPN refuses it or any season total differs.
`--tolerance N` accepts a per-stat difference of up to N from ESPN's season totals (default 0); use
it only after checking the affected games' box scores against the stored rows, because ESPN's totals
feed can be one off its own box scores. Both scripts refuse a non-local `DATABASE_URL` without
`--allow-remote`, and treat a remote database as production for the licensing guard.

`Scripts/dev/curl-admin.sh cron /api/cron/scoring` runs round scoring once, as Cloud Scheduler
(`infrastructure/fantasy-production/scheduler.tf`) does every hour (`src/server/leagues/roundScoringSchedule.ts`).
For every league with a published competition it recalculates each round that has an official start
time in the past and is not `FINAL` or a no-matchup week, through the same
`recalculateLeagueRoundMatchups` the commissioner route uses, never forcing finalization. It also
rescores a `FINAL` round that holds a scored matchup which is no longer `FINAL` (a commissioner
re-score sent it back to `LIVE`), until that matchup is `FINAL` again; a failure on such a round
does not stop the league's later rounds. A round
becomes `FINAL`, with standings and finals seeding updated, only when that function decides it: every
AFL match of the round is final and every matchup with two teams was scored. A round with no official
start time is left pending. Before scoring, the run gives a pending round its first bounce once the
fixture is loaded, and moves a scheduled round that has not started to its first bounce when the AFL
moves that game (later only while its lineups have not locked). Leagues are scored one at a time; a league whose round throws or is refused
(`UNSCORED_MATCHUP_IN_FINAL_ROUND`, see `docs/runbooks/unscored-finalized-matchups.md`) stops at that
round, is logged at error level and listed in `failedLeagueIds`, and the response is 500, while the
other leagues are still scored. A round that stays open does not stop the league, but once it is
still not `FINAL` `STALLED_ROUND_GRACE_HOURS` (12) hours after its last AFL match starts (or after the
round starts, when no match times are known) it is listed in `stalledRounds` with its league, season,
round and a `reason`, logged at error level, and the response is 500, so the `cron-scoring` Sentry
monitor alerts on every run until the round is scored. The reasons are `unavailable-stats` (stats or
match status unavailable, usually a lineup player with no totals, such as one without a reviewed
Footywire link, see `docs/runbooks/player-identity.md`; listed in `missingPlayerIds`),
`afl-matches-not-final` (an AFL match never reached a final status; listed in `aflMatchIdsNotFinal`)
and `unresolved-matchups` (every match is final but a matchup with two teams was not scored, such as a
team that has players but no lineup; listed in `unresolvedMatchupIds`). Standings and finals seeding wait on all three. A league where no team has a rostered player and the draft is not complete is not scored: it is
listed in `skippedLeagues` with reason `no-rostered-players`, logged as a warning, and does not fail
the run. There is no per-league lease: rerunning rewrites the same scores, and
two overlapping runs are not serialized.

Calling without the credential must return 403 (admin) or 401 (cron, user); calling with it must
succeed. The admin contract is enforced by
`tests/unit/adminControlPlaneAuthorization.test.ts`, and
`tests/unit/apiRouteAuthorizationContract.test.ts` checks that every route resolves a caller unless it is
recorded as public. Both run in the unit lane without Firebase,
Redis, or a running server.

Never weaken these checks to make local testing easier and never add a development bypass that
behaves differently from production; use local credential values instead. See the
[authorization model](../architecture/authorization.md) for the tier these endpoints belong to.

## CI architecture

The CI workflow has four explicit ownership boundaries:

- root jobs own documentation, root lint, application and test typechecks, the production build, the
  `Container images` and `Web image` builds, and the `Unit tests`, `Integration tests`, and
  `Browser tests` jobs. Integration and browser jobs each have their own disposable PostgreSQL and
  Redis services; unit jobs have none, because the unit tier opens no database or Redis connection;
- `Draft worker E2E` owns the isolated Chromium, Socket.IO, and BullMQ lifecycle against its own Redis
  service and disposable PostgreSQL database;
- `ETL` owns its independent install, Node/R static validation, typecheck, deterministic compiled
  tests, build, and the offline fitzRoy RDS-decoder contract inside the pinned capture image; and
- `AFL outcomes PostgreSQL` owns the isolated analytical Prisma schema, migrations, triggers, and
  repository behavior against a disposable PostgreSQL service.

`CI Gate` depends on every root and nested validation job. It runs even when an upstream job fails or
is cancelled, and succeeds only when every dependency reports `success`. Repository protection should
require this stable aggregate check (plus separately governed security checks) so adding a validation
job to the gate does not require renaming the protected check. Individual jobs remain visible for
diagnosis and keep stable names, but the gate is the merge decision.

The three root test tiers are separate jobs, not steps in one job, so that a failure is re-run without
repeating the tiers that passed. Only the browser job installs Playwright browsers. Re-run a failed CI
run with `gh run rerun <run-id> --failed`, never a full re-run; see
[Re-running CI](delivery.md#re-running-ci).

The jobs remain explicit rather than using a workspace matrix: each has different runtime and setup
requirements, so a shared abstraction would hide behavior without removing meaningful duplication.
Every third-party action is pinned to a full commit SHA and workflow permissions default
to read-only; the gate requests no permissions.

The independently deployable ETL package has its own lockfile and verification boundary. Run its
complete local gate under Node.js 22:

```sh
npm --prefix etl ci
npm --prefix etl run lint
npm --prefix etl run typecheck
npm --prefix etl test
npm --prefix etl run build
```

Root `npm run lint:ci` intentionally excludes `etl/**`; the stable `ETL` CI job owns that
package-local lint boundary. In CI, `test:compiled` runs inside the live ETL image, against that
image's compiled output, Node and R. The public `npm test` command remains self-contained by
building before it runs the same compiled tests.

The nested tests load compiled artifacts but remain credential-free and network-free. ETL's nested
Node tests run R only on local fixtures, without loading fitzRoy, and never write to Firestore. CI separately builds the pinned
`etl/afl-trade-intelligence` image and runs `test_decode_contract.R` against its locked R, fitzRoy,
`jsonlite`, and `digest` versions. That test creates only local fixture RDS bytes and makes no provider
request; external capture commands retain their separate authorization and environment requirements.

ETL `npm run lint` composes `lint:node` with `lint:r`. The R check parses `fetch_fw_round.R`,
`fetch_fw_fixture.R` and `fetch_fw_results.R` without loading fitzRoy or contacting FootyWire. CI runs it in the live ETL image, which pins R 4.5.1; local
verification requires an available `Rscript` and may use a newer compatible R release.

## Database isolation

The development database is protected developer state. Automated checks, smoke tests, migrations,
data runners, and reproduction steps must not read from or write to it.

Integration tests use `DATABASE_URL_TEST` and then assign that value to `DATABASE_URL` inside their
test setup. The suite applies migrations to that database first, files run one at a time, and each
file deletes only its own fixtures. For an ad hoc Prisma verification, make a disposable database
with `db:scratch`. It creates `statly_scratch_<name>` on the local Homebrew PostgreSQL 16 server,
applies the migrations, and prints export lines for both `DATABASE_URL` and `DIRECT_DATABASE_URL`, so
Prisma cannot fall back to the development database in `.env`:

```sh
eval "$(npm run -s db:scratch -- up verify)"
npm run prisma:generate
# ... run the verification ...
npm run db:scratch -- down verify
```

`up` on an existing scratch database reuses it and applies any new migrations. The script handles only
`statly_scratch_` databases and refuses `statly_fantasy_dev`, `statly_fantasy_test` and every other
name, so it cannot drop the development or test database. Drop a scratch database only when it holds no
required evidence. `PGHOST`, `PGPORT` and `PGUSER` override the default `127.0.0.1:5432` and Mac user.

The public AFL outcomes authority uses its own PostgreSQL schema and migration history. Its supported
local integration command requires a running Docker daemon and provisions PostgreSQL 16 itself:

```sh
npm run test:outcomes:int
```

The harness invokes Docker directly so Compose cannot load repository environment files. It creates a
uniquely named `postgres:16-alpine` container with test-only credentials, binds Docker's dynamic port
to `127.0.0.1`, stores `PGDATA` on `tmpfs`, and replaces both outcomes database URLs only for its child
checks. It validates and generates the isolated Prisma schema, then runs the PostgreSQL suite. The
suite creates unique temporary schemas, applies the complete ordered migration history, exercises
native triggers, rollback, concurrency behavior, the 783-trade idempotent local seed and valuation
isolation for archive-only trades, and removes those schemas afterward. The harness attempts bounded
force-removal by immutable container ID after success, failure, `SIGINT`, or `SIGTERM`, and reports
cleanup failure alongside any check failure.

It also starts PostgreSQL with `max_locks_per_transaction=2048`. Each temporary schema holds the
complete ordered migration history, about 1,200 relations, and `DROP SCHEMA ... CASCADE` has to lock
every one of them. At the image default of 64 the teardown fails with `out of shared memory`, which
appears either as that error or as a per-test timeout once several suites run together. CI starts its
own service container with the same setting, and additionally with `fsync`, `synchronous_commit` and
`full_page_writes` off, because the database is disposable and a migration replay is about 250
transactions.

Both run with `jit=off`. PostgreSQL compiles a plan whose estimated cost is high, and the review
triggers' recursive JSON queries have high estimates on tiny fixtures, so compiling cost more than
running. On PostgreSQL 16 the capacity case of `afl-reviewed-session-window-correction` took 18 seconds
with JIT and 6 without.

CI runs four files at a time, one per runner core, each in its own database. This depends on
`jit=off`: with JIT on, two files already kept the runner busy, and four pushed the heaviest past
their timeouts. The local harness runs two. The outcomes SQL takes transaction
advisory locks keyed by `hashtextextended(<text key>, 0)` with no schema component, and advisory locks
are scoped to the database, not the schema. Fixtures are content-addressed, so two files in different
schemas of one database produce identical lock keys. A four-worker run on one database (PR #763) failed
seven tests this way: lock waits past the test budget, a try-lock raising `changed concurrently` for a
row in another schema, and a cancelled statement landing on the wrong finalizer.

CI splits the suite across five matrix jobs with `vitest --shard=<n>/5`. Each shard has its own
runner and PostgreSQL service, so shards share no database, role or CPU. Vitest's own sharding
assigns files by a hash of their path, and with three shards it put the four heaviest files in one
shard: on PR #977's run that shard took 9m45s and the other two 6m28s and 4m44s.

The unit, outcomes and browser suites therefore share one rule, in `tests/testUtils/durationShards.ts`:
files go longest first to the shard with the least total so far. Within a Vitest shard the longest
files also start first, so the workers finish together. The seconds come from
`tests/testUtils/{unit,outcomes,e2e}FileDurations.json`. Every shard job computes the same assignment
from the same file list, and `tests/unit/durationShardSequencer.test.ts` and
`tests/unit/playwrightMatrixArchitecture.test.ts` check that each file lands in exactly one shard. A
file missing from a list gets an estimate (the median file for outcomes and browser tests, half a
second for unit tests), so adding a test file needs no list change. When the shard times drift apart,
rewrite the lists from a green run's log:

```sh
gh run view <run-id> --repo statlyaus/Statly --log | node Scripts/dev/shard-durations.mjs
```

To change a shard count, change the matrix and the total in the command together;
`tests/unit/playwrightMatrixArchitecture.test.ts` fails when they differ.

Locally, `npm run test:outcomes:int` runs the whole suite and does not forward `--shard`.

`tests/testUtils/outcomesDatabasePerFile.setup.ts` runs before each file: it creates
`statly_outcomes_test_<pid>_<n>` on the server named by `AFL_OUTCOMES_TEST_DATABASE_URL`, points that
variable (and `AFL_OUTCOMES_DATABASE_URL` when it names the same database) at it, and drops it with
`FORCE` after the file's own `afterAll` hooks. Each file still creates its own schema and runs
`prisma migrate deploy` into it, exactly as before. Roles and role memberships are server-wide, and
migrations and fixtures create fixed role names guarded only against an existing role, so two files
creating one at the same moment fail with `unique_violation`. The global setup
(`tests/testUtils/outcomesParallelDatabases.globalSetup.ts`) therefore migrates the template database
described below once, which creates the migration roles, creates the fixture-only roles before any file
starts, and drops the template and leftover per-file databases before and after the run. Code that names the database (`pg_dump`/`pg_restore`
arguments, disposable-database guards) reads it from the URL or accepts the `statly_outcomes_test_<pid>_<n>`
form. A role setting a file needs is scoped with `ALTER ROLE ... IN DATABASE`, never server-wide.

Replaying the full migration history was about half of the job's time: 89 `migrate deploy` calls of
about 8 seconds each, and CPU-bound, so more workers did not help. The global setup therefore migrates
one template database (`statly_outcomes_template`, schema `outcomes_template`) and each per-file
database is a `CREATE DATABASE ... TEMPLATE` clone. A file's first `migrate deploy` into an absent or
untouched empty schema (no objects, no schema grants, no default privileges) adopts the clone's
migrated schema instead of replaying: `tests/testUtils/adoptOutcomesTemplateSchema.mjs` renames it to
the requested name, rewrites each function's stored `search_path`, and re-creates the few functions
whose migrations embedded the schema name in their body (0135 and 0139 build `%I.<table>%ROWTYPE`).
Everything else refers to the schema by OID. Any other deploy, including a file's second schema, runs
the real command.

A file that needs several schemas should therefore give each one its own database, from
`tests/outcomes-integration/outcomesWorkspaceDatabase.ts`. `createOutcomesWorkspaceDatabase()` returns
the URL of a new template clone, so the next `migrate deploy` adopts. `createOutcomesDatabaseBefore()`
is for migration tests: it deploys the history before one migration once per file and clones that for
each case. Every case still starts from its own untouched database, and the helper drops them all
after the file. A migrated database takes about 29 MB of the local harness's 1 GB, so a file with more
than about ten cases should drop each one as it finishes with `dropOutcomesWorkspaceDatabase()`.

The global setup proves adoption on every run before enabling it: it deploys into one fresh database,
adopts into a template clone under the same schema name, and compares every routine definition and
privilege, relation, column, constraint, index, trigger, view, policy, type, sequence value, row count
and recorded migration. Any difference prints a `::warning::` with the differing items and the files
replay migrations as before, so a new migration that embeds the schema name another way slows the job
down rather than producing a wrong schema.

Unit tests run on four workers, and V8 coverage is off by default because it slowed the heavy
native-PAV files by about two thirds and no gate reads the report. Pass `--coverage.enabled=true` to
collect it locally.

The unit config has two projects. `unit` runs `.test.ts` files in Node and `unit-dom` runs `.test.tsx`
files in jsdom. Starting jsdom for the thousand or so `.test.ts` files, nearly all of which never touch a
DOM, often took longer than their tests. A `.test.ts` file that does need a DOM starts with
`// @vitest-environment jsdom`.

CI splits the unit tests across three matrix jobs with `vitest --shard=<n>/3`, by the duration rule
above. The list holds only files that take five seconds or more. The heaviest are three native-PAV
files (`native-pav-candidate-checkpoint`, `native-pav-final-test-checkpoint` and
`native-pav-final-execution`), which refit the model against an in-memory SQL fixture and use no
database. The synthetic source data under that fixture is expensive to build, so `sharedFixture`
(`tests/testUtils/sharedFixture.ts`) builds it once per file and deep-freezes it: a test that mutates
it throws instead of changing the next test's input. Locally, `npm run test:unit` runs every file and
does not shard.

Every CI job that needs the root packages gets them from `.github/actions/install`, which restores
`node_modules` from a cache instead of running `npm ci`. The key covers `package.json`, the lockfile and
the Prisma schema, so a change to any of them runs a real `npm ci`, and the `Typecheck and docs` job
stores the result.

CI already owns a disposable PostgreSQL service and therefore runs
`npm run test:outcomes:int:provisioned` with explicit test URLs. That command is not the supported local
entry point. Never point either `AFL_OUTCOMES_TEST_DATABASE_URL` or `AFL_OUTCOMES_DATABASE_URL` at a
shared or production PostgreSQL database.

## Test layers

- Unit tests cover pure domain rules, normalization, read-model projection, and component behavior.
  `tests/setup/unit.setup.ts` disables network calls and keeps Prisma's native query engine out of the
  unit tier: constructing a `PrismaClient` throws, and the shared `@/lib/prisma` client throws on first
  use. A unit test that reaches Prisma injects a fake client or mocks `@/lib/prisma` itself. A real
  engine loading inside a Vitest worker once aborted the whole unit run (#809).
- Integration tests cover Prisma/service boundaries with an isolated database and Redis where needed.
  Full-scale draft persistence belongs here: the 12-team by 22-player, 264-pick contract exercises the
  real `DraftApplicationService` and Prisma boundary without browser, dev-server, Redis, or retry noise.
- Playwright tests cover direct load, navigation, hydration, responsive layout, authentication fixtures,
  and representative end-to-end interactions. Draft coverage uses a four-pick lifecycle for manual,
  queued, fallback, completion, history, roster, and fresh-load behavior, plus a separately tagged real
  worker clock lifecycle.
- Focused architecture tests assert durable source-of-truth and safety rules that are cheaper and more
  reliable than prose review.

## Timeout budgets

The unit configuration keeps a 30 second default so ordinary tests stay bounded. Tests that build the
large retained native-PAV artifact graphs are genuinely heavy: the slowest runs about 42 seconds in
isolation and eight more sit between 24 and 39 seconds. That family declares an explicit `120_000`
budget at the call site instead of the default.

120 seconds is the ceiling. It is roughly twice the worst contended runtime observed on a shared
runner, and it matches the budget part of that family already used. A test that needs more than that
is signalling that its work is reducible, and should be profiled rather than given a larger number.
Do not drop a heavy test back to 60 seconds to make the suite look tidier: at that setting the family
times out whenever the suite is under load.

The shared native-PAV fixtures built in `beforeAll` (`nativePavModelRunSqlFixture`, the admitted-run and
dataset-admission fixtures) take about 7 to 21 seconds on a typical runner and twice that on a slow one,
so their hooks declare 30 or 60 seconds instead of the 10 second hook default. The outcomes PostgreSQL
budgets follow the same rule: about three times the typical CI duration, which is about 1.5 times the
slowest observed run.

The continuation PostgreSQL adapter test is the worked example. It took 55 to 58 seconds on a typical
runner and up to 118 on a slow one, and a CPU profile put about 40% of that in revalidating the same
55-entry Gate 0A decision ledger: every `evaluateAflTradeGate0A` call re-hashes every proposal and
decision, and the run-authority currentness check made one call per source-rights artifact (54) on
each authentication. Loops that evaluate many artifacts against one ledger now share
`createAflTradeGate0AEvaluator` (or `createAflTradeGateEligibilityResolver`), which validates the
ledger once. Look for the same shape first when a heavy test approaches the ceiling.

Lock-space failures are not budget failures. A suite that reports `out of shared memory` while dropping
its temporary schema, or that times out only when other suites run beside it, is hitting the disposable
cluster's lock ceiling rather than its own budget: see the setting described with the local integration
command above. Raising the call-site budget there hides the cause and still fails.

## Browser fixtures

Playwright starts an isolated application server and defaults to the repository's deterministic E2E
identifiers. Do not point it at a shared or production environment. Keep screenshots, traces, videos,
and reports in ignored output directories. The suite exercises the full flow in Chromium and a
deliberately smaller smoke contract in Firefox and WebKit, so CI installs all three browsers; this is
intentional cross-browser coverage rather than an unused browser download.

CI splits the browser suite across five matrix jobs by the same duration rule. WebKit's files all go to
the last one, because WebKit needs about 190 system packages that take 25 seconds to install. Playwright's own
`--shard` balances by test count, but one file (`app-brand.test.ts`) takes about a fifth of the time,
so `playwright.config.ts` reads `PLAYWRIGHT_SHARD=<n>/<total>` instead and gives each browser project the
files of that shard. A malformed value or an empty shard stops the run. Unset, as it is locally, the
whole suite runs.

`npm run test:e2e` keeps Socket.IO enabled, leaves the draft worker disabled, and excludes
`@draft-worker` tests. The representative browser lifecycle intentionally stops at four picks: one
manual pick, one queued auto-pick, one fallback auto-pick, and completion. Each auto-pick first runs
the pick's clock out in the database (`expireCurrentPick`), because the route only makes an overdue
pick. The full 12-team by
22-player, 264-pick contract runs through the persisted application boundary in integration tests so
browser, dev-server, and database transport pressure cannot masquerade as a product failure.

The server also serves the public trade pages (`/`, `/afl/trades`, `/afl/trades/general-managers`) from the synthetic sample bundle
(`tests/fixtures/aflTradeStorySampleBundle.ts`), written to `test-results/` when the config loads.
`tests/e2e/public-trades-brand.test.ts` audits those pages element by element against the style
guide at 1280, 1024, 768 and 390px (SVG text at its rendered size), skipping `[data-collage]`.
`tests/e2e/public-narrow-reflow.test.ts` checks that the trade list, a club's trades and the general
managers table neither scroll sideways nor run past the screen edge at 320 and 390px (WCAG 1.4.10).
The sample bundle passed it before the fix too (the overflow came from a four-club trade and the
genuine ladder), so run it against the genuine bundle as well after changing those pages. Locally, `PLAYWRIGHT_TRADE_BUNDLE_PATH` points
the server at another stored bundle instead, such as the genuine one in `.statly-local`.

To check a page or mockup that no test covers yet, run `npm run brand:audit -- <url or HTML file>`. It
applies the same rules to everything inside `<main>` at 1280 and 390px (`--widths` changes them;
`--exclude <selector>` skips an area) and exits 1 when it finds anything. A page with no `<main>` is
refused rather than passed.

Use `npm run test:e2e:draft-worker` for the real expiry-worker lifecycle; it requires an isolated Redis
instance and a migrated disposable database. Never combine worker expiry with another progression
authority against the same database or Redis namespace.

For responsive changes, verify at least a phone viewport (390px) and the affected desktop layout.
Realtime and routing changes also need direct-load/refresh evidence, not only client navigation.

## Flaky-test quarantine

Every Monday the **Flaky test report** workflow (`Scripts/ci/flaky-report.mjs`) lists what failed in
CI runs that then passed on a rerun of the same commit, and replaces the body of the open issue titled
"Weekly flaky-test report" with that list. A test that flaked in two or more runs is marked as a
quarantine candidate, and the workflow comments on the issue so it notifies. Run it locally with
`node Scripts/ci/flaky-report.mjs --days 14`.

A known flaky test stays in the suite but stops blocking merges. `tests/quarantine.json` lists the
quarantined tests. In CI, each test job runs twice through `Scripts/ci/quarantine.mjs`: a blocking step
runs everything except the listed tests, then a non-blocking step runs only the listed tests. A
failure in that second step never fails the job; it raises a `::warning` annotation and a line in the
job summary, and a pass tells you the entry can probably go. Local `npm run test:*` commands still run
every test.

Suites map to the npm scripts CI already uses: `unit` (`test:unit`), `int` (`test:int`),
`outcomes-int` (`test:outcomes:int:provisioned`) and `e2e` (`test:e2e`). `Draft worker E2E` has no
quarantine step.

Each entry has:

| Field      | Meaning                                                                         |
| ---------- | ------------------------------------------------------------------------------- |
| `suite`    | One of the suites above.                                                        |
| `file`     | Repository-relative path of the test file.                                      |
| `describe` | Optional `describe` chain, space-joined, exactly as in the file.                |
| `title`    | The test title, exactly as in the file.                                         |
| `issue`    | Number of an **open** GitHub issue tracking the flake. No issue, no quarantine. |
| `added`    | `YYYY-MM-DD` the entry was added.                                               |
| `reason`   | One line: the observed failure and where it was seen.                           |

Adding an entry:

1. Open or find the issue for the flake, with the failing run linked. A flake that passes in CI and
   fails only locally is not quarantined: CI never sees it.
2. Add the entry in its own pull request, which the owner reviews. Do not touch the test or the
   product code in that pull request.
3. Run `node Scripts/ci/quarantine.mjs check` (offline: schema, the file exists, the names are still
   in it) and `node Scripts/ci/quarantine.mjs run <suite> quarantined -- <test file>` to confirm the
   entry selects the test.

Removing an entry: delete it in the pull request that fixes the flake, or when the issue closes.
The `Typecheck and docs` job runs `check --issues`, which fails while an entry references a closed issue,
so a fixed flake cannot stay quarantined. Renaming or deleting a quarantined test also fails the
check until the entry is updated.

A name is matched as a regular expression over the full vitest name (`describe` chain plus title) or
the Playwright title, so a same-named test in another file is quarantined too. Keep quarantined
titles unique.

## Failure handling

When a broad check fails, determine whether the branch introduced it with a focused reproduction and,
where practical, a clean `origin/main` baseline. Do not conceal a pre-existing failure or expand a
documentation/delivery change into unrelated runtime repair. Record the command, failure, evidence, and
residual risk in the pull request.

Re-run only what failed, locally as in CI:

```sh
# Browser tests that failed in the previous local Playwright run
npm run test:e2e:failed

# Vitest has no last-failed flag: name the failing files, and optionally the failing test
npm run test:unit -- tests/unit/<file>.test.ts -t "<test name>"
npm run test:int -- tests/integration/<file>.test.ts
```

Run the full suite again only once the focused failures pass, as the pre-publication gate.
