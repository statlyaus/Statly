# PostgreSQL Go-Live Checklist

Status: Not started. The fantasy application already runs on PostgreSQL in development and CI; no
production database exists yet. This checklist does not authorize creating cloud resources or
deploying.

## Scope

There is no production data to move. No one has used the application, so there is no SQLite copy,
rehearsal from a snapshot, maintenance window, or rollback after accepted writes. Go-live means:
provision the production database, deploy every process against it, prove it works, and record the
evidence.

The AFL Draft and Trade Outcomes database is separate (`prisma/afl-trade-outcomes`) and is not part
of this checklist.

## Decided targets

- Fantasy database: Google Cloud SQL for PostgreSQL 16, its own instance in the existing Google Cloud
  project.
- Website and API routes: Netlify.
- Draft room (Socket.IO), BullMQ workers, and the stats import: Google Cloud Run.
- Redis: a managed instance reachable from Netlify and Cloud Run.

The code reads plain connection strings (`DATABASE_URL`, `DIRECT_DATABASE_URL`), so a provider
change later is a configuration change, not a code change.

## 1. Provision the database

- [ ] Cloud SQL instance created for PostgreSQL 16 in the production region.
- [ ] Automated backups on, with point-in-time recovery enabled.
- [ ] TLS required for every connection.
- [ ] A dedicated application user and database; no application process uses the `postgres` user.
- [ ] Connection budget written down: web/API, Socket.IO, every worker, cron, and the stats import
      together stay under the instance's connection limit, with pooling where a runtime opens many
      short connections.
- [ ] One backup restored into a scratch instance, and the application smoke checks below passed
      against it. Delete the scratch instance afterwards.

## 2. Choose how Netlify reaches the database

Netlify functions are short-lived and have no fixed egress address. Choose one and record why:

- **Cloud SQL connector** (or Auth Proxy) with IAM authentication, preferred when the function runtime
  supports it; or
- **public IP with TLS required** and a strong password, accepting that Netlify's egress cannot be
  allow-listed.

Cloud Run services use the Cloud SQL connector.

## 3. Store secrets

- [ ] `DATABASE_URL` (pooled application connection) and `DIRECT_DATABASE_URL` (direct connection,
      used only by migrations) set in Netlify's environment for production.
- [ ] The same values, plus `REDIS_URL` and the server-only Firebase credentials, in Google Secret
      Manager and mounted into each Cloud Run service.
- [ ] `CRON_SECRET` set in Netlify. The scheduled functions in `netlify/functions/` (daily jobs,
      trades every 5 minutes, the Bloodsucker sweep every 5 minutes, waivers hourly with a 6 am
      Melbourne run, round scoring hourly, injuries every 6 hours from 1 January to 7 October) call
      `/api/cron/*` with it,
      and those routes refuse every call without it.
- [ ] Nothing printed in build logs, committed, or placed in a `NEXT_PUBLIC_` variable.

## 4. Create the schema

- [ ] `npx prisma migrate deploy` run once against `DIRECT_DATABASE_URL`. The history starts at
      `20261004000000_postgresql_baseline`; the archived SQLite history in
      `prisma/migrations-sqlite-archive/` is never replayed.
- [ ] `npx prisma migrate status` reports the database up to date.
- [ ] The player catalogue loaded through the reviewed import path, and the command and row counts
      recorded. The database starts empty.

## 5. Deploy the processes

Deploy in this order, each against the production database:

