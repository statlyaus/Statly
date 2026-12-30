# Statly AFL Fantasy — Production GCP Infrastructure (OpenTofu)

This stack provisions the production GCP infrastructure for Statly AFL Fantasy in an Australian
region (`australia-southeast2` Melbourne by default, or `australia-southeast1` Sydney), designed to
stay within the **US$40/month Google AI Ultra 5x** developer credit alongside `$0` external tiers
(Redis Cloud Free Sydney, Resend Free email, Sentry Free, and Firebase Hosting CDN across
`statly.com.au`, `fantasy.statly.com.au`, and `tipping.statly.com.au`).

## Architecture

- **Cloud SQL PostgreSQL 16** (`database.tf`): Dedicated `statly_fantasy` database with TLS-only
  connections (`ENCRYPTED_ONLY`), automated daily backups, 7-day PITR, `deletion_protection = true`
  (stops OpenTofu deleting it) and `deletion_protection_enabled = true` (Google refuses any deletion),
  explicit `max_connections = 50`, and separate non-superuser `statly_app` and `statly_migrate`
  accounts.
- **Cloud Run Services & Worker Pool** (`compute.tf`):
  - `statly-fantasy-web` (`Dockerfile --target web`, `min = 0`, hard cap `max_instances = 2`,
    `PRISMA_CONNECTION_LIMIT = 5`, native Cloud SQL Auth Proxy), one copy for each city in
    `web_regions`. Firebase Hosting chooses which one visitors reach
    ([how](../../docs/runbooks/postgresql-cutover.md#move-the-website-between-cities))
  - `statly-fantasy-socket` (`Dockerfile --target socket`, `session_affinity = true`, 1h WebSocket
    timeout, hard cap `max_instances = 2`, `PRISMA_CONNECTION_LIMIT = 5`)
  - `statly-fantasy-draft-worker-job` Cloud Run Job (`Dockerfile --target worker`,
    `PRISMA_CONNECTION_LIMIT = 5`): the web service starts it when a draft needs it and it stops itself
    ([how](../../docs/runbooks/postgresql-cutover.md#turn-the-draft-worker-on-and-off))
  - `statly-fantasy-draft-worker` worker pool: the same image, always on when its manual instance count
    is `1`. Kept at `0` as the switch to use by hand if the job fails
  - `statly-etl` Cloud Run Job (`etl/Dockerfile`, `1Gi` RAM, stops itself within 11 hours,
    12h timeout, runs only on AFL match days)
  - `statly-fantasy-migration-gate` Cloud Run Job: not in OpenTofu. `deploy-fantasy-gcp.yml` creates
    and updates it on every deploy to check the live migrations with the draft worker's service
    account ([what to do when it fails](../../docs/runbooks/postgresql-cutover.md#when-the-migration-gate-fails)).
- **Cloud Scheduler** (`scheduler.tf`): All 11 `/api/cron/*` schedules (authenticated with short-lived
  Google OIDC ID tokens — no `CRON_SECRET` stored in OpenTofu state) plus the match-day ETL trigger
  and one dated run for the Wednesday opener on 17 March 2027. All schedules deploy **paused** until
  smoke checks pass: `enable_schedules` turns on the crons and `enable_etl_schedule` the ETL.
  `tests/unit/fantasyProductionSchedulerRoutes.test.ts` fails if a job's route is missing, does not
  export the job's `http_method`, or skips `isCronOrSchedulerAuthorized` (the helper that accepts the
  scheduler's OIDC token). Add a new job and its route in the same change.
- **Redis** (`redis.tf`): Defaults to external Redis Cloud Free/Essentials in Sydney (`noeviction`,
  TLS) via Secret Manager (`statly-fantasy-redis-url`). Set `use_gcp_memorystore = true` to switch to
  VPC-private GCP Memorystore without changing application code.
- **Cost guardrails** (`budget.tf`, `variables.tf`): Hard `max_instances` ceilings on every Cloud Run
  workload plus a free GCP Billing Budget Alert at 25%, 62.5% and 95% of `monthly_budget_usd`,
  which is billed in Australian dollars (A$60 live).

## Local validation (no cloud resources created)

```sh
cd infrastructure/fantasy-production
tofu fmt -check
tofu init -backend=false
tofu validate
```

## Status

Applied and live on `statly-4cbed` since 2026-12-14 (#1874). State is in the GCS bucket
`statly-4cbed-tofu-state`, so every `tofu apply` from here changes production: run `tofu plan` first
and get the owner's go-ahead for anything that replaces or deletes a resource.

Every plan and apply needs these. Without them it stops with an error or changes something live:

- `-var enable_schedules=true` (the default is `false`); without it an apply pauses every live cron.
- `-var billing_account_id=<id>`, the last part of
  `gcloud billing projects describe statly-4cbed --format="value(billingAccountName)"`. Without it the
  plan stops with "Resource instance cannot be destroyed", because it would delete the spending alert.
- `web_image`, `socket_image`, `worker_image` and `etl_image` set to the images running now. The deploy
  workflow changes them outside OpenTofu, and an older tag rolls the site back.
- `USER_PROJECT_OVERRIDE=true GOOGLE_BILLING_PROJECT=statly-4cbed` in front of the command when you are
  signed in with your own Google account. The spending alert cannot be read without them.

`socket_origin`, the trade story settings and `monthly_budget_usd` default to their live values. When one
changes on purpose, change the default in `variables.tf`.

The stats ETL (`enable_etl_schedule`) and the always-on draft worker pool (`worker_instance_count`) were
turned off on 2026-12-24 to save money, and both default to off. While either is on, pass its variable on
every apply or it turns off again. The draft worker job needs neither: it runs only during drafts. The ETL has to be on before 18:00 on 17 March 2027, or the opening game's stats are
missed: add `-var enable_etl_schedule=true` to the variables above, and
`-var squiggle_contact_email=<address>` for live scores. Those stay off while it is empty; apply the
`AflLiveScore` and `AflLiveScoreChange` migrations first. Player stats during games stay off until the owner
says so; [turning them on](../../docs/runbooks/afl-live-stats.md) needs `-var enable_afl_live_stats=true` on
every apply. The live resources and the open go-live evidence are in the [PostgreSQL Go-Live Checklist](../../docs/runbooks/postgresql-cutover.md).

## Bring-up order (as planned)

These steps brought the stack up in December 2026. Do not run step 6 again on the live stack: it would pause
every cron, then turn on the ETL and draft worker. Evidence for each step is tracked in the go-live checklist; unticked there means unrecorded.

1. Claim Google AI Ultra 5x credits and link billing to `statly-4cbed`.
2. Delete the 10 legacy Firestore-era Firebase Cloud Functions listed in the go-live checklist.
3. Build and push the four pinned container images (`web`, `socket`, `worker`, `etl`) to Artifact
   Registry.
4. Populate the 8 Secret Manager secret versions out of band (`secret_ids_to_populate` output).
5. Run `npx prisma migrate deploy` against `DIRECT_DATABASE_URL` (`statly_migrate` user).
6. Run `tofu apply` with `enable_schedules = false`, verify `/api/health` and the smoke checklist,
   then re-apply with `enable_schedules = true`, `enable_etl_schedule = true` and
   `worker_instance_count = 1`.
