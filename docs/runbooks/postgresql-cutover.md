# PostgreSQL Go-Live Checklist

Status: Live, completion record open. Fantasy production runs on Google Cloud in `statly-4cbed`
since 2026-12-14 (#1837, #1874, #1875) and serves `fantasy.statly.com.au` (#1877). The boxes below
that are still open have no recorded evidence yet; close them with the evidence, not from memory.

## Live state (read from Google Cloud on 2026-12-15)

| Piece                  | Live resource                                                 | Region                    |
| ---------------------- | ------------------------------------------------------------- | ------------------------- |
| Database               | Cloud SQL `statly-fantasy-pg16`, PostgreSQL 16, `db-f1-micro` | `australia-southeast2`    |
| Website and API routes | Cloud Run service `statly-fantasy-web`                        | `australia-southeast1`    |
| Draft room (Socket.IO) | Cloud Run service `statly-fantasy-socket`                     | `australia-southeast1`    |
| Draft worker           | Cloud Run worker pool `statly-fantasy-draft-worker`           | `australia-southeast2`    |
| Stats import           | Cloud Run job `statly-etl`                                    | `australia-southeast2`    |
| Crons                  | 10 Cloud Scheduler jobs, all enabled                          | `australia-southeast1`    |
| Public hostname        | `fantasy.statly.com.au`, CNAME to `statly-fantasy.web.app`    | Firebase Hosting (global) |
| Old Firebase Functions | none deployed                                                 | n/a                       |

The Firebase Hosting setup that sends `statly-fantasy.web.app` to Cloud Run is not in this repository
(`firebase.json` has no `hosting` block). Pushes to `main` deploy changed workloads through
`.github/workflows/deploy-fantasy-gcp.yml` (#1888); it does not run `tofu apply` or migrations.
`Scripts/ci/release-targets.mjs` picks the workloads: the live-chat server and the draft worker are
released when a file they import has changed since the last release that finished.
It refuses a release whose migrations are not all applied to the live database; see
[When the migration gate fails](#when-the-migration-gate-fails).
Firebase Hosting caches pre-rendered pages for a year and clears its CDN only on a new Hosting
release, so after a web rollout the workflow clones the live Hosting version and releases the clone.
The deployer service account has `roles/firebasehosting.admin` for this (granted 2026-12-21). The
website can also run in Melbourne, beside the database; see
[Move the website between cities](#move-the-website-between-cities). On
2026-12-15 `/api/health` on `statly-fantasy-web` reported the database healthy and Redis `degraded`.
The schedules were enabled before any smoke check below was recorded.

## Scope

There is no production data to move. No one has used the application, so there is no SQLite copy,
rehearsal from a snapshot, maintenance window, or rollback after accepted writes. Go-live means:
provision the production database, deploy every process against it, prove it works, and record the
evidence.

The AFL Draft and Trade Outcomes database is separate (`prisma/afl-trade-outcomes`) and is not part
of this checklist.

## Decided targets

- Infrastructure as Code: `infrastructure/fantasy-production/` (OpenTofu 1.12.5, Australian region
  `australia-southeast2` Melbourne or `australia-southeast1` Sydney).
- Fantasy database: Google Cloud SQL for PostgreSQL 16 (`statly-fantasy-pg16`) in `statly-4cbed`,
  with automated daily backups, 7-day PITR, TLS required (`ENCRYPTED_ONLY`), `deletion_protection`,
  and dedicated non-superuser `statly_app` and `statly_migrate` accounts.
- Fantasy website, API routes, Socket.IO draft room, BullMQ draft worker, and AFL stats ETL: Google
  Cloud Run (`statly-fantasy-web`, `statly-fantasy-socket`, `statly-fantasy-draft-worker`, and
  bounded match-day Cloud Run Job `statly-etl`), each connected to Cloud SQL through the native
  Cloud SQL Auth Proxy with hard `max_instances` caps and `PRISMA_CONNECTION_LIMIT=5`.
- Scheduled crons: Google Cloud Scheduler invoking `/api/cron/*` with short-lived Google OIDC ID
  tokens (`statly-fantasy-scheduler`), keeping `CRON_SECRET` as an operator fallback. All schedules
  deploy paused (`enable_schedules = false`) until smoke checks pass.
- Redis: managed Redis Cloud in Sydney (Free 30 MB or Essentials 250 MB, TLS, `noeviction`) via
  Secret Manager `statly-fantasy-redis-url`, with an OpenTofu toggle (`use_gcp_memorystore = true`)
  for VPC-private Memorystore when scaling up.
- Transactional email: Resend (`statly.com.au`, SPF/DKIM/DMARC verified) via `RESEND_API_KEY`.
- Public AFL Trades site: `statly.com.au` moved from Netlify to the same Cloud Run website on
  2026-12-24. See "Public trade pages" in
  [afl-trade-intelligence-operations.md](afl-trade-intelligence-operations.md).

The code reads plain connection strings (`DATABASE_URL`, `DIRECT_DATABASE_URL`, `REDIS_URL`), so a
provider change later is a configuration change, not a code change.

## 1. Provision the database and infrastructure

- [x] Claim Google AI Ultra 5x credits and relink billing on `statly-4cbed` with the free GCP
      Billing Budget Alert (`billing_account_id` in OpenTofu, alerts at 25% / 62.5% / 95%).
      Billing linked and budget applied 2026-12-14 (#1874), now A$60; the credit claim is unrecorded.
- [x] Review and apply `infrastructure/fantasy-production/` (`tofu plan` then `tofu apply` with
      `enable_schedules = false`). Applied 2026-12-14 (#1874); schedules are now enabled, so
      pass `-var enable_schedules=true` on every apply or it pauses every live cron. The stats ETL has
      its own switch, `enable_etl_schedule`, turned off on 2026-12-24. The
      [README](../../infrastructure/fantasy-production/README.md#status) lists what else every apply needs.
- [ ] Confirm Cloud SQL PostgreSQL 16 has automated backups, 7-day PITR, `ENCRYPTED_ONLY` TLS, and
      dedicated `statly_app` / `statly_migrate` users (no application process uses `postgres`).
- [ ] Connection budget verified against `database_max_connections = 50`: web (max 2 × 5 = 10),
      Socket.IO (max 2 × 5 = 10), draft worker (1 × 5 = 5), ETL (1 × 3 = 3), migrations/admin (5),
      leaving 17 connections of headroom.
- [ ] One backup restored into a scratch instance, and the application smoke checks below passed
      against it. Delete the scratch instance afterwards. The restore half was done on 2026-12-26: that
      morning's automated backup became a new `db-f1-micro` instance in 5 minutes 40 seconds, and
      `statly_app` could sign in and read every table. Compared row by row with the live database, 61 of
      75 tables (12,900 rows) were identical. The other 14 differed only by changes made after the
      backup. The scratch instance was deleted. The application was not run against it, so the smoke
      checks are still open, and point-in-time recovery was not tried.

To restore a backup into a new instance, find its name and give a target that does not exist yet:

```bash
gcloud sql backups list --project statly-4cbed --filter='instance:statly-fantasy-pg16'
gcloud sql backups restore <backup name> --project statly-4cbed \
  --restore-instance=<new instance name> --region=australia-southeast2 \
  --edition=enterprise --tier=db-f1-micro --availability-type=zonal \
  --storage-size=10 --storage-type=SSD --no-backup --ssl-mode=ENCRYPTED_ONLY
```

Naming an instance that exists overwrites its data, so check `gcloud sql instances list` first. The
restored instance keeps the same database users and passwords. The applications find their database by
instance name, so using a restored one also means changing the instance name in the database secrets and
in each Cloud Run service's Cloud SQL connection. That switch has not been rehearsed.

## 2. Database connectivity

Every Cloud Run workload (`web`, `socket`, `draft-worker`, `etl`) connects to Cloud SQL through the
native Cloud SQL Auth Proxy volume mount (`/cloudsql`) using `roles/cloudsql.client`, with
`PRISMA_CONNECTION_LIMIT=5` applied automatically by `src/lib/prisma.ts`.

## 3. Store secrets

- [ ] Populate the 8 Secret Manager secret versions declared in
      `infrastructure/fantasy-production/secrets.tf` out of band (never in Git or OpenTofu state):
      `statly-fantasy-database-url`, `statly-fantasy-direct-database-url` (migrations only, never
      bound to runtime workloads), `statly-fantasy-redis-url`, `statly-fantasy-firebase-admin-sa`,
      `statly-fantasy-cron-secret`, `statly-fantasy-admin-secret`, `statly-fantasy-sentry-dsn`, and
      `statly-fantasy-resend-api-key`.
- [ ] Nothing printed in build logs, committed, or placed in a `NEXT_PUBLIC_` variable.

## 4. Create the schema

- [ ] `npx prisma migrate deploy` run once against `DIRECT_DATABASE_URL`. The history starts at
      `20261004000000_postgresql_baseline`; the retired SQLite migration history is never replayed.
- [ ] `npx prisma migrate status` reports the database up to date.
- [ ] The player catalogue loaded through the reviewed import path, and the command and row counts
      recorded. The database starts empty.

## 5. Deploy the processes

Deploy in this order, each against the production database:

1. Website and API routes on Cloud Run (`statly-fantasy-web`), served at `fantasy.statly.com.au`
   through Firebase Hosting. The public AFL Trades site joined it on 2026-12-24.
2. Draft room (Socket.IO) on Cloud Run, with production Redis.
3. BullMQ draft worker on Cloud Run (`statly-fantasy-worker`), one instance.
4. The stats import on Cloud Run, failing closed on Footywire through fitzRoy as it does today.
5. Delete the old Firebase Cloud Functions from `statly-4cbed` (done: none were listed
   on 2026-12-15 by `gcloud functions list --project statly-4cbed`). The repository has no
   `functions/` codebase, so a deploy could not remove them. Ten were deployed, none with source on `main`; the commands
   were:
   `firebase functions:delete processWaivers onTeamRosterUpdate onPlayerOwnershipWrite backfillOwnershipPercent onDraftPickMade onTradeUpdate onUserWatchlistUpdate processDraftPicks refreshPlayerSeasonStats --region australia-southeast1 --project statly-4cbed --force`
   and `firebase functions:delete reconcilePendingBidTotals --region us-central1 --project statly-4cbed --force`.
   `processWaivers` ran a second, stale waiver run on the Firestore copy of waivers. The others are
   Firestore-era functions whose source the repository has already dropped. Check that
   `firebase functions:list --project statly-4cbed` shows none afterwards.

### Container images

The root `Dockerfile` builds one image per Cloud Run process. On every pull
request, CI's Web image job builds the web image, and its Container images job builds the other two
and starts them against a throwaway Redis and a freshly migrated throwaway PostgreSQL. Neither job
pushes. The draft worker
refuses to start without a reachable database, because it reconciles live draft timers on startup.

| Image     | Build command                                                          | Runs                                                          | Port                                                             |
| --------- | ---------------------------------------------------------------------- | ------------------------------------------------------------- | ---------------------------------------------------------------- |
| Socket.IO | `docker build --target socket .`                                       | `node --import tsx src/server/socketioServer.ts`              | 3002, or `PORT` as Cloud Run sets it; health at `GET /health`    |
| Worker    | `docker build --target worker .`                                       | `node --import tsx src/server/workers/enhancedDraftWorker.ts` | None: deploy it as a Cloud Run job or worker pool, not a service |
| Web       | `docker build .` (default target), plus the `--build-arg` values below | `node server.js` from the Next.js standalone output           | 3000                                                             |

The Socket.IO and worker images hold only production dependencies, the generated fantasy Prisma
client and `src`, run as the non-root `node` user, and run TypeScript through `tsx` (a production
dependency), as `worker:start` does. They read every setting from the environment: production
Socket.IO refuses to start without Redis and `SOCKET_IO_CORS_ORIGINS`.

The web build refuses to run without the public Firebase web config, so pass
`NEXT_PUBLIC_FIREBASE_API_KEY`, `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`, `NEXT_PUBLIC_FIREBASE_PROJECT_ID`
and `NEXT_PUBLIC_FIREBASE_APP_ID` (optionally the storage bucket and messaging
sender ID) as `--build-arg`. They are compiled into the browser bundle and are public by design; never pass
a secret as a build argument. It also refuses to run without `NEXT_PUBLIC_SOCKET_URL`, the draft room
address: setting it on the running service does not reach the browser. The deploy workflow reads it from
the live web service, where `socket_origin` in Terraform sets it. The web image is the live website (`statly-fantasy-web`, step 1). The
stats import is built from `etl/Dockerfile`.

## 6. Smoke checks

- [ ] `/api/health` reports the relational database healthy.
- [ ] Sign in, create a league, invite a second account, and join it.
- [ ] Run a short draft to completion: a manual pick, a queued auto-pick, a reconnect mid-draft, and
      the completed rosters projected.
- [ ] Submit a waiver claim with FAAB and confirm the reserved budget, then call `/api/cron/waivers`
      with `CRON_SECRET` during the 6 am Melbourne hour, or wait for it, and confirm the claim is
      processed.
- [ ] After a round's first AFL match starts, call `/api/cron/scoring` with `CRON_SECRET`, or wait
      for the hourly run, and confirm the round's matchups show scores. Once every AFL match of the
      round is final, the next run marks the round `FINAL` and updates the standings.
- [x] Propose and accept a trade. Done on 2026-12-26 in the league from the 2026-12-25 rehearsal, which has
      no trade review: the owner offered a player to a test bot in the browser, the `accept-trade` job
      (#2021) accepted it as the bot, and the trade completed at once with both players on their new
      teams. The Accept button, the trade emails and trade review were not covered.
- [ ] Firestore compatibility projections rebuild from relational state.

Any failure blocks go-live. A database that accepts connections but breaks a domain rule has not gone
live.

## Applying the season rollover migration

`.github/workflows/deploy-fantasy-gcp.yml` builds and rolls out images on a push to `main`. It does
not run migrations, so run `npx prisma migrate deploy` against `DIRECT_DATABASE_URL` by hand.
`20261222110000_season_rollover` must be applied before any league starts its next season: until then
the database allows one draft per league, so a league that rolled over could not set up its new draft.

Run it from the pull request's branch before merging, because the merge deploys. The release before it
works on the new schema, but this release fails on the old one when it reads a draft or round that
still has no season.

Check first, read-only. `20261222100000_draft_season_id` must already be applied (it adds
`Draft.seasonId`). Any row returned stops the migration:

```bash
PGOPTIONS='-c default_transaction_read_only=on' psql "$DIRECT_DATABASE_URL" <<'SQL'
SELECT 'draft without a season' AS problem, d."id", d."leagueId"
  FROM "Draft" d JOIN "League" l ON l."id" = d."leagueId"
  WHERE d."seasonId" IS NULL AND l."activeSeasonId" IS NULL
UNION ALL
SELECT 'round without a season', r."id", r."leagueId"
  FROM "LeagueCompetitionRound" r JOIN "League" l ON l."id" = r."leagueId"
  WHERE r."seasonId" IS NULL AND l."activeSeasonId" IS NULL
UNION ALL
SELECT 'season with several drafts', string_agg(d."id", ', '), min(d."leagueId")
  FROM "Draft" d WHERE d."seasonId" IS NOT NULL GROUP BY d."seasonId" HAVING count(*) > 1;
SQL
```

The migration gives a draft or round with no season its league's active season. If one cannot be
resolved it raises an error that names each row, and PostgreSQL rolls the whole file back. Prisma then
refuses later migrations until the failure is recorded as rolled back. Decide each row's season by
review, never by deleting it, then:

```bash
npx prisma migrate resolve --rolled-back 20261222110000_season_rollover
npx prisma migrate deploy
npx prisma migrate status
```

### The season result column

`20261222120000_league_season_final_result` adds the nullable column `LeagueSeason.finalResultJson` and
changes no rows. Apply it the same way, from the pull request's branch before merging. The release
before it works with the column there. This release fails without it when it creates a league, changes a
season's year, starts a next season or loads past seasons. If the merge comes first, the migration gate
stops the deploy and the running version stays up; see
[When the migration gate fails](#when-the-migration-gate-fails).

### The tip reminder column

`20261227050000_tipping_reminders` adds `User.tippingReminders`, off for everyone, and changes nothing
else. Apply it the same way, before merging. The release before it works with the column there.

### The tips for one comp

`20261227060000_tipping_comp_tips` adds `TippingCompMember.ownTips`, off for everyone, and the empty
`TippingCompTip` table. It changes no row. Apply it the same way, before merging. The release before it
works with them there. Going back to that release later, once someone has different tips in a comp,
scores that comp on their usual tips until the newer release is back.

### Live player stats

`20261230130000_afl_live_stats` adds the empty `AflLiveStats` table and changes no row. Apply it the same
way, before merging. The release before it works with the table there. This release still shows and scores
final stats without it, but logs an error each time someone opens a round with games to come.

### Imported teams

`20261226000000_league_migration_slots` adds the `LeagueMigrationSlot` table and its two enums, and
changes no rows. Apply it the same way, from the pull request's branch before merging. The release
before it works with the table there. This release fails without it when it loads a league, saves league
settings, joins or leaves a league, or previews an invite.

### Slow-draft overnight quiet-hours pause

`20261227010000_slow_draft_overnight_pause` adds two nullable integer columns
(`overnightPauseStartHour` and `overnightPauseEndHour`) to `LeagueSettings` and changes no existing
rows. Apply it from the pull request's branch before merging. The release before it ignores both
columns; this release reads them when computing slow-draft pick deadlines.

### Pre-draft pick swaps

`20261227020000_draft_pick_ownership` adds the `DraftPickOwnership` table with foreign keys to
`Draft` and `LeagueMember` and changes no existing rows. Apply it from the pull request's branch
before merging. The release before it ignores the table; this release reads it when resolving draft
turns and projections.

### Keeper and dynasty retention

`20261227030000_keeper_league_retention` adds `keeperCount` (default `0`) and nullable
`keeperLockAt` to `LeagueSettings`, adds `isKeeper` (default `false`) to `Pick`, and creates the
`LeaguePriorRosterPlayer` and `LeagueKeeper` tables with cascading foreign keys. No existing rows
are altered. Apply it from the pull request's branch before merging. The release before it ignores
the new columns and tables; this release uses them for rollover snapshots, pre-draft keeper
selections, and draft-start keeper pick materialisation.

### Commissioner corrections

`20261227050000_draft_pick_undone_audit` and `20261227060000_roster_corrected_audit` each add one
value to the `LeagueCompetitionAuditEventType` enum and change no rows. The release before them never
writes or reads either value. Without them this release fails when a commissioner undoes a draft pick
or fixes a roster.

### Using a Gauntlet club again

`20261224000000_gauntlet_club_reuse` drops the unique index on a player's season and club in
`TippingGauntletPick`, and deletes the Gauntlet picks of accounts that were already deleted and
anonymised. Apply it the same way, from the pull request's branch before merging. The release before
it works without the index, because it checks for a used club before it writes. This release fails
with the index there when a player picks a club for the second time. To see what will be deleted:

```sql
SELECT count(*) FROM "TippingGauntletPick" p JOIN "User" u ON u."id" = p."userId"
  WHERE u."email" LIKE 'deleted+%@deleted.statly.invalid';
```

### The final Gauntlet result

`20261226000000_gauntlet_final_result` creates two empty tables, `TippingGauntletResult` and
`TippingGauntletWinner`, and changes no existing table or row. Apply it the same way, from the pull
request's branch before merging. The release before it never reads them. This release fails without them
when it opens the Gauntlet, saves a Gauntlet pick, runs `/api/cron/afl-results` or deletes an account.
If the merge comes first, the migration gate stops the deploy and the running version stays up; see
[When the migration gate fails](#when-the-migration-gate-fails). Its foreign key waits for open
transactions on `User` and blocks writes to that table while it waits, so apply it at a quiet time, and
cancel it and try again if it is not done within a few seconds. To roll the release back, leave both
tables in place: the release before ignores them and works the winner out on read again, and stored
results count again when this release returns. The release before does not clear a deleted winner's id,
so run this once this release is back:

```sql
UPDATE "TippingGauntletWinner" w SET "userId" = NULL FROM "User" u
  WHERE u."id" = w."userId" AND u."email" LIKE 'deleted+%@deleted.statly.invalid';
```

## 7. Watch the first week

Monitor connection use and pool waits, query latency and lock waits, transaction failures, 5xx rates,
Redis queue depth and stalled jobs, Socket.IO reconnects, draft deadlines, and waiver and trade
mutations. Investigate any serialization-failure or unique-violation spike: those paths are covered
by `tests/integration/postgresConcurrency.test.ts`, and a spike means a race the tests do not cover.

## When the migration gate fails

Merging never migrates the live database. Before it builds anything, `deploy-fantasy-gcp.yml` runs
`Scripts/ci/fantasy-migration-gate.mjs`, which compares `prisma/migrations` in the release with
`_prisma_migrations` in the live database. It does this through the Cloud Run job
`statly-fantasy-migration-gate`, which uses the draft worker's image, service account and
`statly_app` login and only reads. When the gate fails, the running version stays up and every later
fantasy deploy stops at the same step.

If the error names a missing migration:

1. Get the owner's go-ahead: applying a migration changes the live database.
2. Read the exact list in the job log. The failed step links to it.
3. Take a backup: `gcloud sql backups create --instance statly-fantasy-pg16 --project statly-4cbed`.
4. Apply the migrations from an up-to-date `main` checkout with `npx prisma migrate deploy`. Connect
   as `statly_migrate`, and set both `DATABASE_URL` and `DIRECT_DATABASE_URL`, or Prisma reads the
   other one from `.env`. Never print either value.
5. Run the workflow on `main` with target `all`. A re-run of the failed run deploys its older commit,
   and a push deploys only the workloads that push changed.

Other errors:

- `may not read _prisma_migrations`: `statly_app` lacks a grant. The owner runs
  `GRANT SELECT ON _prisma_migrations TO statly_app` as `statly_migrate`.
- `did not finish`, or a `gcloud` error: the check itself failed, so nothing is known about the
  migrations. Read the job log, fix the cause and run the workflow again.

To avoid a stopped deploy, apply a migration that only adds to the schema before its pull request
merges. The gate ignores migrations the database has and the release lacks. The gate compares names
only: it does not notice a schema change with no migration, or one marked applied by hand.

## Move the website between cities

The database is in Melbourne and the website has run in Sydney, so every database question crosses
between the cities. OpenTofu can hold a copy of `statly-fantasy-web` in each city (`web_regions`), and
Firebase Hosting decides which copy visitors reach. The draft room server stays in Sydney.

The **Fantasy website city** workflow (`.github/workflows/fantasy-website-city.yml`, run by hand from
`main`) reads or changes that choice through `Scripts/ci/fantasy-hosting-region.mjs`:

| Action    | What it does                                                                                   | Visitors   |
| --------- | ---------------------------------------------------------------------------------------------- | ---------- |
| `show`    | Prints the live Hosting version, city and settings                                             | Unaffected |
| `preview` | Publishes the chosen city at a temporary address for 7 days                                    | Unaffected |
| `switch`  | Sends every visitor on every Statly address to the chosen city, then checks and warms the site | All move   |

It refuses when the copy in the chosen city is missing, not ready, cannot reach the database, or runs a
different website image. Run it when no website release is waiting: GitHub cancels a waiting release when
another run joins the queue.

1. Run `show` and keep the log. The Hosting settings exist nowhere else.
2. Run `tofu plan` as in [the infrastructure README](../../infrastructure/fantasy-production/README.md#status).
   It must add the Melbourne service and its public access rule, show the two Sydney ones as moved, and
   delete or replace nothing. Get the owner's go-ahead, then apply.
3. Run `preview` for each city and compare the same signed-out pages. Sign-out and account changes are
   refused on a preview address, because it is not the site's own. Stop if Melbourne is not clearly
   faster.
4. Get the owner's go-ahead, then run `switch` with `australia-southeast2`. Check Google sign-in,
   sign-out, an account change, a league page, a draft room and the next scheduled job.
5. Watch for a week. With both copies running, every workload together can hold 43 of the database's 50
   connections.

To undo, run `switch` with `australia-southeast1`. If a release has reached only one city, tick
`any_version` too. Do not roll back to an earlier Hosting release: a
website release since then leaves the previous one pointing at the same city.

To remove the Sydney copy, first put Melbourne first in `WEB_REGIONS`, because the release workflow
reads the draft room address from the first city listed. Then take Sydney out of both `WEB_REGIONS`
and `web_regions`; a test keeps the two lists the same.

## Rehearse a draft with test bots

A draft needs at least four teams. To rehearse one on the live site without four accounts, create a
league whose name starts with `TEST ` (capitals, then a space) and fill it with bots. Nobody can sign in
as a bot, so the draft clock makes its picks. `src/server/workers/leagueTestBots.ts` refuses any other
league name, and there is no web address for it: it runs as a Cloud Run job, so only someone with access
to the Google project can use it.

```sh
R="--project=statly-4cbed --region=australia-southeast2"
POOL=$(gcloud beta run worker-pools describe statly-fantasy-draft-worker ${=R} --format=json)
gcloud run jobs deploy statly-test-bots ${=R} \
  --image="$(jq -r '.spec.template.spec.containers[0].image' <<<"$POOL")" \
  --service-account="$(jq -r '.spec.template.spec.serviceAccountName' <<<"$POOL")" \
  --set-cloudsql-instances=statly-4cbed:australia-southeast2:statly-fantasy-pg16 \
  --set-secrets=DATABASE_URL=statly-fantasy-database-url:latest \
  --command=node --args=--import,tsx,src/server/workers/leagueTestBots.ts,add,LEAGUE_ID,3 \
  --tasks=1 --max-retries=0 --task-timeout=180s --execute-now --wait
```

`${=R}` is zsh, the Mac's default shell; in bash write `$R`. Running it again adds nobody twice.

Give the league a short pick clock first, because every bot pick waits for it to run out. Do not share
the invite code: once another coach has joined, the job refuses both to add bots and to delete the
league.

A bot can also accept a trade. Once the draft has finished, offer one bot a trade as the league's owner,
then run the same command with these arguments:

```sh
  --command=node --args=--conditions=react-server,--import,tsx,src/server/workers/leagueTestBots.ts,accept-trade,LEAGUE_ID \
```

The job accepts the one open trade offered to a bot, and refuses if there is none or more than one. It
fails if the trade did not go through. It runs the same command as the Accept button, but not the button
or its emails. The job takes its image from the draft worker, and a change to `leagueTestBots.ts` alone
does not rebuild that: run the deploy workflow with the target `worker` first.

Afterwards, run the same command with `delete,LEAGUE_ID` in place of `add,LEAGUE_ID,3`. That permanently
deletes the league, its draft and its bots, so it needs the owner's go-ahead each time. Then
remove the job with `gcloud run jobs delete statly-test-bots ${=R}`.

### Turn the draft worker on and off

The draft worker costs money for as long as it runs, so it runs only while a draft needs it. Nobody has
to turn it on:

1. Cloud Scheduler calls `/api/cron/draft-worker` every five minutes. The route starts the Cloud Run job
   `statly-fantasy-draft-worker-job` when a draft is live, or is scheduled to start within 15 minutes and
   has at least four teams. Start, Resume and an overdue pick made by hand start the job at once.
2. The job stops itself 10 minutes after the last draft that needs it. A pause longer than that stops it,
   and Resume starts a new one.
3. A live draft whose clock ran out more than an hour ago does not count, so an abandoned draft cannot
   keep the job running. The next pick or Resume sets a new clock, and it counts again.

`findDraftsNeedingWorker` in `src/server/draft/draftWorkerSwitch.ts` is the one rule both sides read. A
Redis key, `draft:worker:running`, stops the web service starting a second job while one is up. Two at once
would be safe, only dearer. The web service holds `roles/run.invoker` on that one job and no other Cloud
Run permission. The switch is off wherever `DRAFT_WORKER_JOB` is unset, such as local development. In production the
variable, the job and the permission arrive with the first `tofu apply` after this section was written; until
then the route does nothing and the pool below is the only switch.

Apply it only after a worker release that contains this switch, and never roll the job's image back past
that release. An older image does not stop itself and does not hold the Redis key, so every check would
start another one.

A draft given a start time only a few minutes away can start up to five minutes late, because it waits for
the next check. To see what the switch has done:

```sh
gcloud run jobs executions list --job=statly-fantasy-draft-worker-job \
  --project=statly-4cbed --region=australia-southeast2 --limit=10
```

The route answers 500 and logs `Failed to check the draft worker` when Google refuses to start the job. An
answer of `started` means only that Google took the request: a job that crashes on the way up shows as a
failed execution in the list above. Either way, use the
always-on worker pool until it is fixed. Turn it on at least 10 minutes before the draft and off when the
draft has finished, because nothing turns it off for you. `tofu apply` sets it back to
`worker_instance_count`, which defaults to 0.

```sh
gcloud beta run worker-pools update statly-fantasy-draft-worker \
  --project=statly-4cbed --region=australia-southeast2 --scaling=1   # --scaling=0 turns it off
```

Without any worker, no scheduled draft starts by itself and nobody makes a pick whose clock has run out.
The commissioner can do both by hand. The room marks the pick overdue, but nothing says the worker is off.

### Rehearsal on 2026-12-25

One coach and three bots drafted 24 picks on `fantasy.statly.com.au` with a 30-second clock.

| Check                                     | Result                                                        |
| ----------------------------------------- | ------------------------------------------------------------- |
| Scheduled start                           | live 0.2 seconds after its time                               |
| Pick clock                                | every auto-pick landed 30.2 to 30.7 seconds after the last    |
| Queue                                     | skipped a player already taken and took the next one          |
| Network cut for 70 seconds                | the room said so, and showed the missed picks 8 seconds after |
| Double click on a pick                    | one pick                                                      |
| Pause and resume                          | nobody was picked for while paused, and the draft carried on  |
| Finished rosters                          | 24 different players, and every team filled its positions     |
| A coach's own pick appearing on the board | 3 to 10 seconds, because it was announced after the reply     |

## Completion record

Link from the go-live ticket:

- the Cloud SQL instance, its backup and point-in-time recovery settings, and the restore test;
- the Firebase Hosting setup in front of `statly-fantasy-web`;
- the deployed revision of each Cloud Run service and job;
- `migrate status` output and the player catalogue import record;
- smoke check results; and
- anything accepted as a known risk.

## Related sources

- [Runtime and data platform](../architecture/data-platform.md)
- [Testing and disposable databases](../development/testing.md)
- [Player identity consolidation](player-identity.md)
- [Dependency override policy](../development/dependency-overrides.md)