1. Website and API routes on Netlify.
2. Draft room (Socket.IO) on Cloud Run, with production Redis.
3. BullMQ workers on Cloud Run, one instance each first: the draft worker and the web-vitals worker.
4. The stats import on Cloud Run, failing closed on Footywire through fitzRoy as it does today.
5. Delete the old Firebase Cloud Functions from `statly-4cbed`. The repository no longer has a
   `functions/` codebase, so a deploy cannot remove them, and Google refuses the delete while billing
   is unlinked (tried 2026-12-12), so run this after billing is relinked. Ten are still deployed, and
   none has source on `main`:
   `firebase functions:delete processWaivers onTeamRosterUpdate onPlayerOwnershipWrite backfillOwnershipPercent onDraftPickMade onTradeUpdate onUserWatchlistUpdate processDraftPicks refreshPlayerSeasonStats --region australia-southeast1 --project statly-4cbed --force`
   and `firebase functions:delete reconcilePendingBidTotals --region us-central1 --project statly-4cbed --force`.
   `processWaivers` ran a second, stale waiver run on the Firestore copy of waivers. The others are
   Firestore-era functions whose source the repository has already dropped. Check that
   `firebase functions:list --project statly-4cbed` shows none afterwards.

### Container images

The root `Dockerfile` builds one image per Cloud Run process. CI's Container images job builds all
four on every pull request and starts the Socket.IO image and both worker images against a throwaway
Redis and a freshly migrated throwaway PostgreSQL. It never pushes. The draft worker refuses to start
without a reachable database, because it reconciles live draft timers on startup.

| Image      | Build command                                                          | Runs                                                          | Port                                                            |
| ---------- | ---------------------------------------------------------------------- | ------------------------------------------------------------- | --------------------------------------------------------------- |
| Socket.IO  | `docker build --target socket .`                                       | `node --import tsx src/server/socketioServer.ts`              | 3002, or `PORT` as Cloud Run sets it; health at `GET /health`   |
| Worker     | `docker build --target worker .`                                       | `node --import tsx src/server/workers/enhancedDraftWorker.ts` | None: deploy it as a Cloud Run worker pool, not an HTTP service |
| Web vitals | `docker build --target web-vitals-worker .`                            | `node --import tsx src/server/workers/webVitalsWorker.ts`     | None: a Cloud Run worker pool, like the draft worker            |
| Web        | `docker build .` (default target), plus the `--build-arg` values below | `node server.js` from the Next.js standalone output           | 3000                                                            |

The Socket.IO and worker images hold only production dependencies, the generated fantasy Prisma
client and `src`, run as the non-root `node` user, and run TypeScript through `tsx` (a production
dependency), as `worker:start` does. They read every setting from the environment: production
Socket.IO refuses to start without Redis and `SOCKET_IO_CORS_ORIGINS`.

The web build refuses to run without the public Firebase web config, so pass
`NEXT_PUBLIC_FIREBASE_API_KEY`, `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`, `NEXT_PUBLIC_FIREBASE_PROJECT_ID`
and `NEXT_PUBLIC_FIREBASE_APP_ID` (optionally the storage bucket, messaging sender and measurement
IDs) as `--build-arg`. They are compiled into the browser bundle and are public by design; never pass
a secret as a build argument. The website itself goes to Netlify (step 1), so the web image is a
fallback, not a go-live deploy. The stats import is built from `etl/Dockerfile`.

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
- [ ] Propose and accept a trade.
- [ ] Firestore compatibility projections rebuild from relational state.

Any failure blocks go-live. A database that accepts connections but breaks a domain rule has not gone
live.

## 7. Watch the first week

Monitor connection use and pool waits, query latency and lock waits, transaction failures, 5xx rates,
Redis queue depth and stalled jobs, Socket.IO reconnects, draft deadlines, and waiver and trade
mutations. Investigate any serialization-failure or unique-violation spike: those paths are covered
by `tests/integration/postgresConcurrency.test.ts`, and a spike means a race the tests do not cover.

## Completion record

Link from the go-live ticket:

- the Cloud SQL instance, its backup and point-in-time recovery settings, and the restore test;
- the Netlify connection choice and why;
- deployment versions for Netlify and each Cloud Run service;
- `migrate status` output and the player catalogue import record;
- smoke check results; and
- anything accepted as a known risk.

## Related sources

- [Runtime and data platform](../architecture/data-platform.md)
- [Testing and disposable databases](../development/testing.md)
- [Player identity consolidation](player-identity.md)
- [Dependency override policy](../development/dependency-overrides.md)
