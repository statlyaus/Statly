# Public AFL Draft & Trade Outcomes operations

## Purpose and authority

This runbook owns operational procedure for the public AFL Draft & Trade Outcomes capability and its
separately governed valuation layer. It does not operate fantasy leagues, user-owned teams, fantasy
rosters, or the authenticated fantasy trade system. Public AFL players, clubs, draft picks, trades,
source facts, calculations, and publications have no Statly-user ownership. AFL club custody is not
fantasy ownership.

The source-independent contracts, legacy archive, fail-closed factual-outcome page/API, factual
candidate/projection manifests, deterministic expected-revision factual lifecycle, persisted Gate and
valuation registries, and server-only public read composition are implemented, along with
provider-neutral byte custody and source-snapshot contracts. The separate normalized PostgreSQL
schema and forward-only migration history cover custody, capture/import,
public AFL identity review, matches and metrics, versioned events and typed assets, draft selections,
pick lineage, reconciliation, exceptions, acquisition spells, and typed factual-release membership.
Its release and event chains are referentially constrained, normalized evidence and membership are
append-only, and each projection item has an explicit projection-scoped identity. Public callers use
one runtime getter. Explicit `disabled` mode serves no active release; `postgres` mode composes the
isolated database, current Gate ledger, exact projection custody, KMS-backed object reads, and rotating
immutable projection mounts. It never falls back to Firestore or fantasy data.

The AFL Tables, Footywire and Fryzigg player-stat policies are approved. Atomic Gate recording,
durable authority resolution, provider-keyed admission, signed egress verification, immutable custody
and capture-to-PostgreSQL staging are implemented. A target environment must still load its exact
production field manifests and condition evidence and provision the required hosted infrastructure;
no real capture, release, model, activation or deployment is implied by this code. Do not interpret a
successful fitzRoy call, fixture test, import, or calculation as an active reviewed release.

The durable runtime adapters eventually selected for this subsystem must preserve these authorities:

- the calculation-run store owns append-only run and attempt records;
- the scheduler store owns an atomic unique constraint on each content-addressed dispatch key;
- immutable object storage owns original upstream response bytes and the frozen workbook migration
  baseline while its reconciliation window remains open;
- the isolated outcomes PostgreSQL database owns normalized public facts, exceptions, and release
  metadata;
- the factual release registry alone owns the active factual-outcome pointer;
- the valuation publication registry separately owns the active valuation pointer;
- the Gate decision ledger owns approval; and
- approved source-rights evidence remains a prerequisite for collection, calculation, and serving.

The operations contracts live under `src/server/aflTradeIntelligence/operations`. Factual release,
valuation publication, and Gate state remain separate boundaries under `outcomes`, `publication`, and
`governance`. Never route a factual outcome through the valuation pointer or infer fantasy ownership.

## Public read runtime configuration

An unset `AFL_TRADE_PUBLIC_READ_MODE` and the explicit value `disabled` both select the honest local
no-release mode. To mount the production-shaped read boundary, set
`AFL_TRADE_PUBLIC_READ_MODE=postgres` and provide all of:

- `AFL_TRADE_PUBLIC_READ_ENVIRONMENT` (`non_production` or `production` for deployed targets);
- `AFL_OUTCOMES_DATABASE_URL` for the isolated outcomes database;
- `AFL_OUTCOMES_CURSOR_HMAC_SECRET_B64`, canonical base64 encoding at least 32 random bytes;
- `AFL_TRADE_OBJECT_BUCKET`, `AFL_TRADE_OBJECT_PREFIX`, and `AWS_REGION`;
- `AFL_TRADE_OBJECT_KMS_KEY_ID` for the customer-managed object key;
- `AFL_TRADE_OBJECT_REPOSITORY_ID`; and
- `AFL_TRADE_OBJECT_POLICY_EVIDENCE_ID`, the retained immutable infrastructure-policy evidence.

PostgreSQL mode fails startup if any value is missing or malformed. On first use it also reads
`outcome_database_identity` and refuses to serve unless the row declares `statly-afl-trade-outcomes`
at the schema format the running code reads, so a URL that points at the fantasy database, an
unmigrated database, or a newer format fails with one clear error. It does not downgrade to disabled
mode and never discovers a fantasy database or Firestore source. The application role needs only the
isolated outcomes queries and the exact object-prefix read operations described below.

## Public trade pages: go live

`statly.com.au` moved from Netlify to Google on 2026-12-24. It is served by the same Cloud Run service as
fantasy (`statly-fantasy-web`, project `statly-4cbed`), behind Firebase Hosting (site `statly-fantasy`).
The pages at `/afl/trades` read one owner-approved trade story bundle from the private bucket
`statly-4cbed-trade-bundles`. They need no outcomes database or grading VM. Each step is the owner's, or
done on the owner's word. See "Public trade pages" in
[afl-trade-intelligence.md](../architecture/afl-trade-intelligence.md).

`src/proxy.ts` keeps the products apart by host name: on `statly.com.au` fantasy and sign-in pages
redirect to `fantasy.statly.com.au`, tipping pages to `tipping.statly.com.au`, and every API except
`/api/ping`, `/api/draft-trades` and `/api/admin/afl-trade-story-bundle` is a 404.
`www.statly.com.au` redirects to `statly.com.au`.

1. **Approve the bundle.** Set `AFL_TRADE_STORY_PUBLIC_BUNDLE_ID` on `statly-fantasy-web` to the bundle's
   exact id (`trade-story-bundle:<sha256>`, the `bundleId` at the top of the exported file). The value is
   a default in `infrastructure/fantasy-production/variables.tf`, so change it there and apply it with the
   variables the [README](../../infrastructure/fantasy-production/README.md#status) lists.
2. **Upload the bundle.** From the machine that holds the exported file, with `CRON_SECRET` in the
   shell and never on the command line or in a file:

   ```sh
   gzip -c bundle.json > bundle.json.gz
   curl --fail-with-body -X POST --data-binary @bundle.json.gz -H "Content-Type: application/gzip" \
     -H "Authorization: Bearer $CRON_SECRET" https://statly.com.au/api/admin/afl-trade-story-bundle
   ```

   Send the file, not a pipe: on 2026-11-26 the piped form (`gzip -c bundle.json | curl ... @-`) was
   refused as `not_a_valid_bundle` while the same bytes from a file were stored.

   `{"ok":true,"stored":true,...}` means it is stored. `not_the_approved_bundle` means step 1 names a
   different id; `not_a_valid_bundle` means the file is damaged; `storage_unavailable` means the bucket
   is not configured or cannot be reached. A `GET` to the same address with the same header reports
   `stored`.

3. **Switch on.** Set `AFL_TRADE_STORY_PUBLIC_ENABLED=true` the same way. Open `/afl/trades`, one trade
   and one club page, and `/afl/trades/method`.
4. **Switch off** at any time by setting `AFL_TRADE_STORY_PUBLIC_ENABLED` to `false`: every page then says
   the trades are not available. Change the default in `variables.tf` as well, or the next apply turns the
   pages back on.

**A new bundle** (after a grading run): upload is refused until step 1 names the new id, so the order
is approve, then upload, then deploy. Between the first two the pages show an error, so have the file ready.
Then run the "Deploy Fantasy to GCP" workflow by hand with the target `web`: the CDN keeps each trade and
club page for up to a year, and neither the new id nor the upload clears it, so without a deploy those
pages can go on showing the old bundle. The deploy empties the CDN. Afterwards, check that a trade page and
a club page show the new values. Older bundles stay in the store under their own ids and are never read
again.

**Deploying.** A merge to `main` that changes the website deploys it through
`.github/workflows/deploy-fantasy-gcp.yml`. The workflow then purges the CDN, checks the public pages and
visits every page in `/sitemap.xml` once, so no visitor waits for a trade or club page's first build. A
page that fails those checks is a warning and does not fail the run.

**DNS and rollback.** DNS for `statly.com.au` is kept at Wix: the bare domain is an `A` record to
`199.36.158.100` and `www` is a `CNAME` to `statly-fantasy.web.app`. Keep the `hosting-site` and
`_acme-challenge` text records, which Google uses for ownership and certificates. The old Netlify site
(`statly-staging`) still holds the last version deployed there, on 2026-12-21 (`39df78b3b`). To go back
to it, point the `A` record at `75.2.60.5` and `www` at `statly-staging.netlify.app`; the records are
cached for an hour, so allow that long. The "Deploy production" workflow is the old Netlify deploy and
no longer changes the live site. Netlify builds nothing by itself: `netlify.toml` cancels every build that a
push or pull request starts. If a trades-only deployment ever serves the real site again, a passing
load failure there counts as switched off, and trade and club pages keep saying so until the next deploy.

**Caching.** The home, `/afl`, `/draft`, legal pages and `/sitemap.xml` are cached at Firebase Hosting's
CDN for an hour and served stale for up to a day while a fresh copy renders
(`config/publicPageCaching.mjs`). Every deploy empties the cache. Each trade page and each club page is
built on its first visit after a deploy and kept until the next deploy (`generateStaticParams` returning
`[]`), so a click from a club page or the list reuses it.

No page keeps a load failure. While the trades are switched on but the bundle cannot be loaded, the trade
and club pages, the list, `/afl`, the general managers and `/sitemap.xml` answer with an error, and the
home page and the Cameron story load without their trades. Next.js never keeps a failed trade or club
page. The others render per request, and their caching rule is a fixed header that Next.js also leaves on
an error and on the page data behind an in-app click (which answers 200 even when the page failed). So
`src/proxy.ts` loads the bundle first on those addresses (`TRADE_BUNDLE_PAGE_SOURCES`) and, if it fails,
replaces the rule with `private, no-cache, no-store`. The next visit tries again. The Cameron
story is not held for a bundle still loading: its answer is not cached until the bundle is in. The proxy covers a
bundle that did not load, not an error from any other cause: that one still carries the caching rule.

Switched off, or with no bucket configured, the pages say "not available" and are kept as usual, because
only a deploy changes that. On a trades-only preview (`STATLY_TRADES_ONLY=true`), which may hold no key to
the bucket, a bundle that fails to load counts as switched off, so its pages say so instead of erroring.

The pages that render on every request (`force-dynamic`) send
`public, max-age=0, s-maxage=3600, stale-while-revalidate=86400` in place of Next.js's `no-store`, so back
and forward can restore them from the browser's back/forward cache. Pre-rendered pages such as
`/afl/trades/method` keep the header Next.js gives them. A unit test fails if a public `page.tsx` gains or
drops `force-dynamic`, or starts or stops reading the bundle, without the lists in
`config/publicPageCaching.mjs` changing too. `public/robots.txt` keeps crawlers off API routes and off
filtered copies of the lists (`?year=`, `?club=`), and points them at `/sitemap.xml`
(`src/app/sitemap.ts`): home, the Cameron story and, while the bundle is available, the trade list,
method, every trade and every club page. The sitemap also lists the Fantasy and Tipping home pages and
the practice draft. `robots.txt` lets crawlers open league and tipping invite links, so chat apps can
preview them; those pages carry `noindex`.

**Share cards.** A shared trade link shows a 1200 × 630 card: `/afl/trades/<id>/share-card`
(`src/app/(public)/afl/trades/[tradeId]/share-card/route.tsx`), named by the trade page's Open Graph
and X tags with alt text. It draws the PAV value of what each club got at the trade, the first draft
and every season end (`shareCardModel.ts`, `TradeShareCard.tsx`, owner-approved design 2026-11-21).
A trade with more than two clubs, or with a value still to come, gets a card without the chart; with a
value still to come it also says "Too early to call" and names no club as ahead. It is
cached at the CDN like the pages; while the bundle is unavailable it answers 503.
The fonts are TTF files in `src/assets/fonts/` (SIL Open Font License, copies beside them), shipped
with the server function by `outputFileTracingIncludes` in `next.config.mjs`.
Every other public page (home, the trade list, method, general managers, club pages, the Cameron
story and the legal pages) shares as a text card with its title and description, because the site
has no default share image. Each public page also names its own path as its canonical address
(`src/app/siteMetadata.ts`, resolved against the root layout's `metadataBase`), so a filtered
list such as `/afl/trades?year=2024` points back at `/afl/trades`. A trade page's title lists its
clubs and what moved, for example "Richmond and GWS trade, 2022: Jacob Hopper"
(`tradeTitle.ts`), so two trades between the same clubs in one year have different titles.

Seven player names reach the bundle without their apostrophe. The public reader restores them by
player id after the bundle verifies (`publication/playerNameCorrections.ts`, owner 2026-11-29), and
only while the bundle still spells them without it. It corrects the player name list only: if one of
the seven later becomes a bid nominee, the bid card keeps the old spelling. On the next grading
database restore, correct the names there as a reviewed operation, rebuild the bundle, then delete
the list.

**Local run:** set `AFL_TRADE_STORY_PUBLIC_ENABLED=true`, `AFL_TRADE_STORY_PUBLIC_BUNDLE_ID` and
`AFL_TRADE_STORY_PUBLIC_BUNDLE_PATH` (the absolute path of the exported file) and start the dev server.

## Publishing the draft record

The `/draft` pages read the outcomes database through an active reviewed factual release. While none
is active they are empty, so since 2026-11-28 (owner) their entry points are hidden and the section is
kept out of search. The routes still answer direct links. Once a reviewed factual release is active in
production and `/draft/trades`, `/draft/drafts`, `/draft/clubs` and `/draft/outcomes` show its records,
make these changes in one pull request, then deploy:

1. Restore the "Draft record" tab (`/draft/trades`, section `/draft`) in
   `src/components/navigation/PublicNavigation.tsx`.
2. Bring back the AFL hub in `src/app/(public)/afl/page.tsx`: since 2026-11-30 it redirects to
   `/afl/trades` while the trades are its only section. Restore the hub page with its Trades and
   "Draft record" (`/draft`) cards, and add `/afl` back to `src/app/sitemap.ts`.
3. Restore the home page's "The draft and trade record" section (Trade archive, Draft history, Club
   histories) in `src/app/(public)/page.tsx`, and the footer's "Outcomes methodology" link
   (`/draft/outcomes/methodology`) in `src/components/navigation/PublicSiteShell.tsx`.
4. Drop `robots: { index: false, follow: true }` from `src/app/(public)/draft/layout.tsx`, and add the
   `/draft` pages to `src/app/sitemap.ts` if they should be listed.
5. Update `tests/unit/public-navigation.test.tsx`, `tests/unit/public-draft-trade-routing.test.tsx`,
   `tests/unit/public-trade-story-route.test.tsx` and
   `tests/unit/dashboard-production-recovery-contract.test.ts`, which pin the hidden state.

Each removal carries a comment pointing here. The pull request that added this section holds the
removed code.

## Non-production infrastructure plan validation

`infrastructure/afl-trade-nonproduction` defines the isolated Stage 2A foundation only. It does not
define a dispatcher task, trusted signed-egress endpoint, recurring schedule, or failure alarm. The
worker subnets therefore have no NAT gateway, internet route, or unrestricted HTTPS egress. A later
compute-bearing plan must add the trusted endpoint, private AWS service access, exact task and role
bindings, a disabled schedule, failure monitoring, and a separately reviewed validator revision. The
current foundation gate rejects every compute, schedule and alarm resource rather than partially
approving a future runtime graph.

Every plan must supply `aws_account_id` and `capture_retention_days`. The capture retention value is
the reviewed maximum age for both current and noncurrent objects under `captures/`; the lifecycle
implements that ceiling as current expiration after `N - 1` days and noncurrent expiration after one
further day. The access-log bucket applies the same bounded lifecycle to `access/`, including the
seven-day incomplete-upload cleanup. The runner rejects account IDs that are not exactly 12 decimal
digits, capture retention outside the whole-number range 2–3650, and database backup retention
outside the whole-number range 7–35 before OpenTofu starts. There is no default from which
capture-retention authority can be inferred. An
accountable alert recipient belongs to the later compute-bearing plan that creates failure monitoring;
the current foundation exposes no dormant operator, schedule, CPU, or memory input. The validator
also binds the effective RDS backup retention to the reviewed `database_backup_retention_days` plan
value, whose default and minimum are seven days, and requires the reviewed non-skipped final snapshot
identity. Use the bounded command to snapshot the reviewed
configuration, initialize its locked provider, and validate one exact temporary plan:

```sh
npm run infra:afl-trade:validate-plan -- \
  --aws-account-id REVIEWED_ACCOUNT_ID \
  --capture-retention-days REVIEWED_MAXIMUM_DAYS
```

The command does not accept a pre-existing plan and does not run OpenTofu against the mutable
checkout. It verifies the exact workspace manifest, copies the reviewed source, lockfile and CLI
configuration into a unique owned source snapshot, independently hashes the copied bytes, and makes
that source tree read-only. It gives the snapshot separate provider-data, plan-output and writable
local-state directories, runs `tofu init -backend=true -lockfile=readonly`, and creates one temporary
plan with state locking enabled and `-state` fixed to the owned state path. It reads that same plan
through `tofu show -json` without printing its contents, validates it, and recursively removes the
exact owned snapshot root before reporting success with the snapshot digest and the optional input
state digest. Workspace changes after copying cannot alter the bytes consumed by OpenTofu. It admits
only the default OpenTofu workspace, strips
ambient `TF_*`, `TOFU_*`, AWS endpoint overrides, home-directory configuration and unrelated
environment values, and supplies explicit refresh, state-lock and parallelism semantics. Only the
explicit AWS credential/profile file variables listed by the runner are forwarded; configured AWS
endpoint overrides are forcibly disabled. The command sets `TF_CLI_CONFIG_FILE` to the reviewed empty
`review.tfrc`, preventing user-level provider development overrides. Workspace inspection is limited
to 30 seconds, snapshot initialization to five minutes, planning to 10 minutes and JSON rendering to
60 seconds. `SIGINT` or `SIGTERM` aborts the active child, remains handled through repeated signals,
and waits for exact snapshot cleanup before the wrapper exits. The copied-source digest is checked
before planning, after planning and after plan-policy validation, then emitted only after cleanup. It
covers the exact eight Terraform source files, `.terraform.lock.hcl` and `review.tfrc`. Changing
source, provider selection or CLI provider configuration therefore requires a newly created snapshot
and plan. Additional `.tf`, `.tf.json`, `.tofu` or
`.tofu.json` files, including OpenTofu same-basename precedence files, and symlink/non-regular source
entries are rejected until a reviewed manifest revision explicitly admits them. It derives custody
and logging bucket names from the reviewed account and region rather than trusting mutually
consistent plan-selected names. It also proves the VPC CIDR, private worker/data subnets, route tables
with explicitly managed empty inline-route sets, associations, S3 gateway endpoint, security groups
and database/cache subnet groups remain one exact isolated graph. The validator then binds capture
grants to that plan's custody prefix, Redis group/user and actual custody-key ARN; admits worker HTTPS
egress only to the exact regional S3 managed prefix list; binds runtime and
migration roles to distinct credentials; requires the runtime role to read only its operator-populated
runtime secret; proves every role has exactly the reviewed optional permissions boundary; and rejects
open internet egress. It also requires the complete singleton and keyed
foundation graph, rejects deletion or replacement actions, and proves the exact logging-bucket,
custody-bucket, IAM-role, database-ingress and cache-ingress boundaries. Every custody and IAM policy
that is fully rendered in the saved plan must match its complete reviewed statement semantics. The
first-create custody policy is the sole policy-JSON exception: its exact KMS key ARN is
provider-computed, so the policy may remain unknown only when the plan uses the hard-pinned reviewed
source digest, the custody key ARN is itself provider-unknown, and the configuration graph binds the
bucket policy to the exact five-statement custody document. Any source or lock change requires an
explicit validator digest revision; every other unknown policy JSON remains rejected, so omitted
dynamic or merged statements cannot be approved. Unknown provider-assigned network identifiers are
accepted only when the plan created by the bounded command embeds that same reviewed read-only source
snapshot and provider lock digest.

The base foundation plan must leave `enable_migration_secret_access=false`, which creates the RDS
instance and migration role without granting any secret read. It starts with the owned local state
path absent and produces a first-create plan without reading mutable checkout state. Only after a
separately approved apply has created the database and its RDS-managed master secret may an operator
run the bounded command a second time with one explicitly reviewed prior-state file:

```sh
npm run infra:afl-trade:validate-plan -- \
  --aws-account-id REVIEWED_ACCOUNT_ID \
  --capture-retention-days REVIEWED_MAXIMUM_DAYS \
  --enable-migration-secret-access \
  --state REVIEWED_PRIOR_STATE_PATH
```

The migration flag is rejected without `--state`. The state input must be an exact regular,
non-symlink file no larger than 64 MiB from the separately approved foundation apply. The command
opens it once without following links and in non-blocking mode, rejects special files before reading,
streams only from that admitted handle with cancellation checks, verifies stable source metadata and
matching source/copy digests, makes the owned copy
owner-readable only, and uses only that copy as the locked local-backend state. A pathname swap,
in-place change, oversized input or incomplete copy fails closed before OpenTofu execution. It emits
`inputStateDigest` for review evidence but never prints state contents. Treat the source state as
sensitive operational material: do not
place it in the repository, commit it, attach it to review output, or reuse an unreviewed mutable
checkout state file. The later plan must expose the exact RDS-managed secret ARN and may grant the
migration role access only to that ARN and the reviewed database KMS alias. Do not copy the RDS
credential into an operator-maintained duplicate secret: the RDS-managed secret is the rotation
boundary. Both command executions still require independent review. A passing plan is review
evidence only. It does not authorize `tofu apply`, source capture, schedule enablement, or a release.

## Before enabling live work

Do not configure a recurring job or analytical writer until all of the following are evidenced for the
target environment:

1. Gate 0A source-rights evidence is effective for each Draftguru, Footywire, official AFL or
   fitzRoy-backed upstream and permits the exact capture, fields, derivation, retention, caching,
   public fact display, model, and public-output uses requested by the operation. The workbook is
   covered only as a frozen migration baseline; it is not a recurring source.
2. The current authority-transition package permits analytical writes to the selected isolated store.
3. Gate 1 and the applicable corpus/data decision permit the exact immutable source objects,
   PostgreSQL schema, source-grain facts, metric definitions, and acquisition-spell rules used by a
   factual candidate. Gates 2–3 additionally permit exact datasets, protocols, model runs, and
   valuation bundles when model work is requested.
4. Object storage, public-outcomes PostgreSQL, factual release, calculation-run, schedule-claim,
   valuation artifact, projection, and publication stores used by the operation have approved durable
   adapters, backup/restore evidence, retention rules, and least-privilege identities.
   Factual projection finalization uses PostgreSQL's built-in SHA-256 function to recompute the
   searchable list-row root inside the database rather than trusting the application writer; do not
   add an extension or broader migration privilege for this check.
   The projection byte source must reject an object above the repository's declared 128 MiB limit
   before allocating or returning the complete payload; an adapter-side check after an unbounded load
   is not sufficient.
   The application identity may conditionally create, HEAD, and read only the approved prefix. It has
   no list, overwrite, copy, ACL, bucket-management, lifecycle-management, or delete permission.
   Withdrawal deletion uses a separate reviewed retention-admin identity and emits version-specific
   tombstone/audit evidence. Prove TLS enforcement, block-public-access, KMS policy, lifecycle and
   optional lock compatibility, residency, access logging, conditional-write enforcement, and restore
   against a disposable isolated bucket/prefix before recording infrastructure evidence.
5. The dispatch adapter enforces `dispatchKey` uniqueness atomically. Read-then-enqueue without a
   unique claim is not sufficient.
6. Source reconciliation, factual release parity, API/view parity, projection parity,
   both release rollback paths, source withdrawal, and last-good recovery have been rehearsed on
   disposable infrastructure as applicable.
   Run `npm run test:outcomes:int` locally; it provisions and removes its own loopback-only disposable
   PostgreSQL container. Controlled CI already owns a disposable PostgreSQL service, supplies both
   explicit test URLs, and runs `npm run test:outcomes:int:provisioned` instead. The integration suite
   creates and removes uniquely named test schemas, applies the complete ordered history with Prisma
   Migrate, verifies both migration ledger entries, checks native registry, custody, version-chain,
   typed-membership, and append-only controls, and exercises transaction rollback and
   expected-revision concurrency. Reapplying the history must be a no-op. A schema-only validation or
   unit test is not a substitute for this rehearsal. Never use the provisioned command against shared
   or production PostgreSQL.
7. Monitoring routes every critical health alert to an accountable operator.
8. Preview behavior is verified from the exact candidate commit. Production behavior is verified only
   after a deployment record identifies that same commit.

Until the source and factual checklist passes, the public archive may expose only its current
historical records and truthful factual-unavailable states. Until the additional model checklist passes, it may
expose reviewed factual outcomes but must keep valuation numerical states unavailable.

## Raw evidence payload retention

Evidence is retained in two layers with different lifetimes.

**Retained indefinitely** — the verifiable chain: artifact custody rows, artifact ids and
`content_sha256` digests, source captures, evidence batches, gate decisions, execution receipts,
transition intents, completions, generations, and every canonical JSON payload that names them. These
are what make a claim checkable, and nothing in this policy authorises deleting them.

**Retained for at least 90 days, and for the capture's recorded retention term where that is
longer** — raw payload bytes: the capture bodies themselves (the HTML or JSON a provider served, and
derived artifacts whose bytes are only needed to reproduce a reading). Approved external captures
record `rawRetentionDays` in their admission terms, and `outcome_external_retained_target_is_current`
enforces `at_time < captured_at + rawRetentionDays`. Pruning earlier than that term would leave a
capture the guard still treats as retained while its payload is unavailable, so the recorded term
wins over the 90-day floor.

After pruning, evidence is **verifiable but not replayable**. The custody row still proves which bytes
were retained and what they hashed to, and the receipt chain still proves the order of events. A
repository read of a removed object does not raise: `loadExact` returns `null`, and the higher-level
`verifyAflTradeArtifactReadback` escalates that into a generic `READBACK_MISMATCH` error carrying no
way to say why. Every procedure that depends on re-reading a payload — rehearsing a capture,
reconciling a provider claim from its raw body, rebuilding a prepared input set from source bytes —
must therefore complete inside the retention term, or the bytes must be restored from backup first.

This policy changes no custody check. `outcome_external_retained_artifact_current` matches the custody
row, which survives; it does not read bytes.

### Pruning is not permitted until a pruned payload is distinguishable from a lost one

Today the two are indistinguishable: after pruning the custody check still passes, while the byte
reader fails generically, so a deliberate policy decision would look exactly like custody corruption
to an operator and to the fail-closed guards.

Pruning therefore requires, in the same change:

1. a marker on the artifact custody row (for example `payload_pruned_at`, with the retention basis),
   written when the bytes are removed, so a reader can tell pruned from missing; and
2. the pruning job itself, deleting in bounded batches so locks stay short and autovacuum can reclaim
   the space.

Until both exist, retain everything.

The 90-day floor is deliberately not recorded in the execution policy or any other constant
beforehand. Recording a value before the reader that consumes it exists is precisely the defect the
private evaluation execution policy carried until it was hardened; the floor becomes a recorded
policy value only in the change that introduces its consumer, and even then the per-capture
`rawRetentionDays` term takes precedence over it.

### Where the bytes live, and what vacuum has to do with it

Payload bytes are held in object storage, not in PostgreSQL: `outcome_artifact_custody` retains the
reference and its `content_sha256` only. Deleting payloads is therefore an object-store operation, it
creates no dead tuples, and it needs no `VACUUM` policy today.

If a later change moves payload bodies into a table, that table becomes the first in this domain to
take bulk deletes, and it will need explicit `autovacuum_vacuum_threshold` and
`autovacuum_vacuum_scale_factor` overrides plus a `pg_stat_user_tables` check after each window. Until
then the append-mostly defaults are adequate: the registry, gate, review, receipt and custody tables
are small or append-only and are unaffected by pruning.

### Locating retained evidence bytes

Each non-production database has one registered local artifact store. A custody row is located when
`outcome_artifact_custody_location` names the store and object key that hold its bytes. Run the
location command against the loopback outcomes database and the store root that holds the
repositories:

```sh
AFL_OUTCOMES_DATABASE_URL=postgresql://<user>:<password>@127.0.0.1:<port>/<database> \
  npm run outcomes:artifacts:locate-local -- \
  --store-id <store-id> --artifact-root <durable-absolute-dir> \
  --report <absolute-report.json>
```

The default is a dry run, which writes nothing to the database. It reads every envelope under the
root back in full and prints what it would locate. Add `--apply` to register the store, at most once
and at a permanent root, and to record locations. A rerun only adds locations that are still
missing. The report file is created once and never overwritten. It is reserved before any database
change, so an existing or unwritable report path stops the run with nothing registered or located,
and a run that fails before finishing removes it. It lists:

- located and already-located counts;
- envelope-named files that are ordinary JSON, and envelopes that fail exact read-back;
- files with no custody row, and duplicate copies;
- conflicts, where the envelope's media type, length or environment differs from its custody row;
- every unlocated custody row, grouped by class and by the custody the row recorded.

Unlocated rows are never changed or deleted. Their bytes are missing from the registered store, and
the grouping shows where each row said they were kept.

### Registering reviewed acquisition spells

Register a reviewed rule or spell only through this command. It writes the evidence into the
registered store first, so the record can never cite bytes that were not retained:

```sh
AFL_OUTCOMES_DATABASE_URL=postgresql://<user>:<password>@127.0.0.1:<port>/<database> \
  npm run outcomes:spells:register-reviewed -- --input <absolute-registration.json>
```

The input file (`statly-reviewed-spell-registration-input/v1`) names the store id, a repository id
inside it, the evidence class (`raw_source` or `capture_metadata`), the `non_production` execution
scope, an absolute path for every evidence artifact, and the rule, the spell, or both, each with its
existing approval decision id. The approvals are recorded beforehand through the normal review
owner; the command does not approve anything.

The command stores each evidence file and reads it back before any database write. In one
transaction it then records each location and the registration. It refuses evidence that has no
custody row, and refuses with `AflTradeArtifactUnlocatedError` a spell whose rule cites evidence that
was never located. A failure leaves no location and no registration, so the same input can be
re-run once the cause is fixed. It also refuses with `AflTradeCustodyUnhealthyError`
(`CUSTODY_UNHEALTHY`) while custody is unhealthy; run a custody readback first.

An arrival-only (v4) spell may cite a source capture successor instead of a lost entry capture
(migration 0252). Successors live in `outcome_source_capture_successor`, one per lost capture:

- `recaptured` names a later approved capture of the same provider, dataset, competition, anchor
  season and `sourceUrl`, whose bytes are located; the v4 entry cites the new artifact.
- `omitted` names a lost capture the owner has excused; the v4 entry leaves it out. The entry must
  still cite at least one other capture of the promotion.

Each successor is content-addressed (`afl-trade-source-capture-successor/v1`) and needs an approved
review decision with subject type `source_capture_successor` whose evidence is exactly the record.
Insertion refuses a capture whose bytes are located, a second successor for the same capture, a
different source URL or an earlier capture. Successors are never updated or deleted. v1, v2 and v3
entries never read them.

A reviewed spell stays current across a later identity review of the same player (migration 0254).
The promoted asset keeps the identity decision it was promoted under; when that decision has been
superseded by approved decisions of the same subject with the same canonical target, the check
follows the chain to the current head. A review that changes the player, or a rejected or withdrawn
head, still makes the spell non-current. Re-reviewing identities therefore never needs spells to be
re-made; changing a player does.

### Storing evidence before it is cited

Store any file a record will cite as evidence, such as an owner's approval record for a Gate
decision, with this command first. It prints the `artifact:` id to cite:

```sh
AFL_OUTCOMES_DATABASE_URL=postgresql://<user>:<password>@127.0.0.1:<port>/<database> \
  npm run outcomes:artifacts:store-evidence -- \
  --store-id <store-id> --file <absolute-path> --media-type <type/subtype> \
  [--repository-id <id>] [--artifact-class raw_source|capture_metadata]
```

The repository defaults to `governance-evidence` and the class to `raw_source`, so the nightly
custody readback reads the file back in full. The command writes the file into the registered
local non-production store and reads it back. In one transaction it then records the custody row
and its location. It prints one JSON line: `artifactId`, `contentSha256`, `byteLength`,
`mediaType`, `storeId`, `objectKey`, and `custody` (`recorded`, or `already_recorded` when the
row existed).

- It refuses with `AflTradeCustodyUnhealthyError` (`CUSTODY_UNHEALTHY`) while custody is unhealthy,
  before writing anything. Run a custody readback first.
- Running it again with the same file is a no-op that prints the same id. A run that stopped
  after writing the bytes can be run again; it reuses the stored reference.
- When the file's exact bytes match a custody row recorded as lost, the command locates that row
  instead of creating one. It refuses when that row names a different media type.
- On `statly-grading-1` the store id is `statly-grading-1-artifacts`. Build the database URL inside
  the genuine-database wrapper, and never print it.

Keep the original file. The id is the SHA-256 of its exact bytes, so a copy with different line
endings or formatting is a different artifact.

### Recording successors for lost source captures

Record successors only through this command. A dry run is the default and writes nothing; add
`--apply` to record:

```sh
AFL_OUTCOMES_DATABASE_URL=postgresql://<user>:<password>@127.0.0.1:<port>/<database> \
  npm run outcomes:sources:register-capture-successor -- \
  --lost-artifact <artifact:...> --successor-capture <source-capture:...> [--apply]
```

It approves under the delegated rule `owner-delegated-technical-reviewer:capture-successor-rule/v1`,
and only on an exact factual match. A lost capture's bytes are gone, but its evidence batch keeps
every claim its parser produced. The fresh capture's finalized batch must restate each of those
claims verbatim; per-capture fields (the capture block, ordinals, source keys, evidence IDs) are not
compared, and additional claims from a newer parser are reported but not relied on. On any missing
or changed claim the command records nothing, prints the missing claims and exits with status 2:
that capture goes to the owner. The recorded decision carries the delegated-reviewer identity and
the match summary, never a claim of human review.

An omission is never inferred. Record one only when the owner has excused that capture:

```sh
npm run outcomes:sources:register-capture-successor -- \
  --lost-artifact <artifact:...> --omit --owner-decision <reference to the owner decision> [--apply]
```

Re-running a recorded successor is a no-op. A different successor for a capture that already has
one is refused.

### Citing evidence in Gate decisions

From migration 0253 the Gate ledger refuses a new `non_production` or `production` proposal or
decision that cites an `artifact:` reference with no custody location. That covers an owner's
approval record, a review, or any other retained file. The repository refuses with
`AflTradeArtifactUnlocatedError` (`ARTIFACT_UNLOCATED`) and lists the artifact ids, and nothing is
written. The repository check switches on only when migration 0253 is present, so deploying the code
without the migration changes nothing. A direct SQL insert fails with `Gate proposal cites evidence with no custody location` or
`Gate decision cites evidence with no custody location`. The checked fields are the proposal's
`evidenceIds` and condition `verificationEvidenceIds`, and the decision's `authorityEvidenceIds`,
condition-result `evidenceIds` and reviewer `evidenceId`.

Before you record a decision, store each file it cites with `outcomes:artifacts:store-evidence`
(see "Storing evidence before it is cited") and cite the `artifactId` it prints. Only then append
the proposal and decision. A refused append has written nothing, so append the same records again
once the evidence is located. Do not cite a different id to get past the refusal. `test_fixture` records and references
with other prefixes, such as `external-evidence:`, are not checked.

Earlier rows are unchanged and still load. On `statly-grading-1` the three
`official-afl-completed-draft-session-issue579-private-{2019,2020,2021}-session-v18` decisions
(2026-09-29) cite `artifact:3ce8547d…` (the owner's approval record) and `artifact:2db6a682…`, and
neither has custody. Their bytes are lost (#742 audit note). Exact replays of those decisions still
succeed. A successor version of either decision must cite a retained record.

Do not run `migrate deploy` with migration 0253 on `statly-grading-1` until all three hold:

1. #828 is deployed and the valuation commands run with `AFL_TRADE_LOCAL_ARTIFACT_ROOT` set to the
   root of `statly-grading-1-artifacts`, so private artifacts, including the qualification an
   automated Gate 3 decision cites, are recorded with a location. Without it the migration refuses
   every new automated model qualification.
2. Every script or input file that records a Gate decision on the VM cites stored evidence. That
   includes the reviewed inputs for `outcomes:sources:record-approved` and
   `outcomes:sources:record-approved-external`.
3. Renewals and successors of current decisions name freshly stored evidence. The renewal and
   successor builders copy their predecessor's evidence ids, and on 2026-10-06 all 36 current Gate
   0A decisions cited unlocated evidence.

The census behind these conditions (2026-10-06, all non-`test_fixture` Gate records): of the cited
evidence ids, 1 was located, 20 had a custody row but no location, and 55 had no custody row.

### Custody readback

Reviewed registration requires healthy custody (migration 0250): the environment's latest custody
readback finished under 48 hours ago with zero failures (`outcome_artifact_custody_healthy`).
Season-spell registration and HPN builds cite no evidence bytes and do not require it.

```sh
AFL_OUTCOMES_DATABASE_URL=postgresql://<user>:<password>@127.0.0.1:<port>/<database> \
  npm run outcomes:artifacts:readback -- --store-id <store-id> [--report <absolute-run.json>]
```

A run reads every located `raw_source` custody row and a random 5% of the other located classes
(`--sample-fraction` changes the share; `raw_source` is always read in full) through the store's own
envelope reader, which decodes the bytes and verifies their SHA-256 and length, and compares that
identity with the custody row. It appends one `outcome_artifact_readback_run` row with the counts
by class and the failing artifact ids, and exits non-zero when any row failed. Unlocated custody,
whose bytes were recorded as lost, is outside the run. A failed row stays failed until its bytes are
restored and a later run is clean; never edit or delete a run row.

On `statly-grading-1` the systemd timer `statly-custody-readback.timer` runs it daily with
`Persistent=true`, so a VM that was stopped at the scheduled time runs it on its next boot. The
service runs from the deployed checkout with the genuine-database wrapper and writes its report under
`receipts/custody-readback/`. Before a reviewer registration session on a VM that has been stopped
for over 48 hours, check `systemctl status statly-custody-readback.service` or run the command by
hand.

### Evidence store mirror

After a clean readback the store is copied to its versioned Cloud Storage mirror, and once a month a
restore test reads one random located artifact back from the mirror:

```sh
AFL_OUTCOMES_DATABASE_URL=postgresql://<user>:<password>@127.0.0.1:<port>/<database> \
  npm run outcomes:artifacts:mirror -- --store-id <store-id> --mirror gs://<bucket>/<store-id>
AFL_OUTCOMES_DATABASE_URL=postgresql://<user>:<password>@127.0.0.1:<port>/<database> \
  npm run outcomes:artifacts:mirror -- --store-id <store-id> --restore-test \
  --receipt <absolute-receipt.json>
```

The sync refuses unless custody is healthy, runs `gcloud storage rsync --recursive` from the store
root, never deletes and never copies an envelope still being written (`.pending-*.json`), records the
bucket path as the store's `mirror_locator` the first time, and then appends one
`outcome_artifact_mirror_sync` row with its start and finish (migration 0251).
A store keeps one mirror for life; the database refuses a second locator. The restore test samples only
locations recorded before the latest finished sync started, so it never picks bytes not yet
mirrored. It copies the chosen envelope into a scratch directory, verifies it through the store's own envelope reader against
the custody row, writes an `afl-trade-artifact-mirror-restore/v1` receipt, and exits non-zero unless
the verdict is `exact`.

For `statly-grading-1-artifacts` the mirror is `gs://statly-grading-evidence-mirror/statly-grading-1-artifacts`:
a bucket in project `statly-grading` with object versioning, uniform access and public-access
prevention. The VM's service account holds only object create and view on it, so the mirror cannot
overwrite or delete an object it already holds. The VM needs the `devstorage.read_write` scope to
write. The systemd units `statly-custody-readback.service` (followed by the mirror sync) and
`statly-mirror-restore-test.timer` (monthly) run them; receipts go under `receipts/custody-mirror/`.

## Capturing source evidence

Production acquisition is provider-native. The site, API, workers and calculation jobs must not open a
local or uploaded workbook at request time, and no release creates XLSX/CSV workbook substitutes. The
historical workbook is retained privately only as a frozen migration baseline until the sourced corpus
passes shadow reconciliation and its retirement record is approved.

For each capture or import:

1. Resolve current Gate 0A evidence from the trusted complete durable decision ledger immediately
   before retrieval for the exact source object, source register/provider/dataset/version, environment,
   competition, season range, fields, intended uses, retention period, and redistribution behavior.
   Stop before retrieval when any requested use is absent or blocked; an embedded receipt alone cannot
   rule out an omitted withdrawal or superseding decision.
2. Record the exact upstream URL or API identity, provider, dataset and version, media type, byte
   length, digest, retrieval/effective times, response validators, provenance and rights decision. For
   fitzRoy, also pin the package version, exact upstream source and dataset version, function,
   pre-authorized content-addressed arguments, rate/cache policy, retrieval time, response media type,
   byte length, and digest. Never rely on a fitzRoy default source.
3. Store the original bytes once in the approved immutable object store under a content-addressed key.
   Verify a read-back digest before creating an import run. Do not put source bytes, local paths, or
   credentials in Git, logs, PostgreSQL payload columns, or public responses.
   The implemented port requires content-addressed `putIfAbsent`, returns the first-writer canonical
   reference for a same-byte/same-media retry, requires a declared maximum before loading, and emits a
   content-addressed read-back receipt for that canonical reference. A provider adapter must preserve
   those semantics and must not add overwrite or mutable `latest` behavior.
   Raw-source and capture-metadata custody use separate content-addressed profiles and namespaces.
   Every non-fixture source snapshot requires `durable_object_storage` assurance and a raw-source
   profile. Treat ETags as opaque concurrency tokens, never content digests. A maximum deletion age is
   a lifecycle/withdrawal obligation; a WORM retain-until time is a separate minimum and is forbidden
   when it could prevent required withdrawal deletion or exceed the approved maximum retention.
4. Create one provider-native capture/import run for each immutable response and reviewed parser/schema
   version. Persist the complete source-row ledger before normalization. Load immutable staging only;
   do not upsert directly into canonical, active public, or projection tables or views.
5. Validate every field before normalization. At minimum check type, required/null state, finite and
   allowed numeric range, controlled vocabulary, natural key, duplicate grain, season/round/match
   references, club and player identities, effective time, source field permission, and provenance.
6. Preserve games, goals, votes, and awards at their declared source grain. Do not infer awards from
   statistics, copy a season fact into match rows, treat a missing field as zero, or count both a pick
   and its resolved player as separate contribution.
7. Reconcile every input row and governed field to normalized, unresolved, conflicting, quarantined,
   not-applicable, or rejected status. Persist exceptions with public-safe reason codes and protected
   review evidence; no row may disappear from the accounting report.
8. Resolve identities and pick lineage only through reviewed evidence. Manual overrides are append-only
   decisions with actor, reason, evidence, effective time, knowledge time, and supersession history.
9. Build acquisition spells using the exact reviewed rule version. Confirm contribution begins at the
   supported acquisition boundary, stops when the player leaves the receiving AFL club, and does not
   double-count ancestors, descendants, packages, or return assets.
10. Produce a candidate reconciliation report containing object digests, source/staging/canonical row
    and field counts, duplicate counts, identity/lineage outcomes, exceptions, metric coverage, and
    aggregate checks. An import success only means the candidate was built; it does not publish it.

A failed capture or import preserves its run and diagnostics, marks no release active, and leaves the
previous reviewed release unchanged. An exact replay returns the same immutable run; changed bytes
require a new capture, and a corrected parser requires a new parser version and run. No retry
overwrites prior evidence.

### Capturing transactions, draft order and selections

Run these lanes independently. Each produces source claims, not canonical facts:

1. Build a deterministic Draftguru crawl plan from the bounded trades index, supported yearly draft
   pages and linked transaction detail pages. Capture only transaction identity/date/type, parties,
   directed packages, pick/selection facts, stable source identifiers and source URLs. Do not import
   Draftguru grades, games, pick points or other derived values.
   General year-page acquisition requires parser version `draftguru-event-year/v2`. Old schedules
   must be replaced by a newly approved schedule/run; they cannot execute changed semantics under
   an old parser identity. National-only capture retains its separate parser/version contract.
   The reviewed 2020 page's 22 mid-season slots resolve to 2021 using exact ordinal/player/club
   bindings. Unmatched mid-season slots on that anomalous page remain issues; ordinary annual
   pages retain their page-year behavior. Emitted selection years must fall within the approved
   source-rights season ranges, independently of the page's acquisition anchor.
   The general year-page parser retains National, Rookie, Pre-Season, Mid-Season and Mini-Draft
   selections. Its `scopeSummary` accounts for every observed row as included, invalid or excluded
   under the reviewed Trade, Free Agency, Pre-Draft, Post-Draft and Training Squad Selection labels.
   A known non-selection label may occur in the first category cell when the draft cell is empty.
   Selection types still come from the draft cell; a nonempty unknown draft label is not overridden.
   Unknown pathways and malformed selections remain issues; do not suppress them before staging.
   Require exactly one year table, at least one supported selection, and one complete positive safe
   integer per selection-number cell. National-only capture remains a separate capability and must
   not replace the general pathway when mini-draft evidence is required.
2. Capture Footywire's full draft table for each supported draft year and pathway. Preserve selection
   number, round, player, selected club, draft type/year and native identifiers as provider claims.
3. Capture the official AFL current draft order as a point-in-time custody claim. It may corroborate
   current pick ownership, but must not rewrite historical custody or an exercised selection.
4. Capture `fetch_player_details_afl` through the pinned fitzRoy runtime as a corroboration lane for
   player identity, `draftYear`, `draftType`, `draftPosition`, recruited-from and first relevant squad
   club. It does not establish a trade edge, entitlement owner or complete draft order. AFL Tables and
   Footywire player details may provide weaker identity/career corroboration but never manufacture
   missing transaction facts.
5. Use the existing fitzRoy AFL Tables, Footywire and Fryzigg player-stat captures only for outcomes
   such as appearances, games derived from reconciled appearances, goals, votes and achievements.

Every fetch uses conditional validators where supported, a descriptive user agent, per-host admission,
bounded redirects/body/time/retries with jitter, content-type checks and a circuit breaker. A `304`
creates an observation linked to the prior immutable object; a changed body creates a new object. A
`404`, missing link or page disappearance never deletes an earlier fact. Schema drift and partial
coverage quarantine the capture and retain the last good release.

The deployed command boundary keeps discovery, individual retrieval and reconciliation as separate
content-addressed authorities rather than hiding them inside an unreviewed scraper:

Set `AFL_TRADE_CAPTURE_ENVIRONMENT` explicitly to `non_production` or `production` for every
external-source capture job. The runtime has no default: its value must exactly match the reviewed
request environment, Gate-request environment and environment suffix in the Gate decision key.
`test_fixture` is not a deployed capture environment. A non-production job cannot resolve or
supersede production Gate authority, and production execution cannot reuse non-production authority.

1. Prepare one reviewed external-source approval JSON containing the exact field set and dataset
   version for each of `draftguru-trade-index`, `draftguru-trade-detail`, `draftguru-year-page`,
   `footywire-draft-results`, and `official-afl-indicative-draft-order`, dedicated evidence for every
   source condition, finite terms and revalidation times, the explicit `non_production` or
   `production` Gate environment, and the independent reviewer. Record all five atomically with
   `npm run outcomes:sources:record-approved-external -- --input <reviewed-json-path>`. Exact replay
   is idempotent; a changed annual approval appends one linear successor per capability; a partial
   approval batch never becomes current.
   Every normalized field entry must be the exact leaf path emitted by the parser, and every source
   field must permit `archive_fact` in both the rights artifact and Gate request. The staging boundary
   rejects a capture if even one non-null claim leaf is absent from that reviewed mapping. Do not use
   a broad label such as `trade` or `selection` as a substitute for the emitted field set.
2. Prepare one reviewed historical-discovery envelope containing the exact bounded year range, index
   capture and Gate request, deterministic `plannedAt`, detail/year parser and dataset versions, exact
   field-manifest digests, distinct capability rights artifacts and the retry/lease/lateness/circuit
   policy. Run
   `npm run outcomes:sources:discover-external-history -- --input <reviewed-discovery-json-path>`.
   It captures the exact Draftguru `/trades` index, or reuses the exact finalized issue-free batch after
   a `304`; stages every in-range link; seals a content-addressed inventory; registers one immutable
   trade-detail schedule per discovered link and one year-page schedule for every reviewed year,
   including years with no discovered trade; then freezes the complete plan and target-set digest in
   one PostgreSQL transaction. Exact rerun of the same envelope is idempotent. A changed range, parser,
   source policy or planning instant is a new plan. Discovery never infers a transaction date from the
   operator clock and never reconciles, promotes, releases or publishes data.
3. Execute the frozen plan in bounded, restartable pages with
   `npm run outcomes:sources:run-external-history -- --input <worker-page-json-path>`, where the input
   contains only the exact plan ID, last terminal ordinal, maximum targets and worker ID. The worker
   loads target schedules from PostgreSQL, never reconstructs URLs from caller text, and delegates each
   occurrence to the existing schedule claim and governed ingestion path. Advance `afterOrdinal` only
   to the returned `completedThroughOrdinal`. A retry, active lease, circuit break, early occurrence or
   provider admission deferral stops without advancing past that target; rerun after the reported
   condition clears. `completed`, `not_modified`, deduplicated, late-skipped and dead-letter outcomes
   are terminal and cursor-safe. A page result is operational progress, not reconciliation or authority
   to publish.
4. After every page has reached the end of the frozen plan, seal the durable result set with
   `npm run outcomes:sources:complete-external-history -- --plan <plan-id>`. The command ignores
   worker-returned claims and rebuilds completion from the exact finalized plan, current terminal
   occurrence events, source captures and issue-free evidence batches under one PostgreSQL lock. A
   changed capture names its exact batch; a `304` observation must resolve through its immutable
   attempt to the exact prior capture and batch. Deduplicated worker calls are harmless because the
   durable occurrence remains authoritative. A late-skipped, dead-lettered, missing, retrying or
   issue-bearing target blocks completion even though some of those states are cursor-terminal. The
   completion freezes every target and batch exactly once, is idempotent, and remains private and
   `publicationEligible: false`. Operators carry only this completion ID into historical
   reconciliation; they do not copy or curate its batch list.
5. For a one-page correction, corroboration source or explicitly reviewed replay outside that plan,
   prepare one command envelope containing the
   exact capability/provider/year/dataset/version/parser/field-manifest digest, factual effective time,
   maximum bytes, and matching Gate request. Run
   `npm run outcomes:sources:ingest-external -- --input <reviewed-page-json-path>` from the isolated
   job for the configured authority environment. The command derives capture time from its trusted
   clock, rejects an envelope whose request, Gate environment or environment-specific decision key
   differs from `AFL_TRADE_CAPTURE_ENVIRONMENT`, resolves current durable
   authority before and after retrieval, acquires a provider-keyed Redis lease, uses identified HTTPS
   egress, stores exact bytes in KMS-backed raw custody, persists `304` observations, and stages every
   parsed claim and issue in PostgreSQL. Both changed and `304` observations retain a content-addressed
   execution receipt naming the full content-addressed rights artifact, exact current Gate decision
   and ledger revision, complete request digest and URL, lease/token digest and interval,
   parser/field manifest, enforced upstream rate/cache/raw-retention controls, egress-policy evidence,
   and the exact observed artifact or prior capture. PostgreSQL re-authenticates the receipt against
   the current unsuperseded Gate head and proposal-to-rights binding before it stores either a changed
   or unchanged observation, and its evidence-finalization trigger checks the lease against the
   database clock. It emits only stable IDs and status.
   For an approved private set of retained captures, use
   `PostgresAflTradeExternalDiscoveryRepository.persistRetainedPlan` with a v2 plan and an exact byte
   reader, then `PostgresAflTradeExternalHistoricalCaptureCompletionRepository.completeRetainedPlan`.
   Retain the actual capture, execution receipt, source/Gate authority, artifact and finalized batch
   IDs in every target. Use the actual plan/completion creation times; do not backdate these records
   or manufacture an index inventory or scheduler occurrence. Both initial registration and replay
   require current source authority, and plan replay verifies retained bytes again. This is a
   repository operation under the reviewed execution runbook; only a successor plan has a command
   (below). A replacement retained plan may reuse unchanged finalized batches from earlier
   completions alongside newly captured batches. Each batch appears at most once per completion; prior completions remain
   immutable. Reuse still requires exact target evidence and current authority for every batch.
   Scheduled results retain their separate single-completion batch constraint.

   **Building a successor retained plan:** to carry new captures into the plan behind a candidate
   (the 2026 intake: re-captured 2025 trade pages plus the new 2026 pages), run
   `npm run outcomes:sources:build-retained-plan -- --from-candidate <candidate-id> --captures <ids>`
   (or `--captures-file <path>`, one list of source capture IDs separated by commas, spaces or new
   lines), with `AFL_OUTCOMES_DATABASE_URL` naming the loopback outcomes database. It follows the candidate to its historical completion and reads that retained plan.
   Each capture replaces the target with the same capability, anchor season and source URL, in its
   place, and is otherwise added at the end; every other target is kept unchanged. The predecessor's
   scope evidence is carried, and `--scope-evidence <artifact:...,...>` adds stored capture-metadata
   artifacts. `plannedAt` is the database clock, read after the captures are loaded. The command
   refuses (exit 2, nothing written) a capture that matches more than one target, a capture or batch
   already in the plan or given twice, two captures of one page, a capture without a finalized
   issue-free batch or outside its reviewed capture scope, and a capture, batch or scope artifact
   created after `plannedAt`. Before anything is written it reads every source and scope artifact
   back exactly from the registered local store named by its custody location (nested repository
   paths included) and asks the database whether it accepts the plan as current; a failure is a
   refusal naming the artifact or target. A dry run is the default: it prints one JSON line with the
   kept count and each replaced and added target (capability, season, URL, previous and new
   capture). `--apply` persists and completes the plan and prints the plan and completion IDs; if
   completion fails, the error names the persisted plan. The plan ID differs between the dry run and
   the apply because `plannedAt` does, and each `--apply` writes a new plan; run it once. Carry the
   completion ID into step 6.

   **Migration 0163 maintenance procedure:** Before applying
   `0163_retained_completion_batch_reuse` to a populated outcomes database, the database operator
   must schedule a maintenance window for historical completion reads and writes. Its `ALTER TABLE`
   constraints and ordinary unique-index creation acquire locks and can block concurrent traffic.
   Pause historical discovery/completion workers and application entry points that access
   `outcome_external_historical_capture_completion_result`, drain in-flight transactions, and verify
   that no other completion writer remains active. Keep those controls in place until verification
   finishes; this procedure is separate from the SQLite-to-PostgreSQL cutover.

   Take and verify a recoverable backup, record the current migration state, and inspect active
   transactions/locks on the completion-result table before starting. Apply the checked-in migration
   through the normal outcomes migration runner with operator-selected finite lock and statement
   timeouts appropriate to the measured table size and maintenance window. Do not replace it with an
   unreviewed concurrent-index variant or run it against live writers. If a timeout or DDL error
   occurs, retain the traffic pause, inspect both the migration record and actual constraints/indexes,
   and reconcile any partially applied statements through the reviewed migration-recovery process
   before retrying. Do not mark a failed migration successful merely to unblock deployment.

   Before resuming traffic, verify that migration 0163 finished, the global batch uniqueness was
   removed, `outcome_external_completion_batch_unique` enforces `(completion_id, evidence_batch_id)`,
   and `outcome_external_scheduled_completion_batch_unique` is valid and unique with the predicate
   `capture_mode <> 'retained'`. Confirm that historical completion rows are unchanged and run the
   retained-reuse and scheduled-uniqueness checks against an owned disposable restore. Resume workers
   and application traffic only after these checks pass. Reverting to global uniqueness after reused
   batches exist is not a safe rollback; keep traffic paused and use a reviewed forward repair or
   restore the verified pre-migration backup with its corresponding application version.

6. Turn the finalized plan into a private reconciliation review candidate with
   `npm run outcomes:sources:prepare-external-reconciliation -- --completion <completion-id>`.
   PostgreSQL loads the exact immutable completion, plan and issue-free evidence batches; the command
   accepts no caller-supplied batch IDs and uses the plan's through-year as the candidate anchor. The
   initial candidate deliberately carries blocking unresolved-identity issues rather than joining by
   name. Export the exact completion-scoped work queue with
   `npm run outcomes:sources:export-external-identity-review -- --completion <completion-id>`.
   Provider-native identifiers are stable review subjects; name-only observations remain separate
   exact-name-and-season subjects. The queue preserves every recorded spelling and evidence row and
   never proposes a fuzzy or automatic merge.

   Provision the reviewer independently with current environment/provider/competition/season-scoped
   `afl_trade_external_identity_reviewer` authority for capability
   `external_identity_resolution`. Record each reviewed outcome with
   `npm run outcomes:sources:record-external-identity-resolution -- --completion <completion-id> --subject <subject-id> --decision approved --canonical-id <approved-player-or-club-id> --reviewer <principal-ref> --authority-evidence <reviewer-authority-evidence-id> --rationale <text>`.
   Rejection and withdrawal omit `--canonical-id`. The command derives the exact work item, current
   revision, predecessor and approved canonical-record snapshot from PostgreSQL; operators cannot
   submit those chain fields. A later completion reuses a subject's current decision when its work
   item is unchanged, or when the decision is approved and the later work item only adds seasons or
   evidence rows with no spelling the reviewed work item lacked
   (`doesAflTradeExternalIdentityDecisionCoverWorkItem`). A new spelling requires a successor
   review. Do not record a successor to re-confirm the same canonical target: it moves the head
   away from the decision that promoted assets and selections cite, and they stop validating
   (statlyaus/Statly#742, 2026-10-06).

   If a canonical target is absent, retain an explicit external canonical-target registration v2
   review before calling `PostgresAflTradeProviderResolutionRepository.registerCanonicalTarget`.
   Bind the complete native-ID work item from the current retained completion, the exact governed
   snapshot, supporting evidence and the actual scoped technical reviewer. Choose `create` only
   after checking existing canonical provenance; choose `reuse` for an exact existing record.
   A player `create` is refused while an approved player has the same normalised display name
   (case, whitespace and punctuation ignored) and no differing known birth date; the error names
   each such player. Reuse that player, or, when review shows a different person, list each id in
   the review's sorted `distinctFromPlayerIds`.
   Keep unsupported biography and club metadata null on creation. This operation creates no
   normalization record or identity assignment; continue through the identity-review command above.
   An internal owner-delegated technical reviewer must be recorded as such, without asserting
   independent human review or provider permission. Withdrawn source authority blocks replay.

   **Registering a season's national draftees.** National draftees who have never played have no
   canonical player. When the owner approves creating and linking them (as for 2025), store the
   approval first (`npm run outcomes:artifacts:store-evidence`, class `capture_metadata`), write a
   reviewed JSONL plan with one draftee per line, and run
   `npm run outcomes:sources:register-draftees -- --completion <completion-id> --plan <plan.jsonl> --approval-artifact <artifact:sha256> --principal <reviewer-ref> --store-id <store-id>`.
   A plan line is
   `{"draftguruNativeId":"max_king/3","displayName":"Max King","draftingClub":"Sydney","season":2025,"pick":49,"footyinfoNativeId":"max-king-2"}`;
   `footyinfoNativeId`, `footyinfoRecordedName` and `distinctFromPlayerIds` are optional. A
   Footyinfo subject links only when one of its spellings has the same normalised name as
   `displayName`, or equals `footyinfoRecordedName` (a short form such as Cam for Cameron).
   An earlier plan line with the same normalised name counts as a same-name player. The player id is
   `player:` plus the SHA-256 of `draftguru/player/<draftguruNativeId>`, with an unknown birth date.
   The dry run (the default) writes nothing and prints one line per draftee, then a summary:
   `create` or `already_registered`, the Draftguru and Footyinfo `link`s, a `hold` listing the
   approved players with the same normalised name that `distinctFromPlayerIds` does not yet name,
   or `refused` with its reasons (no subject with that native id in the completion, the name or
   season not observed on the Draftguru subject, no single current reviewer grant for the
   provider and the work item's seasons, a subject already decided for another target, the
   approval not located `capture_metadata`). With `--apply` each draftee is created in one
   transaction: the canonical-target snapshot is written to the store, then its custody, location
   and governed evidence (checked under `afl_trade_nonproduction_governance_registry_writer`), the
   v2 `create` registration citing the approval, and the player through `registerCanonicalTarget`.
   Each subject is then linked through the same identity review as
   `outcomes:sources:record-external-identity-resolution`. A rerun skips a registered draftee and
   an existing link to the same player, so a stopped run resumes. A failed link keeps the draftee
   `created` with `linkFailed`. The command exits 2 while any draftee is held, refused or has a
   failed link.

   Rerun the preparation command after review. It loads current decisions directly from the durable
   review heads and accepts no identity-resolution JSON. Reconciliation time is derived
   deterministically from the completion and latest applicable decision, so exact replay is
   idempotent and a successor decision produces a new immutable candidate. Candidate v2 canonical
   bytes bind the completion,
   plan, target/result digests and exact sorted batch-set digest; PostgreSQL independently proves set
   equality before finalization. The older `outcomes:sources:reconcile-external` reviewed-envelope
   command remains only for explicit one-page/correction work outside a historical completion.
   A finalized candidate remains private and
   `publicationEligible: false`; disputed,
   unresolved, incomplete or missing-lineage records are retained for review and are not promoted.
   Reconciliation accepts only finalized source batches with zero parser issues and proves exact
   two-way evidence conservation: every candidate reference belongs to a selected batch and every
   staged evidence row is represented by a reconciliation record or issue. A corrected source page
   or parser produces a superseding capture; an issue-bearing batch is never silently treated as
   complete.

   **Pick-side deferral (statlyaus/Statly#869, migration 0264).** A completion whose player side is
   resolved but whose pick side is not (unresolved pick lineage, stated pick outcomes, colliding
   custody identities, or draft-selection and pick-outcome identities nobody has reviewed) can be
   prepared under an owner decision that defers the pick side. The decision is recorded only after
   the owner's answered approval record is stored (`npm run outcomes:artifacts:store-evidence`, media
   type `text/markdown`, class `capture_metadata`) and cites it:
   `npm run outcomes:sources:record-reconciliation-scope -- --completion <completion-id> --scope pick_lineage_deferral --approval-artifact <artifact:sha256> --reviewer <principal-ref> --rationale <text> --decided-at <UTC-millisecond-instant>`.
   It writes one approved `outcome_review_decision` with subject type `reconciliation_scope` and the
   completion as subject; the artifact must be in custody and the completion complete. Then
   `npm run outcomes:sources:prepare-external-reconciliation -- --completion <completion-id> --defer-pick-lineage <review-decision:…>`.
   The command refuses a decision that is absent, not approved, superseded or names another
   completion before it builds anything. With it, issues whose subject is pick-side are recorded with
   `severity: deferred`: `lineage_unresolved`, `pick_outcome_unresolved`, `pick_identity_conflict`,
   and `identity_unresolved` whose subject is a draft selection (`selection:…`), a stated pick
   outcome (`pick-outcome:…`) or the original club of a traded future pick
   (`transfer:<native-transfer-id>:original-club`, the concession labels Draftguru prints as a
   club, which the owner rejected as club identities on 2026-10-06; such a pick is written with no
   origin and no custody). Player-transfer (`transfer:…:player`), exchange-club (`transfer:…:from`,
   `transfer:…:to`), transaction-party, custody-club and session identities stay blocking and are
   resolved by ordinary identity review. A trade whose only unresolved transfer
   is a pick with resolved clubs is a complete exchange; the pick's custody is its lineage, which the
   deferral covers. The printed JSON gains `deferredIssueCount` and `pickLineageDeferral`; the stored
   candidate keeps `issue_count` as the blocking count (the promotion gate is unchanged) and adds
   `deferred_issue_count` and `lineage_deferral_decision_id`, which the database checks against the
   decision. Without the flag the candidate is byte-identical to today's. A completion with no
   pick-side issue keeps the decision too when the candidate lists something under it (already
   promoted drafts, transactions or custody, re-synced selections, deferred custody) and every
   draft it holds is already promoted or re-synced (#853, migration 0282): the 2018 completion
   re-syncs its re-targeted draftees this way with `deferredIssueCount: 0`. If such a candidate
   would write any draft whole, the decision is dropped and the candidate is the one the flag
   would not have changed, because a draft is written under the decision only through the
   metadata-only proposal, without its session proof. A `special_pick` transfer
   is not deferrable: the special-entitlement gate still refuses it, applied to the transfers the
   promotion writes. Candidate four's one special pick sits in the 2019 Geelong and Gold Coast trade,
   which the Cameron promotion already made current canonical with every transfer; preparation
   records that trade under `pickLineageDeferral.promotedTransactions` and the promotion writes
   nothing of it, so the gate never sees the right.

7. Prepare one reviewed JSON array containing only the missing draft-event metadata
   (`draftYear`, `draftType`, `eventDate`, `officialName`) for each exact draft represented by the
   candidate. The source selection rows own membership; operators cannot supply selection IDs,
   counts, candidate scope, proposal identity, revision or predecessor. With current scoped
   `afl_trade_canonical_promoter` authority, record the review with
   `npm run outcomes:sources:review-external-promotion -- --candidate <candidate-id> --draft-events <reviewed-json-path> --transaction-dates <reviewed-json-path> --decision approved --rationale <text> --authority-evidence <governed-evidence-id> --reviewer <principal-ref> --decided-at <UTC-millisecond-instant>`.
   The transaction-date file must exactly cover every candidate transaction. A source-recorded date
   must be repeated exactly. For an undated transaction, supply an independently supported day or
   explicit `occurredOn: null` to retain year-only factual precision. Do not invent a completion day.
   A null day may carry the season's reviewed trade-period window as `datePrecision`
   (`{ precision: "window", eventDate: null, earliestDate, latestDate }`, migration 0261). The
   transaction-date file never carries a window: the review command reads the season's window from
   the finalized evidence of approved `official-afl-trade-period-dates` captures in the candidate's
   environment and competition and attaches it to every `occurredOn: null` transaction of that
   season; a season with no reviewed window stays year-only. From migration 0263 the database refuses
   a window that no such capture states, on the review decision and again on promotion.
   A year-only trade promoted before 0261 whose current version came from reviewed pick lineage is
   not re-promoted to gain a window: from migration 0281 its v4 arrival entry cites the window of the
   season's approved trade-period captures directly (`eventDate: null` plus that exact
   `datePrecision`), and the event row stays undated. It is refused when the season has no approved
   window or its captures state two different windows; a recapture restating the same window is fine.
   A null day selects promotion proposal v4, which binds the candidate's `seasonYear` as well as the
   reviewed date precision. Missing review entries remain invalid. The content-addressed proposal
   and approval bind that coverage before canonical promotion. Year-only factual admission does not
   grant eligibility for historical valuation that requires an exact trade day.
   For retained session proofs, `deriveDraftSessionCanonicalPromotionProposal` produces v5:
   each draft declares `direct_session_claim` or `combined_session_facts`, while trade dates retain
   their reviewed day/year precision. Different drafts may use different proof kinds; one draft
   cannot mix them. Migration0176 checks each draft's retained proof and exact overall selection
   membership, then enforces session finalization and current acquisition evidence. Combined proofs
   require complete inventory and authenticated boundary identities. Migration0182 additionally accepts
   nonconsecutive original numbers when authenticated `draft_completed_inventory` claims enumerate
   exactly every member; migration0184 also accepts the authenticated named-roster join described below.
   Without either membership proof, the inventory must remain contiguous. A scoped
   correction candidate cannot use a partial inventory as full-draft proof. The existing metadata-only
   review command remains on its v1/v4 path; v5 requires the session-aware programmatic owner.
   Retain that timestamp with the review record: an exact retry must reuse it and return the same
   content-addressed decision rather than manufacture a successor.
   PostgreSQL derives and authenticates the proposal, appends one typed decision, and advances its
   single current CAS head atomically. Rejection and withdrawal use the same command and create a
   successor; they never mutate prior evidence. Then run
   `npm run outcomes:sources:promote-external -- --candidate <candidate-id> --approval-decision <decision-id>`.
   The transaction re-authenticates the candidate, proposal, current decision, authority, canonical
   clubs/players/seasons and current player-identity decisions. It creates one import run per exact
   contributing capture and atomically materializes versioned transactions, directed assets, draft
   events and selections, selected-player assets, custody observations and `exercised_as` pick
   realizations. A traded entitlement keeps the same stable `pick_id` when exercised; lineage edges
   are created only for actual entitlement transformations. Exact replay returns the retained
   promotion receipt. Conflict, missing coverage or stale authority rolls back the entire transaction.
   Promotion does not register, validate or activate a factual release and cannot publish a grade.

   **Promoting a deferred-lineage candidate (#869).** The same review and promote commands apply; the
   candidate must have `issue_count = 0` (no blocking issue). The draft-events file lists only the
   drafts the candidate writes: a draft holding a deferred selection is not promoted by this candidate
   at all (no event, selections or player assets), and the review refuses metadata for it. Nor is a
   draft whose every candidate selection is already a current canonical selection of a finalized
   promotion (the session-keyed draft promotions): preparation records it under
   `pickLineageDeferral.promotedDrafts`, migration 0265 checks that on insert and again at promotion
   (currency is asset-scoped since 0266: a scoped later version of a draft night retires only the
   selections it cites or re-lists, so a session re-versioned for a few players still counts as
   promoted for the rest; since 0278 every selection must also name the candidate's player). A draft
   whose only difference is a draftee an identity repair re-targeted records that selection under
   `pickLineageDeferral.resyncedSelectionIds` (migration 0278) instead: the review command reads the
   current session version holding each such slot from canonical state and proposes a
   `promoted_session_resync` entry for it (the operator supplies no metadata for it), and the
   promotion writes one later version of that session carrying only the changed slots, with the new
   player and the re-versioned row's pick id and club (migration 0279). A changed selection that is
   `unresolved` only because its pick custody is not uniquely resolved is still reviewed and written;
   a disputed one, or one with no club, refuses preparation. It refuses if
   that version is no longer current, if its root is not session-keyed, or if the new version would
   retire another draftee's slot (change fewer than half of the night's other slots, never re-list a
   night). Do not use a reviewed session correction for this: it cannot change a selection's player.
   Afterwards the old draftee's asset still counts as a current asset of the night (0256), next to the
   twin's at the same number. It is not arrival evidence, because its identity decision is no longer
   current. Only arrival-only (v4) spells can start at the twin's asset. Special entitlements that
   cite the old selection or asset need their own reviewed special correction. The same holds for a trade whose event is current canonical under the
   same stable key from a finalized promotion with every one of the candidate's transfers a promoted
   asset on it under the candidate's pick id (migration 0274; a trade whose pick id changed is
   written again as a superseding version) and, for a player transfer, naming the candidate's player
   (migration 0277; a trade whose player an identity repair re-targeted is written again citing the
   new decision; neither comparison applies to a version from reviewed pick lineage): recorded as `promotedTransactions`, checked by migration 0267 on insert and again at
   promotion, left unwritten (no trade version, asset, special custody or realization), omitted from
   the reviewed transaction dates, and counted on the receipt with its ids. A custody observation
   without a usable status (`unresolved`, such as an order page's holder-only special pick with no
   original club, or `disputed` behind a deferred `pick_identity_conflict`) is pick-side too: recorded
   as `deferredCustodyIds`, checked by migration 0268 on insert and at promotion, written as nothing
   and counted on the receipt as `deferredCustodyCount`; without a deferral it blocks as before. A
   usable custody row recording an observation already canonical under a finalized promotion (same
   pick, observation time and holder, same facts, no predecessor; the custody id may be new when the
   page was re-captured) is recorded as `promotedCustodyIds`, checked by migration 0274 on insert and
   at promotion, written as nothing and counted as `promotedCustodyCount`; one with different facts
   still refuses (it would collide on the canonical unique key). A
   retained `draft_session` claim in the candidate's sources refuses the metadata-only proposal only
   for a draft the candidate writes (migration 0269): a session claim for a draft left to its earlier
   promotion or holding a deferred selection proves nothing the promotion needs. A pick the
   promotion would define that is already a canonical pick with different facts (the draft
   promotions key a pick by its slot, a trade by its custody) and no reviewed lineage registration
   is retained under the deferral: the asset references the existing pick unchanged, no facts are
   written, and the receipt lists it as `retainedPickDefinitionIds` with
   `retainedPickDefinitionCount`; without a deferral, or under a decision that deferred no issue
   (migration 0282), that is still the immutable conflict, and such a pick is never custody-defined. A stable
   pick the written transfers number differently (a trade page's "Pick 46" and a later trade's
   "Pick 56" for the same entitlement) is defined, under the deferral, from its one usable custody
   observation in the candidate's full custody (the slot it became; a deferred pick's observation
   counts here though it is not written) and listed as `custodyDefinedPickIds` with
   `custodyDefinedPickCount`, each asset keeping its trade-time number as its label; with no such
   single custody row, or more than one, it is defined without a number or, when its transfers also
   disagree on the round, without a round (a pick id names one pick since the identity rules),
   and the promotion writes nothing of it and no realization into it (the receipt counts
   `promotedDraftCount` and `skippedRealizationCount`; reviewed lineage binds those picks later). The
   promoter re-checks the deferral decision in its transaction, materializes every transaction and
   directed asset (a deferred pick keeps its stable `pick_id` on the asset), writes no custody
   observation and no `exercised_as` realization for a deferred pick, and records
   `pickLineageDeferral: { decisionId, deferredIssueCount }` on the receipt, so the promotion id
   differs from an undeferred promotion of the same candidate (`deferredIssueCount` is 0 for a
   decision that deferred nothing; the draft-events file is then `[]`, since no draft is written
   whole). Deferred issues stay on the candidate;
   the trade structure and value lines read those legs exactly as now. Nothing deferred is ever published: the
   promotion-backed corpus excludes a deferred-lineage promotion from its scope and the database
   refuses it as a member, so no factual release can carry it. Reversal is a later reviewed pick
   lineage or a new candidate without the deferral, which supersedes it.

   **Board-only clubs (#853, migrations 0285 and 0286).** The identity-review queue of a completion
   with a Footyinfo board lists every club a board pick routes through or holds, and the board's
   selected players, not only the clubs of its selections. A subject whose current approved decision
   already covers the names it observes loads without a new review; a new subject is reviewed like any
   other. Before 0286, preparing a completion whose board route stayed unresolved failed at
   finalization with 22023 ("cannot get array length of a scalar"). It now keeps the record's
   `board-pick:club:` issue instead.

   **Re-keying number-only selection picks (#853, migration 0284).** A selection promoted before the
   pick-identity rules carries its slot's number-only pick id. When the candidate names the pick
   with usable custody, preparation records the slot under `pickLineageDeferral.rekeyedSelectionIds`
   and the review proposes it in the same `promoted_session_resync` entries as a re-synced slot; the
   promotion writes it under the candidate's pick with the same player and club. Preparation takes,
   per session root, only the slots that keep the re-sync version from retiring any other slot, so
   re-run the cycle until a preparation lists none:
   1. `npm run outcomes:sources:prepare-external-reconciliation -- --completion <completion> --defer-pick-lineage <scope decision>`.
      Read `pickLineageDeferral.rekeyedSelectionIds` (and `resyncedSelectionIds`) on the result.
   2. Review with an empty draft-events file (`[]`) and the transaction dates the candidate writes,
      then promote, exactly as above. The receipt shows `rekeyedSelectionCount`.
   3. Re-register the draft-start spells (below), then prepare again. Stop when the candidate lists
      no re-keyed selection.

   A re-keyed slot's draftee asset is re-versioned (same player), so every reviewed spell that starts
   at the old asset stops being current. Re-register each as a superseding arrival-only (v4) version
   citing the re-sync version and its new asset, with the promotion's captures for that asset and
   event as entry evidence and the predecessor's rule. The Phase E trade driver
   (`reregister-arrivals-853.ts`) reads only trade events, so use a draft-start variant that reads
   the promotion's `draft_player_asset` members and finds the current v4 spell citing the same
   player's asset on the superseded session version. A slot on a small scoped version whose other
   slot is not re-keyed never fits (re-keying it alone would retire that sibling) and stays on its
   number-only id.

   **The bid ladder (2026 matched bids, owner 2026-11-24).** A candidate over a Draftguru post-draft
   order with matched bids needs the owner's ladder to price them: each matching club's final ranking
   that season, finals included, keyed by the Draftguru club id the order rows name. Add
   `--bid-ladder <absolute-path.json>` to the prepare command (with or without
   `--defer-pick-lineage`); the file is:

   ```json
   {
     "schemaVersion": "afl-trade-bid-ladder/v1",
     "season": 2026,
     "basis": "final_ranking_including_finals",
     "source": "<where the owner read the ladder>",
     "positions": {
       "port-adelaide": 0,
       "carlton": 0,
       "greater-western-sydney": 0,
       "western-bulldogs": 0
     }
   }
   ```

   with each `0` replaced by the club's position (1 to 18; no two clubs share one). Preparation records
   the position on each bid (`draftOrderBidMatches[].ladderPosition`); a club the file leaves out is
   recorded as null and its bid is refused (`ladder_position_missing`). Without the option every order
   bid records no position (a candidate with no order bid is unchanged). A wrong position is corrected by preparing again with a corrected file.

8. Register each immutable reviewed URL schedule once with
   `npm run outcomes:sources:run-external-schedule -- --input <reviewed-schedule-json-path>`. The
   schedule request-template environment must match `AFL_TRADE_CAPTURE_ENVIRONMENT`. This
   registration command may also execute the envelope's first exact occurrence for an operator-led
   rehearsal, but it is not the recurring production scheduler. PostgreSQL creates one trigger-owned
   dispatch cursor at the schedule anchor. The cursor advances only after a terminal occurrence event
   and always derives the next due time from the immutable interval; clients cannot update it or
   manufacture a later occurrence that skips unfinished work.
9. A deployment scheduler runs bounded ticks with
   `npm run outcomes:sources:dispatch-due-external -- --worker <deployment-worker-id> --limit <1..1000>`.
   The command loads the oldest due active schedules from PostgreSQL for the configured authority
   environment. It selects only new occurrences, retry-ready failures, or expired leases and delegates
   each selected occurrence to the existing Gate-resolved, Redis-admitted, HTTPS/custody/staging use
   case. One occurrence failure is reported without abandoning later selected work. PostgreSQL owns
   exact schedule replay, activation heads, unique dispatch keys, append-only occurrence events,
   immutable lease claims, attempt limits, deterministic retry times, cursor advancement and provider
   circuit state. Two workers contending for one occurrence yield one lease; an expired lease can be
   reclaimed, while terminal success, unchanged observations, late skips and dead letters are not
   rerun.
10. Build the separately deployable one-shot operator with
    `docker build --target afl-trade-external-dispatcher .`. The deployment injects
    `AFL_TRADE_CAPTURE_WORKER_ID`, an optional `AFL_TRADE_CAPTURE_DISPATCH_LIMIT`, the explicit
    `AFL_TRADE_CAPTURE_ENVIRONMENT`, and the exact deployed ingestion secrets at runtime; no secret
    belongs in the image. The container runs as the
    non-root Node user and exits after one bounded tick so the deployment scheduler, rather than a web
    request or hidden process loop, owns cadence and failure observation. Production automation is not
    operational until the selected scheduler actually runs this image, alerts on failed/saturated
    ticks, monitors retry/circuit/dead-letter states, reconciles missed periods, and passes the
    real-PostgreSQL contention and restart tests. A tick does not discover links, activate a release,
    calculate a grade, use the workbook, or publish unreviewed facts. Canonical promotion remains a
    reviewed private-corpus operation; factual and valuation activation remain separate milestones.

### Recording intake authority

A new season's intake needs a recorded narrow decision for each capture capability, an external
identity reviewer grant per provider and a canonical promoter grant. Three commands record and
check them against the loopback outcomes database (`requireLoopbackDatabaseUrl`). The two recorders
are dry runs unless given `--apply`. Each command prints one JSON line and exits 2 on a refusal.
Store every approval record first (see "Storing evidence before it is cited") and cite its
`artifact:` id.

#### Recording a season's source decision

```sh
AFL_OUTCOMES_DATABASE_URL='<loopback-outcomes-database-url>' \
  npm run outcomes:sources:record-season-decision -- \
  --capability draftguru-trade-detail --season 2026 --from-season 2025 \
  --approval-artifact <artifact:...> --decided-at <iso> --revalidate-at <iso> \
  [--parser-version <name>/v<n>] [--apply]
```

The command loads the effective decision the runner reads for `--from-season`
(`loadRecordedLocalCaptureAuthority`) and derives a version-1 decision on the key the runner reads
for `--season` (`localExternalCaptureDecisionKey`). It keeps the predecessor's provider, parser,
pacing, cache, retention, terms and conditions, and narrows the season range to `--season`. In the
proposal it rewrites the scope key and the `season` and `source_rights_artifact` dimensions, and
rewrites the predecessor's years in the description, exclusions and conditions. The decision cites
the approval as its authority evidence and carries the predecessor's condition evidence.

It never records a successor and refuses a key that already has a decision. It also refuses:

- a `--revalidate-at` that is not in the future;
- a proposal that still names a predecessor year or rights id;
- records the runner would not accept for `--season`;
- any cited `artifact:` without a custody location, listed in `unlocatedArtifactIds` (migration
  0253 refuses the write otherwise). The predecessor's own evidence is checked too.

With `--apply` it writes the rights, proposal and decision in one Gate ledger batch. It then loads
the authority the runner reads for `--season` and fails if that is not the recorded decision.

A season whose runner parser differs from the predecessor's (`draftguru-national-year-page/v8` for
2026, derived from the 2019 `-parser-v3` decision) is refused as `PARSER_NOT_RUNNER` unless
`--parser-version` names exactly the runner's parser for `--season`; any other value is refused the
same way. With it, the rights record that parser as `clientVersion`, and the predecessor's parser is
rewritten in the rights and proposal text, both in full (`draftguru-national-year-page/v3`) and as
`parser v3`. Ids and keys such as a `registerId` ending `-parser-v3` stay as recorded. The decision's
rationale names both parsers. Read the dry run's proposal text before `--apply`: the rewrite changes
the parser's name only, so a sentence describing what the old parser reads stays as written.

`--from-capability <id>` derives a capability's first decision from another capability's effective
decision of the same provider, on its terms (owner approval 4 of the 2026 intake: the post-draft order
page on the national-year page's terms). `--from-season` may then be `--season` itself. The
predecessor's capability id is rewritten wherever it is named, after its parser, and the rights name
the new capability's own fields and dataset; every predecessor field must carry the same uses, which
each new field takes. Only `draftguru-post-draft-order` may be derived so (`CROSS_CAPABILITY_SCOPES` in
the script). The predecessor's prose, such as an `exact-field-boundary` condition describing selection
leaves, stays as written: read it in the dry run.

#### Recording reviewer and promoter grants

```sh
AFL_OUTCOMES_DATABASE_URL='<loopback-outcomes-database-url>' \
  npm run outcomes:sources:record-reviewer-grant -- \
  --role afl_trade_external_identity_reviewer --principal <ref> --provider draftguru \
  --from-season 2026 --through-season 2026 --valid-through <iso> \
  --approval-artifact <artifact:...> --decided-by <ref> --decided-at <iso> \
  --store-id <store-id> [--apply]
```

`--role afl_trade_external_identity_reviewer` takes `--provider draftguru` or `footyinfo`
(capability `external_identity_resolution`). `--role afl_trade_canonical_promoter` takes
`--provider multi_source` (capability `external_candidate_promotion`). The scope is always
`public-afl-draft-trade-outcomes` and the competition `AFLM`. The term runs from `--decided-at` to
`--valid-through`.

With `--apply` the command stores the grant's canonical reviewer-authority evidence JSON in the
store first. Then, in one transaction, it records the owner's approval of that evidence, the
governed evidence reference and the `outcome_operational_principal_authority` row. The transaction
commits as `afl_trade_nonproduction_governance_registry_writer`
(`PostgresAflTradeOperationalGrantRepository`). It refuses a `--valid-through` that is not in the
future, a `--decided-at` in the future and an unlocated approval record. An identical grant prints
`already_recorded`.

#### Checking intake authority

```sh
AFL_OUTCOMES_DATABASE_URL='<loopback-outcomes-database-url>' \
  npm run outcomes:sources:report-intake-authority -- \
  --capability draftguru-trade-detail:2026 --capability footyinfo-national-draft-board:2026 \
  [--completion <external-historical-capture-completion:...>] [--at <iso>]
```

The command is read-only. For each `--capability <id>:<season>` it reports whether the runner
accepts the recorded decision at `--at` (default now), and why not. It also reports the decision
id, version, `revalidateAt`, the source terms' `termsExpireAt`, and `successorPresent` (a later
version on the same key, which makes retained targets bound to the earlier one non-current). It
lists every current reviewer and promoter grant with its provider, seasons, term and whether it is
in force at `--at`. With `--completion` it calls
`outcome_external_retained_completion_is_current(id, at)`. Only when that is false does it list each
non-current target with its reasons: `decision_superseded`, `decision_revalidation_due`,
`raw_retention_expired`, `terms_expired` or `other`. It exits 2 when a requested capability or the
completion is not current.

### Capturing reviewed provider pages locally

The owner's machine can capture `draftguru-trade-index`, `draftguru-trade-detail`,
`draftguru-national-year-page` and `official-afl-completed-draft-session` pages under the recorded issue-579 narrow decisions without
S3, KMS or Redis. One command, `npm run outcomes:sources:capture-local-external`, serves every
capability; only its target and URL builder differ per capability. It uses the same governed
boundary as `outcomes:sources:ingest-external` (`ingestAuthorizedAflTradeExternalPage`): Gate 0A
authority is resolved before and after each fetch, the capture/execution receipt is re-authenticated
by PostgreSQL, and every parsed claim and issue is staged with `publicationEligible: false`. Only the
custody and admission adapters differ:

- raw bytes go to local non-production filesystem custody (`local_non_production_filesystem`, the
  same adapter the local official-AFL and AFLCA captures use) under
  `<artifact-root>/draftguru-trade-raw`, `<artifact-root>/draftguru-national-raw`,
  `<artifact-root>/official-afl-session-raw` or `<artifact-root>/footyinfo-board-raw`; this custody cannot satisfy production or
  public-release storage. With `--store-id <store-id>` the pages go into the registered local store,
  whose root must be `--artifact-root`, and each page's custody row records its location in the same
  transaction. Always pass it on `statly-grading-1` (`statly-grading-1-artifacts`), so no new raw page
  is unlocated; and
- provider admission is a file-backed lease under `<artifact-root>/capture-admission` with the Redis
  admission semantics: one lease per provider at a time, then the provider's five-second cooldown
  and a request cooldown for the same source fetch equal to the reviewed cache period (86,400 s for
  Draftguru trade pages, 3,600 s for Draftguru national-year pages and Official AFL). Separate runs on the same machine share this pacing. As in the
  deployed path, the request cooldown is keyed by the request without its capture and effective
  instants, so a new run cannot refetch the same page inside the reviewed cache period.

Prerequisites:

1. The owner's decisions are recorded and effective in the target loopback outcomes database
   (record a new season's with `outcomes:sources:record-season-decision` and check them with
   `outcomes:sources:report-intake-authority`, see "Recording intake authority"). The command
   loads, and never records, widens or supersedes:
   - `draftguru-trade-index-issue-579-private-non_production` and
     `draftguru-trade-detail-issue-579-private-non_production-parser-v3` for 2011 to 2025, and from
     2026 one decision per season under the same keys with `-<season>` appended (owner, 2026-11-21).
     Never widen or supersede the 2011 to 2025 decisions to add a season: a successor makes every
     retained target bound to them non-current (migration 0161). Prepare a season's proposals with
     `npx tsx Scripts/prepare-draftguru-trade-authority-proposals.ts <package> <out.json> --season 2026`;
     a detail URL's season comes from its `/trades/<year>-` path. Trade detail is captured
     with `draftguru-trade-parser/v3` (statlyaus/Statly#886). It emits v2's claims unchanged: each
     received pick's stated outcome (`pick_disposition`: the player it was used on, "traded on" or
     "not used"; never games, points or estimates). After them, for each traded pick, it emits the
     player the giving side names as eventually selected with it (`pick_eventual_selection`: native
     id and name, or "not used"). The v3 decision's source rights must name
     `DRAFTGURU_TRADE_DETAIL_V3_FIELDS` (v2's fields plus `DRAFTGURU_TRADE_EVENTUAL_SELECTION_FIELDS`).
     Staging admits the claim kind from migration 0270. The v1 and v2 decisions and the captures
     recorded under them stay valid; the runner no longer makes new v1 or v2 trade-detail captures.
     Before preparing a candidate from v3 captures, count the promoted transfer assets whose pick id
     the eventual-selection join would change, and record the count on #886;
   - one `draftguru-national-year-page-issue579-private-<season>-parser-v3` decision per captured
     season, for example `draftguru-national-year-page-issue579-private-2019-parser-v3`. Parsers
     `draftguru-national-year-page/v2` and `/v3` also record each selection's `accessCategory`
     (open, academy or father-son), so their rights must name `DRAFTGURU_NATIONAL_YEAR_FIELDS`. v3
     also reads the 2019 page's club-qualified academy forms (`Academy(<club>)`,
     `Academy (NG)(<club>)`, optionally ending ` - Not Matched`); on a page with only the plain forms
     it emits exactly what v2 emits. The v1 and v2 per-season decisions and their captures stay
     valid, and reconciliation counts access from both v2 and v3 captures, so a season needs a v3
     decision only before its next capture. The runner never uses a combined key such as
     `-2018-combined-v2`. The 2011 to 2016 pages alone are read by
     `draftguru-national-year-page/v4` (issue 789), so their decisions are
     `draftguru-national-year-page-issue579-private-<season>-parser-v4`; every other season stays
     on v3. v4 reviews three forms those pages use and v3 refuses: the `Mini-Draft` pathway label
     (the 2011 and 2012 Gold Coast and GWS mini-draft picks, counted and dropped like the other
     non-national pathways), `Zone(<club>)` naming the selecting club (the Gold Coast, GWS and
     Brisbane zone selections of 2011 to 2013, read as `academy`), and `Academy(<club>)` naming
     another club with no annotation (an academy player another club took with an ordinary pick,
     read as `open`; the 2015 and 2016 pages do not write ` - Not Matched`). A zone naming another
     club, or any other `-` annotation, stays an `unsupported_row` issue, and v4 refuses any page
     year outside 2011 to 2016. The 2011 to 2016 `-parser-v3` decisions of 2026-10-17 and their
     captures stay recorded; only 2014's v3 capture was issue-free. The 2000 to 2010 pages alone are
     read by `draftguru-national-year-page/v5` (issue 789, owner decision 2026-10-20), so their
     decisions are `-parser-v5`. These seasons give the traded-player fit a career-stage origin
     only; they are never promoted to canonical drafts, because no Official AFL completed-session
     proof dates them. v5 reviews two forms on top of v3: the `Training Squad Selection` pathway
     label (the 2010 page; counted and dropped) and `Scholarship(NSW)`, read as `academy` on a
     Sydney selection and `open` on any other club's. Any other scholarship text stays an
     `unsupported_row` issue, and v5 refuses any page year outside 2000 to 2010. The 2000 to 2010
     `-parser-v3` decisions of 2026-10-20 and their captures stay recorded. New captures of those pages use
     `draftguru-national-year-page/v6` (owner 2026-10-20, "Yes, read them"), decisions `-parser-v6`: v5 plus
     the numbered `Pre-Season` and `Rookie` rows as `pre_season` and `rookie` selections without an access
     category, career origins for veterans listed before 2011 outside the national draft. `Pre-Draft` rows
     carry no number and stay dropped. The v5 decisions and captures stay recorded. The 2026 page
     alone is read by `draftguru-national-year-page/v7` (owner 2026-11-21, "Yes, same as 2011-2016"),
     decision `draftguru-national-year-page-issue579-private-2026-parser-v7`: v3 plus one form,
     `Academy(<club>)` or `Academy (NG)(<club>)` with no annotation naming another club, read as
     `open` as v4 reads it (pick 6 on the 2026 page, `Academy(Greater Western Sydney)`). The named
     club must also differ from the selecting club's Draftguru club id, because the club cell writes
     `GWS` while the tag writes `Greater Western Sydney`: a GWS selection tagged that way stays an
     `unsupported_row` issue rather than reading as `open`. That is the genuine page's pick 6 (GWS
     taking its own academy player, checked on the stored page 2026-11-21), so the 2026 page is read by
     `draftguru-national-year-page/v8`, decision `-2026-parser-v8`: v7 plus that one case read as
     `academy` (the tag's slug equals the selecting club's Draftguru club id), as v3 reads a tag naming
     the selecting club. The v7 decision stays recorded with no capture. Any other annotation stays an issue, and
     v7 refuses any page year but 2026. Record the decision with
     `outcomes:sources:record-season-decision -- --capability draftguru-national-year-page
--season 2026 --from-season 2019 --parser-version draftguru-national-year-page/v8` (see
     "Recording a season's source decision"), then recapture the page. The 2026 `-parser-v3`
     decision of 2026-11-21 and its capture (`source-capture:16194feb…`, one issue) stay recorded;
     and
   - `draftguru-post-draft-order-issue579-private-2026-parser-v1` for Draftguru's post-draft national
     order, `https://www.draftguru.com.au/years/2026/provisional-draft-order/post-draft` (owner
     approval 4 of the 2026 intake, on the national-year page's terms). Parser
     `draftguru-post-draft-order/v1` (`source/draftguruPostDraftOrderAdapter.ts`) reads the one
     "Full Draft Order" table as one `draft_order_pick` per row: the round, the final pick number (none
     on the unnumbered rows after the numbered ones), the holder, the origin (the original club, round
     and rank, a compensation label, a matched bid's bidding club, basis, nominee and the picks it
     used, or a leftover-points pick's club and nominee), each trade hop's club and Draftguru trade id,
     a declined bid's club, and the outcome (the selected player, the nominee a pick was spent on and
     the number it was spent as, or a removal note). It never reads points or games. Any row outside
     those forms, or a club outside the eighteen it names, refuses the whole page. The rights name
     exactly `DRAFTGURU_POST_DRAFT_ORDER_FIELDS`; the cache, pacing and raw repository are the
     national-year page's. Migration 0292 admits the claim kind and lets the capability join a
     retained plan. Record the decision from the 2026 national-year decision with
     `outcomes:sources:record-season-decision -- --capability draftguru-post-draft-order
--from-capability draftguru-national-year-page --season 2026 --from-season 2026
--parser-version draftguru-post-draft-order/v1` (see "Recording a season's source decision"), then
     capture it with `--capability draftguru-post-draft-order --season 2026`. Reconcile an order batch
     only on a database at migration 0293 or later, with code that carries `draftOrderPicks`; on an
     earlier one the candidate is refused as unconserved; and
   - one `official-afl-completed-draft-session-issue579-private-<season>-session-v<parser>` decision
     per captured season, for example
     `official-afl-completed-draft-session-issue579-private-2020-session-v19`. The key names the
     current parser version, so a parser change needs a newly recorded decision; the runner never
     falls back to an earlier season key or parser. Every season in a run must have its decision
     before any page is fetched. Parser v19 exists because afl.com.au renamed the non-AMP article
     date wrapper from `article__date` to `article__byline-date` (seen 2026-10-08; the `datetime`
     values are unchanged), which made v18 refuse every non-AMP report. v19 accepts either wrapper
     and still requires exactly one; the 2011 to 2016 national-draft parsers read either wrapper
     too (issue 789, `source/officialAflArticleDate.ts`). The v18 decisions and their captures
     stay valid. The 2025
     national draft alone is read by parser v20, so its decision is
     `official-afl-completed-draft-session-issue579-private-2025-session-v20` and its rights name
     `official-afl-completed-draft-session/v20`; every other season stays on v19 (coordinator
     decision 2026-10-16, issue 853). No Official AFL page enumerates the 2025 selections. v20 reads
     the two dated night reports, each an exact Internet Archive snapshot (`id_`) named in
     `source/officialAflDraft2025Sessions.ts`, from their boundary sentences only: night one
     (19 November) is session 1, selections 1 to 25, and night two (20 November) is session 2,
     selections 26 to 60, and the night-two total (35 that night, 60 in all) must agree. This is a
     weaker standard than a numbered list: the claims prove the sessions, not the draft's
     membership, which stays proven by the Footyinfo board and the Draftguru year page (grade rule
     v5). The 2026 national draft alone is read by parser v21, decision
     `official-afl-completed-draft-session-issue579-private-2026-session-v21`, rights naming
     `official-afl-completed-draft-session/v21` (owner 2026-11-21, "Skip it, use AFL reports"). v21
     reads the two live afl.com.au night reports named in `source/officialAflDraft2026Sessions.ts`
     the same way: night one (Thursday 19 November) is session 1, selections 1 to 19, and night two
     (Friday 20 November) is session 2, selections 20 to 65. Night two's body never states its
     opening pick, so v21 reads it from the report's own summary (its one `<meta name="description">`,
     "pick No.20, the opening selection on night two"); the draft's total (65) and final selection
     must agree. 2026 has no Footyinfo board, so its membership is proven only by the two night
     ranges together with the reviewed re-listings in `source/reviewedDraftRelistings.ts` (owner
     2026-11-22, "New rule, then ship"): Gold Coast used picks 63 and 64 to re-list its delisted
     Himmelberg and Ugle-Hagan, which the night-two report states and the Draftguru year page prints
     no row for. While the night-two v21 row the list cites is in the candidate's source set, those
     two numbers count as reached in session 2 (no `selection_conflict`); they are never
     selections, so never anyone's nominee. The ranges must run 1 to 65 with no gap and no
     overlap, and every other number must be a candidate selection with exactly one stated access
     category; the outcome then records `draftProvenBy: official_afl_sessions`. Any other gap still
     blocks the session and leaves the count unknown. No 2026 matched bid is counted (no board); and
   - one `official-afl-indicative-draft-order-issue579-private-<season>-order-v4` decision per
     captured season, 2019 to 2025, for example
     `official-afl-indicative-draft-order-issue579-private-2022-order-v4`. Parser
     `official-afl-draft-order-parser/v4` reads the reviewed pre-draft order table as `pick_custody`
     claims (issue 853), so the rights must name exactly `OFFICIAL_AFL_DRAFT_ORDER_FIELDS` from
     `development/localOfficialAflDraftOrderCapture.ts`: the seven non-null leaves of that claim. The
     2023 to 2025 pages are the three Internet Archive snapshots named in the source policy; the
     rights record still names `official_afl` as the provider, because the content is the AFL's and
     the archive is only its custodian. The `-order-v2` decisions and captures of 2026-10-09 stay
     recorded but are never retained: v2 recorded each special pick as a parse issue, and a retained
     plan admits only issue-free batches. The `-order-v3` decisions and captures stay recorded too;
     v4 emits the same claims on 2019-2024 and adds the 2025 page, but the runner reads only the
     current parser's key, so a v4 capture of any season needs its `-order-v4` decision. 2026
     (issue 789) is the one season on `official-afl-draft-order-parser/v5`: it needs
     `official-afl-indicative-draft-order-issue579-private-2026-order-v5`, whose rights name v5 and
     the same fields. Each scope entry names its parser, so the 2019-2025 `-order-v4` decisions and
     captures stay current; and
   - one `official-afl-trade-period-dates-issue869-private-<season>-period-v2` decision per
     captured season, for example `official-afl-trade-period-dates-issue869-private-2023-period-v2`
     (statlyaus/Statly#869). Parser `official-afl-trade-period-parser/v2` reads the AFL's
     announcement of that season's trade-period dates as one `trade_period_window` claim, so the
     rights must name exactly `OFFICIAL_AFL_TRADE_PERIOD_FIELDS` from
     `development/localOfficialAflTradePeriodCapture.ts`: the four non-null leaves of that claim.
     The reviewed pages are enumerated in `source/officialAflTradePeriodSourceScope.ts`; each
     entry records the window the reviewer read, the capture is effective from its first day, and
     the parser must reproduce it. The window is a traded arrival's date precision, never a day.
     Staging admits the `trade_period_window` claim kind from migration 0262; an earlier database
     refuses the capture's evidence rows; and
   - one `footyinfo-national-draft-board-issue853-private-<season>-board-v3` decision per captured
     season, 2019 to 2026 (2026 added by the owner on 2026-11-21 on the 2025 terms), for example `footyinfo-national-draft-board-issue853-private-2024-board-v3`
     (issues 853 and 789). Parser `footyinfo-draft-board-parser/v3` reads
     `https://www.footyinfo.com/draft/<season>` as `draft_board_pick` claims for every selected,
     passed and removed pick (from v3 with its original club and pre-draft number), a
     `draft_selection` for each selection, and (from v2) one `draft_board_bid_match` per matched
     bid. The rights must name exactly
     `FOOTYINFO_DRAFT_BOARD_FIELDS` from `development/localFootyinfoDraftBoardCapture.ts` (v1's
     fields, `FOOTYINFO_DRAFT_BOARD_BID_MATCH_FIELDS` and `FOOTYINFO_DRAFT_BOARD_PICK_ORIGIN_FIELDS`,
     51 in all), with provider `footyinfo` and an
     86,400 s cache. The owner recorded the seven `-board-v2` decisions on 2026-10-17 (ledger
     revision 103; receipt `receipts/footyinfo-board-v2-bid-match-decision-2026-10-17.json`): the
     price of a bid comes from the draft year's AFL rule, and Footyinfo's bid points and spent picks
     may be used, privately, on the grading VM only. The owner approved the v3 fields on 2026-10-18
     (record the seven `-board-v3` decisions from each season's `-board-v2` record with parser v3 and
     the 51 fields, receipt `receipts/footyinfo-board-v3-pick-origin-decision-2026-10-18.json`). The
     v1 and v2 decisions and captures stay valid as recorded. Staging admits `draft_board_pick` from migration 0271 and `draft_board_bid_match` from
     migration 0287; an earlier database refuses the capture's evidence rows. Reconcile a v2 board
     batch only on a database at migration 0288 or later and with code that carries
     `draftBoardBidMatches`: on an earlier one the candidate is refused as unconserved.
2. The recorded source rights name the reviewed parser (`draftguru-trade-index-parser/v1`,
   `draftguru-trade-parser/v3`, `draftguru-national-year-page/v3` (2011 to 2016:
   `draftguru-national-year-page/v4`; 2000 to 2010: `draftguru-national-year-page/v6`, earlier `/v5`;
   2026: `draftguru-national-year-page/v8`),
   `official-afl-completed-draft-session/v19` (2025: `/v20`; 2026: `official-afl-completed-draft-session/v21`),
   `official-afl-draft-order-parser/v4` (2026:
   `official-afl-draft-order-parser/v5`) or
   `footyinfo-draft-board-parser/v3`), seasons inside one range, 1 request per 5 seconds
   with burst 1, 365-day raw retention, the reviewed cache (86,400 s for Draftguru trade pages,
   3,600 s for Draftguru national-year pages and Official AFL, 86,400 s for Footyinfo boards) and exactly one `provider-egress-control` evidence
   record. That evidence ID is used as the enforced egress-policy evidence. Any other recorded
   parser, pacing, cache or retention fails closed; the runner does not adapt.
3. `AFL_OUTCOMES_DATABASE_URL` names the loopback PostgreSQL outcomes database, and
   `AFL_TRADE_EXTERNAL_USER_AGENT` identifies Statly and includes `contact:`.
   The database already contains the `AFLM` row in `outcome_competition_season` for every captured
   anchor season; the runner does not create reference rows, and a missing season fails at staging.
4. `--artifact-root` is an existing, absolute, private, durable directory kept outside Git and
   backed up with the database. The system temporary directories are refused. Keep using the same
   root for the same database: the retained bytes and the database custody rows describe each other.

Capture the Official AFL completed draft sessions for 2019, 2020 and 2021. Each `--season` expands to
its exact reviewed completed-session pages (2019: the club-review summary of both nights; 2020: the
single completed report; 2021: the night-one and night-two reports), fetched sequentially:

```sh
AFL_OUTCOMES_DATABASE_URL='<loopback-outcomes-database-url>' \
AFL_TRADE_EXTERNAL_USER_AGENT='Statly private evaluation (contact: <owner-contact>)' \
npm run outcomes:sources:capture-local-external -- \
  --artifact-root '<durable-artifact-root>' \
  --capability official-afl-completed-draft-session \
  --season 2019 --season 2020 --season 2021
```

Seasons whose completed sessions are reviewed only through dedicated per-season source scopes
(2010, 2017 and 2018, and the 2011 and 2012 mini-drafts) are not enumerable here and are refused.
`--season 2025` expands to its two night-report snapshots and needs the `-2025-session-v20`
decision; a 2025 season in a run with other seasons still needs each season's own decision.
`--season 2026` expands to its two live night reports and needs the `-2026-session-v21` decision.
Record it from 2025 with the season recorder ("Recording a season's source decision"), naming the
new parser:

```sh
AFL_OUTCOMES_DATABASE_URL='<loopback-outcomes-database-url>' \
  npm run outcomes:sources:record-season-decision -- \
  --capability official-afl-completed-draft-session --season 2026 --from-season 2025 \
  --parser-version official-afl-completed-draft-session/v21 \
  --approval-artifact <artifact:...> --decided-at <iso> --revalidate-at <iso>
```

Read the dry run's derived rights before `--apply`: they are 2025's text with the season and parser
rewritten, and 2025 was read from Internet Archive snapshots while 2026 is read from live pages. If
either live page has changed since 2026-11-21, v21 refuses it; review the page again rather than
loosening a sentence.

The 2011 to 2016 national drafts (issue 789) are enumerable at parser v19, each needing its own
`-<season>-session-v19` decision. Each season held one night (2011-11-24, 2012-11-22, 2013-11-21,
2014-11-27, 2015-11-24, 2016-11-25), and its facts combine across the reviewed pages of
`source/officialAflDraft<season>SessionFacts.ts`: a membership list or inventory, a dated wrap, first
and last selections, and a total, some from retrospective articles (4, 3, 3, 5, 2 and 3 pages). Each
target is effective at the page's own reviewed date, not the draft night, because ingestion pins a
page's effective year to its reviewed publication year (2011's total is a 2013 article; the 2013 and
2016 totals are the same 2019 article, captured once per season). These parsers pin each page's
date and article text, and v19 now reads the renamed `article__byline-date` wrapper there too; a
changed page is an `invalid_draft_session` issue. Their facts emit claim kinds the 2019 to 2025
decisions do not name (membership rosters, member numbers, an inventory, rookie-elevation
exclusions and two dated `draft_selection` rows), so each season's rights must name the leaves its
pages emit. The selections themselves come from the Draftguru year pages; these pages prove the
session that lets a selection without pick custody be promoted.

To capture only some of a season's pages, add `--url` with each exact reviewed page, for example to
recapture one night without fetching the other again.
`--url` only narrows the requested seasons' reviewed pages: a URL that is not one of them is
refused before anything is fetched. `--season` is still required.

Capture the Official AFL pre-draft orders for 2019 to 2026 (issues 853 and 789). For 2019 to 2025,
each `--season` is the one reviewed order page as it stood after that season's last pick-swap
deadline. 2026 is the live order as it stood on 14 October 2026, before its pick-swap deadline: rule
v6 values a pick not yet selected from its slot there. 2023 to 2026 fetch the reviewed Internet
Archive snapshots (raw `id_` form, no redirect; the archive declares `content-encoding: gzip` and the
fetch decodes it). Every claim is observed at the page's stated date: for 2025 the close of the
pick-swap window on 7 November, for 2026 the page's "Updated: October 14, 2026":

```sh
AFL_OUTCOMES_DATABASE_URL='<loopback-outcomes-database-url>' \
AFL_TRADE_EXTERNAL_USER_AGENT='Statly private evaluation (contact: <owner-contact>)' \
npm run outcomes:sources:capture-local-external -- \
  --artifact-root '<durable-artifact-root>' \
  --capability official-afl-indicative-draft-order \
  --season 2019 --season 2020 --season 2021 --season 2022 --season 2023 --season 2024 \
  --season 2025 --season 2026
```

Expect `issueCount` 0 on every page; a nonzero count means an annotation form the parser has not
seen, and the page cannot enter a retained plan until the parser is revised under a new version.
Compensation, assistance, concession and priority picks (48 across the eight pages: 7 of 2025's 115
slots and 7 of 2026's 97, which run in five rounds of 20, 22, 19, 18 and 18) are claims with
no original club; they are custody observations of their holder only and never link a traded-on
pick. After capture, the order's club
spellings (`Greater Western Sydney`, `GWS`, `GWS Giants`, `Brisbane Lions`) need current
`official_afl` club resolutions before reconciliation can use the rows; an unresolved name leaves
that row `unresolved`. Then, on an outcomes database at migration 0260 or later (earlier ones refuse
this capability in a retained plan), rebuild the plan, completion and candidate as usual and compute
the value lines (see "Computing the value lines").

Capture the Official AFL trade-period announcements (statlyaus/Statly#869) once the owner has
recorded the per-season `-period-v2` decisions. Each `--season` is the exact reviewed announcement
of that season's dates; the parser emits one `trade_period_window` claim per page and nothing when
the page does not state both the opening and the deadline day of the men's trade period:

```sh
AFL_OUTCOMES_DATABASE_URL='<loopback-outcomes-database-url>' \
AFL_TRADE_EXTERNAL_USER_AGENT='Statly private evaluation (contact: <owner-contact>)' \
npm run outcomes:sources:capture-local-external -- \
  --artifact-root '<durable-artifact-root>' \
  --capability official-afl-trade-period-dates \
  --season 2020 --season 2022 --season 2023 --season 2024 --season 2025
```

Expect `issueCount` 0 and one claim per page whose window equals the reviewed entry. The reviewed
announcements are the AFL's own key-dates articles: 2020 (`news/498142`, 4 to 12 November), 2022
(`news/811821`, 3 to 12 October), 2023 (`news/1004881`, 9 to 18 October), 2024 (`news/1110249`, 7 to
16 October) and 2025 (`news/1291626`, 6 to 15 October). **2019 and 2021 have no reviewed page**: no
afl.com.au announcement of those seasons' dates was found (2026-10-10), and the Internet Archive
holds no 2019 or 2021 snapshot of `afl.com.au/trade/key-dates`. Club pages state them (Melbourne
FC `news/41172` for 2019, 7 to 16 October; Sydney Swans `news/1023286` for 2021, 4 to 13 October)
but are not the AFL's; adding either, or any other substitute, is an owner decision recorded in the
source policy before the scope file changes. A reviewed window is consumed by the promotion review
command as a transaction's `datePrecision` (runbook step 7); it is never typed by an operator.

Capture the Footyinfo national draft boards (issues 853 and 789) under the owner's per-season
`-board-v3` decisions (approved 2026-10-18; record them before capturing). The owner approved egress only from `statly-grading-1` through
the genuine-database wrapper, so this runs there and nowhere else. Each `--season` is the one board
`https://www.footyinfo.com/draft/<season>`; there is no `--url`:

```sh
AFL_OUTCOMES_DATABASE_URL='<loopback-outcomes-database-url>' \
AFL_TRADE_EXTERNAL_USER_AGENT='Statly private evaluation (contact: <owner-contact>)' \
npm run outcomes:sources:capture-local-external -- \
  --artifact-root '<durable-artifact-root>' --store-id '<store-id>' \
  --capability footyinfo-national-draft-board \
  --season 2019 --season 2020 --season 2021 --season 2022 --season 2023 --season 2024 \
  --season 2025
```

The board shows only selections in its rendered table. Passed and removed picks are in the board
data the page embeds (serialized router state), which the parser reads without evaluating it. Every
selection in the data must match its table row on number, club, player, route, points and note, or
the page is one `invalid_page` issue with no claims. Each response is capped at 2 MiB, per the owner's
egress decision. Expect `issueCount` 0. A 403, a 429, any
other non-200 status or a bot challenge fails the capture. Stop there: the decision does not allow
retrying around it. Picks the board lists as points used to match a bid are not board rows and are
not emitted as board picks; v2 states each on the matched bid it was spent on (below).

Each `draft_board_pick` states:

- the holder at the draft (club code as `nativeId`, club name);
- the round, where the board files the pick under one;
- `selected`, `passed` or `removed`, with the pick number and player (slug and name) exactly when
  selected;
- the route the board prints, original club first and holder last;
- the route label (`matched_bid`, `compensation`, `special_assistance` or `leftover_points`), and
  for a matched bid the bidding club and basis;
- the points and the note.

Each `draft_board_bid_match` (v2, after every v1 row, source key
`<season>:national:pick:<board id>:bid_match`) states the nominee's board id, number, round, club
and player; the bidding club and basis; the bid's `points` and the `pointsUsed` the board gives;
each spent pick (`consumedPicks`: board id, label such as `R2 (GEE) - Pick 34`, original number and
club, holder, points used); and each leftover-points pick the board says the match created
(`leftoverPicks`: board id, holder, points or null). Expect, on the reviewed boards 2019 to 2025:
54 matched bids, 124 spent picks and 48 leftover picks (2026 has no recorded count yet). The parser refuses the whole page when:

- a spent pick is not the board's own record of a pick spent on that nominee with the same points,
  holder, original club, original number and label;
- a points-used pick is listed by no matched bid, or by two;
- `pointsUsed` is stated without spent picks, or the reverse (five 2025 bids state neither: the
  club held no pick to spend);
- the spent picks hold fewer points than `pointsUsed`, or their excess is not exactly the points of
  the one leftover pick of that bid that carries points (2021 Sam Darcy: 2,024 spent, 1,889 used,
  135 in the Bulldogs' leftover pick 61); or
- a leftover-points pick does not name exactly one matched bid it was created from.

An empty route means the board prints none, never that the pick did not move. A leftover-points
pick's route is not printed. Footyinfo club and player names need their own `footyinfo` identity
resolutions before reconciliation can use the rows. Reconciliation reads the `draft_selection`
claims as a second provider for a selection now. Nothing reads `draft_board_pick` claims yet: using
routes to link onward hops, and passed or removed picks as not-used evidence, is a reconciliation
change of its own.

Capture Draftguru national-draft selections for 2022 to 2024. Each `--season` is the exact page
`https://www.draftguru.com.au/years/<season>`, parsed by the national-only parser
(`draftguru-national-year-page/v3`; v4 for the 2011 to 2016 pages, v6 for the 2000 to 2010 pages, which also emits their pre-season and rookie rows, v7 for the 2026 page), which keeps national selections and counts every other pathway
as excluded, and records each selection's access category from the page's category cell. An
unreviewed category is an `unsupported_row` issue. It is never the general `draftguru-event-year` year-page parser:

```sh
AFL_OUTCOMES_DATABASE_URL='<loopback-outcomes-database-url>' \
AFL_TRADE_EXTERNAL_USER_AGENT='Statly private evaluation (contact: <owner-contact>)' \
npm run outcomes:sources:capture-local-external -- \
  --artifact-root '<durable-artifact-root>' \
  --capability draftguru-national-year-page \
  --season 2022 --season 2023 --season 2024
```

Capture one named Draftguru trade page, for
example the 2020 Jeremy Cameron trade (the season comes from the URL and must fall inside the
authority's range):

```sh
AFL_OUTCOMES_DATABASE_URL='<loopback-outcomes-database-url>' \
AFL_TRADE_EXTERNAL_USER_AGENT='Statly private evaluation (contact: <owner-contact>)' \
npm run outcomes:sources:capture-local-external -- \
  --artifact-root '<durable-artifact-root>' \
  --capability draftguru-trade-detail \
  --url https://www.draftguru.com.au/trades/2020-jeremy-cameron
```

Repeat `--url` to capture several trade pages sequentially in one run. Capture a season's links from
the `/trades` index with `--capability draftguru-trade-index --season 2020`, adding
`--from-season <year>` to bound a wider range. Use the exact detail URLs the staged index emitted;
slugs may contain an apostrophe literally or as `%27`.

Each completed page prints one JSON line with `status` (`staged` or `not_modified`), the capture,
artifact and batch IDs, `evidenceCount`, `issueCount` and `idempotentReplay`. A nonzero `issueCount`
means parser issues were staged with the batch; review them before using the batch. A reviewed
Official AFL page that no longer matches its reviewed structure yields no session claim and fails
with `EMPTY_EVIDENCE`; nothing is finalized for it. The run stops at the first failure and does not
attempt later targets. Failure diagnosis:

- `AUTHORITY_MISMATCH: No effective … decision` — the decision for that capability and season is
  missing, pending, not yet effective, withdrawn or for another environment. Check the Gate ledger;
  do not edit it to make capture pass.
- `AUTHORITY_MISMATCH` naming the provider, parser, pacing, cache, retention or
  `provider-egress-control` evidence — the recorded rights are not the narrow authority this runner
  enforces. A changed authority needs a new owner decision, not a runner change.
- `Gate 0A no longer admits …` or `SOURCE_NOT_AUTHORIZED` — the authority changed or expired between
  loading and capture, or its terms or revalidation time passed.
- `The recorded … authority is limited to seasons …` or `INVALID_SCOPE` — the URL, season or
  capability is outside the approved scope; nothing was fetched.
- `ADMISSION_EXHAUSTED` — another local run holds the provider lease. Wait for it to finish.
- `REQUEST_COOLDOWN` — the same page was fetched within the reviewed cache period. Nothing was
  fetched; use the earlier capture or retry after the printed time.
- `Local capture admission is locked by another run` — a lock file survived an interrupted run.
  Confirm no capture process is running, then delete only the named `.lock` file.
- `… capture returned unexpected status …`, an unsupported content type or an oversized response —
  the provider response was refused; no bytes or receipt were retained for it.
- `CUSTODY_MISMATCH` or `READBACK_MISMATCH` — the artifact root does not hold the bytes the database
  custody row describes. Stop and restore the matching root; never overwrite retained bytes.

A retained capture plan keeps the parser version recorded in each capture's execution receipt.
Official AFL captures made under an earlier, previously authorised version of the same pinned parser
remain valid retained targets after the parser advances; PostgreSQL still re-authenticates each
receipt against its own recorded rights and decision. New captures always require the current parser.

### Reconciling provider claims

1. Reconcile field by field, not by global provider priority or majority vote. Transaction identity,
   directed transfer, pick entitlement/custody, draft selection and player identity each have their own
   evidence rule.
2. Preserve all parties in a multi-party transaction. A transfer must name sender, receiver, asset and
   effective/knowledge time. Pick lineage must connect the traded entitlement to later renumbering and
   the final exercised selection without counting the entitlement and selected player twice.
3. Mark each accepted fact `single_source`, `corroborated`, `disputed` or `unresolved` and retain exact
   supporting and contradicting source claims. Disagreement blocks only the dependent facts and
   valuations; it must not erase unrelated accepted evidence.
4. Never resolve a player, club, event or pick by display-name equality. Use provider-native IDs and
   governed temporal aliases; route ambiguous matches to review.
5. Require complete source-row accounting and conservation of directed assets before a factual
   candidate may close. Any unexplained P0/P1 delta blocks release.

### Freezing and retiring the workbook baseline

The workbook may be used once as a private migration oracle. It must not supply public preview grades,
remain on a runtime read path or become a recurring import:

1. Record its exact digest, source date, row/sheet counts and parser version without copying its path or
   contents into Git or logs.
2. Freeze one shadow-comparison report keyed by stable sourced event, party, asset, entitlement,
   selection and acquisition identifiers. Treat workbook `Expected`, `Actual` and letter-grade cells as
   non-authoritative evidence only.
3. Classify every difference as approved correction, scope/coverage difference, parser drift, identity
   ambiguity, unresolved lineage or unexplained. Require 100% input accounting and zero unexplained
   P0/P1 differences before cutover.
4. After the first reviewed sourced factual release and rollback rehearsal, record workbook retirement,
   remove the workbook loader and development projection from runtime composition, delete public
   spreadsheet/export language and keep only minimal non-runtime golden fixtures needed for parser or
   reconciliation regression tests.

No operator procedure after retirement may require the original XLSX. Corrections arrive as new
provider captures, reviewed resolution decisions and superseding releases.

### Staging fitzRoy provider observations

The AFL Tables, Footywire, and Fryzigg player-stat policies are approved. Deployed capture is
available only through the composed command boundary after its exact current field manifests and Gate
0A records are loaded for the target `non_production` or `production` environment, durable custody is
provisioned for that same environment, and the attested executor/decoder/egress boundary plus
provider-keyed distributed admission are active. Fixture verification does not satisfy those runtime
controls or grant authority to either deployed environment.

1. Prepare one reviewed JSON input containing the exact field manifest for each of
   `afl-tables-player-stats`, `footywire-player-stats`, and `fryzigg-player-stats`, the retained terms,
   authority, and egress-policy artifact IDs, finite effective/expiry/revalidation times, the explicit
   `non_production` or `production` Gate environment, and the accountable reviewer. Each environment
   owns an independent decision key and version history; neither may supersede the other. Record it with
   `npm run outcomes:sources:record-approved -- --input <reviewed-json-path>`. The command requires an
   explicit `AFL_OUTCOMES_DATABASE_URL`, atomically CAS-appends all three source-rights/Gate records in
   one transaction, reloads and authenticates the ledger, emits only stable IDs, and never treats one
   provider's fields as another provider's authority. A failure commits none of the three approvals.
2. Prepare one reviewed season-ingestion JSON envelope containing the exact target-environment Gate request,
   direct capability capture request, approved field-map ID and body, and factual `effectiveAt`. The
   Gate and capture sections must name the same capability, competition and season. Run it only from
   the pinned ETL job image with
   `npm run outcomes:sources:ingest-fitzroy -- --input <reviewed-season-json-path>`. The command parses
   the injected deployed configuration, rejects a Gate environment or environment-specific decision
   key that differs from `AFL_TRADE_CAPTURE_ENVIRONMENT`, resolves current rights and the Gate ledger
   from the isolated PostgreSQL database, admits provider/capture keys through Redis, calls the
   reviewed HTTPS egress
   endpoint, verifies its Ed25519 receipt, writes exact raw and metadata bytes to separate KMS-backed
   custody profiles, constructs the source snapshot, persists the source capture, decodes the retained
   RDS and stages every row. It emits only stable capture/snapshot/run IDs and status; it never emits raw
   source bytes or secrets. Never decode a local path or separately downloaded provider file.
3. Inject every required runtime value explicitly: `AFL_TRADE_CAPTURE_ENVIRONMENT` set to exactly
   `non_production` or `production`, `AFL_OUTCOMES_DATABASE_URL`,
   `AFL_TRADE_CAPTURE_REDIS_URL`, `AFL_TRADE_FITZROY_EGRESS_ENDPOINT`, its bearer token and public-key
   JSON, exact egress-policy evidence IDs, object region/bucket/prefix/KMS/repository and infrastructure
   evidence, permitted residency jurisdictions, exact R 4.5.1/renv-lock/image identities and Rscript
   path, plus bounded capture/decoder/source/diagnostic/row/field/cell/output/retention limits. The
   configuration parser rejects absent values, non-HTTPS egress, invalid digests, duplicate evidence,
   and zero or unbounded limits. Do not reuse the web runtime's fantasy database or credentials.
4. Require the deployed executor's signed egress receipt to match the exact provider, capability,
   invocation digest, returned RDS and diagnostics bytes, pinned runtime image and lock, reviewed
   request/burst/cache policy, and egress-policy evidence. Retain it through the capture receipt v2
   metadata-custody binding. The Redis lease coordinates provider-wide concurrency and capture-level
   cooldown; the attested egress boundary must pace fitzRoy's internal upstream fan-out.
5. After capture, reload the durable ledger and rights artifact and re-evaluate Gate 0A at snapshot time.
   The effective decision must still be the exact decision recorded in the capture receipt. Expiry,
   withdrawal, or a successor decision stops snapshot construction and staging even when retrieval
   already succeeded.
6. Run `decode_fitzroy_capture.R` in the pinned image with networking disabled and explicit row, field,
   cell, cell-byte, output-byte, and timeout limits. Verify its R, lock, and image identities.
7. Compare the decoded ordered field descriptors with the capture diagnostics fingerprint. Unsupported
   classes or attributes, changed field order, warning-bearing captures, digest drift, or a decoded
   row count different from the authenticated diagnostics count fail closed.
8. Select a reviewed field map for the exact capability, invocation-argument digest, competition,
   schema fingerprint, and season range. The current unsuperseded review decision must bind the exact
   map digest. There is no default or name-guess fallback.
9. Confirm the capture-to-staging portion persisted source custody/attempt/snapshot authority,
   reload the exact RDS object from immutable storage, decode, normalize, and persist one
   content-addressed normalization run bound to the decoder digest, normalizer version,
   field-map interpretation, and ordered staging-package digest. Every decoded row, including invalid
   rows, must be present. Match, player, metric, and achievement interpretations remain unresolved
   candidates; identity-only rows carry no match or metric claims; `publicationEligible` is false.
10. Finalize the run only after row, identity, match, metric, achievement, and issue counts reconcile.
    Confirm the capture-season foreign key holds and no canonical, public, or fantasy table changed.
    The database rejects unfinalized commits, later child inserts, and later capture-scope expansion. An
    exact retry is the same run; a conflicting retry is an incident.
11. Keep missing, NaN, infinities, and ambiguous provider zeroes distinct. Do not calculate games, infer
    no-vote or no-award facts from absence, or approve name-only identity or match fallbacks here.

### Rehearsing the source-independent fitzRoy factual path

Run `npm run test:outcomes:int` before any separately reviewed non-production provider execution. The
supported command provisions its own loopback-only PostgreSQL 16 container, applies the complete
ordered outcomes migration history to isolated schemas, runs the fitzRoy factual rehearsal with no
network/provider access, and removes the exact container afterward. Do not provide a live source,
shared database, checkout `.env`, protected fantasy database, or `prisma/dev.db` to this rehearsal.
Before any mutation, the rehearsal requires `current_database()` to be `statly_outcomes_test` and
`current_schema()` to match its generated `afl_fitzroy_factual_rehearsal_<pid>_<time>` identity. A
wrong schema fails closed and the real-PostgreSQL oracle proves it leaves zero competition rows.

The rehearsal uses one deterministic `non_production` Footywire-through-fitzRoy envelope and must
prove all of the following on real PostgreSQL:

1. Gate 0A, per-environment custody, the attested capture receipt, retained RDS decoding, the exact
   reviewed field map, and normalization all bind to the same capability, competition, season, and
   source-field set.
2. One decoded player-stat row produces exactly one staged row and zero normalization issues. The
   reviewed player and club namespaces, evidence, assignments, and current resolution heads are
   environment-specific and durable.
3. Row accounting is exhaustive: the one staged row produces one source-fact batch, one measured
   goals fact, one factual-reconciliation run, one reconciled goals result, and one current factual
   head. Missing evidence is never coerced to zero.
4. An exact rerun returns the same capture, normalization, fact-batch, factual-run, and private
   candidate identities with an idempotent replay receipt. Changed decoded evidence under the same
   capture and field-map identity fails closed and adds no accepted normalization run.
5. Candidate construction remains private and non-authorizing. The rehearsal persists no factual
   release candidate, release manifest, projection, registry event, active pointer, valuation output,
   or fantasy record; the release registry remains at revision zero.

The private-candidate checks remain a prerequisite, not the end of the local rehearsal. The same
disposable command now also exercises a release-specific test that:

1. promotes the reviewed identity, match, appearance, goals and games facts into two separate sealed
   factual-release candidates without mutating the original staged capture;
2. registers, validates, approves and activates a baseline release, then repeats that governed path
   for a replacement release with generation-specific capture, event, asset and spell-version
   membership;
3. verifies the read service, `/api/draft-trades/outcomes`, archive page, persisted projection, six
   view artifacts, and release-pinned JSON, CSV and structurally validated OOXML exports all resolve
   the replacement release and projection;
4. revalidates and activates the superseded baseline as an explicit rollback, withdraws that active
   baseline and proves the public selector reports `no_active_release` with no fallback, then
   revalidates and activates the replacement as explicit recovery; and
5. authenticates the complete append-only 15-event registry history and leaves the recovered
   replacement active only inside the disposable schema.

The restore-specific test then creates a custom-format `pg_dump` with the PostgreSQL 16 tools inside
that same harness-owned container, closes the application pool, destroys the exact generated schema,
and proves `to_regnamespace` can no longer resolve it. A single-transaction `pg_restore` recreates the
schema from the dump. Fresh connections must reproduce the exact sealed-candidate rows, 15-event
registry, active release and projection, service result, API response content, archive-page response,
and authenticated JSON, CSV and OOXML exports observed before destruction. The harness supplies only
its parsed immutable container ID to the test process and removes that exact container afterward.

Record the exact commit and command output in the delivery checkpoint. A later code-only change
requires a fresh exact-commit run. This remains local `non_production` engineering evidence. It uses
no network or live source, creates no hosted or billable resource, grants no reviewer or production
authority, and does not satisfy real-source custody, hosted durability or hosted backup/restore,
alerting, scheduling, deployment, or production-activation requirements.

### Retaining private AFLCA coaches-vote evidence

This optional local command performs live upstream retrieval. Run it only after the product-owner
source decision is current, against the authenticated disposable loopback outcomes database, with the
pinned fitzRoy image and private artifact root:

```sh
export AFL_OUTCOMES_DATABASE_URL='postgresql://<local-user>:<local-password>@127.0.0.1:<port>/statly_outcomes_test?sslmode=disable'
npm run dev:outcomes:authenticate

IFS= read -r STATLY_LOCAL_OUTCOMES_RUNTIME_NONCE < .statly-local/afl-trade-outcomes-runtime-nonce
export STATLY_LOCAL_OUTCOMES_RUNTIME_NONCE

npm run dev:outcomes:stage-scoped-aflca-coaches-votes
```

The command derives each requested round set from the current retained AFL Tables home-and-away match
universe, then retains one authenticated private scoped capture for each season from 2021 through
2025 and reuses exact finalized captures on retry. It executes the content-addressed Statly patch to
the verified fitzRoy `1.7.0` source, retains `Award.Scope=home_and_away` on every row, and reconciles
every returned match before review. Completion requires all 1,017 requested matches and exactly 30
coaches votes per match; the scoped capture contains 6,655 vote rows. A player vote becomes a training
fact only when its recorded name and club resolve exactly inside that reviewed match lineup or an
exact retained identity mapping applies. Other vote recipients remain in the conserved match total
but are retained as unresolved and receive no identity or fact approval.

Six provider match exceptions require exact retained reviews: four 2023 round-five rows reverse the
home/away order, while the Brisbane–Geelong and Gold Coast–Essendon Opening Round matches are labelled
as rounds 4 and 25 respectively by the 2025 AFLCA source and round 1 by AFL Tables. The reconciler has
no unordered, season-only, shifted-round, or other fallback. An unreviewed exception fails closed, and
every supplied review must be used by retained source rows.

Two 2025 vote rows are absent from the current AFL Tables player-match rows. They may resolve only
through the retained human-reviewed mappings for historical AFL Tables player `12576` (Jack Graham)
and `12712` (Jack Ross). The mapping decision, historical seasons, recorded names, recorded clubs and
target AFLCA identity are content-addressed into each affected identity review. The reconciler does
not infer a new club identity from display-name equality, and any unreviewed or unused mapping fails
closed.

The scoped source policy permits the reconciled `Coaches.Votes` field for private local
non-production feature construction and model training. Season, round, club and player-name fields
remain reconciliation evidence rather than model features. The command does not promote transaction
facts, admit a model dataset, execute a model, or grant publication authority; those remain separate
governed boundaries. Public display, public derived output, redistribution, production activation
and fantasy use remain prohibited.

The retained 2026-09-02 rehearsal contained 6,854 rows. Normalization quarantined 6, 12, 16, 32, and
48 rows in seasons 2021 through 2025 respectively. Those row counts are diagnostic evidence, not a
completeness threshold. The deeper stop condition is structural: the upstream function combines the
home-and-away and finals award requests from round 19 without retaining award scope, and excludes
non-finals rounds above 23. Some ambiguous rows still contain integer-looking values, so filtering
only decimal text is prohibited. Do not use these normalizations for #574, even after identity review.

The older `dev:outcomes:stage-aflca-coaches-votes` command remains a negative-evidence rehearsal. Its
ambiguous normalizations and superseding map rejections must remain retained and must never be
relabeled. Only the new scoped capability, field map, Gate receipts and reconciliation evidence may
feed the #574 training path.

### Inspecting the governed five-season workbook evaluation

Migration `0081_corrected_local_review_lineage` is an intentional one-time boundary for this
development-only lane. If the database already contains review decisions under the superseded
historical evidence digest, migration deployment stops with
`Corrected local review lineage requires a fresh disposable database before review`. Do not edit,
delete, or relabel those append-only decisions in place, and never apply this procedure to a shared or
hosted database.

Keep the old disposable database and its local artifact roots offline and read-only. The corrected
Gate lineage cannot be reconstructed from retained artifact bytes: its capture execution receipt must
bind the corrected decision that existed before retrieval. There is therefore no authenticated
retained-artifact import and no supported in-place upgrade. The current-evidence coordinator can
create the replacement seven-capture chain, but only after the Gate decisions, source-rights records,
and exact field-map reviews have been separately authorized and retained. It never relabels an old
artifact or creates a review decision. Do not deploy migration `0081` over the superseded database or
attempt the review commands below. Copying, relabeling, or replaying old database rows or artifact
bytes as a new capture is prohibited.

For a separately authorized new retrieval, start a separate empty loopback database named exactly
`statly_outcomes_test`, authenticate its runtime nonce, and deploy the complete migration history.
Use the launcher or ad-hoc valuation command with one stable operation key to enter the coordinator.
Retire the old database only after the new reviewed bundle is current and its capture IDs, artifact
digests, normalization-run IDs, counts, and three rights artifacts have been privately compared with
the preserved evidence record.

The remaining development-only inspection path assumes the replacement provider retrieval was
separately authorized and has completed through its owning boundary. The review commands do not
perform capture or grant factual authority. The replacement disposable database must contain exactly
one governed AFL Tables capture for each completed
season from 2021 through 2025, one separately governed official-AFL current-season player-stat capture
for 2026, and one governed AFL Tables completed-results capture for 2026. Preserve the capture
receipts and local artifact roots; do not substitute workbook values for missing or review-blocked
observations.

Before launch, verify all seven captures have exactly one admitted finalized normalization in the
caller-owned loopback PostgreSQL database named exactly `statly_outcomes_test`, and verify that their
manifests resolve to exactly three source-rights artifacts. Expected staged player-stat coverage for
the six player-stat captures remains 57,621 player-match rows: 9,522 each for 2021 and 2022, 9,936
each for 2023–2025, and 8,769 for official 2026. The seventh capture is the separate AFL Tables 2026
results normalization and is not included in that player-match-row total. A count mismatch, duplicate
season or capability capture, extra or missing finalized normalization, changed field map, unresolved
custody object, rights-count mismatch, or non-loopback database is a stop condition. Do not repeat
provider requests merely to start the UI; the interactive path reads retained PostgreSQL staging and
fails closed when it is absent.

Set the private workbook path and its independently computed SHA-256 only in the invoking shell. Do
not write either value to Git, logs, documentation, or a shared environment file. Then run:

```sh
export AFL_OUTCOMES_DATABASE_URL='postgresql://<local-user>:<local-password>@127.0.0.1:<port>/statly_outcomes_test?sslmode=disable'
npm run dev:outcomes:authenticate
npm run dev:outcomes:review-afl-tables-2021-2025
npm run dev:outcomes:review-official-2026

IFS= read -r STATLY_LOCAL_OUTCOMES_RUNTIME_NONCE < .statly-local/afl-trade-outcomes-runtime-nonce
export STATLY_LOCAL_OUTCOMES_RUNTIME_NONCE

npm run outcomes:modeling:review-local-hpn-field-maps
npm run outcomes:modeling:review-local-hpn-season-universes
npm run outcomes:modeling:calculate-local-private-reviewed-hpn
npm run outcomes:modeling:prepare-local-source-qualification -- \
  --scope afl-men:2025-trades \
  --release-scope public-afl-trades-current
```

Review the exact source-qualification report and the retained reviewed-evidence bundle before making
either private authority decision. If the reviewed result does not justify authorization, stop and
leave the readiness report blocked. An authorized first decision uses `none` as the expected current
decision; a successor must name the exact current decision ID returned by the preceding command.
Never copy these examples into a production environment or treat running them as model-run, Gate 3,
publication, or production approval.

```sh
npm run outcomes:modeling:record-private-evaluation-authority -- \
  --scope afl-men:2025-trades \
  --release-scope public-afl-trades-current \
  --expected-current none \
  --decision authorized \
  --reviewer '<reviewed-local-principal>' \
  --rationale '<reviewed private non-production source-use rationale>'

npm run outcomes:modeling:record-private-reviewed-evaluation-authority -- \
  --scope afl-men:2025-trades \
  --expected-current none \
  --decision authorized \
  --reviewer '<reviewed-local-principal>' \
  --rationale '<reviewed retained-evidence calculation rationale>'

AFL_OUTCOMES_DEV_WORKBOOK_PATH='<absolute-private-workbook-path>' \
AFL_OUTCOMES_DEV_WORKBOOK_SHA256='<verified-sha256>' \
npx tsx Scripts/dev/review-local-workbook-player-identities.ts

npm run outcomes:modeling:inspect-local-valuation-readiness -- \
  --scope afl-men:2025-trades

AFL_OUTCOMES_DEV_WORKBOOK_PATH='<absolute-private-workbook-path>' \
AFL_OUTCOMES_DEV_WORKBOOK_SHA256='<verified-sha256>' \
npm run dev:full:workbook-evaluation
```

The readiness report must retain each missing prerequisite as a blocker. This phase can produce
reviewed completed-season HPN allocations and the right-censored current appearance result; it cannot
produce governed player PAV, pick value, remaining value, club totals, or an overall trade grade
without exact authorized model runs and their required Gate decisions. Missing values remain
unavailable and workbook or synthetic values remain non-factual.

The HPN map review must run before the season-universe review, and both must precede calculation. The
field-map command seals the exact capability, invocation digest, schema and season range. The season
command admits the exhaustive reviewed row universe and preserves unresolved identities as
quarantined rather than silently dropping them. The calculation command then persists one
content-addressed player/team allocation set per completed season and verifies exact retries as
idempotent replays. The workbook identity command is scoped to the pinned private workbook bytes and
authenticates its retained evidence parent; the full-stack wrapper repeats that review safely before
starting the UI.

The authentication command accepts only loopback PostgreSQL named `statly_outcomes_test`, installs a
private runtime nonce, and stores that nonce below the ignored `.statly-local` root. Both staging
entrypoints authenticate it before their first mutation. The review commands perform no provider
request. The historical command checks the pinned 48,769-row five-season evidence digest, records
three local review receipts per row in bounded transactions, and writes the complete-set admission
only after all 146,307 receipts are current. An interrupted run leaves partial receipts dormant. The
official command admits exactly 12 current Sam Flanders rows in one transaction only after recording
12 identity approvals, 12 concluded-match approvals and 12 local reconciled player-match facts; a
changed native entity, match, date, count or goal value fails closed against the pinned digest.

The wrapper pins workbook inspection, then runs the private synthetic-valuation verifier before it
starts any web process. The verifier must report the workbook trade count as `scenarioReadyTrades`,
report finite numerical party views, keep `publicationEligible` false and find no unavailable trade.
It exercises local calculation only: it does not read PostgreSQL facts, perform capture, create a fact
batch or issue release/publication authority. To rerun just this gate with the same exported workbook
path and digest:

```sh
npx tsx Scripts/dev/verify-local-workbook-synthetic-valuations.ts
```

After the gate passes, the wrapper enables the private reader, selects the local `test_fixture`
public-read adapter rather than hosted `non_production` custody, re-authenticates the caller-owned
database, and starts the canonical full local stack in reuse mode. In that mode the launcher must not
migrate, seed, reset, destroy, or stop the supplied outcomes database. It still owns the disposable
app database, emulators, workers, and web process that it starts. Stop the stack normally; dispose of
the outcomes container separately only after the local evidence is no longer needed.

Sign in through the Firebase Auth emulator as `admin@statly.dev` using the local password printed by
the stack. The private evaluator accepts only that revocation-checked local session; it does not accept
the credential-free development-auth fallback, request host headers or feature flags as identity.
Missing or rejected credentials must return not found before any workbook or outcomes read. Then open
`/dev/afl-trade-evaluation`, select the pinned 2025 workbook, and inspect the Sam Flanders
acquisition detail. The current official evidence must show 12 concluded St Kilda appearances, one
goal, right-censored 2026 coverage, acquisition `2025_0016`, and effective-through 28 May 2026. The
workbook-recorded zero may remain visible only as labelled source input. Missing historical outcomes,
ambiguous zeros, incomplete votes, or unsupported links must remain unavailable in the factual lane;
neither the UI nor a model may invent factual completeness.

Independently, the archive card must say `Synthetic scenario ready` and display each party's net for
all four views. The detail page must show received, given-up and net values for all four views, the
content-addressed scenario and calculation identities, and both `Fabricated test evidence — not real
AFL data` and `Publication prohibited`. A two-party trade must disclose that the sender was inferred
as the other participating club; a multi-party trade must disclose the deterministic fixture transfer
map. These values exist only to make the calculation and UI testable. They are not an answer to a
factual evidence gap, a calibrated trade grade, a provider-derived result or a release candidate.

This page is a private evidence-and-scenario review surface, not the public archive. The sealed factual-release
lifecycle, API/projection/export parity, rollback, no-fallback withdrawal, and recovery proof remain
owned by the immediately preceding disposable PostgreSQL rehearsal. Do not describe staged workbook
projection or a synthetic scenario as an activated public release. Real-data release review, model
calibration and validation, hosted deployment, and production activation remain later procedures.

### Rehearsing the governed private package-evaluation workspace

The governed private workspace is a second, narrower local boundary behind the workbook screen. Its
only application-facing operations are `inspect`, `execute`, and exact `read`. It does not accept
caller-supplied player values, pick values, transfer directions, evidence, timestamps, grades,
generation documents, or operator identities. The concrete local adapter derives the authenticated
operator from the server session and binds one loopback outcomes database to one absolute private
artifact root. The retained generation and every reader document remain `test_fixture`,
non-production, and publication-prohibited.

Before exercising this boundary, verify all of the following:

- `NODE_ENV` is not `production`, development tools and private workbook reads are explicitly
  enabled, and the workbook path and SHA-256 digest identify the reviewed private input;
- `AFL_OUTCOMES_DATABASE_URL` is loopback PostgreSQL named exactly `statly_outcomes_test`;
- `STATLY_LOCAL_OUTCOMES_RUNTIME_NONCE` is the 64-character nonce installed in that same database by
  the current local stack launch;
- `AFL_TRADE_LOCAL_ARTIFACT_ROOT` is one absolute, private, ignored filesystem directory; and
- the signed-in identity is the authenticated local operator. A feature flag, Host header, route
  parameter, JSON body, or development-auth literal is not operator authority.

An inspection uses trusted PostgreSQL time and captures the composite `(valuationScopeKey, tradeId)`
lifecycle head inside one repeatable-read transaction. It retains and authenticates the exact snapshot
and inspection bytes before returning. Current real inspections fail closed with the earliest exact
blocker, which may be `insufficient_data`, `model_not_approved`, or another declared unavailable
reason. Externally approved player and pick model runs and the non-synthetic component draw-set
materialization required to build a complete narrative do not yet exist. Therefore the real workspace
must not construct, activate, rollback, or recover a grade. An unavailable inspection still retains
its exact lifecycle head and short validity window so an authenticated operator can withdraw an
already-active fixture generation or verify its retained reconstruction without positive model
authority. Expired or stale inspections must be repeated; never extend their timestamps or edit
retained JSON.

When a fixture generation is active, open its private detail page through the signed-in archive. The
automatic governed section must show one card and one package grade for every participating club,
one global four-view selector, complete Received and Gave up ledgers, exact package subtraction,
player games/seasons/rate evidence, pick cohort/sample evidence, and expandable labelled lineage.
The page must also display the generation and projection-manifest identities. When current selection
is absent, withdrawn, unauthenticated, or fails artifact authentication, the same section must show an
explicit unavailable reason and no grade or export control. The separately labelled synthetic panel
is never a substitute for this state.

The signed-in exact export is internal transport only:

```text
GET /api/dev/afl-trade-evaluation/{tradeId}/export
```

It is not a documented third-party API. A successful response has `Content-Type: application/json`,
`Cache-Control: private, no-store`, an attachment filename, and the exact generation and projection
manifest IDs in response headers. Hash the downloaded bytes directly and compare that digest and byte
length with the retained export artifact. Do not parse and reserialize the response before comparing
it. A concealed reader, withdrawn generation, missing artifact, changed byte, manifest mismatch, or
reconstruction failure returns no export bytes.

Run the focused deterministic proof with the repository unit configuration, then the real PostgreSQL
proof only against a disposable target:

```sh
npx vitest run --config vitest.config.unit.ts \
  tests/unit/afl-trade-intelligence-governed-private-evaluation-workspace.test.ts \
  tests/unit/afl-trade-intelligence-governed-evaluation-panel.test.tsx \
  tests/unit/afl-trade-intelligence-private-local-workbook-reads.test.ts \
  tests/unit/afl-trade-intelligence-current-valuation-cohort-runner.test.ts \
  tests/unit/afl-trade-intelligence-private-valuation-scheduling.test.ts \
  tests/unit/afl-trade-intelligence-private-valuation-hpn-preparation.test.ts \
  tests/unit/local-workbook-trade-evaluation-page.test.tsx \
  tests/unit/local-private-reviewed-trade-calculation-panel.test.tsx \
  tests/unit/afl-trade-intelligence-private-governed-exact-export-route.test.ts \
  --coverage.enabled=false

AFL_OUTCOMES_TEST_DATABASE_URL='<owned-disposable-loopback-postgresql>' \
  npx vitest run --config vitest.config.outcomes-int.ts \
  tests/outcomes-integration/afl-governed-private-evaluation-lifecycle-postgres.test.ts \
  tests/outcomes-integration/afl-private-evaluation-batch-postgres.test.ts \
  tests/outcomes-integration/afl-private-valuation-scheduling-postgres.test.ts \
  tests/outcomes-integration/afl-private-valuation-capture-binding-postgres.test.ts \
  tests/outcomes-integration/afl-hpn-pav-projected-input-postgres.test.ts \
  tests/outcomes-integration/afl-private-valuation-hpn-preparation-postgres.test.ts
```

The provisioned integration command is permitted only when the caller owns the disposable database.
The proof applies the complete forward migration history, retains dormant artifacts before compare and
swap, activates and exactly replays a seeded ready fixture, inspects and withdraws it through the real
workspace, verifies the exact withdrawn generation without reactivation, rejects unavailable recovery
and rollback, rejects mutation of append-only receipts, and proves the composite scope key prevents
cross-scope reads. Remove only the container/schema and artifact directory created for that run.

### Refreshing private factual authority

The automatic launcher and ad-hoc valuation command now enter the current-evidence coordinator before
private factual refresh. The coordinator owns exactly these lanes: AFL Tables player statistics for
2021–2025, official AFL player statistics for 2026, and AFL Tables results for 2026. It requires the
separately retained current Gate/source-rights and field-map review authority before provider access.
It never creates those decisions.

Inspect a completed or exhausted dispatch through its append-only evidence result:

```sql
SELECT stable_operation_key,state,stage,cause,result_json
  FROM outcome_current_valuation_evidence_orchestration_operation
 WHERE scope_key = $1
 ORDER BY completed_at DESC
 LIMIT 1;
```

`capture_authority`, `capture`, `normalization_authority`, or `normalization` identifies the exact
provider boundary to repair. `reconciliation_authority` with `missing` means the seven finalized
normalizations are retained but the required human provider review sets are not yet current. Run the
five-season and official review commands in the preceding inspection procedure. Do not manually run
an out-of-band provider capture. Then intentionally enqueue a new outer operation key; the
coordinator will freshly observe all seven sources and reuse an effective normalization only when the
raw bytes and complete governing-authority digest are unchanged. Inspect the two identities directly:

```sql
SELECT source_key,observed_capture_id,effective_capture_id,normalization_run_id
  FROM outcome_current_valuation_evidence_orchestration_stage_receipt
 WHERE stable_operation_key = $1
 ORDER BY source_key;
```

Different observed and effective capture IDs are expected for unchanged evidence. If the operation then returns
`reviewed_authority` / `review_required`, review the assembled source qualification and use the
private reviewed-evaluation authority command to authorize or reject its exact bundle. Enqueue a
third new outer operation key only after that human decision. The next coordinator operation observes
the sources again, reuses unchanged effective normalization custody, and may enter private factual
refresh.

The local receipt signer is durable private runtime state at
`<AFL_TRADE_LOCAL_ARTIFACT_ROOT>/current-valuation-evidence/egress-signing-key.pem`, with mode
`0600`. Preserve that key while any retained non-fixture source snapshot may need to resume after a
restart. If it is lost, those receipts can no longer be authenticated: the next new outer operation
can freshly capture and sign new receipts with a replacement key, but an exact resume that still
depends on retained source work signed by the lost key must fail at `normalization_authority` /
`unauthenticated` and remain terminal. Enqueue a new outer operation key to perform a fresh capture
under the currently governed source and field-map authority; a new human review is required only
when that capture changes the reviewed evidence or its governing authority. Never copy the key into
Git, an environment file, logs, or shared storage. The configured artifact root must be absolute.
Startup rejects a signing key that is a symlink, non-regular or multiply linked, owned by another
user, or not exactly mode `0600`.

An unavailable outcome is terminal for its derived evidence stable key. Reusing the same outer
operation key is exact replay and must not be used to continue after a human authority transition.
Using a new key after review is deliberate continuation, not a transport retry. A superseded review
set returns stale; malformed authority returns unauthenticated; normalized/reconciled custody drift
returns mismatched. None of these states authorizes public release, publication, production, model
training, or redistribution.

Current Valuation Refresh accepts a valuation scope, trigger, and stable operation key. Reuse the same
stable key after a timeout or lost response; exact replay returns the committed receipt. Never invent a
new key merely because the caller did not receive the first response.

The factual stage may return `factual_refresh_complete` with `advanced` or `already_current`. It may
instead retain `unavailable` with `source_authority_missing`, `source_authority_stale`,
`source_authority_mismatched`, or `source_authority_unauthenticated`. Treat these as source-governance
failures: inspect and repair the admitted capture, finalized normalization, reconciliation review,
custody, or rights authority. Do not retry them as transient worker failures; retry and lease policy is
owned by the dispatch recovery boundary.

The coordinator durably retains `source_authenticated` and `candidate_composed` receipts before its
terminal compare-and-swap. Reusing the stable operation key after loss at either boundary resumes the
retained receipt. The composed candidate retains and binds a canonical normalized/reconciled custody
snapshot separately from the reviewed bundle identity. That snapshot includes one exact finalized
normalization run per admitted capture and the reviewed reconciliation sets. The composition receipt
also binds the predecessor private-factual head; if a later candidate advances first, the older
receipt fails its compare-and-swap instead of reactivating stale custody.

An advancement changes only `outcome_current_private_factual_authority`. Verify that
`outcome_active_release` and the publication registry are unchanged. The reviewed sources prohibit
public display and redistribution, so this operation is not authority to register, activate, export,
or serve a factual release. Prepared-v3 and private batch heads remain unchanged until their separate
coordinators complete.

After factual completion, the model-evidence stage captures the current model-pair revision, derives
the player observation and pick benchmark inputs from that exact factual candidate, and invokes the
existing governed execution and qualification boundaries. Reuse the same content-addressed operation
after acknowledged loss. `qualification_failed` is retained evidence, not a transient retry signal;
the previous model pair remains current and prepared-v3 must not run. `stale_authority` requires a new
outer refresh from current factual and model heads. A successful result records the exact two runs,
qualification, qualification work, and Gate 3 decisions and advances current model authority once.

For a claimed dispatch, the model-evidence composition first loads terminal orchestration evidence
through `load_outcome_current_valuation_evidence` using that exact request ID and requires its
downstream operation to be the factual operation supplied to Current Valuation Refresh. The runtime
role must not query the orchestration table directly. It rechecks the current private factual head and
invokes `load_outcome_private_valuation_dispatch_request_for_claim`; do not invoke the model pair from
a factual operation alone. Governed HPN preparation supplies the exact factual output and HPN
calculation. Before either component runs, verify that factual output's normalization run is a member
of the exact private candidate's retained normalized/reconciled custody. The existing pair coordinator
then owns player/pick component retention, pair acceptance,
qualification, restart replay, and failure classification. The dispatch attempt remains the only
retry count and is capped at three persisted transient attempts.

Only `qualified`, `already_qualified`, or `qualification_failed` may be projected into the current
model-evidence commit boundary. Projection repeats the factual-output ancestry and claim checks and
reads the exact pair-bound qualification plus both retained native validation records. A passing
projection must also be the current governed pair and must name its exact qualification work and both
Gate 3 decisions. A failed projection reads its failure codes from the retained qualification and
leaves the current pair and revision unchanged. The factual output and candidate custody are immutable;
the serializable compare-and-set transaction repeats their mutable orchestration,
current-factual-head, and live-claim fences before it may insert. A claim that expires after
preparation cannot commit, while an already-retained replay remains immutable and idempotent. Treat
missing or mismatched ancestry as unavailable authority; never rebuild terminal evidence from
caller-provided identifiers.

### Operating automatic local private valuation

When the outcomes database has a registered local store, `AFL_TRADE_LOCAL_ARTIFACT_ROOT` must be
that store's root. On `statly-grading-1` that is the root registered for `statly-grading-1-artifacts`
(`SELECT root_locator FROM outcome_artifact_store`). The worker, the ad hoc
valuation command and provisioning then write private evaluation artifacts through the store, so
each custody row records its location. That includes the qualification an automated Gate 3
decision cites, which migration 0253 requires to be located. Any other root is refused at
startup. A database with no registered store keeps the plain local repository.

The local full-stack launcher starts one backend valuation worker. It authenticates the exact loopback
`statly_outcomes_test` runtime nonce and private artifact root, performs startup catch-up, and then polls
durable dispatch work. The schedule is Monday 19:00 in `Australia/Melbourne`, calculated as a calendar
occurrence rather than a 604800-second interval, so daylight-saving changes do not move the local time.
Startup discovers only scopes with an exact current private factual head or current prepared-v3 head,
unions duplicate scopes, and coalesces missed weeks to the latest occurrence. It does not accept an
arbitrary scope. A newly committed qualified model pair also enqueues immediate work. Each claimed
dispatch first runs the seven-lane current-evidence coordinator and may advance only the private factual
head. An unavailable evidence result completes that dispatch as exhausted rather than retrying it as a
transient failure. After qualified current-model evidence
exists, the private prepared-v3 coordinator can authenticate that retained evidence and the exact
dispatch ancestry, construct the existing valuation-input bundle and trade manifests, register one
immutable prepared generation, and compare-and-swap the private prepared head. When that exact private
prepared head already exists, the deployed worker now carries the same live dispatch claim into the
exhaustive cohort and final atomic batch activation. The worker still does not compose factual-output,
HPN, model-evidence, and prepared-v3 construction in its production runtime. Do not describe the
repository as automatic raw-data-to-recalculation until those upstream adapters are composed and the
genuine clean-checkout rehearsal below passes.

Run private preparation only while holding the request's current live claim. The operation validates
the current private factual head, reviewed evidence decision and bundle, normalized/reconciled
custody, factual output, finalized HPN calculation, native player/pick validation evidence, governed
runs, qualification work, distinct Gate 3 decisions, current model revision, valuation bundle, and
expected prepared revision. Do not reconstruct that authority from caller-provided IDs, query raw
reviewed evidence from the runtime role, or substitute the public active release. Claim IDs and lease
tokens are transient fences and must not appear in the retained operation or prepared set.

The replay check must call the lightweight valuation-input-bundle selector and match its exact
content-addressed ID against retained operation custody. It must not load or reconstruct the bundle
artifact on an unchanged replay. A different selected ID is a changed input: construct a new
generation and require its full bundle evidence to match the selected ID before registration.

After an acknowledged loss, reclaim the same dispatch through the existing dispatch ledger and call
private preparation again. A valid replacement claim returns the exact retained `already_current`
generation without running HPN/model preparation or reconstructing trades. Inspect retained custody
with:

```sql
SELECT operation.operation_id,operation.dispatch_request_id,
       operation.current_model_evidence_operation_id,
       operation.valuation_input_bundle_id,
       operation.expected_prepared_input_revision,
       result.prepared_input_set_id,result.head_revision
  FROM outcome_current_valuation_cohort_operation operation
  LEFT JOIN outcome_current_valuation_cohort_operation_result result
    ON result.operation_id=operation.operation_id
 WHERE operation.preparation_authority='qualified_current_model_evidence'
   AND operation.dispatch_request_id='<private-valuation-dispatch:64-hex>';
```

One successful request and prepared revision must resolve to one operation and one result. A missing
row means capture did not commit; an operation without a result is resumable retained capture; an
authority mismatch or expired/reclaimed claim must fail closed and leave the prior prepared head
current. Do not manually insert a result or update append-only operation history. Private preparation
must leave `outcome_active_release` and all public model/valuation publication pointers unchanged.

The exhaustive cohort capture retains preparation, current-model-evidence, dispatch, factual-output,
HPN-calculation, model-operation, qualification-work, and model-pair ancestry, but never the claim ID
or lease token. A replacement live claim for the same request can therefore resume the same durable
cycle. Final activation calls only the dispatch-fenced database wrapper, which authenticates the
current claim both before and after compare-and-swap. The older public/release-backed activation path
rejects private prepared-v3 targets. An expired, reclaimed, mismatched, or superseded claim returns
stale authority and leaves the prior batch head readable; do not update the batch head directly.

### Clean-checkout genuine rehearsal blocker

For a populated disposable local database, run `npm run outcomes:valuation:inspect-local` with the
existing `AFL_OUTCOMES_DATABASE_URL` and `STATLY_LOCAL_OUTCOMES_RUNTIME_NONCE` supplied through the
local launch environment. Do not print connection credentials or the nonce. The connection must name
the loopback `statly_outcomes_test` database and contain no query options or fragment. The command
authenticates runtime identity and reads inventory within one repeatable-read, read-only transaction;
it neither provisions another database nor dispatches valuation work. Its JSON has purpose
`existing_database_inventory`, `rehearsalExecuted: false`, and the existing inventory-only assessment.
A successful exit means the inventory read succeeded, even when its state is `blocked` or
`inconclusive`. Errors emit no inventory receipt and exit with code 1.

Retain these JSON receipts outside Git alongside the corresponding persistent database/artifact
checkpoint, for example under `~/Documents/Statly/2025-trade-grading-data/receipts/`. An inventory
receipt is not a database backup or restore proof. Its acquisition counter counts registered spells
starting in the selected season; it does not enumerate the authenticated cohort's required spells
over the evaluation horizon or establish historical 668/668 coverage. Authenticate the exact cohort
and compute that requirement separately. The `preflight-genuine-local` command remains an
empty-database bootstrap smoke check, not an inspection of this populated runtime.

### Provisioned genuine composition acceptance

`npm run outcomes:valuation:provision-and-dispatch-local` is the acceptance command for the local
private valuation composition root. With no local launch environment it provisions and owns one
disposable loopback PostgreSQL container, applies the complete migration history, installs its own
runtime identity nonce and never prints it, then inspects and composes the declared scope. With
`AFL_OUTCOMES_DATABASE_URL` supplied it instead requires that admitted loopback `statly_outcomes_test`
database and its exact `STATLY_LOCAL_OUTCOMES_RUNTIME_NONCE`, refuses any other host, database name,
query option or fragment, and provisions nothing. Either way it writes no shared authority, dispatches
nothing public, and accepts no arbitrary scope: `--scope` is limited to `afl-men:2025-trades` and
`afl-men:2026-trades`, and the default is `afl-men:2025-trades`.

```sh
npm run outcomes:valuation:provision-and-dispatch-local
npm run outcomes:valuation:provision-and-dispatch-local -- --scope afl-men:2025-trades
```

The command prints exactly one JSON receipt with purpose `genuine_composition_acceptance`,
`databaseOrigin`, the scope, `constructionState`, `qualificationGranted: false`, and either the named
`blockerCodes` and `blockers` or the retained dispatch request id and terminal result. Exit code `2`
means the scope was inspected and blocked by named authority, `1` means the acceptance run itself
failed, and `0` means the chain composed and a private batch reached a terminal state. Retain receipts
outside Git alongside the corresponding persistent database/artefact checkpoint; never retain the nonce.

`blockerCodes` is the composition root's stable vocabulary. Each code names reviewed authority the
scope must supply, or the one composition owner that does not exist yet; it is never a generic failure:

| Code                                             | Meaning                                                                                                                                                                                                                          |
| ------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `hpn_source_authority_missing`                   | The named `subject.id` source role has no exact reviewed authority for the scope's season. For 2025 that is the `hpn_corroborating_player_stats` lane only, because the completed-results and primary-player-stat lanes resolve. |
| `hpn_preparation_authority_not_declared`         | No reviewed HPN source, factual, method and capture authority was declared, so HPN preparation has no exact inputs.                                                                                                              |
| `construction_selection_not_supplied`            | No reviewed construction selection was declared, so no policy, component run, specification or target was selected.                                                                                                              |
| `construction_selection_field_missing`           | The declared selection omits the named `subject.id` field.                                                                                                                                                                       |
| `cohort_trade_construction_owner_missing`        | No genuine evidence-derived per-trade valuation-input assembly owner exists yet, so the private cohort cannot construct a trade.                                                                                                 |
| `construction_readiness_unavailable`             | The selected inputs could not be assessed at all; the reason names the assessment's own blocker code, such as `calculation_input_package_missing` or `policy_missing`.                                                           |
| `construction_view_incompatible`                 | The named asset and view of the declared valuation case cannot be packaged, and the reason is the assessment's own reason for that asset and view.                                                                               |
| `construction_artifact_not_retained`             | A reference the declared selection names is not in private artifact custody, so it cannot be used.                                                                                                                               |
| `construction_scope_unsupported`                 | The scope is outside the supported `afl-men:<season>-trades` policy.                                                                                                                                                             |
| `cohort_construction_evidence_scope_unsupported` | The local construction-evidence owner is configured for one exact 2025 dispatch and claim.                                                                                                                                       |

A `blocked` receipt is the expected result on an empty or scope-less disposable database, and it is
the honest result until the named authority exists. A receipt that reports `composable` while the
retained parents it depends on are absent is wrong; investigate it rather than trusting it.

The required `afl-men:2025-trades` clean-checkout rehearsal is not currently runnable from the local
command. Treat this as an authority/composition blocker, not as permission to use fixture data. The
provisioned composition acceptance command above now composes the chain and reports each missing
authority by name; it still cannot complete a genuine run. The
current HPN preparation implementation admits both `afl-men:2025-trades` and
`afl-men:2026-trades` through an exact scope-to-season policy. The default local 2025 source resolver
still fails closed until a genuinely reviewed independent corroborating player-stat source, its
retained capture and rights authority, and its reviewed HPN projection are available. On a clean
database, weekly startup catch-up can discover a scope from its exact current private factual head
before a prepared-v3 head exists. The worker still cannot construct that missing first prepared-v3
head because the #571 player-match authority is not a draft-trade factual release: it contains no
genuinely admitted transaction, draft-selection, pick-custody, or pick-realization membership. The
request-bound factual handoff must authenticate that player-match authority together with an
independent genuinely admitted draft-trade release before the shipped HPN, genuine player, genuine
pick, qualification/model-evidence, valuation-bundle/trade-construction, and private prepared-v3
adapters can be composed by the worker.

Migration `0241_hpn_historical_season_map_scope` lets a private governed season PAV input for
AFLM 2011–2024 admit its source-first projected field maps under the season-only scope key
`afl-men:hpn-pav-season-<YYYY>`. Only the projected-map verifier used by the HPN season input build
accepts these keys, and only for the exact season each names. The trade-valuation scope policy and
every valuation consumer are unchanged, so a historical-season map can never be admitted into a
trade valuation.

The admitted-player factual output uses v2 with multiple admitted captures and a dataset/admission
parent. HPN preparation, model-pair input selection, and current-model-evidence ancestry accept that
output only with an explicit request-bound HPN factual binding. The binding retains the exact #571
operation, private factual candidate/revision, approved HPN reconciliation run, input digest and
finalization instant. Its loader reauthenticates the current reviewed authority, player parent, HPN
match/appearance ancestry, and player spell-metric source ancestry on replay. A run selected only by
season, a review-set identifier, or a v3 that merely adds a pick release to v1 is not a substitute.
Pick observations use their own admitted dormant draft-trade release; finalized player membership
cannot be extended with pick records. For v2, prepared-v3 now obtains its target release from an
immutable request-bound cohort selection, not the player release or an automatic substitution of the
pick training release. Historical pick training membership does not establish the complete 2025 trade
universe. `PostgresAflTradePrivateValuationCohortBinding.bind` takes an existing finalized
corpus-factual-lineage admission under the live claim. It authenticates its promotion-backed corpus,
approved dormant release/candidate, source and canonical member digests, exact cutoff, current Gate 2
and source rights, and every transaction's AFLM/2025 membership. Replay rechecks that authority;
foreign-season transactions and withdrawn authority fail closed. Private cohort preparation accepts
the explicit `cohortLineageAdmissionId` selection and retains this binding before construction.
Legacy v1 keeps its original single-release parent. The sequencing module is tested but is not yet
installed in the local worker.

`PostgresAflTradeAdmittedPlayerFactualPreparation.prepare` materializes the existing v2 output for an
already retained dispatch and exact finalized dataset/admission. It uses a claim-gated parent loader
and the existing output-retention validator; replay rechecks the parent and returns the original
content-addressed bytes. It does not enqueue a second request, import sources, admit a dataset, grant
model execution, or publish a release. This adapter is available for composition but is not wired
into the local worker.

`PostgresAflTradePrivateValuationHpnFactualPreparation` composes that adapter with the HPN binding.
Supply exact retained player dataset/admission, factual-operation and HPN reconciliation-run IDs;
its `prepare` method satisfies the existing HPN preparation dependency. HPN checks this authority
before source capture and again in the claim-fenced calculation transaction. It does not provision
those parents or grant missing source rights.

`createLocalAflTradePrivateValuationHpnCapture` supplies the existing HPN `captureSource` dependency
using authorized fitzRoy ingestion, source retention and normalization. Configure exact reviewed
source lanes with their policy-bound capture/staging dependencies; the adapter rejects substituted
authority, wrong scope and incompatible source roles before external execution. The HPN coordinator
still authenticates the live dispatch claim. This adapter neither selects a default 2025 source nor
grants source approval, and is not yet installed in the local worker's full preparation sequence.

`createLocalAflTradeHpnMethodAuthority` loads an already registered non-production method and verifies
its exact retained HTML source bytes. It neither fetches a substitute nor registers a new method.
`createLocalAflTradePrivateValuationQualificationRegistrar` takes one retained policy artifact,
checks it against the accepted operation, derives evidence from the exact native player and pick
validation reports, and uses the existing claim-fenced qualification registration and Gate 3 ledger.
Its automated validation records grant no new source rights, human approval, or model-spend authority.

Fresh prepared-v3 construction still needs evidence-derived per-trade assembly and worker
composition, not replacement bundle or packaging infrastructure. Use
`createPostgresAflTradeRetainedValuationInputBundleConstructor` with the exact retained construction
specification and compatible qualified component runs. Load the sealed target cohort through
`PostgresAflTradePrivateValuationTradeEvidence.load` under the live claim, and pass genuinely derived
inputs to `constructAflTradeAuthenticatedCurrentValuationTrade`. These owners retain/authenticate
their parents; they do not calculate missing forecasts, dependence or realized measurements.

`createPostgresAflTradeRetainedValuationInputBundleSelector` supplies the existing prepared-cohort
selection dependency. Configure the exact retained specification ID and artifact; selection reads
only the matching retained construction under the caller's transaction, including scope, model
evidence, revisions and component runs. It does not construct a bundle during prepared replay.
`createLocalAflTradePrivateValuationConstructionEvidence` supplies the evidence-loading dependency
for one explicitly configured 2025 dispatch and claim. It shares the supplied transaction across
the sealed trade reader, bundle constructor and staging owner; rejects mismatched factual ancestry;
and retains the full release manifest, canonical membership and selected bundle with artifact
custody before returning. Release/membership timestamps remain the release's original creation time,
and cohort trade IDs remain event-version IDs. These dependencies are implemented but not yet
installed in the complete local worker. They do not derive per-trade calculation inputs or grant
source, model or publication approval.

Native player contribution predictions are not the fixed-horizon receiving-spell player-PAV
observations consumed by the explanation materializer. Use
`PostgresAflTradePrivatePlayerPavPreparation.prepare` with the exact request, live claim, reviewed
policy and historical lineage admission. Its authority loader authenticates the independently
admitted historical corpus, spell membership and finalized HPN ancestry, and its private repository
path materializes observations without borrowing the active public release. This implementation
still needs genuine historical inputs and local worker composition. Retained fixture manifests and
relabeled native predictions cannot satisfy that requirement. Calculation packages also require
authenticated component draws and realized contribution ledgers; their constructors validate
supplied parents but do not provide a fresh source assembler.

For historical spell evidence recorded after its prediction year, retain actual recording dates and
use an exactly reviewed `afl-trade-player-pav-policy/v2` with knowledge policy
`retrospective_as_recorded_by_dataset_creation`. The existing preparation and repository path emits
observation-set v2; migration 0116 enforces matching policy, per-row cutoff bindings, full spell
custody and exact calculation dates. Recording and calculation custody must not exceed the admitted
historical corpus cutoff. V1 remains unchanged and cannot accept late-recorded spells. A v2 set is
restricted to fixture/non-production use and cannot be compared under `calculated_by_origin`; use
the explicitly retrospective comparison mode. This is not source admission or model qualification.

Historical HPN source captures require their own explicit input request: set `knowledgePolicy` to
`retrospective_as_recorded_by_input_creation` and supply `knowledgeCutoffAt` together. The existing
input repository produces input-set v3 and retains the actual capture and recording dates. Keep
`effectiveThrough` at the historical event cutoff; capture, normalization, factual finalization and
spell recording must fit within the declared knowledge cutoff, no later than input creation.
Migration 0118 enforces these rules in PostgreSQL. Do not change the cutoff on a replay or omit the
mode to reuse a retrospective input as an older version. V3 is restricted to private environments,
with projected mappings restricted to non-production. Use `loadCurrentFinalizedSeasonInputSet` when
admission needs current source/mapping/factual/identity/spell authority rather than only retained
historical input integrity. This read performs no persistence or PAV calculation and does not grant
training rights. Both v3 mapping paths have focused disposable-PostgreSQL coverage, including a
legacy mapping review successor that invalidates current reads without erasing historical reads.
Migration 0118 also corrects the legacy finalizer's player/club lock-key expression exposed by that
test. This fixture evidence is not a genuine historical admission or the full local rehearsal.

Postseason year contracts have separate entry points: `createAflTradePostseasonPlayerPavObservation`
in `modeling/postseasonPlayerPavObservation.ts` builds observation v3, and
`createAflTradePostseasonValuationCase` in `valuation/postseasonValuationCase.ts` builds case v2.
Both consume the sealed `domain/postseasonYearContext.ts` context. The observation binds an existing
acquisition registration and uses 1/2/3 completed-season histories ending in trade year Y; annual
outcomes retain Y+1 through Y+3, signed PAV, and explicit partial/unavailable states. Full outcome
seasons require full-year certain membership; uncertain boundaries remain partial/unavailable.
A season calculation's coverage timestamp can extend past a player's departure; partial values
remain bound to the receiving spell and an overlapping outcome year. Admission must authenticate
the underlying spell-scoped calculation rows. Year-only context recording must follow the latest
possible trade day; same-year recordings require an evidenced day rather than an invented date.
No missing participation or post-departure zero is invented. The case stores one shared later
assessment for realized, remaining and current views. Actual recording knowledge remains separate
from playing-season eligibility, and an unknown trade date stays null.

These are structural contract builders, not repository materializers or admission grants. Current
release, review, spell, source and finalized-calculation authority must still be resolved by a
version-aware adapter. Coverage artifact references do not themselves prove complete statistics.
Existing observation-set/model and valuation execution consumers reject these versions; do not pass
them off as legacy timestamp-based records. Pre-1998 PAV, future-pick calendar adapters, authenticated
post-departure zeros and numerical execution remain unsupported by this slice.

`modeling/postgresPostseasonCalculationAuthority.ts` supplies the adapter's calculation read:
within the caller's transaction it requires the current scoped head, exact parent and child row
content, retained method bytes, and the existing current-input owner's source/identity/spell checks.
It rejects withdrawn authority without deleting historical calculations and performs no writes or
recalculation. This helper does not establish release/review authority or complete-season coverage;
the full observation/case repository adapter and its persistence checks are still required.

`postseasonMaterializationReview.ts` defines the reviewed private release/trade/spell selection;
the review decision itself remains in the existing review owner. The context reader in
`postgresPostseasonContextAuthority.ts` authenticates that decision, exact release membership,
canonical year/date precision, current registered spell and retained evidence bytes. It uses the
decision's actual recording time and never turns a year-only trade into an exact date. This review
selects an approved private factual candidate; it is neither public release activation nor Gate 2
scientific admission.

`postgresPostseasonCoverageAuthority.ts` authenticates a current reviewed expected match set against
the exact current calculation inputs. Complete coverage requires equality; partial coverage permits
only a subset. A finalized calculation or calendar date alone cannot establish a complete season.
`postgresPostseasonObservationMaterialization.ts` combines these readers with the existing current
retrospective policy owner to derive observation v3. Missing coverage and missing player rows remain
unavailable; incomplete feature seasons are unavailable, and receiving-spell outcomes retain partial
coverage and signed values. Callers cannot supply annual values. Coverage/review/calculation bindings
are returned for subsequent persistence and replay checks.

Postseason materialization review v2 selects exact retained component, contribution-ledger, package
policy and lineage artifacts, plus one later effective assessment. The context reader verifies their
custody and bytes alongside the original review evidence. `valuation/postgresPostseasonValuationMaterialization.ts`
connects both builders to that same context, reconstructing canonical parties/transfers through the
existing factual archive reader without publishing an archive. It checks complete asset membership,
common model bindings, receiving-party contribution roots and the original three-season bounds.
Both materialization and SQL require exactly one current lineage custodian matching each transfer
recipient at the trade day, or at January 1 of Y+1 when only the year is known. This outcome-window
boundary does not populate the unknown trade date; missing, expired or contradictory custody fails
closed. Custody knowledge must be active at the reconstruction knowledge cutoff.
Valuation case v2 admits an authenticated supported future pick only when the canonical draft season
falls inside the original trade's Y+1 through Y+3 outcome calendar. Materialization binds the case to
the reviewed release and immutable promotion ancestry, and PostgreSQL enforces the same calendar.
This does not create horizon-aligned future-pick forecasts or grant numerical admission or execution;
those artifacts still require their separate reviewed method path. Guarded persistence/current replay
has a complete PostgreSQL case fixture; remaining acceptance and delivery checks are still required.

The draft `private-evaluation-materialization-manifest/v2` repository persists derived observations
in the existing immutable manifest owner and rederives current authority on every replay/current read.
Its request-key index deduplicates concurrent attempts; retained reads make no current-authority claim.
Migration 0217 permits derived observations with exact current calculations. The source-first fixture
proves measured partial persistence, exact replay, and withdrawal of current spell authority while
historical records remain intact. SQL compares exact calculation children and reuses the fully
migrated HPN finalization validators as read-only current-input checks.

Complete-case inserts now require the observation authority guard and an independent case guard.
The manifest embeds all four exact reviewed parent documents. SQL authenticates their canonical bytes,
scoped custody and shared model IDs, reconstructs parties from approved canonical transfers, checks
complete asset membership and release inclusion, and preserves receiving-party contribution roots,
the original three-season horizon and one later assessment. Supported future-pick artifacts inside
Y+1 through Y+3 can pass case validation; their horizon-aligned forecasts and numerical admission must
still be supplied and authenticated separately.
The two-player synthetic exchange covers exact and year-only dates, persistence, replay and review
withdrawal; a resealed direct-write forgery is rejected. Historical reads preserve withdrawn records
without claiming current authority. Existing v1 and numerical-consumer rules remain in force.
Independent schema dump/removal/restore passes through fresh connections and retained artifact copies.
A racing replay waits for review withdrawal and then rejects it; replacement coverage cannot silently
change an existing observation. Broader checks and PR delivery remain required; no scientific
admission or production deployment is granted.

The existing player-PAV observation-set contract requires all four chronological, label-purged model
partitions. Its historical measurement windows cannot inherit authority from the dispatch's single
2025 HPN source set. Explicit historical calculation IDs establish identity, not current source/input
permission; a private multi-season measurement authority must be authenticated independently. Do not
relax the partition rules or borrow public active-release/HPN-head authority to fill that gap. Exact
reconstruction of an already governed retained calculation package is distinct from proving fresh
construction from newly admitted sources.

The #571 normalized/reconciled custody contains source captures, normalization runs, review sets, and
rights references. Its review sets are not approved factual reconciliation runs. HPN requires a
separately retained, approved, finalized, conflict-free run with exact competition/season and complete
match/appearance input membership. Bind that run and its input/calculation ancestry explicitly to the
reviewed authority; selecting a run only by season is insufficient. New v2 model-request bindings
check both the player dataset/admission and the authenticated HPN run. Previously retained standalone
player bindings are not rewritten or retrospectively re-admitted by this change.
Both player and pick dataset/admission IDs already bind their own immutable release, candidate, and
member digest. Preserve those separate parents and authenticate exact ancestry on replay, even when
substantively unchanged inputs permit reuse of a retained model operation.

### FootyWire 2025 missing-stat participation corroboration

Primary-source research checked on 2026-09-06 and rechecked on 2026-09-08 corroborates unused-substitute
status for all five retained 2025 FootyWire rows identified with all 33 statistic fields missing.
The dates below are the match dates confirmed by the dated AFL post-match reports, not research or
capture dates.
FootyWire match IDs identify the retained rows; the AFL reports do not authenticate those IDs.

| Retained FootyWire match ID | Match date | Retained player and club         | Opponent        | Official post-match evidence                                                                                                                                                                                             |
| --------------------------- | ---------- | -------------------------------- | --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `11251`                     | 2025-05-02 | Tobie Travaglia, St Kilda        | Fremantle       | [AFL round-eight report](https://www.afl.com.au/news/1311568/st-kilda-saints-v-fremantle-dockers-match-report-afl-round-eight-2025/amp) lists Travaglia as an unused substitute.                                         |
| `11321`                     | 2025-06-29 | Nathan Fyfe, Fremantle           | St Kilda        | [AFL round-16 report](https://www.afl.com.au/news/1353300/match-report-fremantle-dockers-v-st-kilda-saints/amp) lists Nat Fyfe as not used and describes no game time after a calf concern during his half-time warm-up. |
| `11324`                     | 2025-07-03 | Lachlan McNeil, Western Bulldogs | North Melbourne | [AFL round-17 report](https://www.afl.com.au/news/1355675/western-bulldogs-hold-off-spirited-north-melbourne-kangaroos-to-mark-tom-liberatores-250th-in-style/amp) lists McNeil as an unused substitute.                 |
| `11322`                     | 2025-07-05 | Mitchell Duncan, Geelong         | Richmond        | [AFL round-17 report](https://www.afl.com.au/news/1357096/geelong-cats-v-richmond-tigers-match-report-afl-round-17-2025/amp) lists Mitch Duncan as an unused substitute.                                                 |
| `11370`                     | 2025-08-09 | Steely Green, Richmond           | St Kilda        | [AFL round-22 report](https://www.afl.com.au/news/1383852/st-kilda-saints-hold-off-richmond-tigers-in-saturday-scrap-at-the-mcg/amp) lists Green as an unused substitute.                                                |

This is documentation-only corroboration, not a retained machine-verifiable capture, canonical
identity reconciliation, approved participation classification, dataset admission or reviewer
attestation. In particular, the reports' Nat/Nathan and Mitch/Mitchell name variants require the
normal governed identity mapping; the table must not create that mapping implicitly. Retain exact
source custody and reviewed participation evidence through the owning workflow before any approved
projection treats these records as non-participating selections. Preserve the original rows and
their missing values: do not zero-fill statistics, silently drop rows, rewrite the capture or infer
the same status for any other missing-stat record. These findings narrow the five-record evidence
gap; they do not establish complete HPN input coverage or complete issue 579.

The initial bounded retained-evidence check on 2026-09-09 found no response-byte artifacts for these
five official reports in the inspected source/research repositories. The inspected statistical
returns did not provide explicit nonparticipation proof: FootyWire `Status` is home/away orientation, its
missing statistics are not zero, and zero AFL Tables playing time alone is not an unused-substitute
classification. A subsequent genuine Fryzigg 2025 capture also returned all 9,936 rows and the exact
81-field schema. All 9,936 `subbed` values were missing. Each of the five date/surname candidate
rows records `player_position = 'SUB'` and zero playing-time percentage, but that establishes neither
an explicit unused status nor canonical identity. This is an observed approved-source limitation,
not an unavailable fitzRoy package or an unattempted alternative. The capture is
`source-capture:7d77f3fbce4ba014242a19222015c3ab987bc80f266353d1c057b47e93dbe41a`;
its retained source digest is
`00a02251ed76d335f14f11c6f933201aac414075a6f0134e4560185994625189`.
A subsequent check of the five FootyWire match pages found explicit `Unused Substitute` cells beside
the corresponding player profile links. All five exact HTML responses returned HTTP 200 and were
retained with response headers, actual retrieval times, content hashes and read-back-verified
research receipts. This supersedes the earlier claim that Official AFL acquisition was required:
the approved FootyWire source contains the missing wording even though its fitzRoy statistical
return loses it. The research responses are not relabelled as governed fitzRoy captures. Exact
player/club/match reconciliation and an explicit semantic participation review are still required
before the ten source occurrences can be excluded through the existing reviewed-nonparticipant
owner. The original statistics remain untouched. Before preparing these decisions, verify migration 0141 is applied and
that the SQL scalar reader returns the actual observed identity fields from each retained `values`
envelope. Hash the complete original payload, and reject an all-null or fallback-derived inspection.
For staged captures, verify the exact source-first projected map and capture/normalization binding.
After recording decisions, require current-review checks and exact replay before treating any row
as excluded; this does not supply missing acquisition-spell or method provenance.

The owned non-production continuation completed these checks on 2026-09-10 after applying
migration 0141. All ten source occurrences received evidence-backed nonparticipant decisions;
current-review checks, exact replay, source-snapshot preservation and safe-role preservation
passed. The resulting backup passed checksum and archive table-of-contents verification, without
a full restore certification. The subsequent read-only prerequisite check still found no acquisition
spells, acquisition rules, event versions, event assets, or registered HPN methods. All 668 observed
player/club pairs lacked an approved acquisition spell, and no genuine HPN input set was created.
A later owned-target step registered the retained HPN method through its existing owner. Genuine
acquisition ancestry remains outstanding; the participation decisions supply neither entry dates nor
spell authority. After the preserved-archive recovery the measured position is 247 of the 668
cohort players holding a registered, fully approved spell spanning 2018-11-22 to 2024-11-21, with
identity reconciliation complete for all 668; the exact counts and their derivation are recorded in
the private acquisition evidence decision for issue 579.

Acquisition registration now has a dedicated public repository and migration 0142. Before applying
that migration to an owned target, complete the scoped PostgreSQL regressions and independent review,
authenticate the exact target and backup, and preserve the resource reserve. Register the reviewed
rule with its actual retained bytes. For each proposed spell, retain both the dated event evidence
and the incoming player asset evidence, promote through the existing external reconciliation owner,
and obtain the exact generic `acquisition_spell_registration` review for the content-addressed
proposal. `registerReviewedSpell` checks current promotion, identity, reviewer authority and evidence;
`loadCurrentExact` repeats current authority and byte authentication. Replay verifies the existing
record. Corrections append versions; departures end the inclusive interval one day before the
reviewed outgoing event. Record an evidence-backed `observedThrough` that covers every included HPN
appearance. Never infer an entry or departure from first/last appearances or January 1.

For draft entries, deploy migration 0143 after the same owned-target checks. Use proposal v2 and
retain typed `draft_session` evidence for the actual event date, official name, session ordinal and
exact selection numbers. Each candidate selection must belong to exactly one session; the union
must cover the complete reviewed draft. Retain both the selection-page artifact and the session-date
artifact when those facts come from separate pages. Verify separate event roots and dates for
multi-day drafts, and exact replay of each promoted incoming asset before spell registration.
Corrections append versions of the existing session root. Legacy promotion receipts are preserved,
but cannot establish new draft spell registrations without reviewed session evidence. The current
official indicative-order parser is insufficient for these captures: prepare a bounded completed-
draft source access/field review before implementing or executing its parser. Synthetic session
tests establish the downstream contract only.

Source-first HPN construction and current reads require current registered spells, even if the
capture has since moved from staged to approved. Registration revocation invalidates current use;
historical input receipts remain readable. Implementation and synthetic tests do not authorize
source access or establish any of the 668 genuine spell histories. Keep missing or ambiguous source
claims unresolved and use the existing source-specific access/field review before new acquisition.

| FootyWire match page                                                       | Explicitly labelled player | Retained HTML SHA-256                                              |
| -------------------------------------------------------------------------- | -------------------------- | ------------------------------------------------------------------ |
| [11251](https://www.footywire.com/afl/footy/ft_match_statistics?mid=11251) | Tobie Travaglia            | `21a174fd3f9de2e9fddaf30f13b8de811c50991a2ebbf57a922809d626a1bfbd` |
| [11321](https://www.footywire.com/afl/footy/ft_match_statistics?mid=11321) | Nathan Fyfe                | `c31e2c86da1ffb61bd2afb16346bc1b8e9162d36702b7a829f835ad74b118953` |
| [11324](https://www.footywire.com/afl/footy/ft_match_statistics?mid=11324) | Lachlan McNeil             | `9d17a20632b068e25c94d25c2315bf0c5fef84ee7894ec2159fcc9dff6c273df` |
| [11322](https://www.footywire.com/afl/footy/ft_match_statistics?mid=11322) | Mitchell Duncan            | `53750afb3c166c284e7371dd20c404ba2831f65b2e9ee4b71debb7c0d5552201` |
| [11370](https://www.footywire.com/afl/footy/ft_match_statistics?mid=11370) | Steely Green               | `b72cc12a1e0e6df28029adad7d6c5c52055a1d7574630b6689bda928eb2f15d3` |

These five research artifacts do not themselves create identity authority or a finalized factual
run. The standing source policy remains unchanged; an unrelated Official AFL capture would still
need its own applicable source decision.

### AFL Tables 2025 missing-ID profile evidence

The initial retained 2025 return has 83 rows without a native player ID, covering five exact profile URLs.
Research on 2026-09-08 retrieved those pages successfully and retained new response bytes, headers
and actual retrieval times in private content-addressed storage. These are research artifacts, not
governed source-capture receipts or approved identity assignments.

| Exact retained profile                                                             | Rows | Profile birth date | Embedded page lookup key |
| ---------------------------------------------------------------------------------- | ---: | ------------------ | ------------------------ |
| [Charlie Cameron](https://afltables.com/afl/stats/players/C/Charlie_Cameron3.html) |   25 | 1994-07-05         | `12277`                  |
| [Jack Ross](https://afltables.com/afl/stats/players/J/Jack_Ross3.html)             |   23 | 2000-09-03         | `12712`                  |
| [Jack Graham](https://afltables.com/afl/stats/players/J/Jack_Graham2.html)         |   18 | 1998-02-25         | `12576`                  |
| [Jack Williams](https://afltables.com/afl/stats/players/J/Jack_Williams3.html)     |   13 | 2003-12-01         | `12962`                  |
| [Billy Wilson](https://afltables.com/afl/stats/players/B/Billy_Wilson2.html)       |    4 | 2005-06-16         | `13244`                  |

The first four embedded keys match historical native-ID groups in the retained 2021–2025 corpus;
Billy Wilson's profile birth date matches his retained missing-ID rows. None of these exact URLs
has an ID-bearing row elsewhere in that corpus. The inspected pinned fitzRoy helper obtains `ID`
and `DOB` by joining `player_mapping_afltables.csv` on the exact profile URL; it does not extract
the embedded key. The page's displayed player-appearance ordinal is a different value for Cameron
and Graham and must not be substituted for a native ID. Profile corroboration can support an exact
candidate-only identity review without rewriting the missing source ID. A new reusable namespace
or automatic suffix-normalization rule is not established by these findings.

### Construction compatibility preflight

Before using the new checked construction entry point, select the compatibility-policy artifact
through current policy authority and select both component runs through current run/Gate authority.
Use the existing private immutable artifact repository. The policy must name exactly every receiving
root asset and all four required views. Each input metadata artifact must bind the selected trade,
bundle, asset/view, run/method/unit, receiving club/spell, explicit annual window, knowledge/origin
and recording times, and applicable draft year/pathway/access. Retain original evidence through its
owning source/model workflow; a metadata assertion cannot establish historical knowledge or approval.

Call `constructAflTradeCompatibleCurrentValuationTrade` with those selections. Missing policy or
input evidence prevents packaging. An incompatible assessment reports each asset/view and reason;
corrupted bytes, foreign scope, incomplete membership or selected-authority mismatches fail closed.
A compatible result only permits the existing authenticated packager to run its normal checks.
No model/source/publication grant is issued, and no database or artifact write occurs in assessment.

This entry point is implemented but not wired into the local command/worker. Genuine policy and
input-metadata production, current authority selection, scientific alignment and end-to-end assembly
remain outstanding. Existing low-level packaging and fixture replay do not prove this preflight ran.

### Fresh governed execution prerequisites

For issue 579, use fresh governed execution with new retained identities. The completed recovery
inspection is not an execution input and need not be repeated without a new backup lead. Preserve
retained original/recovered evidence separately; no staging snapshot establishes the missing final
dataset admission or model run. The
[construction proposal](../architecture/afl-trade-intelligence.md#fresh-construction-method-proposal-and-required-evidence)
is unapproved research direction and identifies the reusable measurements and unresolved science.

Resolve each requirement through its owning workflow at the applicable stage below. Pre-execution
method review and post-run model-change review are different requirements:

| Required record or dataset                                                                        | Why existing records do not satisfy it                                                                                                                                                         | Next action                                                                                                                                                                                                                                                                 |
| ------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Draftguru authority for the complete 2025 target cohort and selected historical acquisition years | The existing loader supports a separate issue-579 v2 evidence package; the retained issue-574 v1 records still cover only 2020–2024 and cannot be relabeled                                    | Supply four distinct retained authorization/capture/access/field-review documents with matching explicit seasons ending in 2025 and matching current decision timing; load and record through the existing authority owner before capture. Schema support is not admission. |
| Exact historical corroborating player-stat lane for HPN                                           | FootyWire candidate mapping and season-review selection are implemented, but do not approve a projection or identity reconciliation; the default 2025 capture resolver still rejects this lane | Supply exact reviewed source authority through the existing resolver; retain capture/schema, semantic field-map, identity and source-use reviews within the standing policy's applicable scope                                                                              |
| Finalized measurement authority for every policy-selected season                                  | A dispatch-bound 2025 calculation or an ID selected from a historical HPN head grants no private multi-season source/input permission                                                          | Bind exact inputs, calculations, method bytes, factual reconciliation and current source rights to the private measurement scope and claim                                                                                                                                  |
| Reviewed player-PAV policy, knowledge treatment and common-unit forecast protocol                 | Player protocol v2 fixes the scalar source outcome vector; neither it nor year-end PAV observations establish trade-date joint PAV forecasts                                                   | Retain the preregistered method package and its review, implement the explicit protocol/execution extension, then satisfy exact admission and run authorization; complete model-change review using the resulting genuine evidence                                          |
| Complete historical spell and draft datasets, plus a separate 2025 cohort admission               | Five player training rows or historical pick membership do not establish the complete target trade universe                                                                                    | Retain promoted source/canonical membership, acquisition entry/departure evidence, whole-draft access/rule/selection/realization evidence, and the distinct finalized 2025 corpus-lineage admission                                                                         |

Use this evidence order; do not fill a later-stage artifact with a placeholder to make an earlier
stage appear complete:

1. **Before candidate evaluation:** retain the change plan before proposal and evaluation. Prepare
   the common-unit definition and pick alignment, horizon and feature policy, forecast origins and
   knowledge-time treatment, replacement and comparison baselines, censoring/departure definitions,
   dependence construction, partition/group embargo, support minima and acceptance criteria. Obtain
   methodological review of these proposed choices. Retain the applicable preregistered
   data-sufficiency protocol before its coverage assessment. A draft package is not a registered protocol,
   completed model-change review or source authorization; capture still requires current scoped
   source/Gate authority.
2. **Before model execution:** authenticate source-rights proposals and current Gate 0A receipts for
   the exact uses, the applicable Gate 0B coverage and Gate 1 architecture decisions, reviewed corpus
   and factual lineage with current Gate 2 authority, finalized dataset admission, exact registered
   protocol and exact run authorization. The admitted player protocol binds the existing admission;
   its preparation cannot predate admission, and execution cannot predate protocol preparation.
   Retain the actual referenced value-unit, feature-availability, baseline, censoring, validation and
   acceptance-criteria artifacts. A PAV extension must preserve these authority boundaries rather
   than borrowing the scalar protocol's outcome vector or retrospective policy.
3. **After genuine candidate execution:** retain the distinct candidate bundle and both component
   protocols/runs. The [model-change procedure](#recalibration-and-model-change) requires baseline
   comparison, temporal validation, calibration/coverage, subgroup performance, sensitivity,
   leakage audit, lineage invariants, public-contract parity, shadow evaluation and rollback-rehearsal
   evidence, plus monitoring and rollback plans. Retain at least two unique reviewer attestations,
   independent of the proposer and with distinct responsibilities. Unanimous advancement permits
   only a recommendation for separate Gate 3 review; it does not authorize publication.

The current model-change schema also requires an authenticated current bundle and its two component
protocols/runs. If that release does not exist for the fresh candidate, obtain an explicit governance
decision on the initial-candidate review route and any needed contract support, as described in the
[construction proposal](../architecture/afl-trade-intelligence.md#fresh-construction-method-proposal-and-required-evidence).
Do not invent a predecessor, substitute an unrelated release or waive review. This is a conditional
review-route gap, not a requirement to recover the missing earlier execution before all fresh work.

The standing AFL Tables, Footywire and Fryzigg decision already permits bounded historical training
uses. Exact capability/year/field/operation records under that decision are mechanical scope and
custody requirements, not a request to renegotiate the blanket source policy. Footywire's approved
player-stat lane begins in 2010; the proposed 2008–2025 measurement example therefore needs another
supported and authorized corroborating lane for its earlier seasons. Supported schema, coverage and
independence must be demonstrated from source evidence. The AFLCA coaches-vote decision does not
cover HPN's other statistics, and a new capability or uncovered provider/scope needs its own decision.

For each HPN measurement season, retain complete match results (clubs, points and completion state)
and the required player statistics: total points or governed goals/behinds, hitouts, goal assists,
inside 50s, marks, marks inside 50, frees for/against, rebound 50s, one-percenters, clearances and
tackles, with exact player/club/match identities. Authenticate the independent corroborating lane,
reviewed projections, source-use decisions, full universe, finalized reconciliation and method
before calculation. Add age, role or availability evidence only if the selected forecast uses it;
an absent predictor cannot be manufactured from a display name or an unrelated source.

`createAflTradePlayerPavCalculationEvidence` is a shared pure conversion of authenticated HPN-shaped
measurements. Its scope, content-address, input-digest and player-row checks are useful to both
measurement paths, but it cannot authenticate a durable source ledger, grant a private release
selection, or approve a model. The PostgreSQL public path retains its current release/policy
selection and durable membership checks. The private preparation path supplies an independently
authenticated historical selection rather than borrowing the public active release.

Record a stop precisely as missing implementation, missing scientific review, missing scoped source
decision, or missing retained dataset/evidence. Cite the exact selection and failed requirement;
do not infer source withdrawal merely from an empty database. A future fresh run must retain its
own capture/admission/model identities and durable database/artifact export before disposable
runtime cleanup. Existing preflight and unit results are not the full PostgreSQL 16 rehearsal.

Run the non-mutating clean-checkout preflight with:

```sh
npm run outcomes:valuation:preflight-genuine-local
```

The command requires an exact clean Git checkout, creates a loopback-only disposable PostgreSQL 16
container and temporary working directory, applies the outcomes migrations, and performs a read-only
inventory for exactly `afl-men:2025-trades`. It never imports source data, dispatches work, or changes
public or private authority heads. This command is an empty-database bootstrap smoke check: it has no
source provisioning step. The expected result is exit status `2` with a JSON report identifying the
clean checkout commit and missing retained factual, qualified-model-evidence, prepared-v3, and
exhaustive-batch heads. Source authorities are reported as `not_inspected`; their absence is not
inferred from missing heads. The inventory alone cannot certify readiness even when heads exist.
Exit status `1` means the preflight itself failed. The report is not the genuine rehearsal proof and
must not be converted to success with fixtures, fabricated rows, or a public-release fallback.

Before closing the rehearsal issue, provide those two exact 2025 source authorities, retain the
private factual handoff without advancing a public release pointer, and wire the shipped factual,
HPN, genuine player, genuine pick, model-evidence, private prepared-v3, and claim-fenced batch
boundaries through the one existing dispatcher. Then run the command against a
fresh loopback PostgreSQL 16 database named `statly_outcomes_test`, an isolated artifact root, and
genuinely admitted local source authority. Prove restart/reclaim at every retained boundary, exact
no-change replay, stale/superseded authority rejection, one genuinely unavailable cohort member,
complete batch visibility only after commit, and byte-identical public heads. Any fixture, fabricated
qualification, public-release fallback, or missing/expired rights authority invalidates the proof.

The native run owner's candidate-checkpoint operation is currently an application seam, not a new
CLI rehearsal command. It requires an already consumed original private native run and explicitly
configured derived-private candidate storage. It derives fitting inputs from retained authority;
operators cannot supply replacement candidate values. A successful call retains `candidate_locked`,
not a completed or qualified model. Exact replay reads the saved candidate without fitting or
renewing authorization. Storage failure leaves the started run without a terminal failure record.
An expired operational receipt blocks a new checkpoint even if its dispatch lease was heartbeated.
Do not renew that immutable receipt, clear consumption, or use this operation to bypass the still
unfinished continuation and final-test execution paths.

The repository now also contains a backend-only HPN preparation seam for the next upstream cutover.
It accepts an exact retained dispatch plus its live claim, requires the exact immutable factual output
already retained for that request, and
accepts three separately authenticated source roles: AFL Tables completed results, AFL Tables primary
player statistics, and Official AFL corroborating player statistics. It then requires one current
reviewed HPN projection for each exact source. PostgreSQL must retain one immutable HPN source
admission for each role before the input repository runs. Each receipt binds the original dispatch
attempt that accepted its capture, plus the capture binding, staged capture, normalization run, and
projected field map. Only a caller holding the current live claim may run that transaction, which may
advance the bound capture to `approved`; never update capture status manually.

For a retained request, inspect the private ledger without reading raw source rows:

```sql
SELECT admission.source_role,admission.admission_id,admission.capture_binding_id,
       admission.normalization_run_id,admission.projected_field_map_id,
       capture.status
  FROM outcome_private_valuation_hpn_source_admission admission
  JOIN outcome_source_capture capture
    ON capture.capture_id=admission.source_capture_id
 WHERE admission.request_id='<private-valuation-dispatch:64-hex>'
 ORDER BY admission.source_role;
```

Success requires exactly the three named roles, three content-addressed admission IDs, and `approved`
for each exact capture. Concurrent or restarted preparation returns the same receipts and creates no
new capture, admission, input set, or calculation. A reclaimed worker cannot use its expired claim;
the new live claimant may admit the original accepted binding or replay its already-retained receipt
only after PostgreSQL revalidates the current decode map, projected map, reviewed source-use decision,
and rights under the owning authority locks. The receipt remains bound to the claim that accepted its
capture, while the caller must hold the request's current live claim.

If admission fails, leave the staged capture and prior prepared/current valuation state unchanged.
Correct or supersede the provider review, projected HPN review, source-use decision, rights evidence,
or capture through its owning workflow; do not mutate an admission or weaken HPN input validation.
The seam then uses the existing HPN input/calculation repositories inside one claim-fenced PostgreSQL
transaction. It heartbeats before input persistence and immediately before commit, so a lost claim or
calculation failure rolls back the input set, calculation, and current HPN head together. It is not yet invoked by the local
worker, and it must not be described as automatic weekly raw-data recalculation until the later model
and prepared-v3 stages are composed into the same runner. Do not bypass missing HPN map reviews or
identity resolutions; those states remain backend blockers.

The governed pick-PAV stage can now consume that exact handoff without a public factual-release
fallback. It requires the live dispatch claim and the retained request-to-model-operation binding.
The binding's factual output selects the retained draft release; its HPN calculation supplies the
exact method, factual ancestry, values digest and knowledge cutoff. The operation selects the existing
approved pick policy, protocol, finalized dataset and dataset admission. If any request, operation,
claim, attempt, lease, factual, HPN, policy, protocol, dataset or admission identifier disagrees, stop
the dispatch as stale or deterministic authority failure. Do not substitute the current public
release or a test fixture. Migration 0086 enforces the retained-release exception at observation-set
finalization and requires the same live binding, pick policy and bound HPN calculation.

Successful execution retains the native governed pick-PAV v4 execution and its governed component
manifest. On restart, inspect the model operation's retained `pick_run_id`; when present, the pair
coordinator reuses it without rematerializing or refitting. When `pick_run_id` is still absent after a
crash, a replacement claim for the same request may adopt the exact retained component: the retained
v4 execution must authenticate against its original dispatch attempt, and the replacement claim must
independently remain live through lookup and operation acceptance. Do not rewrite the execution's
historical claim envelope or accept it under an expired replacement claim. A deterministic
observation or validation failure is not a reason to claim another attempt. Allow the existing
dispatch attempt ledger to retry only transient PostgreSQL, artifact-custody or local runtime
failures. This boundary remains local, private, non-production and publication-prohibited and does
not by itself qualify a model pair, prepare a valuation cohort or activate a batch.

The admitted player-contribution component is available to the same local, private coordinator for
the later model-pair composition. Its fixed methodology is
`afl-trade-admitted-player-candidate/v1` under
`afl-trade-player-contribution-model-protocol/v2`. It fits a ridge candidate against the governed
role-and-era replacement baseline from the exact finalized dataset, admission, feature members joined
under its declared knowledge policy, and target spell metrics selected by the operation. The protocol
owns the scalar value unit,
feature definitions, partition windows and embargo. The candidate configuration owns the baseline,
ridge penalty, validation thresholds and interval coverage level. Neither the dispatch caller nor an
operator may override those values at execution time.

For candidate version 1, verify the retained configuration uses a games-played-weighted 25th
percentile replacement level per role and era, minimum one game, minimum one training observation per
group, ridge lambda `1`, 80% interval coverage, and minimum one comparable validation observation.
Both relative MAE and relative RMSE must improve by at least 1% over the games-only comparator, and
incomplete prediction coverage must fail closed.

Before a run, require one live current dispatch claim, the exact request-to-operation binding, the
bound private factual output, and identical factual release, candidate and source-member ancestry in
the dataset and admission. An admitted-player factual-output v2 must additionally bind that exact
dataset, admission, and canonical source-capture set. The HPN path's factual-output v1 has no direct
dataset fields, so it is accepted only when the exact operation-selected dataset and admission IDs
match the loaded candidate and its exact release, candidate, and source-member digest, and when the
v1 capture binding's exact capture and snapshot occur in the admission's content-addressed source
set. All other dataset, admission, source-rights,
protocol, and run-start checks remain mandatory. Each source-rights proposal gets one fresh run-start
evaluation. Multiple
captures may share that proposal only when their retained Gate 0-A request ancestry is identical apart
from evaluation time; disagreement is a deterministic failure. Never substitute a current dataset,
protocol, public factual release, fixture, fabricated evidence, caller principal or caller execution
mode. The existing human authorization workflow remains separate and unchanged.

A successful native run retains its fitted model, baseline comparison, validation, calibration,
interval, subgroup, sensitivity, leakage, model-card and diagnostics artifacts, then registers the
governed player component with full dataset, admission, protocol and Gate-ledger ancestry. On replay,
authenticate the component against the original immutable attempt and independently authenticate the
replacement claimant as current. An exact retained component returns without rematerializing the
observation set, issuing a second model-run authorization or retraining. The model-evidence composition
now pairs it with the genuine pick component through the existing model-pair coordinator, but the
local worker now invokes that composition when exact model-pair and cohort construction dependencies
are supplied. The command-line composition still lacks that genuine configuration; this wiring does
not establish native PAV execution or a successful genuine-data rehearsal. No new player
retry ledger or current pointer is part of this slice. Migration 0089 adds
only the coordinator's least-privilege reads, immutable inserts and narrowly scoped row-lock/update
permissions required by the existing append-only model-run and artifact-custody triggers.
Migration 0102 adds the admitted-player factual-output v2 parent, exact source-capture and
spell-batch authentication, and request-scoped replay semantics. It preserves legacy v1
candidate/release uniqueness with partial indexes, while allowing a later dispatch request to bind
the same sealed v2 candidate and release through its own immutable output. Its model-run guard counts
distinct run receipts and distinct proposal identities, not capture rows, after authenticating every
capture-level admission evaluation.

The genuine local player adapter measures execution ancestry at run start. It derives the Git root
from the executing module, resolves the exact commit, requires a clean checkout including untracked
files, hashes the actual dependency lock and Node executable, and retains the fixed candidate
configuration plus a generated digest manifest of every tracked application source file captured
when the candidate process loaded. Container identity is recorded as unverified unless a separately
authenticated boundary supplies it; the adapter does not infer non-containerization. It does not accept an
operator-authored checkout, commit, artifact set or clean-worktree claim. It rechecks the same commit,
clean status, lock hash and loaded source hashes after retention; a dirty checkout, changed lock,
stale loaded process or unstable file fails before model-run authorization.

The genuine player request adapter accepts only a request ID and its current claim. It loads the
already-bound model operation from PostgreSQL and derives the player dataset, admission, protocol,
factual output and HPN calculation from that immutable record. There is no CLI argument for selecting
or overriding those targets.

For the issue 574 genuine diagnostic, preserve the real 2026 capture/recording timestamps and select
`retrospective_as_captured_at_dataset_creation`; do not backdate evidence to make the historical rows
look point-in-time. The exact five rows are Adam Saad/Carlton 2021 and Jeremy Cameron/Geelong 2021
(`train`), Jordan Dawson/Adelaide 2022 (`calibration`), Josh Dunkley/Brisbane 2023 (`validation`), and
Brodie Grundy/Sydney 2024 (`final_test`). Use the first five home-and-away appearances after the
transfer as the feature window and the remaining home-and-away appearances that season as the target
window. Register the scalar exactly as `0.05 * games + 0.08 * goals + 0.01 * Brownlow votes + 0.01 *
coaches votes`; verify goals conserve to match rows, Brownlow votes sum to six per match and scoped
AFLCA votes sum to 30 per matched match. Every one of the four scalar feature metrics must be present
as authenticated measured or conservation-derived evidence; omission is not zero. Where unrelated
AFLCA recipients remain unresolved, preserve every positive source-native recipient row in the
content-addressed conservation input. Derive a selected player's zero only after those resolved and
unresolved positive rows exactly conserve both club goal totals, six Brownlow votes and 30 AFLCA
votes for the match; a caller-asserted completeness certificate is not evidence.
Treat the result only as a private execution/replay
diagnostic: five selected transfers and a single validation row do not support population, historical
backtest, Gate 3, production or publication claims.

Run the positive migrated tracer only against a disposable loopback `statly_outcomes_test` database
that already contains the genuine bound operation. Supply its active claim custody through the
`AFL_GENUINE_ADMITTED_PLAYER_DATABASE_URL`, `AFL_GENUINE_ADMITTED_PLAYER_REQUEST_ID`,
`AFL_GENUINE_ADMITTED_PLAYER_CLAIM_ID`, `AFL_GENUINE_ADMITTED_PLAYER_LEASE_TOKEN` and
`AFL_GENUINE_ADMITTED_PLAYER_ARTIFACT_ROOT` environment variables, then run:

```sh
npx vitest run --config vitest.config.outcomes-int.ts \
  tests/outcomes-integration/afl-genuine-admitted-player-provisioned-postgres.test.ts \
  --coverage.enabled=false
```

Obtain the claim values from the running local coordinator that owns a fresh request with no retained
player component; do not recover or copy lease tokens from database or log files. The tracer fails
closed unless migration `0090` is present, executes the component once, repeats the same request, and
proves the second result is the same retained run without a second native execution. With none of the
provisioned values it is skipped; a partial configuration fails, and neither case is replaced by
fixture data.

The retained issue 574 proof used request
`private-valuation-dispatch:90879942135e996b4e3f08ad1be825dd3f5dc633ccab88b03585a3cc6f8e3b7c`,
operation
`private-valuation-model-operation:c71662b13d1d2682d33b8d4c65877f1087f99078423fa9903138713e0b4b8144`,
dataset `dataset:01948eb2e5da047017f0d862c474a40eddefa5344568989a79b8748de02ad62a`,
admission
`dataset-admission:e2d4113118567e1f3f4674eef0a6909779368b61ff4ef691f43573d2a526ca90`
and protocol `model-protocol:25e1fb6fa2edd333000aa2461fa6153068d548bdf23473331059ab16601a693e`.
Clean commit `43bb49e57f9120d77b7b36a6df92fefbf195dd9e`, Node runtime attestation and seed 574 produced native
run `model-run:fafb4db94aa683924aa6f9ff3efc4bcbaee4d537861e3a7e925c0c0aedbdb2c5` and player component
`model-run:02c9bdd6b41a00028f41d0831adfe5606f97767a0bac3a7263fadcaeb1f56033`.
The tracer then observed exactly one native run and one component after replay. Validation improved
both MAE and RMSE by 77.3651% on its one comparable validation row; final test improved both by
90.9550% on its one row, which was inside the calibrated 80% interval. Record these values as a
bounded execution diagnostic, not as model-quality or population evidence. HPN and pick remained
`not_executed`; qualification, pair selection, Gate 3, activation and publication remained absent.

To request the same coordinator ad hoc, supply a stable operation key that can be reused after process
or response loss:

```sh
npm run outcomes:valuation:run-local -- \
  --scope 'afl-men:<year>-trades' \
  --operation '<stable-incident-or-recalculation-key>'
```

The command is backend-only and fails closed unless the database is loopback PostgreSQL named exactly
`statly_outcomes_test`. Reusing the operation key returns or completes the exact retained request; do
not substitute a random key merely because the first command lost its response.

Changed factual evidence now runs through the shared recalculation coordinator's model-evidence and
prepared-cohort stages before batch execution. If exact construction dependencies have not been
supplied, the runtime throws `MISSING_CONSTRUCTION_CONFIGURATION` and does not execute a new batch
for that changed evidence. This is a configuration blocker, not a completed valuation. The CLI does
not yet assemble those genuine dependencies. Do not replace them with fixture admissions or inferred
scientific approvals. Unavailable evidence fails closed; substantive no-change retains the existing
batch reuse path.

For each cohort, verify the retained capture names the expected factual-release revision, model-pair
revision, prepared-v3 revision, and prior batch revision. Expected unavailable members remain explicit
batch entries. Ready members use durable work cycles with at most eight concurrent executions, a
three-attempt budget, fenced leases and heartbeats. `retry_pending` and `stale_authority` dispatches are
rescheduled rather than marked complete. An unexpected construction, custody, or programming failure
retains diagnostics and leaves the previous current batch unchanged. No individual generation becomes
visible while the batch is being built.

After a cause has been corrected, open a fresh three-attempt repair cycle with a stable repair ID and
reason, then route it through a new ad-hoc request key. Reuse that new key only when recovering from a
lost response; the exhausted request's original key continues to replay its retained terminal result:

```sh
npm run outcomes:valuation:run-local -- \
  --scope 'afl-men:<year>-trades' \
  --operation '<new-stable-recalculation-key>' \
  --repair-reason '<bounded backend incident reason>' \
  --repair-operation 'cohort-execution-repair:<64-hex-digest>'
```

Repair does not weaken or refresh factual/model authority. The immutable prior terminal cycle remains
available, and replay of the repair operation returns the same retained cycle.

Emergency withdrawal and rollback are backend governance operations, not user controls. Individual
withdrawal appends exact batch, trade, generation, principal, and reason evidence; current reads for
that member become unavailable without falling back to another generation. Whole-batch rollback uses
the batch repository's fenced `rollback` transition and may target only a complete batch that was
previously active. It advances one batch pointer, retains the replaced transition, and never loops
through per-trade heads. Do not label activation of a never-current batch as rollback, edit a batch or
receipt, or use a factual/publication rollback as private calculation authority.

Verify an automatic run by checking:

1. one retained dispatch request and its terminal or rescheduled status;
2. one cohort capture and execution cycle for the exact authority revisions;
3. one work row per ready trade, contiguous attempts, and retained causes for unavailable or exhausted
   work;
4. exhaustive batch membership and counts equal to the prepared-v3 trade set;
5. one current-batch transition and revision, with unchanged replay creating no additional generation,
   batch, or lifecycle receipt;
6. archive summary, detail, internal reader API, and exact JSON artifacts authenticate under the same
   generation and projection manifest for each current ready member; and
7. unavailable grades render as `—` while detailed blocker, retry, and diagnostic causes remain in
   backend evidence.

The implemented operating path remains local, private, non-production, and publication-prohibited.
Pure tests prove deterministic two-, three-, and four-club construction and the eight-worker pool
bound. Migrated disposable PostgreSQL tests separately prove ready-generation staging/replay, atomic
visibility, pinned reads, withdrawal/rollback, unavailable isolation, and exhaustive registration plus
unchanged replay of a 783-member blocked cohort. The multi-club PostgreSQL fixture exercises persisted
batch/read behavior over retained projection bytes; it is not an end-to-end production construction
run. These fixtures are not real AFL calibration evidence. A real admitted source/model/prepared
cohort, a complete scheduled source-to-prepared pipeline, hosted operations, registered-reader access,
and publication Gates remain outside this proof.

### Rehearsing fixture-only valuation publication

Run this only as part of the same disposable outcomes command:

```sh
npm run test:outcomes:int
```

Docker must be available. For a strictly offline run, confirm `postgres:16-alpine` is already present;
the rehearsal itself makes no provider request. Do not set an outcomes URL manually, load a checkout
`.env`, run `test:outcomes:int:provisioned`, or substitute shared PostgreSQL. The harness creates one
loopback-only container, passes its exact immutable container ID and generated database URL through an
allowlisted test environment, creates a unique schema, and removes the container after success or
failure. The provisioned command is reserved for controlled CI that already owns its disposable
service.

The local seed generates 783 deterministic factual archive trades across 1988–2025. Exactly one is
the source-shaped `2025 Draft Pick Exchange: GWS and Western Bulldogs` rehearsal trade; the other 782
are explicitly named synthetic local trades and exist only to exercise realistic archive volume. The
workbook is not read, copied or authorized by this seed. Both captured batches, all reviewed
identities and the fixture rights record use provider `statly_local_fixture` and `fixture://statly/`
references. The live provider-ingestion command rejects this provider, so these rows cannot be
mistaken for captured Draftguru or official-AFL facts.

The valuation test must prove this sequence:

1. Seed the deterministic 783-trade `test_fixture` factual archive and authenticate its exact active
   factual release, candidate, projection, governed trade, identity, match, and acquisition-spell
   ancestry. Verify 38 years, 21 trades in 2025, 20 trades in 1988, and 783 trades in total.
2. Fabricate baseline and replacement value evidence for only the governed archive trade. Mark every
   artifact `productionEligible: false`, `liveSourceAccessed: false`, and
   `providerRightsExpanded: false`.
3. Persist the value inventories, custody receipts and indexes; register and validate the sealed
   publication/projection pairs; and record fixture-only Gate 4 and Gate 5 decisions that pin those
   exact identifiers in `test_fixture`.
4. Activate baseline, activate replacement, republish the still-eligible superseded baseline as the
   explicit rollback, withdraw baseline to the original empty value scope, and recover replacement.
   Never infer fallback selection. Never attempt to republish a withdrawn publication.
5. Confirm the factual registry state is unchanged at every valuation transition. Direct list/detail
   reads, `/api/draft-trades/valuations`, `/api/draft-trades/[tradeId]/valuation`, projection exports,
   and `/draft/trades/[tradeId]` must all identify the recovered replacement publication and
   projection under `public-afl-trades-current`. A mixed request containing the governed trade and an
   archive-only synthetic trade must preserve the governed value while returning `not_calculated`
   with `trade-not-in-active-projection` for the synthetic member. The synthetic detail API and page
   must render the same unavailable state rather than fail or borrow a value. An unknown trade ID
   must retain `TRADE_NOT_IN_PROJECTION`; the fallback is valid only for a member of the active
   governed factual archive.
6. Create a custom-format schema dump with the container's PostgreSQL tools, close the pool, destroy
   the generated schema, prove it is absent, and restore it with `pg_restore --single-transaction`.
   Fresh repositories must authenticate both registries and reproduce the complete archive detail,
   value-service responses, API data, archive-page inputs, and export rows observed before destruction.
   Ignore only the outer API wrapper's new wall-clock response timestamp.
7. Withdraw the restored replacement. The value selector must return `selection: none`, values must
   return the honest `not_calculated` state, and the factual release must remain exactly active and
   unchanged.

The checkpoint is valid only when the complete disposable PostgreSQL suite passes and Docker removes
the owned container. Retain the exact commit and final test summary; do not retain the temporary dump,
schema, database credentials, generated Prisma output, or artifact bytes as release evidence.

This procedure grants no Draftguru permission. Public factual-display authority is not
`model_training` or `derived_feature_creation` authority, and fixture Gate decisions cannot satisfy a
non-production or production gate. Do not add real Draftguru data, source credentials, live fitzRoy
capture, AWS, hosted storage, a shared database, billable infrastructure, a deployed runtime, or a
production pointer to make this test pass. If the sealed factual ancestry, fixture-only gate scope,
projection/publication identity, dump/restore equality, or no-fallback withdrawal check fails, stop
and repair that local boundary. Real capture, a rights-approved factual valuation dataset, model
validation, hosted deployment, and production activation remain separate later procedures.

For interactive inspection after the disposable proof passes, start the complete local stack:

```sh
npm run dev:full:local
```

The launcher owns loopback PostgreSQL on port `55432`, stores projection envelopes below ignored
`.statly-local/afl-trade-artifacts`, runs the factual seed and valuation lifecycle before Next.js, and
prints the active factual release, 783-trade count, governed trade, recovered valuation publication,
and replay status. The database process holds a mode-`0600`, ignored nonce handoff under
`.statly-local/` only while it is running; the seed authenticates that nonce and the fixed loopback
target before any write. It must not export AWS or source credentials. In another terminal:

```sh
curl -fsS 'http://localhost:3000/api/draft-trades?year=2025'
curl -fsS 'http://localhost:3000/api/draft-trades?year=1988'
curl -fsS 'http://localhost:3000/api/draft-trades/methodology'
```

From 2025, take the `tradeId` whose title is
`2025 Draft Pick Exchange: GWS and Western Bulldogs`, set `TRADE_ID` to that exact value, and inspect
the publication list:

```sh
TRADE_ID='<tradeId returned above>'
curl -fsS -G 'http://localhost:3000/api/draft-trades/valuations' \
  --data-urlencode "tradeId=$TRADE_ID" \
  --data-urlencode 'view=current' \
  --data-urlencode 'limit=1'
```

Then inspect `/draft/trades/<tradeId>`,
`/api/draft-trades/<tradeId>/valuation`, `/api/draft-trades/<tradeId>/export`, and
`/api/draft-trades/export?year=2025`. The value list, value detail, methodology, and page must resolve
the recovered publication/projection pair; factual detail and both CSV exports must resolve that same
trade and factual archive. Re-run `npm run dev:outcomes:seed` while PostgreSQL remains up. It must
report `783 archived trades` and `Verified` for both factual and valuation state and must not append a
new active identity. Also open a 1988 synthetic trade and verify its factual detail renders while its
valuation API and page report `not_calculated` under the same active publication.

The interactive state intentionally ends with replacement active so it can be inspected. Rollback and
withdrawal proof comes from the immediately preceding seed lifecycle and the disposable integration
test: replacement to baseline, baseline withdrawal to `selection: none`, and replacement recovery,
with the factual pointer unchanged at every transition. Do not manually rewrite registry tables to
demonstrate those states. Stop the launcher normally; local bytes are disposable and recoverable only
as local development state, not as release evidence.

### Reviewing provider identities and matches

This workflow is a governed database boundary, not a spreadsheet correction or rendering-layer alias.
It remains dormant in production until operational principals, retained evidence, namespace approvals,
and the protected review interface are provisioned and independently authorized.

1. Select the exact finalized candidate occurrence and verify its normalization run, approved field
   map, source-row digest, candidate digest, competition, season and current provider namespace. Never
   select a canonical target from display-name similarity alone.
2. Register the immutable review method, target snapshot, supporting evidence, reviewer-authority
   evidence, alias policy and normalization policy through the governed evidence registry. Confirm
   every reference has retained non-raw custody and a current approval in the execution environment.
   The registered digest must equal both the SHA-256 of the exact canonical JSON payload and the
   retained artifact digest; the payload must not embed its own digest or artifact identifier.
   Production registration must run as the isolated `afl_trade_governance_registry_writer` database
   role; non-production uses `afl_trade_nonproduction_governance_registry_writer`. Neither role is the
   identity-resolution application writer, and role membership is provisioned outside migrations.
3. Authenticate the operational principal outside the request body. Confirm its current role and
   competition/season/capability scope cover the proposal; a caller-supplied reviewer role is not
   authority.
4. Reconcile the complete blocking-issue set. Every blocking issue requires its own current approved
   closure decision. Unrelated approvals, omitted issues and superseded closures fail the decision.
   Namespace approvals are environment-bound and must be committed by the same isolated governance
   registry roles used above. Production issue decisions require the separately provisioned
   `afl_trade_identity_issue_reviewer` database role; non-production uses
   `afl_trade_nonproduction_identity_issue_reviewer`. These roles are not granted to the identity
   resolution application writer. Fixture-only decisions remain confined to disposable test custody.
5. For a player or club, approve only an already-reviewed canonical target or create the exact
   provider-native identity root authorized by the namespace. A name-only player may remain a
   candidate but cannot become a reusable provider identity.
6. For a match, verify competition, season, round, UTC date and both clubs against the staged fixture.
   Both club references must point to current approved resolution decisions and current active
   provider assignments. Home/away ordering is display context; the fixture identity is
   order-independent.
7. Commit the typed resolution, review decision, reusable assignment and occurrence in one
   transaction under the deterministic case, assignment, namespace, evidence and issue locks. Advance
   only gap-free compare-and-swap heads. An exact retry is idempotent; a conflicting retry is an
   incident. Keep the application and PostgreSQL clocks synchronized. The database admits at most
   five seconds of positive clock skew for an external-identity subject creation instant or review
   decision instant; this tolerance covers ordinary distributed-runtime drift only. A timestamp more
   than five seconds ahead of the relevant database clock fails the transaction, while completion
   chronology, supersession order, authority validity and every canonical evidence binding remain
   exact.
8. To correct or withdraw a result, append one decision that supersedes the sole current leaf. Never
   edit an identity root, occurrence, proposal, closure or historical decision. Confirm the reusable
   assignment head is inactive when a mapping is withdrawn. A remap is deliberately two-step: first
   append the old target's deactivation, then append the new target's activation. The database rejects
   a target switch while the predecessor assignment remains active.
9. Keep rejected, ambiguous, incomplete and stale cases quarantined. Resolution does not create
   player-match observations, calculate games/goals, publish a release or alter fantasy state.

### Promoting private facts and acquisition-spell outcomes

This workflow produces private, reviewed factual inputs. It does not activate a factual release and
must remain dormant for a real provider until its capture, custody, rights, identity-review, and
operational-role gates are satisfied.

1. Select exactly one finalized normalization run and its immutable field map, decoded-row set,
   candidate set, issue set, and finalization receipt. Lock the run scope before promotion. A parser or
   normalizer change requires a new run; never reinterpret a finalized run in place.
2. Create an open source-fact batch and account for every decoded row exactly once. Bind normalized
   rows to their exact facts and non-normalized rows to their explicit unresolved, conflicting,
   quarantined, not-applicable, or rejected disposition. Every edit-9 issue is blocking in version one
   and requires its exact current closure decision before the row can be accepted.
3. Promote match-universe, observed player-appearance, numeric metric, and achievement candidates into
   separate immutable fact tables. Verify the exact current player, match, represented-club and
   match-side resolution decisions plus active reusable assignments. Candidate-only identities and
   name-only matches remain quarantined. No fact may contain fantasy ownership.
4. Preserve source meaning. A measured zero is valid evidence; missing, quarantined and not-applicable
   states carry no value. Reject provider-supplied `games`: it is not a source metric. Do not infer a
   non-appearance, zero vote, nomination, award, or season achievement from an absent row.
5. Finalize the source-fact batch only after its row, fact, issue, closure and digest counts reconcile
   exactly and all children are immutable. An exact retry returns the same batch. Any later child,
   changed digest, incomplete row set or conflicting retry is an incident.
6. Select a current approved factual-reconciliation policy for the exact environment, competition,
   season, metric definitions, capability set and provider-priority tiers. Reconcile exact source
   inputs; never use provider order as an unstated tiebreak. Same-priority measured disagreements
   remain `conflicting`, and missing or quarantined evidence cannot improve coverage.
7. Derive one match-grain `games = 1` fact only when a reconciled completed match and the same resolved
   player’s observed appearance agree. Scheduled, abandoned, cancelled, unknown, missing or unresolved
   matches do not create a game. Persist every source membership and advance each factual subject head
   with the expected revision.
8. For each approved real-club acquisition spell, select one governed spell-metric policy and the exact
   current reconciled match facts for the same player, club, metric definition and half-open spell
   interval. Record numerator, denominator, observation count and effective-through date. Label partial
   coverage; withhold conflicting or quarantined values. Keep round-, event- and season-grain
   achievements separate rather than summing them into numeric spell metrics.
9. Finalize the reconciliation and spell-metric batches only when results, memberships, finalization
   evidence and current CAS heads reconcile. Confirm no release, projection, valuation, grade,
   Firestore, fantasy user, league, team or roster row changed. Publication starts only through the
   separate factual-release procedure below.

HPN statistical decision custody is a separate, unverified staging boundary. Migration
`0219_hpn_statistical_decision_custody` retains immutable submissions through
`PostgresAflTradeHpnStatisticalAdjudicationRepository.retainUnverified`; `loadUnverified` rechecks
the complete contract and evidence bytes supplied by the retained artifact reader. Keep those bytes
in the artifact store: the table retains decision JSON and references, not a second copy of artifacts.
Exact concurrent replay preserves the first registration timestamp. Competing submissions may share
a cell; neither retention nor a supplied supersession ID establishes a current decision.
`inspectRetainedSources` compares both observations with their retained run/capture/snapshot/artifact,
row hashes, reviewed statistic projection, season and candidate-time availability. It reuses current
map/source authority checks in a transaction and reads only the two requested decoded rows. The
result also inspects both rows' current canonical player/match/club resolutions using the existing
HPN input predicates, including candidate-only player scope, assignment continuity and review
supersession. The represented club must match exactly one source match side and that canonical
side's club; canonical competition/season must agree. Returned resolution revisions are read-only
snapshots requiring locked rechecks before promotion or consumption. This inspection alone establishes neither supporting evidence nor a current head. Typed zeros (including zero components
of a derived statistic) require separate representation evidence; relabelling a normalized blank
as measured cannot bypass that condition. Existing legacy input/calculation behavior is unchanged.
`inspectReviewerAuthority` separately checks the authenticated operator against a governed
`afl_trade_hpn_statistical_reviewer` registration. Migration
`0220_hpn_statistical_reviewer_authority` restricts that role to one AFLM season, scope
`hpn-statistics:AFLM:<season>`, provider `statly_modeling` and capability
`adjudicate_hpn_statistics`. Identity-reviewer grants do not qualify. Authority evidence must carry
exact `validFrom`/`validThrough` timestamps, exist and be custody-verified before the decision, and
remain current and unexpired. Registration still requires the isolated non-production governance
writer; the migration registers no principals. Passing this read-only check does not approve the
statistical decision, its supporting evidence, or any calculation. Recheck at the eventual write boundary.
SQL enforces canonical content addresses, selection consistency, chronology, unverified authority and
immutability. It does not duplicate every nested contract check; repository reads reject malformed
direct-SQL submissions. No source rights, identities, reviewer authority, current head, calculation
eligibility or publication authority follows from custody. Consumption must use a versioned contract binding the exact current selections; partial selections
do not satisfy season coverage. An independent table restore must preserve canonical bytes and timestamps and
read back successfully with the retained evidence; it does not by itself prove artifact-store restore.

Migration `0221_hpn_private_clearance_adjudication` adds the narrow private clearance owner
`PostgresAflTradeHpnPrivateClearanceApplication`. `approveSupport` verifies a retained official AFL
page transcription against its artifact bytes, exact CLR row, player, match date and current scoped
reviewer. This evidence remains labelled `transcribed_official_browser_observation`; it does not
establish a governed provider capture or independent collection. `apply` locks authority and the
cell head, reauthenticates both unchanged provider rows and all identities, and enforces exact
predecessor/revision transitions. Exact replay requires the same current support. `loadCurrent`
locks the selected head through reauthentication; withdrawal makes it unavailable. Direct SQL
receives equivalent source/identity/support guards; heads cannot be deleted or truncated.

The isolated source-map helper retains the complete source-first verifier. Migration
`0229_cameron_hpn_statistical_season_scope` permits exact `cameron-<year>-private-pilot` keys for
2018 and 2020–2023, bound to the matching source season, capture and normalization run. It leaves
valuation dispatch scopes unchanged and still checks current Gate 0A and every consumed field.
Migration `0230_cameron_2020_retained_private_source_use` accepts only the captures named in the
seeded activation table `outcome_hpn_retained_source_successor_capture`, which this migration
populates with the real identifiers below. Only the migration owner can extend the set: no runtime
role receives `INSERT`, and the table rejects update, delete and truncate. The accepted evidence is:

- `source-capture:05b6f05a…e7235c4` (`afl-tables-results`) over
  `Away.Points, Away.Team, Date, Home.Points, Home.Team`.
- `source-capture:89ce91b5…f1f6dc2de` (`afl-tables-player-stats`) over its exact 18-field set.

Each seed row carries the origin gate decision, the origin source-rights artifact, its exact field
set, the retained method-use and HPN PAV method identities, and the required owner-approval SHA-256.
The successor is the immediate `version + 1` successor of that origin decision, with no later
successor, and must carry scope dimensions `retained_source_capture`, `original_gate_decision`,
`original_source_rights_artifact`, `retained_method_use`, `hpn_pav_method` and
`owner_approval_sha256`; the owner-approval SHA-256 must also appear as `artifact:` evidence in the
successor rights. Original acquisition manifests stay immutable. Expiry, withdrawal, altered fields,
another capture or a changed Gate chain fails closed. The successor decision and proposal must be
content-addressed; a hand-written ledger row with arbitrary identifiers is rejected.

This grants private derived use only; it does not authorize training, public output, new capture or
2020 valuation dispatch. The successor check is scoped to the isolated statistical verifier, so the
shared private-source guard and every valuation caller keep their existing rights checks. The
caller must supply current support bound to the exact
candidate and observation. Retained cache zeros remain `retained_zero_origin_unknown`, even when
an explicit zero in the official transcription supports the selected value. Both original values
remain immutable. Millisecond-truncated head timestamps avoid rounding into the future; the
canonicalizer pins its owning schema so populated CHECK constraints survive an empty restore
search path. Test application/replay, withdrawal, direct-write rejection and independent database
plus artifact restoration before publishing a checkpoint. This owner always returns calculation
and publication eligibility as false. Versioned HPN consumption and full-season admission remain
separate prerequisites.

For complete-season reconciliation, measure receipt construction and persistence before execution.
Migration `0139_canonical_text_reconciliation_receipt` allows the exact complete canonical wrapper in
text with a separately authenticated wrapper checksum, preserving legacy JSONB receipts. Use the
existing reconciliation owner for persistence and exact replay; do not cast a large receipt back to
JSONB or split an authoritative season run merely to avoid the JSONB container limit. The HPN input
owner consumes one run's normalized match and appearance memberships. Validate heap, database, WAL,
backup and disk-reserve bounds independently; a successful source-batch run does not prove capacity
for its larger reconciliation receipt and game-to-match evidence membership set. The owner writes
bounded UTF-8 chunks into a newly allocated transaction-owned large object, converts its bytes to
uncompressed temporary text, and unlinks it before the permanent checksum-guarded insert or exact
replay comparison. Budget the overlapping large object and temporary text, large-object WAL/catalog
writes, and full-value conversion allocations for both persistence and replay. Rollback removes a
failed transfer's large-object creation; verify no transfer objects remain after successful calls.
A scalar receipt capacity probe must cover insertion, an update, exact comparison and checksum
readback; passing it does not certify the complete normalized membership transaction.

Migration `0140_reconciled_match_metric_appearance_scope` validates match-metric club membership through
the exact linked appearance, preserving the source's `appearance_fact` storage and the reconciled
result's resolved club. Before retrying a membership rejection, verify that linkage and its retained
player, match and represented-club evidence; do not populate empty direct source club columns or
rewrite accepted facts. Season-metric scope checks and derived-games participation rules remain
separate. After a failed transaction, authenticate rollback and a verified recovery backup before a
fresh reviewed attempt.

Local contract verification:

```sh
Rscript --vanilla etl/afl-trade-intelligence/test_decode_contract.R
npm run test:unit -- tests/unit/afl-trade-intelligence-fitzroy-observations.test.ts
npm run test:unit -- tests/unit/afl-trade-intelligence-factual-observation-contracts.test.ts
npm run test:unit -- tests/unit/afl-trade-intelligence-factual-reconciliation-contracts.test.ts
npm run test:unit -- tests/unit/afl-trade-intelligence-acquisition-spell-metrics.test.ts
npm run outcomes:prisma:validate
```

### Historical shadow reconciliation and source cutover

Run this procedure once for the supported history, then repeat it for material parser/source changes:

1. Capture and stage the complete bounded Draftguru, Footywire and official AFL history and the
   supported fitzRoy corroboration/outcome ranges. Freeze the parser, field-manifest and raw-object
   digests used by the run.
2. Reconstruct transactions, directed packages, entitlement custody, draft order, final selections and
   player acquisitions in PostgreSQL. Compare the sourced result with the frozen workbook baseline,
   but never copy a workbook value merely to make the comparison pass.
3. Reconcile by season, mechanism, event, party, directed asset, entitlement, selection and stable
   lineage. Record both aggregate counts and exact row-level deltas. Page disappearance in a later crawl
   does not delete a fact.
4. Exit shadow only with 100% source-row accounting, zero unexplained P0/P1 deltas, no name-only merge,
   no unbalanced transaction and no unresolved lineage on a release-eligible trade. Freeze the report
   and exception dispositions as release evidence.
5. Rehearse factual activation, withdrawal and recovery from the sourced candidate. Confirm the public
   site and APIs do not read a workbook or Firestore fallback. Then execute the workbook-retirement
   checklist above.

The normal recurring process after cutover is capture → immutable custody → provider staging →
field-level reconciliation → reviewed factual candidate → atomic release. It never regenerates sheets.

## Publishing a factual outcome release

A factual candidate is independent from a valuation candidate. It may publish governed descriptive
outcomes without approving a model, and its approval cannot activate valuation.

1. Capture the current factual pointer and registry revision. Build an
   `afl-trade-factual-release-candidate/v3` that embeds its exact
   `afl-draft-trade-outcome-release/v2` target manifest. Pin the archive dataset, immutable source
   objects, finalized factual and achievement reconciliation runs, current reconciled metric and
   achievement heads, acquisition-spell metric heads, identity and lineage decisions, metric registry,
   acquisition-spell rule, exception dispositions, effective-through time, and source-member root.
2. Verify source rights remain effective for public fact display and every public API/view field.
   Withdrawal, expiry, or a narrower current decision blocks the candidate.
3. Re-run structural, field, identity, lineage, acquisition-spell, null-versus-zero, aggregate, and
   release-completeness checks from the immutable inputs. Reviewers must see unresolved and quarantined
   evidence; do not calculate coverage only from accepted rows.
4. Under the `outcome-release-membership:<releaseId>` transaction lock, stage or verify the embedded
   release-v2 manifest, write all sorted typed members, and finalize the candidate. Finalization must
   reject a non-current head, post-cutoff fact, incomplete count, raw provider achievement, legacy
   stat/identity/reconciliation member, or concurrent late member. It does not register or activate the
   release.
5. Generate candidate list, trade-detail, club, player, year and dashboard views under the
   candidate release identifier. No active/public query may select them yet. Build a projection-v2 that
   names the candidate and its private `sourceMemberSetSha256`. Canonicalize and atomically stage every
   searchable list row, then finalize the complete ordered membership as
   `publicListItemSetSha256`; the database must recompute that root, exact count, per-row digest, and
   denormalized index parity and must reject later rows. Separately hash the complete public rows,
   views, and files as `logicalDatasetSha256`, and authenticate all three roots in the derivation
   binding.
6. Reconcile representative and total counts across normalized tables, release views and JSON APIs.
   Confirm each output identifies the same release and effective-through date. The retired workbook's
   `Expected`, `Actual` and grade cells are absent from public and model contracts.
   Recompute the private member root, searchable list-row root, and complete public dataset root from
   their respective persisted members or output bytes. Equal counts are not parity, and none of these
   roots is expected to equal another.
7. Exercise measured zero, missing, partial, unresolved identity, unresolved lineage, unsupported
   metric, stale, withdrawn, source-object failure, and release-mismatch cases. The public contract must
   distinguish each without fabricating a value or falling back to the workbook or Firestore default
   collections.
8. Register the release under the same membership lock. Registration must insert-or-verify the staged
   manifest, require one exact finalized candidate, and reject candidate-backed release v1 or mixed
   release/projection versions. Validate, approve, and activate must also require the exact factual
   projection item set to have been finalized before the event. An exact candidate retry after
   registration must return the stored receipt without adding members or events.
9. Obtain the exact Gate 4 factual/API review and Gate 5 comprehension/accessibility decisions, each
   pinning the candidate release and projection. Separately obtain the operational activation
   authorization. Record reviewers, authority evidence, target environment and scope, release and
   projection identifiers, parity-report identifier, expected registry revision, authorization expiry,
   rollback window, and engaged write barrier.
10. Engage the factual write barrier, repeat the declared parity checkpoint, and use expected-revision
    compare-and-swap to activate the candidate once. A concurrent winner requires fresh capture and
    review; never force the pointer.
11. Confirm representative public reads and generated downloads resolve the activated release. Public
    list reads must use signed, projection-and-query-bound keyset cursors, indexed PostgreSQL filters,
    and per-row canonical digest checks; they must not re-hash the full projection for every page.
    Record
    cache/projection invalidation and monitor errors, latency, release mismatches, and exception counts
    through the observation window.
12. Preserve the previous factual release and immutable evidence for the authorized rollback and
    retention periods. Confirm the public archive reader cannot select the legacy Firestore pointer;
    retain or delete legacy collections only through their separately reviewed retention plan.

The public site reads reviewed PostgreSQL release views, optionally through a release-bound cache. It
never reads staging, exceptions, raw object bytes, a candidate release, or a mutable spreadsheet.

Stop before the first provider-backed build if Gate 0A, field-use approval, durable object custody,
hosted PostgreSQL readiness, reviewer authority, or rollback evidence is absent. Stop before
registration if the candidate is not finalized or either root cannot be reproduced. Stop before
activation if the projection uses v1 for a candidate-backed release, the source root differs, the
public root or derivation digest differs, a right or review has expired, or the expected revision has
advanced. Fixture and disposable-database success supplies no production authority.

The repository's pure factual lifecycle is the executable conformance rule for steps 1, 7, and 8. The
candidate hashes the complete Gate 0A receipt for each source snapshot, including exact operations,
fields/uses, audience, retention, and cache terms; the candidate and projection are content-addressed;
and validation requires current Gate 0A source-rights decisions. Activation re-evaluates each complete
source-rights proposal and bound request at the activation timestamp—including terms, conditions,
restrictions, exact consumed fields/uses, retention, and cache—then rechecks the Gate 4 review, verifies
the separate Gate 5 decision, and requires a distinct content-addressed operational authorization for
the exact revision with the parity checkpoint and write barrier pinned while both its authorization and
rollback windows remain open. Strict command parsing rejects unknown fields and executable accessors.
Every mutation authenticates strict registry, record, and pointer envelopes; validates the full
transition history and authority identities; and extends a content-addressed global event chain that
commits every historical affected-record snapshot and revalidates its projection and authority state.
The public selector must load the current Gate 0A ledger and evaluate the bound rights at its serving
timestamp; activation is never a permanent rights cache. The PostgreSQL adapter preserves one
global expected-revision chain with an explicit row lock and compare-and-swap in a read-committed
transaction, retains multiple immutable projection
versions for fresh superseded-release validation, commits every affected record state, and changes the
active pointer with the same transaction. Its schema-only validation and generation scripts use an
inert URL; only the explicitly named migration command may target configured infrastructure. Running
the pure fixture state machine or synthetic adapter tests is not activation. Keep the runtime in
explicit `disabled` mode until the migration is rehearsed on a disposable target and real decisions,
target approval, restore evidence, and production verification are approved. Once configured,
PostgreSQL mode still serves nothing until an exact factual or valuation pointer is active.

## Admitting a factual valuation dataset

This procedure creates private model-input evidence only. It cannot publish a value or grade.

1. Select one finalized factual candidate and its exact release-v2 manifest, private member-set root,
   current content-addressed release record-state and approval event, archive dataset, source-snapshot
   set, metric registry and acquisition-spell rule. Reject legacy release/dataset records and any
   superseded, withdrawn or unfinalized candidate. The approval event must be the latest approval after
   the current validation event and must name the record head's current factual-review decision. Public
   activation is not required. Require the candidate's recorded creation time to equal its canonical
   finalization time; reject a claimed seal that predates or postdates the candidate bytes.
2. Resolve the governed corpus-to-factual-candidate lineage commitment, then require a current Gate 2
   decision that pins the exact corpus, lineage commitment, factual release and factual candidate. Gate
   2 must not name the future dataset. Do not infer ancestry from dates, counts, names or provider labels.
3. Pre-register the dataset-v4/player-row-v3 specification: stable player/acquisition-spell row
   grain, prediction cutoff, target horizon and maturity, value unit, role/era/censoring policies,
   chronological train/calibration/validation/final-test windows, embargo, exact
   player/event/acquisition-spell leakage groups, and one knowledge-join policy. Use
   `point_in_time_as_known_by_prediction_cutoff` for an original-vintage backtest. Use
   `retrospective_as_captured_at_dataset_creation` only for an explicitly labelled current
   retrospective diagnostic; retain the real late knowledge timestamps and never claim historical
   availability. Dataset v4/row v3 does not admit draft-pick rows.
4. Under the evidence authenticator's transactionally consistent read, load every exact typed factual
   member, current player/club identity assignment, event/acquisition-spell/lineage version, and retained
   dataset, exclusion, extractor, configuration, feature, target, value-unit, role, era, censoring and
   inclusion-policy artifact. Member IDs and record digests are independent and both must match the
   sealed factual candidate; do not reinterpret the v3 record digest as a newly invented JSON hash.
   Authenticate canonical provider-resolution decisions and exact current resolution/assignment heads;
   require their environment, scope, competition, season, native-ID namespace and temporal-alias range
   to cover the row. Then derive the complete event-to-spell-to-edge mapping from authenticated
   candidate member joins. One event may map to multiple spells, but every event/spell pair and every
   referenced edge must be represented exactly once.
   Verify every artifact's exact media type, length, digest and creation time; the dataset bytes must be
   the canonical ordered row set. Quarantine rather than coerce unresolved, conflicting, or missing
   evidence. Exclude round-grain achievements and reconciled metrics until their exact grain and
   match/valid time are represented.
5. Materialize rows in unique stable-row-key order with contiguous ordinals. Carry effective-from/
   through time separately from recorded-at knowledge time. Under the point-in-time policy, reject a
   feature known after its cutoff or prior-partition labels not known before the next prediction origin
   plus embargo. Under the retrospective policy, require all feature knowledge no later than the
   canonical dataset creation instant and retain the late timestamps unchanged. Under either policy,
   reject a feature reused as its own target, a target outside the future valid-time window, or a
   leakage group in multiple partitions. The three leakage values must equal the row's stable
   acquisition-spell subject, stable event subject, and player IDs; exact spell/event version IDs
   remain provenance and must not split revisions of one subject across partitions. Never accept
   producer-defined aliases.
6. For every source capture in the sealed factual candidate, authenticate its unique content-addressed
   consumed-field set and exact corpus source mapping. Recompute the field-set root and require the Gate
   0A requests to equal the complete field/use preimage. Load the exact retained source-snapshot manifest
   and require its captured-field set to equal the conservative v1 consumed-field set; never key this
   check only by source snapshot or trust the candidate's digest without its preimage.
   Require a Gate 0A evaluation for both `model_training` and `derived_feature_creation` before feature
   extraction and a second fresh evaluation at the exact admission instant. Terms expiry is exclusive;
   public factual-display approval is insufficient.
7. Require content-addressed analytical-authority and operational-authorization receipts for the exact
   `materialize_feature_dataset` command before dataset creation, and require both to remain current at
   admission. Emit the `afl-trade-dataset-admission/v3` receipt only after the
   authenticator, canonical Gate 2 resolver, Gate 0A evaluator, membership closure, byte verification,
   and authority checks all pass. The receipt binds the dataset to Gate 2; Gate 2 does not bind the dataset.
8. Before any model run, create one content-addressed executable intent for the exact registered
   protocol, admitted dataset and sealed observation set. Re-evaluate modelling rights at the intent's
   database start time; authenticate current Gate 2, both Gate 0A evaluation generations, analytical
   authority, every factual metric body and every retained dataset/protocol/runtime artifact byte.
   Admission does not survive expiry or withdrawal. Record a separate human operational receipt for
   `execute_model_run` that names this exact intent, dataset, admission, protocol and observation set;
   never reuse the dataset-materialization receipt or carry one receipt into another attempt. The
   receipt must reference an already retained, currently approved governed operator-authority evidence
   record covering the exact environment, scope, competition, seasons and principal. Provision and
   approve that authority through the isolated governance registry; the model-run writer must not mint
   or approve its own operator authority.
9. Issue the short-lived run authorization using database time. PostgreSQL must recheck the exact four
   Gate 2 lineage artifacts, the complete admitted source-rights proposal set, current Gate 0A receipts,
   exact run-start request and model-training field-use parity, exclusive rights/revalidation expiry,
   current analytical authority and the unexpired governed human operational receipt, then report exactly one
   new authorization for the intent. An exact retry may inspect the stored record but must not issue a
   second authorization. Consume it atomically immediately before starting the executor; a zero-row
   consumption means the job has lost authority and must stop without fitting.
10. Persist the completed run before reporting success. The run is immutable and must bind the exact
    intent and authorization. If fitting completes but run persistence fails, record an operational
    incident and reconcile the immutable failed run; never execute that intent again. Any retry uses a
    new job attempt, new content-addressed intent and new human operational receipt.

The PostgreSQL/object-storage model-run authority adapter and append-only persistence schema are
implemented, but the runtime is still private and unmounted. Stop if retained bytes, current
release/event evidence, Gate ledgers, source-rights artifacts, fresh Gate 0A receipts, current
analytical authority, or human operational authorization are missing. The authority path does not fit
a model or supply Gate 3 model-validity evidence. Do not claim a real model, numerical grade or
valuation publication until an executor has produced an immutable run and the later independent gates
have approved its exact artifacts.

## Grading trades on realized value (retired)

The realized grade command (`outcomes:grading:realized`, rules v1 to v19) is retired
(statlyaus/Statly#789, step 5 of the value-line spec): trades are read on their value lines instead.
Export the asset ledger, fit the value-line priors and the traded-player value line, then compute the
value lines (the sections below). The grader's code (`valuation/realizedTradeGrade*.ts`) is deleted
too; the pick-slot lookups, the first-stint rule and the input loader it shared live on as
`valuation/pickSlots.ts`, `valuation/stints.ts` and `development/postgresGradingInputs.ts`. A stored
realized grade batch stays in custody as evidence, but nothing reads or parses it and none is made
again.

## Exporting the asset ledger

`outcomes:grading:asset-ledger` exports the private asset ledger (statlyaus/Statly#789): every player's
club stints with PAV per season, and every pick's custody hops and outcome. The rules are in the
architecture doc's "Asset ledger read model" section. It reads one candidate, the current HPN PAV
calculation per season, and the current season spells and reviewed arrivals in one read-only
transaction (the candidate-input loader, `loadAflTradeGradingInputs`), plus player and club
names in a second one. The value lines take the same arguments and read through the same loader. It
seals the ledger, stores it as `derived_private` in repository `asset-ledgers`
(written and read back in full, then one custody transaction), and then writes `--out`. Nothing else is
written. `--dry-run` builds and writes `--out` but stores nothing.

```sh
AFL_OUTCOMES_DATABASE_URL=postgresql://<user>:<password>@127.0.0.1:<port>/<database> \
  npm run outcomes:grading:asset-ledger -- \
  --candidate <external-reconciliation:...> --method <hpn-pav-method:...> \
  --seasons 2019-2026 --official-seasons <seasons> --benchmark <hpn-pick-benchmark:...> \
  --store-id <store-id> --out <absolute-path.json> [--dry-run]
```

- Run it on statly-grading-1, which holds the genuine database. `AFL_OUTCOMES_DATABASE_URL` must name
  a loopback database.
- The loader refuses, and nothing is stored, when:
  - the candidate is not finalized `non_production`;
  - a season has no finalized current PAV calculation, or its calculation was finalized after the run
    started;
  - a season has no season spells;
  - a PAV row is duplicated or not bound to a current season spell;
  - the candidate holds no trades.
- Before relying on 2019 and 2020, confirm both have a finalized current HPN PAV head and season
  spells; otherwise export from the first season that has them.
- `--out` must not exist yet; the ledger is never overwritten. If writing it fails after the store, the
  error names the stored `artifactId`.
- The nightly custody readback reads every `raw_source` row in full but only samples other classes (5%
  a run by default). To check every stored ledger or value-lines file, run
  `npm run outcomes:artifacts:readback -- --store-id <store-id> --sample-fraction 1`, which reads every
  located row of the store.
- Read the printed `summary` before citing a ledger: `playersWithoutName` counts players with no
  approved canonical row, and `outcomes.unresolved` counts picks whose outcome the evidence does not
  state. `matchedBidPicksShared` counts the matched-bid picks that took a share of their nominee;
  every other `matched_bid` outcome is pending with its `pendingReason`. `bidMatches` lists each
  board matched bid with its price by the year's AFL rule, leftover and deficit, and each spent pick's
  custody join (`link`). A candidate reconciled before migration 0288, or over v1 boards only, holds
  no bid matches, so all its matched-bid picks stay `no_bid_spend`. `matchedBidLeftovers` counts each
  leftover pick by what it became (`selected`, `spent`, `not_used`, `untied`); each untied one names
  its reason on its bid (`pricing.leftover.use.reason`). A candidate reconciled before 2026-11-26
  names no board row for a leftover pick, so its selected or passed Footyinfo leftovers stay
  `leftover_not_in_evidence` until the candidate is prepared again.
- Each run is a different ledger (its build time and spell cutoff are the run's start), even on
  unchanged data. Cite it by `artifactId` and `ledgerId`. It is private and nothing in it is publishable.

## Reporting player-season games

`outcomes:grading:season-games` reports the player-season games read model (statlyaus/Statly#789; the
architecture doc's "Player-season games read model" section) for one HPN PAV method and a consecutive run
of seasons, in one read-only transaction. It writes nothing, so it needs no store and no `--out`.

```sh
AFL_OUTCOMES_DATABASE_URL=postgresql://<user>:<password>@127.0.0.1:<port>/<database> \
  npm run outcomes:grading:season-games -- --method <hpn-pav-method:...> --seasons 2011-2026
```

- Run it on statly-grading-1. `AFL_OUTCOMES_DATABASE_URL` must name a loopback database.
- Each season prints its `availability` (`available`, `no_head`, `not_finalized`), its calculation id,
  rows, distinct players, games, PAV, and its `pavWithoutAppearances`, `appearancesWithoutPav` and
  `gameCountMismatches`. `discrepancies` lists each one. All three counts are 0 on a sound calculation.
- A season still being calculated reads as `no_head` or `not_finalized`, never as zero games.

## Fitting the value-line priors

`outcomes:grading:value-line-fit` fits and back-tests the value-line priors (statlyaus/Statly#789; the
architecture doc's "Value-line fit" section and the value-line spec's "Fit specification (step 2)"). It
reads the current canonical national drafts and the player-season games read model, and its one write is
the fit's evidence record in the registered store.

```sh
AFL_OUTCOMES_DATABASE_URL=postgresql://<user>:<password>@127.0.0.1:<port>/<database> \
  npm run outcomes:grading:value-line-fit -- --method <hpn-pav-method:...> \
  --draft-years 2011-2025 --last-season 2026 --store-id <store-id> --out <absolute-path.json>
```

- Run it on statly-grading-1 from its own checkout. `AFL_OUTCOMES_DATABASE_URL` must name a loopback
  database. Never run it in a checkout where a pipeline is running.
- Run `--dry-run` first: it fits and writes `--out` without `--store-id` and stores nothing.
- Every season from the first class's next season through `--last-season` must have a finalized
  calculation with no games discrepancy (check with "Reporting player-season games"), or it refuses.
- `--out` is never overwritten. The printed line has the fit id, the parameters, the back-test by pick
  range and checkpoint, and the stored `artifactId`.
- Check `parameters.varianceComponents` (both variances positive, `k_games` their ratio, `k_rate` their
  ratio or the 10-game guard, whichever is larger), the back-test bias
  against the draft-slot-only baseline, and the calibration bins before anything reads the fit. Judge a
  bias against its standard error (RMSE over the square root of the selections): picks 1 to 10 have only
  about 100 held-out selections. A bias in one direction across every pick range at a checkpoint is a
  finding to report, not a reason to re-tune.

## Computing the value lines

`outcomes:grading:value-lines` computes every traded asset's value line at each checkpoint and each
trade's per-club nets (statlyaus/Statly#789; the architecture doc's "Value lines" section and the
value-line spec's "Value lines (step 3)"). It takes the asset ledger's arguments plus a stored fit,
rebuilds the asset ledger and the trade structure (`afl-trade-structure/v1`) in process, computes no
realized grade, and its one write is the value lines' evidence record in the registered store.

```sh
AFL_OUTCOMES_DATABASE_URL=postgresql://<user>:<password>@127.0.0.1:<port>/<database> \
  npm run outcomes:grading:value-lines -- --candidate <external-reconciliation:...> \
  --method <hpn-pav-method:...> --seasons 2019-2026 --official-seasons <seasons> \
  --benchmark <hpn-pick-benchmark:...> --fit <absolute-path-to-fit.json> --through-season 2026 \
  --traded-player-fit <absolute-path-to-traded-player-fit.json> \
  --store-id <store-id> --out <absolute-path.json>
```

- Run it on statly-grading-1 from its own checkout. `AFL_OUTCOMES_DATABASE_URL` must name a loopback
  database. Never run it in a checkout where a pipeline is running.
- Run `--dry-run` first: it computes and writes `--out` without `--store-id` and stores nothing.
- `--fit` is the `--out` file of "Fitting the value-line priors"; its content address is checked. The
  fit, the ledger and the games read model must pin the same calculation for every season they share, and the games read model must be of the fit's method, or it refuses. `--through-season` may not
  pass the fit's last season, every season end from the first trade to it must be official, and every
  `--seasons` season must be finalized with no games discrepancy.
- `--out` is never overwritten. The printed line has the value-lines id, its inputs and its summary
  (assets by basis, assets pending at the last season end, trades with a provisional net), and the
  stored `artifactId`. It is stored as `derived_private` in repository `value-lines`. The printed
  `inputs.structureId` names the trade structure it read (`afl-trade-value-lines/v3`; a v2 file has
  no per-leg points and the trade story refuses it, so recompute).
- `--traded-player-fit` (optional) is the `--out` file of "Fitting the traded-player value line" (the
  fit must be `afl-trade-traded-player-value-line-fit/v3`: the stored `044703d9…` is v1, has no per-season
  stage digest and is refused, and a v2 fit has no `birth` stage basis and is refused too, so refit on
  genuine first); its schema and content address are checked
  before the database is opened.
  The command re-reads what the fit read: the candidate's player legs in the fit's trade seasons, every
  canonical and reviewed Draftguru draft origin, the legs' players' birth years
  (`outcome_player.birth_date`), and the games read model over the fit's seasons (from 2011). It refuses unless the method and every season's calculation are the fit's, each trade season has
  the fit's leg and unresolved counts, and each trade season's legs, re-staged, match the fit's
  `stageDigest` (every leg's player, stage basis, origin season, censoring and career start: a
  Draftguru batch, canonical draft row or birth date added or changed since the fit that moves any
  origin, even within one basis, is refused: refit first). `--through-season` may
  not pass the fit's last season. A traded leg of a candidate trade season after the fit's last trade
  season, through `--through-season`, is projected from the stored fit (owner, 2026-11-21: a trade with
  no season played yet shows a projection from earlier PAV), never fitted: its asset carries
  `projected: true` and `inputs.projectedTradeSeasons` records each such season's legs, staged legs and
  stage digest. Both are absent when no season is projected, so earlier value lines reproduce exactly.
  A projected trade's net is not provisional, so do not store or publish value lines that carry
  `inputs.projectedTradeSeasons` until the trade story labels projected trades.
  Any other traded leg outside the fit's trade seasons, an excluded projected leg, or a leg with a draft
  origin at or after his first trade stays pending (`unavailable`).
- Without `--traded-player-fit`, every traded player's open stint is pending
  (`traded_player_fit_not_stored`) and its trades' nets are provisional. Either way, report the
  provisional count; do not read a provisional net as a result.

## Viewing genuine trades on the private trade page

`outcomes:grading:trade-story-bundle` exports what the private trade page (`/dev/afl-trade-stories`)
needs to show genuine trades (statlyaus/Statly#1052): the stored value lines (`--value-lines`, the value-lines
command's `--out` file), the trade structure rebuilt in process (refused unless it is the one the lines
were computed on), the club, player and pick names, and the ledger's matched bids. It reads only; its
one write is the bundle's evidence record (`derived_private`, repository `trade-story-bundles`).

```sh
AFL_OUTCOMES_DATABASE_URL=postgresql://<user>:<password>@127.0.0.1:<port>/<database> \
  npm run outcomes:grading:trade-story-bundle -- --candidate <external-reconciliation:...> \
  --method <hpn-pav-method:...> --seasons 2019-2026 --official-seasons <seasons> \
  --benchmark <hpn-pick-benchmark:...> --value-lines <absolute-path-to-value-lines.json> \
  --store-id <store-id> --out <absolute-path.json>
```

- Use the same grading arguments as the value lines it reads. Run `--dry-run` first.
- Copy `--out` to the development machine with `ssh <host> cat <file> > <local file>` (into the
  gitignored `.statly-local/`), check its SHA-256 on both ends, and set
  `AFL_TRADE_STORY_BUNDLE_PATH` to its absolute path. The page then shows "Genuine value lines …"; unset,
  it shows the samples. A bundle whose content address, structure or value lines do not verify fails
  the read; it never falls back to the samples.
- The page keeps its gates: not production, `STATLY_ENABLE_DEV_TOOLS` and
  `AFL_TRADE_STORY_READER_ENABLED` on, and the development user only. The bundle is
  `publicationProhibited`.

## Closing traded-on stints in an exported bundle

A bundle whose value lines were computed before 2026-12-26 still credits a club with what a player was
expected to add after it traded him on. Each point already stores what he produced and what he was expected
to add, so `outcomes:grading:close-traded-on` corrects the exported file itself. It needs no database and no
grading machine, and gives the lines the calculator now computes.

```sh
npm run outcomes:grading:close-traded-on -- --in <absolute-path.json> --out <absolute-path.json>
```

- It checks the input bundle's content addresses, never overwrites `--out`, and prints the new bundle id
  and each player whose latest value moved, old and new.
- It also closes the stint of each player in `valuation/reviewedDelistings.ts`. To fix a player who shows as
  still at a club he has left, add him there from the club's announcement or the AFL's list changes, then
  run this command on the live bundle's file. Check every open stint against the AFL's list changes after
  each season; a club that signs a player back for the next season keeps his stint open.
- A bid's last spent pick can carry two players: its share of the nominee, and the leftover pick's player.
  When one was traded on, another pick spent on the bid gives the nominee's part by the shares. With no such
  pick it refuses; compute the value lines again for that bundle.
- The corrected bundle has no evidence record in the registered store. The next grading run's bundle
  replaces it and is stored as usual, so keep the input file until then.
- Publish it as any new bundle ("Public trade pages: go live"), after the owner has seen the pages.

## Fitting the traded-player value line

`outcomes:grading:traded-player-value-line-fit` fits and back-tests the traded-player value line
(statlyaus/Statly#789; owner decision 2026-10-19; the architecture doc's "Traded-player value-line fit"
section and the value-line spec's "Traded-player fit"). It reads one candidate's player trade legs and
their ledger stints, the player-season games read model, every canonical draft row and reviewed
Draftguru 2000 to 2010 row, and the legs' players' birth years (`outcome_player.birth_date`; the stage
is real age only for a mature-age draftee, drafted at 21 or older with a known birth date; every other
player keeps career stage, owner decisions 2026-10-24), and its one write is the fit's evidence
record in the registered store. The arguments are unchanged by v3.

```sh
AFL_OUTCOMES_DATABASE_URL=postgresql://<user>:<password>@127.0.0.1:<port>/<database> \
  npm run outcomes:grading:traded-player-value-line-fit -- \
  --candidate <external-reconciliation:...> --method <hpn-pav-method:...> \
  --trade-seasons 2019-2025 --seasons 2011-2026 --official-seasons <seasons> \
  --store-id <store-id> --out <absolute-path.json>
```

- **Store gate (owner, 2026-10-20).** Store a fit only when the back-test bias of bands 10 and up pooled,
  and of players who entered before 2011, is within two standard errors of zero at the trade, year 1 and
  year 3. Fit `044703d9…` (statlyaus/Statly#789, retirement exits): pooled 10+ +2.6 / +1.2 / −0.6 PAV (SE
  3.2 / 2.7 / 1.8); pre-2011 entrants +7.9 / +5.1 / +1.8 (SE 4.3 / 3.1 / 1.3).
  **One owner exception (2026-10-24):** the mature-age-only v3 fit (10 `birth` legs) was saved with
  pre-2011 entrants 10.6 (SE 4.9) = 2.17 SE at the trade and 7.5 (SE 3.7) = 2.04 at year 1, against the
  2.0 gate ("Yes, save it (Recommended)"); pooled 10+ was within 1.6 SE. The gate is unchanged: the
  exception covers that fit only, so any later fit is held to two standard errors again. Full birth-date
  age for everyone failed it (pre-2011 entrants 13.3, SE 5.8 = 2.3 SE) and was not stored.
- Run it on statly-grading-1 from its own checkout, when the VM is up for a real run; never wake it for
  this alone. `AFL_OUTCOMES_DATABASE_URL` must name a loopback database. Never run it in a checkout where a
  pipeline is running.
- Use the candidate and official seasons of the current value lines. `--seasons` starts at or before
  the first trade season (2011, so pre-trade careers are read) and ends after the last.
- Run `--dry-run` first: it fits and writes `--out` without `--store-id` and stores nothing.
- Every season in `--seasons` must have a finalized calculation with no games discrepancy (check with
  "Reporting player-season games"), every ledger stint season must have PAV that matches the read model,
  and the loader's calculation ids must equal the read model's, or it refuses.
- `--out` is never overwritten. The printed line has the fit id, the leg diagnostics, the parameters, the
  back-test by stage band and checkpoint, and the stored `artifactId`.
- Check before anything reads the fit: `legs` (reviewed and excluded counts against the #869 record, 173
  reviewed traded arrivals with Cameron's unreviewed: re-count them here), `fitWindow.legsByTradeSeason`
  (counts by stage basis, `birth` included, and the `stageDigest` of the staged legs per trade season;
  only mature-age draftees with a birth date are on `birth`, 10 legs in the 2026-10-24 genuine dry run), `backTest.byStageBasisAndCheckpoint` for `birth` against the career bases, `parameters.varianceComponents` (both variances positive,
  `k_games` their ratio, `k_rate` their ratio or the 10-game guard), the back-test against the
  produced-only, stage-only and post-trade-only baselines, and the calibration bins. Expect 25 to 45 legs
  per fold: judge every bias against its standard error. A bias in one direction in every band at a
  checkpoint is a finding to report, not a reason to re-tune. Checkpoint 3 rests on four trade seasons and
  the tail past tenure 7 cannot be back-tested.

## Building pick values and complete trade assessments

### Registering the HPN reference benchmark

HPN Draft Pick Value Chart v3 is an attributed external benchmark, not a recurring scrape and not the
Statly production model:

1. Create one immutable versioned artifact containing source URL, retrieval date, captured-source
   digest, attribution, cohort (`1993–2006`, father-son excluded), supported national-draft selection
   range `1..90`, value unit `career_pav`, reported fit metadata and the exact formula
   `careerPav(p) = -30.36 * ln(p) + 146.95`.
2. Verify fixed literals such as pick 12 `71.51`, pick 14 `66.83` and pick 37 `37.32` within the declared
   rounding tolerance. Do not interpret reported R² as row-level confidence or construct an invented
   residual distribution.
3. Reject rookie, pre-season, mid-season, mini-draft, future-position-unknown and out-of-range inputs.
   Do not extrapolate. Do not mix `career_pav` with Statly contribution units inside a package sum.
4. Compare the benchmark with the training-only Statly monotone baseline and the fitted pathway model.
   Record differences and sensitivity; HPN never supplies training labels, final grades or current
   realized outcomes.

### Fitting the Statly pick model

1. Build independent datasets for national, rookie, pre-season, mid-season and other supported
   pathways. Use actual selection identity and point-in-time facts; never pool pathways merely to meet
   sample size.
2. Fit a non-increasing training-only current-pick distribution at exact selection number, with
   governed minimum support and no unsupported extrapolation. Freeze train/calibration/validation/final
   test windows chronologically and keep the final test untouched by tuning.
3. Convert player and pick outcomes to one governed Statly value unit before addition. A display layer
   may show the HPN PAV benchmark beside Statly output, but it must label the units separately.
4. For a future pick, estimate the contemporaneous joint distribution of eventual selection position
   from information available at the trade cutoff, then integrate the position-conditioned pick-value
   distribution. Preserve uncertainty and cross-asset dependence; do not substitute a fixed nominal
   pick or use the realized ladder position retrospectively.
5. Publish no pick value when pathway, entitlement lineage, draft year, original club, position support
   or value-unit conversion is unresolved. Record coverage and reason codes rather than applying a
   cross-pathway fallback.

### Calculating a trade

For every party and every joint simulation draw, calculate the complete directed exchange:

- `packageReceived`: the common-unit value of all assets delivered to the party;
- `packageGivenUp`: the common-unit value of all assets delivered by the party to every other party;
- `estimatedAdvantage = packageReceived - packageGivenUp`; and
- `finishesAheadProbability`: the party's probability of having the highest advantage, with ties split
  across all tied leaders.

Require every asset in the transaction exactly once on a received side and once on a given-up side;
the sum of party advantages must be zero within numerical tolerance for every draw. Preserve joint
dependence for linked picks and multi-party pools. At-trade assessments use only information available
at the trade timestamp. Current assessments replace resolved components with observed contribution and
retain an explicitly modelled remaining distribution; they never rewrite the at-trade estimate.

The public summary must name the value unit, valuation date/knowledge cutoff, median and interval for
received, given up and advantage, coverage/confidence, the largest drivers, and unresolved components.
Use plain-language labels: “value received”, “value given up” and “estimated advantage”. A letter grade
is optional, secondary and unavailable when the numerical assessment is incomplete. The expanded view
must show each asset's at-trade value, realized contribution, remaining estimate, uncertainty and
lineage so a user can understand why the result moved.

## Scheduling an optional valuation occurrence

This section begins only after an eligible factual release exists and the independent model Gates pass.
It does not apply to factual imports or factual release activation.

1. Resolve the effective source and calculation Gate decisions at the occurrence time. Never reuse a
   stale Boolean from a previous job.
2. Build calculation inputs that pin the environment, public scope, as-of time, knowledge cutoff,
   valuation bundle, datasets, evidence manifests, source registers, views, code commit, and
   configuration artifact.
3. Evaluate the schedule occurrence with `evaluateAflTradeCalculationSchedule`.
4. Act on its decision:
   - `not_due`, `skip_late`, `blocked`, and `defer_overlap`: record the decision and do not enqueue;
   - `deduplicate`: acknowledge the already-claimed occurrence and do not enqueue again;
   - `enqueue`: atomically insert `proposedClaim` using `dispatchKey` as a unique key, then enqueue only
     if that insert succeeds.
5. If another worker wins the unique claim, treat the delivery as `deduplicate`. Do not create a second
   job with a random identifier.
6. Persist the schedule decision and claim as operational evidence. Queue delivery itself is not the
   durable calculation record.

The periodic calculation `calculationAsOf` must equal the aligned schedule occurrence. A full
historical recalibration is not a normal scheduled calculation; use the model-change procedure below.

## Running and retrying an optional valuation calculation

1. Create the run with `queueAflTradeCalculationRun`, capturing the active publication pointer as
   `lastGoodAtStart`. This snapshot is evidence, not a mutable serving pointer.
2. Atomically persist the queued run before dispatching worker work.
3. Start only the current queued attempt and issue a bounded lease. Persist the resulting running state
   using compare-and-swap on the expected attempt identifier.
4. Heartbeat before lease expiry. A late worker cannot renew an expired lease.
5. Persist one terminal outcome:
   - success pins the exact publication and projection candidate but does not activate either;
   - failure records classification, retry eligibility, public-safe summary, and diagnostics artifact;
   - cancellation retains execution and lease evidence when work had started.
6. Accept a successful result only from the current attempt and current unexpired lease. Stale workers
   and mismatched leases must fail closed.
7. Retry only a failure explicitly marked retryable. A retry appends a new content-addressed attempt;
   it does not rewrite or delete the failed attempt.
8. Do not retry a terminal failure until its cause and evidence have been reviewed.

Persist transitions transactionally or with revision compare-and-swap. The pure transition functions
validate state; a runtime adapter must still prevent concurrent writers from both persisting divergent
successors.

## Valuation publication after calculation

A successful calculation is a candidate, not an active publication.

1. Verify all candidate manifests and artifacts by identifier and digest. For publication v3, replay
   the complete evidence-source, trade-materialization, aggregate-materialization, document-set, stored
   document, schema-bundle, and parity envelope and derive projection v2 from that replay. A compact
   projection v1 manifest is valid only for the legacy publication v2 migration path.
2. Complete model-change review when the candidate changes or recalibrates a model release.
3. Resolve fresh effective Gate 3, Gate 4, and Gate 5 decisions for the exact candidate and environment.
4. Configure the candidate artifact source to open only the requested projection identifier and to
   enforce the repository byte limit before returning data. Mount the exact release once; do not query
   by scope or `latest`. Verify the concrete source rejects an oversized object before complete-payload
   allocation with a contract test against the deployed adapter.
5. Rehearse representative list, detail, methodology, and explicit valuation-API reads using one
   captured registry selection. Confirm publication, projection, scope, value unit, bundle, views,
   cohorts, exclusions, registry revision, document counts, item ordinals, and calculation/knowledge
   times match. Confirm no artifact or external source is read after mount.
6. Exercise current, stale, failed-candidate-retained, expired, source-error, malformed-release, and
   clock-regression cases. Expired or unavailable output must not serve, and moving a clock backward
   must not reactivate it. Restart or remount the serving process and confirm the PostgreSQL
   `outcome_projection_freshness_high_water` compare-and-set restores the durable monotonic minimum
   before freshness evaluation, so restart cannot reactivate an expired release.
7. Apply publication-registry commands in their allowed order. Only the registry's governed publish
   transition may change the active pointer.
8. Confirm the resulting active pointer, registry revision, projection identity, and representative
   public reads all refer to the same release.
9. Preserve the previous release and recovery evidence for the declared rollback window.

Never update the active pointer from the calculation worker, scheduler, health evaluator, API route, or
UI. Never substitute an ungoverned candidate when a published projection is unavailable.

## Health evaluation and alerts

### Factual outcome health

No durable factual-outcome health adapter is implemented. The selected runtime must monitor immutable
source-object retrieval and digest verification, PostgreSQL connectivity and restore status, import
failures, rejected/quarantined field counts, unresolved identity and lineage counts, acquisition-spell
coverage, factual pointer consistency, release-view/API parity, freshness, and cache release
mismatches. Alerts must use bounded labels and link to the exact import or release evidence; source
rows, names, local paths, and protected review payloads do not belong in telemetry labels.

An object-integrity failure, rights withdrawal, active factual-release mismatch, or failed release
parity immediately suppresses affected factual metrics and blocks new publication. A transient read
failure does not authorize the workbook, a candidate release, legacy Firestore defaults, or an older
release to become current. The factual registry remains unchanged until an authorized withdrawal or
recovery command succeeds.

### Valuation health

Build `AflTradeOperationalHealthInput` from fresh source-rights evidence, the exact active valuation
pointer, projection verification, latest calculation run, and reviewed thresholds. Persist the
resulting content-addressed snapshot and route every alert. The implemented evaluator recommends
action; adapters and authorized operators execute it.

| Alert                                | Immediate response                                                        | Publication handling                                                  |
| ------------------------------------ | ------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| `source_rights_not_approved`         | Stop new collection and calculation; open the source-withdrawal procedure | Withdraw an active numerical publication through the registry         |
| `active_projection_integrity_failed` | Quarantine the projection and investigate artifacts and storage           | Withdraw the affected active publication                              |
| `active_projection_unavailable`      | Investigate serving/storage and suppress numerical reads                  | Keep registry history unchanged during a transient outage             |
| `active_publication_stale`           | Confirm ingestion and calculation freshness                               | Serve only with the public stale warning while still eligible         |
| `calculation_attempt_stalled`        | Fence the lease, record an expiry failure, and investigate the worker     | Keep the active publication unchanged                                 |
| `calculation_failed_retryable`       | Apply bounded retry policy                                                | Retain last-good if it remains source- and projection-eligible        |
| `calculation_failed_terminal`        | Stop automatic retry and investigate diagnostics                          | Retain eligible last-good; otherwise suppress or withdraw as required |
| `candidate_awaiting_governance`      | Begin validation and Gate review                                          | Do not activate the candidate                                         |
| `no_active_publication`              | Confirm whether this is expected pre-release state                        | Suppress numbers; do not fabricate a fallback                         |

Recommended thresholds must be reviewed per environment and evidence velocity. Changing a threshold is
an operational configuration change with its own artifact and delivery record.

## Withdrawal and recovery

Withdrawal stops serving the affected release and preserves its audit trail. It is not deletion, and
it is not permission to reactivate an older release automatically. Factual and valuation withdrawals
use separate registries and must be evaluated independently.

### Factual release withdrawal

1. Stop source capture, imports, and new factual candidates when the incident affects rights,
   provenance, object integrity, mappings, identity/lineage, metric definitions, or acquisition-spell
   validity.
2. Capture the exact source-object, import, exception, factual pointer, release-view, API projection,
   deployment, cache, health, and incident evidence before mutation.
3. Apply the factual registry's governed withdrawal command with the expected revision, authorized
   actor, evidence identifier, affected release, and reason:
   `npm run outcomes:publication:manage-factual -- --input <command.json>` with
   `{"action":"withdraw","releaseId":…,"expectedRevision":…,"actor":…,"evidenceId":…,"reason":…}`
   and `AFL_OUTCOMES_DATABASE_URL` set. The command stamps the current time. The same command
   records reviewed Gate 4/5 decisions (`record-gate`: `expectedRevision`, `proposal`, `decision`)
   and registers, validates, approves, activates or rejects a release; it reads Gate evidence from
   the stored Gate ledger, never from the input file.
4. Confirm affected factual API/UI responses are unavailable or explicitly partial and caches cannot
   serve the withdrawn release after the captured selection is invalidated.
5. Follow source-specific retention, deletion, or access-revocation duties without deleting the
   append-only decision and incident evidence that the rights decision permits Statly to retain.
6. Correct evidence through a new immutable source object, mapping/rule version, import run, exception
   review, and factual candidate. Never edit normalized facts or release projections in place.
7. Recover only through the complete factual publication procedure with a fresh expected revision and
   authorization. Never fall back to the workbook, staging, Firestore default collections, an
   unreviewed candidate, or a backward clock.

The deterministic lifecycle enforces the same no-fallback rule: withdrawing the active factual release
clears its pointer and does not reactivate a superseded release. A superseded release may return only
after fresh validation, Gate 4 and Gate 5 decisions, and a separate current operational activation
authorization advance the registry revision.

Withdrawing a factual release requires reassessing every valuation publication that depends on it. It
does not silently withdraw or reactivate a valuation; the valuation registry must record its own
governed action.

### Valuation publication withdrawal

1. Stop new work if the incident affects source permission or calculation validity.
2. Capture source, projection, health, registry, deployment, and incident evidence before mutation.
3. Apply the publication registry's `withdraw` command with an authorized actor, evidence identifier,
   timestamp, and reason.
4. Confirm the active pointer no longer selects the withdrawn publication and numerical API responses
   resolve to a truthful non-numerical contract state.
   Also confirm a previously mounted adapter cannot serve after its captured selection is no longer
   active; repository freshness does not override registry authority.
5. Purge downstream caches or projections only where the approved withdrawal duties require it; retain
   audit evidence according to policy.
6. Investigate and prepare a new or previously published candidate through fresh validation and Gates.
7. Activate recovery only through the normal governed publication path. Never backdate activation or
   decrement registry revision. Do not use a backward clock, failed-candidate retention, a `latest`
   lookup, or an exception fallback to make expired or superseded output active again.

An analytical authority rollback is separate from publication withdrawal. Follow the authority event
ledger and its recorded rollback window; do not use a publication incident to switch the protected
fantasy database or credentials.

## Recalibration and model change

Full historical recalibration occurs only through an explicit model release:

1. Pre-register the change plan before proposal and candidate evaluation.
2. Build a distinct candidate valuation bundle containing both governed component protocols and model
   runs.
3. Create an append-only model-change review record describing every changed area and its materiality.
4. Attach baseline, temporal, calibration/coverage, subgroup, sensitivity, leakage, lineage, public
   contract, shadow, and rollback-rehearsal evidence.
5. Obtain at least two unique reviewers independent of the proposer. Advancement requires every
   reviewer to recommend it.
6. Treat `recommend_gate_3_review` as a recommendation only. Submit the exact protocols, runs, bundle,
   review, and evidence to the Gate 3 decision ledger.
7. Keep the candidate in shadow until subsequent product and publication Gates pass.
8. Monitor the published release under its declared plan and retain the rollback evidence.

A value-unit change requires a new value unit and explicit compatibility treatment. It must not
silently rewrite prior values or comparisons.

## Verification and incident record

For every source capture, import, factual publication, live valuation schedule enablement, valuation
publication, withdrawal, recovery, or model release, record:

- exact deployed commit and deployment identifier;
- effective source and Gate decision identifiers;
- immutable source-object identifiers, byte lengths, digests, upstream/provider, fitzRoy version and
  arguments, mapping/schema version, and retention disposition as applicable;
- import run, reconciliation report, exception review, identity/lineage decision, metric registry,
  acquisition-spell rule, factual release, and effective-through identifiers as applicable;
- schedule decision, dispatch claim, run, attempt, health, review, bundle, publication, and projection
  identifiers as applicable;
- commands/checks run and their outcomes;
- representative PostgreSQL release-view, JSON API, and responsive UI smoke
  evidence as applicable;
- operator, reviewer, and incident timestamps; and
- residual risks and follow-up owner.

Use disposable fixtures for rehearsal. Never point tests at `prisma/dev.db`, protected fantasy data, or
production public-outcomes data. A local build or fixture pass is not workbook provenance, upstream
permission, object-storage readiness, PostgreSQL readiness, factual release approval, deployment, Gate
approval, production health, or valuation publication evidence.

### Correcting admitted special-entitlement facts

Use the existing external canonical promotion repository for corrections. Retain the current full
revision through `loadSpecialEntitlementRevision`, prepare exact reviewed replacement evidence, and
obtain approvals for the proposed complete state through the existing scoped review boundary.
`previewSpecialEntitlementCustody` prepares canonical references only; it grants no write authority.

- For a correction under the same entitlement identity, call
  `promoteWithSpecialEntitlementRevisions` with the reviewed promotion and every affected complete
  revision. A standalone canonical correction must not strand an existing custody or exercise fact.
- When the issuing identity itself changes, use `replaceSpecialEntitlementIdentity` with the exact
  reviewed retirement/replacement relationship. A custody-bearing target requires the reviewed
  promotion and target revision approval. An unused award-only target uses its exact initial state
  and must not supply a promotion or fabricate a successor revision.
- On SQLSTATE `40001`, roll back the entire operation. After the competing transaction ends, reload
  current state and retry the operation if its reviewed inputs still apply. Do not retry individual
  statements inside a failed transaction or replace stale inputs without their required review.
- Rebuild factual corpus/release evidence through the existing owners. Check oldest-asset historical
  readback, replacement reservation ownership and selected-archive current-version behavior. Keep
  immutable source revisions and previously sealed archives; do not edit them to match current facts.
  Historical reads authenticate the actual live entitlement head, following current identity
  replacements even when they postdate the requested cutoff. Returned facts remain selected at the
  cutoff; later approval evidence must not be inserted into the historical snapshot. Baseline award
  approvals must also exist at or before that cutoff. Withdrawal of current authority still blocks
  reconstruction. Within a selected archive, a pick realization is hidden if either its trade event
  or its linked draft-selection event has a successor in that same archive.

Use a disposable `AFL_OUTCOMES_TEST_DATABASE_URL` for the canonical-promotion PostgreSQL test suite.
The day/year cases cover correction rollback/replay, reservation transfer, chained identities,
withdrawal, historical archive readback and identity/event lock contention. Fixture success does not
satisfy genuine source admission or scientific acceptance. Apply migrations and genuine writes only
under the existing reviewed target runbook and authorization, and record commit, push, PR/CI, merge,
main synchronization, deployment and admission outcomes separately.

### Preparing reviewed pick lineage

`reviewedPickLineage.ts` validates separately evidenced corrections against an exact retained
candidate. Preserve the scraped asset label alongside the accepted trade-time number and final
live number. Keep national and mini-draft selections distinct. A rookie elevation, passed pick,
unused pick or later package is a distinct endpoint; it must not manufacture a player acquisition.

Each onward movement carries connected holders, explicit predecessor order and the supported
instant, day or year. Supplementary movements outside the candidate require retained source bytes,
asset labels and row references. A year is an interval for consistency checking, never an invented
January 1 observation. Binding rejects contradictory dates, identities and source references.

Use `PostgresAflTradeExternalCanonicalPromotionRepository.previewReviewedPickLineage` to inspect
these records against a finalized candidate in the requested environment. The read-only preview
reports absent approved player identities and source artifacts without registered captures. Capture
presence is not current source authority. The preview always leaves admission and promotion
eligibility false and does not remove candidate issues. Complete scoped source registration,
identity review, partial-date persistence and authenticated promotion before claiming admission;
verify independent database restore and factual readback through the existing owners.

`createReviewedPickLineageRegistration` binds the candidate, environment, complete player endpoints,
ordered custody and evidence into an immutable approval subject. `reviewedPickLineageApprovalEvidence`
derives the exact payload for a future retained review; it does not issue or authenticate approval.
Migration0164 stores one immutable reviewed registration per retained candidate. The promotion owner's
`registerReviewedPickLineage` and `readReviewedPickLineage` authenticate the exact current review and
scoped promoter authority. Retries must match both content and decision; withdrawn reviews fail on
retry and readback. Changed facts require a new candidate rather than overwriting retained history.
Day/year precision and non-player endpoints remain in the approved JSON; candidate issues and
canonical custody are untouched. These methods explicitly report source authority and canonical
admission as false. Current source-permission checks, draft sessions, canonical promotion and archive
readback are still required before these reviewed records can support admitted facts.

`prepareReviewedPickLineagePromotion` loads the persisted registration through the promotion owner,
checks current review and candidate/capture source authority in the same transaction, and binds
ordered custody plus typed endpoints without replacing partial dates with timestamps. Its result
is preparation, not canonical admission or approval. Do not reuse a saved source check as authority;
canonical writes must repeat this binding inside their own transaction. Existing candidate issues,
special-right resolution and draft-session requirements remain until canonical integration completes.

Migration0165 extends canonical pick custody with `observed_date` (an exact day/year object) and
`predecessor_custody_id`. `observed_at` remains populated only for actual instants; exactly one date
representation is required. Deferred predecessor checks reject different picks, cycles and impossible
chronology while allowing explicitly ordered movements within the same year. Existing instant
uniqueness remains intact. Promotion writes and factual/archive readback preserve date precision and
predecessors; old records without predecessors retain their prior serialized shape. This storage
support does not resolve candidate issues, supply draft sessions or admit the genuine reviewed set.

Migration 0237 enriches canonical picks that an earlier promotion stored with empty facts. The
2019–2021 national-draft session promotions stored every selected pick with no round, nominal pick
number or original club, and `outcome_draft_pick` is append-only, so a later reviewed-lineage promotion
of the same stable `pick_id` used to fail with `IMMUTABLE_CONFLICT`. Promotion now compares its pick
definition with the currently resolved facts: equal facts need no write; facts that are empty in the
stored pick are filled by a new `outcome_draft_pick_enrichment` version (cumulative facts, the
promotion, its approval decision, the reviewed pick-lineage registration and the contributing transfer
and custody IDs). Enrichment requires that registration (the candidate's reviewed scope/correction, or
one registered against the promoted candidate itself) with its current approval; without it the
conflict stands. A known value never changes, and a definition that omits a known value is still a
conflict. A pick that only the promotion's draft selections define (no written transfer or custody row
names it) asserts no facts, because a completed draft session states no round, number or original
club: it references an approved stored pick of the same draft unchanged, whatever facts an earlier
trade promotion recorded, with no enrichment (#853). Its draft year and kind must still match, and
under a pick-side deferral it is still compared as before, so a finalized receipt replays exactly.
Versions are gap-free and append-only, and promotion replay adds no version. Readers use
`outcome_draft_pick_facts(pick_ids, as_of)`: promotion resolves current facts, while the public archive,
pick-PAV selection and pick-PAV finalization pass the release's `effective_through`, so an enrichment
recorded after a release never changes that release's reconstruction. Apply 0237 through the normal
migration owner; it grants the pick-PAV coordinator read access to the enrichment table.

Migration0166 adds typed non-player pick realizations: `passed`, `not_exercised`, and
`incorporated_into_later_package`. These require `terminal_outcome` and no draft-selection row;
`exercised_as` retains its selection reference. The candidate, canonical writer and archive preserve
this distinction. Database guards reject conflicting terminal/selected realizations for one transfer.
Draft-history reads exclude non-player outcomes from player selections and preserve partial-date
custody without inventing timestamps. Apply through the normal migration owner in an owned restored
checkpoint before genuine admission; fixture verification alone does not admit the reviewed73.

Reviewed admission scopes bind a retained expanded candidate to its original reviewed registration.
The scope keeps whole original trade transactions, exact selected endpoints, and all issues sharing
active evidence (including transitive links and issues with no evidence). Other evidence IDs are
explicitly deferred in the candidate JSON and still count toward source-row conservation. Existing
candidate persistence and promotion authenticate the scope against both stored candidates, the
current review and source authority; altered trade facts or removed relevant issues fail closed.
Scoping is a pre-correction operation: it does not resolve custody, special rights, rookie elevation
or session coverage and cannot turn a blocking reviewed issue into a promotion approval.

Migration0168 permits an unknown originating club on canonical custody observations. The observed
current holder remains mandatory and club foreign keys still validate supplied identities. Promotion,
archive and draft-history reads preserve null origins; the first known holder is not substituted for
an unknown origin. Reviewed records with null origins therefore do not require invented club facts.

`prepareReviewedLineageCorrectionGraph` rechecks the registered review and current source authority,
then consolidates custody histories by exact retained movement identity. It never merges histories
merely because they reach the same player. Exact registered transfer references cover movements
already represented by the original candidate; supplementary movements require retained source
references. Branches, cycles, incompatible dates, disconnected holders and conflicting endpoints or
known origins fail closed. Shared movements retain their source rows and explicit predecessors.
The returned correction graph is preparation; it does not alter candidates or admit canonical facts.

`prepareReviewedOrdinaryCorrection` materializes ordinary histories from a finalized reviewed scope
inside the existing promotion owner. Persistence and promotion independently rebuild the exact
candidate using current registered review, source authority and retained directed-transfer claims.
HTML row references remain provenance; they are not interchangeable with parsed claim ordinals.
Migration0169 validates the immutable scope first, then checks eligible histories, accepted endpoints,
complete custody paths, exact movement evidence and unchanged unrelated facts/issues. Source-evidence
conservation remains mandatory. Any connected history containing a special right stays with the
special-right owner, even when downstream transfers have ordinary pick labels. Rookie elevation and
draft-session coverage require their own handling. Persisting a correction candidate does not admit
it canonically or publish it; remaining blocking issues still prevent promotion.

`buildReviewedSpecialCustodyBindings` converts the registered shared graph into inputs for
`resolveSpecialEntitlementCustody`. It requires one distinct award component per history and maps
every movement to its exact existing transfer, preserving predecessor order and ordinary-labelled
downstream legs. Missing/ambiguous awards or extra inputs fail closed. This pure assembly helper
does not authenticate approvals: registration and promotion must use the governed database owners.

Migration0170 corrects receipt paths in award, lifecycle, revision-lifecycle and identity-replacement
source checks. Genuine execution receipts wrap their payload in `executionReceipt.content`.
The correction preserves exact rights/proposal matching and current approval, expiry and supersession
checks; it does not create source permission or broaden capture-year coverage.

### Reviewed session evidence successors

The 2015 partial-session adapter binds two exact AFL report URLs, contextual publication dates and
ordered normalized-paragraph digests. The completed wrap supplies one dated session and first/last
selection boundaries; the separate retrospective supplies the 70-player total. Changed, duplicated or
out-of-body evidence fails closed. Parser support does not authorize a capture: bind current source
rights and Gate scope to the exact 2015 URLs/fields before execution. Migration0181 admits only the
reviewed wrap article78408 and independent total39972 into the 2015 combined-proof relationship,
including retained-inventory validation; all existing source/currentness requirements still apply.

The 2013 adapter keeps the event-year request explicit: article452467 provides the completed
November21 session and first selection; retrospective117263 provides complete numbered membership
and terminal zone selection97, excluding only explicitly identified rookie upgrades. Article149290
provides the independent62-player total. Its existing2016 route remains separate and unchanged.
Publication years remain2013/2018/2019 respectively. Migration0183 binds the reviewed2013 source
relationship in candidate and retained-inventory validation. Technical parsing does not substitute for
governed capture, identity decisions, public persistence verification or genuine canonical admission.

Promotion proposal v6 binds coverage exactly to the saved selected-session projection, preserving
original ordinals even when earlier sessions have no selected members. Migration0178 extends the
review, write, session-finalization and acquisition-currentness gates. Every candidate selection must
be covered; partial coverage and unresolved factual records still prevent promotion. Validate public
promotion, readback/replay and source-revocation behavior before claiming a completed v6 delivery.
The reviewed subset fixture exercises pick71 alone from a71-selection inventory, original session2,
public custody/selection promotion, replay and acquisition invalidation/recovery for both session sources.
The same fixture also exercises enumerated pick97 from71 members with gaps, explicit boundary identity
reviews, an independent total and complete membership evidence through the retained/public owners.
These synthetic cases verify behavior; they do not establish genuine2013 admission.
Migration0179 preserves completion target order in its hash while comparing candidate batch membership
in sorted order; never rewrite an immutable completion just to match candidate ordering.
Migration0180 permits a further session successor only when it adds draft groups and preserves every
prior projection exactly. It recursively authenticates the current parent chain; each edge must extend
the source set. Existing evidence, corrected facts and ancestor identity approvals remain required.

`prepareReviewedSessionCorrection` reconstructs a private reviewed successor from its finalized
parent, current historical completion and approved identity records. It preserves accepted custody,
endpoints and partial trade dates while adding session evidence for the selected draft members.
Migration0177 validates exact corrected-fact conservation and reconstructs complete draft inventories
from retained selection claims. The existing direct and combined session validators check those
inventories, including boundary identities and independent documents, before accepting the subset.
Unrelated draft selections are never inserted into the reviewed candidate. Persist through
`PostgresAflTradeExternalReconciliationRepository.persistCandidate`; verify exact readback, replay,
current sources and independent restore. Session preparation or candidate persistence does not clear
readiness statuses, provide missing draft groups, or constitute canonical promotion or admission.

Migration0182 applies enumerated-membership validation to candidate and retained-inventory proofs.
Every supplied enumeration must exactly match the ordered original selection numbers. Independent
completed totals, completed-session dates, boundary identities and source currentness remain required;
each covered selection must retain the membership evidence ID. Missing, additional, duplicate or
renumbered members fail. Membership evidence alone does not establish a session date or authorize
an identity alias. Source parsers must attest only facts present in their own scoped documents;
source-specific support and genuine admission require separate verification.

The reviewed2014 parser route uses five exact Official AFL documents:149034 supplies the named
membership roster and terminal86/Josh Clayton/Brisbane;68212 supplies the November27 session and
first1/Patrick McCartin/St Kilda;162070 supplies total76;156041 and56745 separately supply
Steele24 and Finlayson85. Keep the two roster numbers null until the authenticated membership join.
Publication years remain2019/2014/2016/2016/2018, separately from anchor2014. Parser v12 checks
scoped paragraph hashes and article timestamps; it does not emit the conflicting adjacent2013 total.
Migration0185 recognizes those document IDs and the independent2014 total/terminal pair. Source scope,
boundary identity decisions and public retained promotion/revocation still require separate verification.

The retained subset fixture covers a multi-document roster with a null member number and a separate
source-bound number claim, in addition to consecutive and enumerated inventories. Both required
sources pass public capture, preparation, persistence, promotion/readback/replay and individual
revocation/recovery checks. Nested roster fields require explicit Gate field mappings; allowing only
`members` does not grant `members.recordedName` or `members.selectionNumber`. Fixtures do not
establish genuine2014 scope or canonical admission.

Official AFL evidence may retain an explicit `draft_selection` independently of session or custody
claims. When a retained provider inventory omits a selection, use a separately scoped source claim;
do not edit prior captures or reduce the completed total. The reviewed-session owner unions selection
claims across authenticated batches and rejects conflicting claims at the same original number.
Migration0186 and the TypeScript successor guard permit supplemental official selections only for
a relevant year/type and a number absent from all parent source selections. Existing claims, candidate
selections and prior session projections remain immutable; complete membership must still be proved.
The supplemental-selection fixture removes an interior member from Draftguru and supplies it through
an official batch; complete-inventory, subset-promotion and source-revocation checks still apply.
Provider claim support does not extend Gate permissions or authorize a new parser/source route.

Migration0187 permits a source-explicit `draft_completed_member_exclusion` only for a named
`rookie_elevation` in a national-draft roster. The classification must match the roster's exact
recorded name and year/type, come from a different document/capture/artifact, and refer to a numbered
member absent from the national inventory. One classification is required per excluded member.
The resulting membership must exactly equal the retained inventory, preserving original numbers;
classifications remain in the session's evidence set. Duplicate, unrelated, missing or conflicting
classifications fail in both preparation and SQL. A pre-draft classification is not a completed-session
date or count. Source routes and genuine execution remain separately scoped and verified.

Migration0184 supports a complete `draft_completed_membership_roster` with explicit null numbers
for named members, joined to separate `draft_completed_member_number` evidence by exact recorded
name and draft year/type. The join cannot infer numbers from the retained inventory. Every unnumbered
member requires exactly one binding from a different document, capture and artifact; duplicate names,
extra bindings, duplicate numbers and incomplete inventories fail. All joined evidence IDs must remain
in the proposal and selected records, and existing source-currentness gates apply. Existing complete
inventory claims must still match independently. This support does not authorize source parsers,
register player aliases, or establish genuine session coverage without the normal retained proof.

### Original issuing award references

`official-afl-issuing-award` captures the two exact reviewed Official AFL/GWS articles through the
existing source/Gate, field manifest and bounded-fetch owners. Scope uses the original grant year
(2009 for the four mini-draft rights;2010 for the Ablett compensation component), separately from
the actual retrospective observation timestamp. `officialAflIssuingAwardAdapter.ts` emits only an
`issuing_award_reference`; migration0171 permits this evidence kind without granting draft-session,
custody, activation, expiry or canonical-admission status. The capture fetch seam remains available
as `captureOfficialAflPage` from the runtime and from `source/officialAflPageCapture.ts`.
Migration0172 allows issuing references in retained completions only. Include their batches in the
exact candidate source set before canonical custody; source capture alone does not extend a prior
completion. Register current issuing-year capture/reviewer coverage before invoking the award owner.
Retained article bytes and parser verification alone are not registered capture or award evidence.
Migration 0260 likewise admits Official AFL pre-draft order captures
(`official-afl-indicative-draft-order`, issue 853) to retained plans; before it, `retained-plan`
apply failed the target capability check (`23514`).

### Compensation lifecycle references

`official-afl-compensation-lifecycle` uses the exact reviewed URLs in
`officialAflCompensationSourceScope.ts`; `officialAflCompensationArticleFacts.ts` and
`officialAflCompensationPdfFacts.ts` bind allowed anchor years, parser version and byte hashes.
The article and PDF parsers emit separate
`compensation_activation_reference` and `compensation_rule_reference` facts; migration0209 permits
both in the existing immutable evidence staging owner. Retain use-year, recorded player/holder and
selection position separately from original award year, expiry and nomination rules. Preserve absent
notice dates; an initial-year deadline is not evidence of a club's actual notice date.
These references do not enter the issuing-award lane or create lifecycle registrations. Bind retained
bytes to current exact source/Gate authority and registered captures before supplying the existing
activation and exercise owners. Parser fixtures, staging replay and migration checks do not establish
genuine registration, canonical admission, shared deployment or permission to publish.

### Reviewed special-custody successors

`prepareReviewedSpecialCorrection` authenticates the finalized ordinary parent, registered lineage,
issuing awards and retained completion in one transaction. `reviewedSpecialCorrection.ts` builds a
versioned successor covering every connected special history, including ordinary-labelled downstream
legs. Its source set is exactly the parent batches plus registered award evidence; newly added batches
must contain issuing references with matching grant years. Added evidence remains explicitly accounted
for in the reviewed scope. Ordinary custody/lineage and unrelated facts are preserved.
Migration0173 validates special-successor persistence against the immutable ordinary parent, exact
registered histories/awards/predecessors and current completion. Only referenced issuing-year evidence
may extend source-year scope. Source custody accepts precisely that validated batch extension.
Preparation alone does not persist or admit facts; verify genuine persistence/readback, tamper rejection
and independent restore before proceeding to canonical promotion, lifecycle/exercise and session coverage.

Rookie elevation uses the player-bearing `pickTerminalOutcome.ts` contract. It requires a resolved
player, exercising club, draft coordinates and live slot; trade-time numbering remains in custody.
Migration0174 permits a `rookie_elevation` realization with a null draft-selection reference, verifies
approved player/club identities and matching terminal custody, and preserves prior realization checks.
Candidate and archive contracts retain this endpoint; promotion and factual release carry it without
creating a draft selection. These capabilities do not authenticate a reviewed correction successor:
`prepareReviewedRookieCorrection` rebuilds the versioned successor from the current finalized parent,
registered review and retained movement evidence in one transaction. Authentication compares the
entire rebuilt candidate, preserving special/ordinary records and source authority. Its preparation
result explicitly reports persistence/admission false. Migration0175 authenticates the existing parent
and exact rookie review, custody, terminal endpoint and content-addressed identifiers while preserving
prior records and source-evidence conservation. Persistence/replay must pass through that validator.
Verify readback, SQL tamper rejection and independent restore before recording a completed correction;
canonical admission, special lifecycle/exercise and draft-session coverage remain separate exits.

The reviewed 2012 national-session adapter (v13) preserves all 74 retrospective roster entries.
The independent list-lodgement report supplies four explicit rookie-elevation exclusions; the
completed-event release supplies 70 national selections (66 live, three father-son, one local
talent), separately from 24 rookie elevations. The retrospective also supplies Michael Osborne
at original selection 70 and the terminal selection 88. Migration 0188 recognizes these three
reviewed documents and requires the completed total (AFL453360) to be independent of the terminal
roster source (AFL87166). AFL38163 is classification evidence, not a completed-session date.
This capability does not establish genuine capture, identity approval or canonical admission.

Migration 0189 and the completed-membership resolver retain a reviewed 2011 national-draft
number discrepancy without rewriting either source: AFL506746 reports Cameron Sutcliffe at72,
whereas the club's completed-draft report AFL75034 explicitly records him at71 and a pass at72.
Only this exact year, pathway, name, pair of document IDs and pair of reported numbers may use
an independent number binding for an already numbered roster member. Both authenticated evidence
references remain required; source revocation is still enforced by the surrounding owners.
Unknown conflicts, shared capture/artifact provenance, duplicate roster numbers and mismatched
inventory fail closed. The raw roster remains72 and the club binding remains71. This reviewed
source-choice rule grants no new capture, identity, publication or canonical admission authority.

The reviewed 2011 parser (v14) emits 75 national members from AFL506746's 96 slots,
excluding its 13 explicitly promoted rookies and eight passes while retaining local-talent
selections. It preserves Sutcliffe72 in that roster and emits71 independently from AFL75034.
AFL453197 supplies the independent75 total; AFL469214 supplies the completed24 November2011
date and the absent supplemental Jason Blake76 selection. Migration0190 recognizes those four
documents and pairs the total with the independent roster terminal. The2013 publication year
of the total report does not change the2011 event year. Governed capture, required boundary
identity binding and genuine session correction must still execute before admission.

Migration0191 aligns both authenticated SQL membership callers with TypeScript's canonical
`official_afl:news:<id>` document identity. Bare article numbers cannot satisfy the reviewed
2011 discrepancy rule; preserve that rule and normalize provenance when constructing the SQL
facts. Non-AFL document URL identity and current-source authentication remain unchanged.

The2011 mini-draft parser uses exact Gold Coast114828 membership/boundaries, Gold Coast751451
independent completed total and Adelaide776103 completed-day evidence. Retrospective publication
years remain source years while the claims belong to2011 and the `mini_draft` pathway.
Migration0192 permits these exact club URLs only for that event and keeps full URLs as document
identities. It preserves separate capture/artifact requirements and the reviewed total/terminal
pair. Parser/routing and migration verification do not establish genuine capture, boundary
registration, session correction or canonical admission; execute those through their existing owners.
The2012 mini-draft permitted selections during a window; do not reuse this2011 dated-session
proof or infer a common2012 selection date from the closing date of the trade period.

Reviewed session projection v2 and promotion v7 preserve an explicit date window with a null
exact event date. Migration0193 validates same-year bounds, disjoint session chronology and
unchanged inventory/subset membership in reviewed transitions. It preserves exact-day legacy
formats and all ancestor projections. This structural check grants no source authority or
canonical admission. Migration0194 authenticates window claims against retained source evidence
through a distinct combined-inventory validator, preserving legacy validators, completion/boundary
requirements, independent totals and current-source checks. Window correction persistence, readback,
replay and revocation are fixture-verified. Migration0195 adds v7 canonical promotion and explicit
`outcome_event_version.date_precision` storage. Exact event days remain null for windows; finalization
matches both null day and bounds to the reviewed coverage. Public promotion/replay/readback and
Prisma/SQL agreement are fixture-verified. Migration0196 supplies lifecycle ordering for window selections, as described below. Do not substitute
a window endpoint for the unknown selection day.

Migration0196 reads lifecycle date bounds from canonical events. A window is usable only while its
finalized v7 promotion and source-authenticated coverage match the stored bounds. Custody and
activation provenance still establish sequence; date comparisons reject events after the latest
possible selection day. This is a consistency check, not proof of an exact exercise day. Existing
exact-day lifecycle, revision and renumbering rules retain their prior meaning. Acquisition-spell
registration uses the versioned window contract and migration0197 described below; never substitute
a bound as an exact start date.

The retained-window integration fixture now runs compensation award registration, two custody
transfers, activation, renumbering, exercise and an award correction through public repositories.
Exercise/revision replay and readback pass; missing activation, renumbering after the window and
revoked selection evidence are rejected. These synthetic checks do not constitute genuine mini-draft
admission or acquisition-spell registration.

Acquisition registration v2 and its versioned rule preserve event windows with null exact dates.
`deriveAflTradeAcquisitionMembershipBounds` distinguishes possible membership (earliest entry through
the day before latest departure) from certain membership (latest entry through the day before earliest
departure), bounded by the reviewed observation date. It validates disjoint chronology and preserves
legacy exact-day results. Migration0197 persists v2 through the reviewed acquisition repository;
immutable registration JSON retains the bounds while exact columns remain null when unknown.
Currentness authenticates the matching v2 rule, promotion, reviewed source bounds and evidence.
Overlap checks use possible membership, with continuing spells unbounded beyond observedThrough.
Exact-day metric, valuation and release consumers reject v2 explicitly until their interval-aware
qualification is implemented. Fixture registration does not establish genuine admission or grading.
Migration0206 repairs the shared exact-acquisition guard: valuation dataset rows reference
`acquisition_spell_version_id`; the six metric, release, calculation and observation consumers use
`spell_version_id`. It preserves v2 rejection on inserts and updates and changes no stored data.
Apply this forward repair without editing the immutable0197 migration.

Acquisition registration v3 (migration0233) is **appearance membership**, a labelled bridge for league-wide
HPN season PAV attribution only. HPN season PAV aggregates every primary player-match row under exactly
one current spell, so a season cannot be calculated until every appearing player has one; reviewed entry
spells (v1/v2) require a promoted incoming asset that most league players do not yet have. A v3 spell
binds one player, one represented club and one season to its first and last reviewed appearance facts
(`outcome_provider_player_appearance_fact`, `availability='measured'`, `appeared=TRUE`, approved fact
batch). It has no entry or departure event: `start_event_version_id` and `start_asset_version_id` are
null only for v3, `start_date`/`end_date` are the first/last appearance days and `end_reason` is
`last_reviewed_appearance_in_season`. Currentness also requires that no reviewed appearance for that
player, club and season lies outside the window. Both boundary facts and that completeness scan use
only facts whose player, match and represented-club identities are still current
(`outcome_acquisition_appearance_fact_identity_current`: assignment continuity plus a resolution naming
the same player, match or club), so a later identity reversal withdraws the window. The v3 rule
fixes `purpose: hpn_season_pav_attribution_only` and
`retirement: retired_by_covering_reviewed_entry_spell`.

`deriveAflTradeAppearanceMembershipSpells` proposes one v3 spell per player and club for a season from
the stored facts; non-appearances are ignored, never inferred. Each proposal still needs its rule-bound
review decision and repository registration. The shared exact-acquisition guard rejects v3 on every
metric, release, valuation dataset and player PAV observation consumer; only
`outcome_hpn_pav_calculation_player` accepts it. The postseason authority and postseason observation
contract reject it explicitly, and the v2 HPN input finalizer accepts it through
`outcome_acquisition_is_appearance_membership` (the legacy v1 finalizer does not). Trade attribution, pick
benchmarks and realized contribution therefore still require reviewed entry spells.

A v3 spell may supersede only a v3 spell for the same season; that is how a window grows during a
season (`deriveAflTradeAppearanceMembershipSpells` takes the current v3 spells, skips unchanged windows
and proposes the next version for changed ones). Since migration 0248 a reviewed spell no longer retires a
season window: a v3 spell may sit inside any current v1, v2 or v4 stint for the same player and club
whose possible membership contains its whole window, and both stay current. The v3 rule's recorded
`retirement` field is content-addressed and unchanged, but no longer has effect. A reviewed spell that
only partly overlaps a current v3 window is still rejected as an overlap; supersede or narrow the v3
window first. Two reviewed spells, or two v3 spells, for one player and club still cannot overlap.

HPN season input building and its finalization guard bind each player-stat row to exactly one current
v3 spell, or to a legacy spell recorded before registration existed, and never to a reviewed spell
(`outcome_hpn_acquisition_spell_source_current`, migration 0248). The per-row
`outcome_hpn_acquisition_spell_is_current` that the postseason projection uses is unchanged. A
retained input set with rows bound to a reviewed spell stops reading as current authority as soon as a
season spell covers those rows; replay the season to replace it. Fixture registration does not
establish genuine admission, PAV or grading.

Migration 0234 lets a retained source-first capture be governed by the latest general Gate 0A in its
chain when the capture's own decision or its 0136 renewal is no longer the latest. It applies only
when that latest decision is approved and current, and names the capture's competition, season,
capability and `derived_feature_creation`. Its rights artifact must also permit the consumed fields.
When an HPN build fails with "Source-first factual source rights are no longer current", inspect the
capture's Gate chain (`supersedes_decision_id` from the manifest's `gate0aReceipt` decision). A
blocked, expired or out-of-scope latest decision is the cause; record a proper successor decision
rather than editing an existing one. The ledger is append-only.

Migration 0236 makes acquisition-spell currency cheap enough for a genuine season HPN input. Before
it, the season build and the v2 input finalizer asked `outcome_hpn_acquisition_spell_is_current` once
per player-stat row (finalization asked twice). Each call re-derived its spell's whole registration
currency, which is the same for every row of that spell. A v3 check also scanned too widely. Its
window-completeness and retirement anti-joins ran `outcome_acquisition_appearance_fact_identity_current`
on every measured appearance fact, and `outcome_acquisition_spell_registration_current` on every
reviewed v1/v2 spell. Only then were the results matched to the spell's player and club. At about one
second a call, a 2025 build of about 20,000 rows exceeded a 60-minute statement timeout. After 0236:

- Those two predicates sit behind `CASE` guards on the conditions already next to them. They now run
  only for the spell's own out-of-window facts and same-player, same-club covering spells.
- `outcome_hpn_acquisition_spell_source_current` is copied byte-for-byte from the per-row function. The
  one change is that it takes the spell's registration currency as an argument.
- The build evaluates `outcome_acquisition_spell_registration_current` once per candidate spell in a
  materialized CTE. The finalizer does the same once, into `registered_spells`, before its row loop.
  Each row still checks its own source, capture, field map and `observedThrough` date.

Currency rules and fail-closed results are unchanged. The per-row function remains for other
callers. Each edit asserts its fragment and a reverse identity against the deployed definition, and
`afl-hpn-acquisition-spell-currency-postgres.test.ts` compares the result with the original 0233
definition. Per-row resolution checks in the finalizer
(`outcome_hpn_pav_*_resolution_current`) still walk each decision's identity-assignment chain per
row. If a genuine finalization is still slow, measure those first.

Migration 0240 bounds HPN input finalization to memory and time proportional to its content. A 2025
season input (about 20,000 player-stat rows and 216 results) carries a content JSON of tens of
megabytes, stored compressed in TOAST, and every reference to `NEW.input_set_json` in a statement
decompresses all of it again. Finalization made such references per row. Per-row references in a join
filter are also kept until the join emits a row. After 0236 the build reached finalization, but one
backend grew to about 2.5 GB resident in a 3 GB VM and swapped for ten hours. The causes were:

- the exact-transition check ran `to_jsonb(NEW)` and `to_jsonb(OLD)`, which build in-memory trees of
  the whole row at about fifty times its serialized size;
- every conserved row was tested with `content.rows @> [row]`, a scan of every row;
- every factual match and appearance member rescanned the factual-universe envelopes;
- every candidate spell re-derived the knowledge boundary from the whole document;
- corroboration scanned the whole input once per match, club and subquery;
- the excluded-row and statistical-selection helpers re-read the whole document per member.
- the two finalization triggers' `WHEN` conditions read three content fields each, and all six
  decompressed copies stayed allocated beneath the triggers and the finalization.

After 0240 the trigger conditions read those fields through `outcome_hpn_pav_json_path_text`, which
releases its copy on return. The transition compares records, with the two finalization columns
taken from `OLD`. The
knowledge boundaries are derived once. Each envelope array is read once per statement. A row is
first proven contained by the element with its own decoded-row key; only an unproven row is tested
against the whole array. Two indexes serve corroboration:
`outcome_hpn_pav_input_row_match_club_idx` (an expression index, absent from `schema.prisma`) and
`outcome_provider_appearance_match_club_idx`. The repository inserts rows in batches of 1,000 and
parses the season JSON once. Every check, exception and content hash is unchanged.
`afl-hpn-input-finalization-identity-postgres.test.ts` compares the outcome of the deployed and exact
pre-0240 finalizers for a valid input and each tampering.
`afl-hpn-input-finalization-memory-postgres.test.ts` finalizes a 20,000-row season within a 1 GiB peak
resident set and ten minutes, which the pre-0240 finalizer exceeds. It analyses the season first;
production finalizes in the writing transaction, without those statistics.

In CI, on a 20,093-row input with 73.6 MB of canonical content, the 0240 finalization peaked at
580 MB resident and took about 4.4 minutes. The pre-0240 finalization passed 1 GiB within about one
second and was cancelled at 1.65 GB. Most of the remaining time is the per-row loop, which still
checks each row's identity and spell currency.

The remaining finalization cost is linear. Each statement still decompresses the document once per
reference, and the widest reads it four times, so peak memory is several times the content size.
If a genuine finalization is slow, check `pg_stat_activity` and the backend's `VmHWM` in
`/proc/<pid>/status` before raising limits.

Migration 0243 makes two 0240 checks independent of the join plan. PostgreSQL estimates every
`jsonb_array_elements` at 100 rows, so a season was planned as if it were small, and the plan
depended on whether autovacuum had analysed the just-written input:

- row conservation tested every row against the whole `content.rows` before the anti-join that
  should have proven it, or rescanned every content row once per durable row. On one 20,093-row
  season the statement took from 80 seconds to more than 16 minutes;
- the appearance-envelope check rescanned every envelope fact ID once per member, about 100
  million comparisons, with or without current statistics.

In CI the 0240 finalization therefore took from about 200 seconds to more than the ten-minute bound
on identical input. After 0243 a row is first proven by the element at its own ordinal, the position
the builder wrote it from, and only an unproven row is tested against the whole array. Members and
envelopes meet in one window partition per fact ID. On a local PostgreSQL 16 the season finalization
fell from about 155 to about 50 seconds, and to about 46 seconds with hash and merge joins
disabled. The checks, exceptions and outcomes are unchanged.

The build analyses the new input set's tables just before it finalizes them, in the same transaction.
Autovacuum cannot do that, because it does not see uncommitted rows. PostgreSQL would otherwise plan
the checks with statistics that cover only earlier seasons, or none, and expect a single row for the
new season. On a local PostgreSQL 16 a 20,093-row season took 83 seconds to finalize with only earlier
seasons analysed, and 49 seconds with the `ANALYZE`, which itself takes about one second.

`ANALYZE` holds its lock on those tables until the build commits. It runs with `SKIP_LOCKED`, so a
second season written at the same time does not wait: PostgreSQL logs a warning that it skipped the
tables, and that season may finalize more slowly with the same outcome. A manual `VACUUM` or `ANALYZE`
of the same tables has the same effect on a build.

The role that runs the build must own these tables, or own the database. For any other role
PostgreSQL skips the `ANALYZE` with a "permission denied to analyze" warning, and the season finalizes
at the slower speed.

Migration 0242 evaluates provider identity-assignment continuity once per assignment case rather
than once per row. The season build's decoded-row load asked
`outcome_provider_assignment_continuity_current` for each row's player, match, home-club and
away-club resolution, and the finalizer asked again for each row check. Each call re-reads its chain
from the origin revision to the head. It try-locks every review subject on that span, row-locks the
head, and walks the span link by link. Every club occurrence shares its club's chain of about 1,700
revisions, so the cost grew with the square of the chain length. A 2025 build ran for more than an
hour of CPU time; club lookups cost about 11 ms per row each. After 0242:

- `outcome_provider_assignment_continuity_current_set(text[])` takes every origin decision at once.
  For each assignment case it try-locks the review subjects of the union of the origins' spans, in the
  same sorted order and never waiting. It locks the head `FOR SHARE NOWAIT` once and walks the span
  once from the head down. An origin is current only when its own span passes every per-origin rule
  and holds no subject that could not be locked. Two kinds of origin fall back to the per-origin
  function: a decision found in more than one resolution table, and an origin without an assignment
  revision.
- The build's decoded-row load builds the candidate decisions in a materialized CTE, calls the set
  function once, and looks each row up through a hashed subplan.
- The finalizer computes `current_assignments` once before its row loop. Its per-row checks call
  `outcome_hpn_pav_{player,match,club}_resolution_current_with_assignment`, which are copied
  byte-for-byte from the per-row functions. The only change is that continuity is an argument. The
  migration asserts each fragment and a reverse identity, and refuses to run twice.

The continuity rules and fail-closed results are unchanged, including a held review subject or head
lock. The per-origin function remains for writers, fact guards and other readers. Each
`(assignment_case_id, assignment_revision)` chain index already existed from migration 0128.
`afl-assignment-continuity-set-postgres.test.ts` checks the set function against the per-origin
function in 22 chain states. These include current, superseded, confirmed, withdrawn, retargeted,
gapped, duplicated and moved-head chains, and a subject or head held by another session. With 2,000
rows over twenty 600-revision club chains, the per-row cost fell from about 6 ms to about 0.1 ms.

The advisory-lock count does not change. Both forms hold exactly the review subjects on the spans
they read until the transaction ends: 11,900 in that measurement. A season build or finalization
therefore needs a lock-table slot for every distinct review subject from each chain's earliest
referenced revision to its head. The genuine 2025 build held about 90,000. The shared lock table
holds about `max_locks_per_transaction × (max_connections + max_prepared_transactions)` entries.
At `max_locks_per_transaction=1024` it overflowed with "out of shared memory". CI and the disposable
harness use 2048. Size the setting to the season before a genuine build, then restart PostgreSQL.
Reducing the lock count would need a different writer protocol, such as one lock per assignment case.

Migration 0290 makes the per-origin function itself walk each assignment case once per transaction.
Every factual row insert asks `outcome_provider_assignment_continuity_current` for its player, match
and club assignment decisions, so a season's fact batch (about 9,100 rows in one transaction over
about 70 club cases whose heads sit about 1,000 revisions above their origins) repeated the same
walk thousands of times. The function now remembers, until the transaction ends, what its last walk
of a case proved: for that head (revision and decision) and the lowest revision it walked, the
lowest revision from which the suffix to the head passes every per-origin rule (the walk of
migration 0242's set function). A later origin at or above the walked revision is answered from
that verdict. A lower origin walks again and replaces it, unless the walk already found a break,
which lies inside the lower origin's suffix too. The rename keeps the unchanged 0128 walk as
`outcome_provider_assignment_continuity_current_uncached`. Origins that walk cannot represent (a
decision in more than one resolution table, or one without an assignment revision) still go to it.

The remembered verdict is the per-origin answer because nothing it read can change while it is used:

- Other transactions cannot change it. The walk holds the head `FOR SHARE` and an advisory lock on
  every review subject of the walked span until the transaction ends. A new link must advance the
  head, and every review decision takes its subject's advisory lock first; a successor review must
  share the superseded review's subject.
- The same transaction cannot change it unseen. A `BEFORE ROW` trigger named
  `zzz_outcome_assignment_continuity_memo` on `outcome_review_decision`, the three provider
  resolution tables and `outcome_provider_identity_assignment_head` bumps a transaction-local
  generation on every insert, update or delete, and a verdict from an older generation is never
  used. The trigger is enabled `ALWAYS`, so replica-mode writes bump it too. It must stay the last
  `BEFORE` trigger on each table, so no trigger can remember a verdict between the bump and the row
  change; the migration refuses to run if a later-sorting trigger exists. A new trigger on those
  tables must sort before it.
- Savepoints roll back the verdict, the generation and the locks together.

Nothing is remembered from a call that fails on a held lock, a missing, moved or inactive head, or a
kind or identity mismatch, so those calls re-check every time, as before. Each case's verdict lives
in its own transaction-local setting, `statly_assignment_continuity.c<md5 of the case id>`, with the
case, generation, `current_user` and head it was proved for. Cases never share a setting: a fact
batch interleaves hundreds of short player and match cases with the long club cases, and a first
version with 64 shared slots kept evicting the club verdicts. The rules, the locks
taken and the fail-closed results are unchanged. `afl-assignment-continuity-memo-postgres.test.ts`
checks every origin of the 22 chain states against the uncached walk in five evaluation orders,
twice per transaction, with a subject and a head held by another session. It also checks a lock
released mid-transaction, a withdrawal and a moved head written inside the transaction, a
rolled-back savepoint, and that nothing outlives the transaction. With 1,500 shuffled rows over
twenty 600-revision club chains, both forms take the same 12,000 advisory locks and the memo is
about 40 times faster per row (76 ms to 1.7 ms on the grading VM).
On a copy of the genuine database the 2017 AFL Tables fact batch (18,216 facts, rolled back) took
1,813 s to insert with the per-origin walk and 405 s with the memo; continuity itself fell from 1,471 s
to 60 s. The spell-currency query of spells-derive fell by about a fifth; it is now dominated by
`outcome_afl_trade_canonical_json`. Provider resolution runs each decision in its own transaction, so
the memo does not change it (continuity is about 1.5% of a resolution decision).

Canonical one-sided departures use `PostgresCanonicalPlayerDepartureRepository` and migration0211.
They require a current promoted incoming asset, exact `player_departure_reference` source claim,
retained batch/Gate/custody authority, and an exact review by a currently scoped canonical promoter.
The record retains its leaving club and year; it creates no receiving club or trade. One canonical
departure is allowed per acquired asset, and exact replay reuses it. Direct writes are guarded;
registered content is immutable. Conflicting corrections require an explicit successor design,
not an update or another departure for the same acquisition.

`canonicalDepartureSpellBinding` supplies explicit year bounds to registration v2. The database
checks that the departure belongs to the spell's exact acquisition and that its bounds/evidence
match the registered departure. A revoked departure review or withdrawn source makes current
departure and spell reads fail. Incoming trade checks and v2 restrictions on exact-day consumers
remain enforced. Source staging, canonical registration, spell registration and numerical admission
are separate steps; passing synthetic integration tests claims none of the genuine records.

The v16 session parser also reads retained2012 mini-draft rules and closing paperwork: it emits the
October8–26 window, Martin1/Hogan2 membership, boundary selections and completion. It emits neither
an exact day nor a completed total from prospective capacity. The2011 retrospective claims from the
same rules URL remain separately scoped. Migration0198 adds exact source/year/pathway eligibility; a supported completeness proof remains required. Reviewed capture scope and completeness evidence must be satisfied before genuine2012 session admission.

Parser v17 preserves the2012 maximum of two selections as `draft_selection_capacity`, separately
from completed membership. The TypeScript membership/session owner can prove exhaustion only when
the independent closing document confirms completed use of both distinct numbered rights; it retains
the source evidence and null exact day. This proof rejects partial use, duplicate rights, mixed total
mechanisms and mismatched source scope. Migration0199 adds the capacity claim and a separate SQL exhaustion check to the reviewed window
inventory owner. It authenticates the independent roster, completion and both boundary records while
retaining the existing source/currentness checks. The bounded2012 synthetic fixture exercises public correction persistence, promotion, replay, null-day
readback, acquisition registration and source revocation. Promotion rechecks session evidence before
new writes and replay; altered capacity or completed membership cannot reuse a finalized receipt as
current authority. Record genuine capture and admission results separately for each authorized target.

The bounded2010 `resolveCompletedDraftListTotal` calculation keeps an all-list total, named rookie
additions and marked rookie slots separate. It requires independent source references, exact club
labels with matching counts, unique names and disjoint selection numbers before deriving the national
selection count. It neither emits a source-reported total nor authenticates source authority. The
caller must establish exact source scope, population meaning, chronology and club-label bindings;
raw spelling differences must remain traceable. The parser, SQL/currentness and public persistence
integration described below enforce these requirements before canonical promotion.

The2010 population contracts distinguish `draft_completed_list_total`, `draft_rookie_list_additions`
and `draft_rookie_promotion_slots`; only Official AFL and explicit fixtures may emit them. The bounded
HTML helper `parseOfficialAflDraft2010ListFacts` validates the exact URLs, publication metadata and
article-body digests for AFL114795 and469544. It preserves original club labels and extracts only
labelled additions or PR slots, including unnamed slots without inventing players. Parser v18 routes
these helpers. The reviewed PDF mapping, scoped label bindings and SQL population/union checks below
complete the implementation; each execution still requires current source and identity authority.

The2010 total resolver also retains explicit additions-label/slot-label pairs for the exact reviewed
AFL114795/AFL469544 source pair. These mappings apply only after the2010 national scope and source
checks; they do not modify either claim or install global aliases. Each slot club can match only once.
Different names such as Adelaide versus Adelaide Crows remain rejected unless the exact reviewed
uppercase source label is supplied. Genuine PDF custody and SQL admission remain separate requirements.

PDF page ingestion requires an explicit asynchronous `parsePdf` dependency. It receives a copy of
original captured bytes after authority, digest, immutable storage and readback checks, with the
original `application/pdf` capture reference. Missing PDF parsers fail closed; PDF bytes never enter
the HTML decoder. Parsed claims still pass the existing field-authority and staging checks. This
transport boundary alone does not register the2010 annual report or authorize a PDF source: exact
source parsing, runtime routing and genuine evidence completion remain required.

The2010 annual-report PDF uses an explicit reviewed-document mapping in
`officialAflDraft2010PdfFacts.ts`: exact URL, original PDF SHA256 and page65 (printed74) bind
its reviewed107 list-additions statement. This is not runtime PDF text extraction; changed bytes
require fresh review. The total remains separate from the derived79 national selections. The runtime
has a PDF parser dispatch and the fetcher accepts only this exact resource URL as PDF. Provider/Gate
source eligibility is checked separately from Gate permission; migrations0200–0203 supply population,
union and source integration. Genuine registration requires the authorized execution record. Preserve actual
observation timestamps; no historical publication timestamp is inferred from the document or URL.

Combined session projection and reviewed correction now accept the three2010 population claims:
reported list additions, classified rookie additions and marked rookie slots. They derive the national
selection count through `resolveCompletedDraftListTotal`; they do not emit a reported79-total claim.
All three sources are required exactly once, with matching counts and disjoint rookie/inventory slots.
The mechanism cannot mix with completed-selection totals or mini-draft capacity. Existing complete
membership, dates, completion and first/last boundary checks still apply before selecting a candidate
subset. Reconciliation maps these same source claims without replacing their original population values.
Migrations0200–0203 integrate these claims with SQL/currentness and exact source eligibility.
Registration and admission still require authenticated execution through the existing owners.

Migration0200 adds `outcome_completed_list_population_exact` for the separate2010 list populations.
Exact-date and window inventory owners call it on their authenticated evidence set. It checks distinct
source custody, exact population shapes, reviewed club-label pairs, rookie counts, unique/disjoint
slots and complete inventory size. It rejects mixed reported-total/capacity evidence and retains the
independent total-versus-terminal-document requirement. Existing source authorization still applies;
this migration alone does not enable new source URLs or establish genuine2010 session admission.

`officialAflDraft2010SessionFacts.ts` preserves the incomplete main report as77 separate
`draft_completed_member_number` claims, with the rookie-slot claim and pick1 boundary. Independent
Polo and Collingwood reports add103 and104; the club report also establishes the2010-11-18 date and
completed occurrence. These source-bound numbers cover the retained79-member inventory without
normalizing the12 source name variants or inferring blank slots as passes. The club report does not
explicitly state that104 is the global terminal selection, so this parser does not emit a last-boundary
claim. Parser v18 routes this helper; the numbered-union and member-identity owners below derive
terminal coverage without changing the source claim. Genuine registration requires retained source
and identity authority.

`resolveCompletedDraftNumberedUnion` proves the reviewed2010 membership from77 main-list claims,
Polo103 andYoung104, together with the separate107/28 population proof. It validates source custody,
unique numbers/names/evidence and exact inventory equality. It derives104 as the maximum of that
exhausted membership, recording this basis separately from source claims. Combined projection accepts
this membership mechanism but still requires an authenticated terminal identity boundary; the helper
alone cannot manufacture a reported-last assertion or canonical player/club identity. Migrations0201–0203
integrate the union, terminal identity and exact source routing; admission still requires current authority.

The2010 club parser now emits `draft_session_member_identity` for Tom Young/Collingwood/104, with no
first/last assertion. The strict contract is limited to2010 national session1. Identity work building,
reviewed correction and reconciliation use the existing player/club resolution owners. Combined
projection derives a terminal boundary only after the exact numbered union is complete and this
identity matches the terminal member's document/capture/artifact and inventory player/club IDs.
It rejects duplicate or unbound identities, mixed reported-last claims and missing identities. Source
claims remain unchanged. SQL reconstruction/currentness, source field scope and genuine identity
registration are still required; TypeScript verification is not canonical admission.

Migration0201 provides pure `outcome_completed_numbered_union_exact` reconstruction for83 facts:
three population claims,79 numbered members and one source member identity. It verifies the exact
reviewed source allocation/custody, unique members and evidence,107/28 population exhaustion and
Tom Young/Collingwood/104 identity on the same club source as the terminal member. It does not
register that identity or grant source authority. Migration0202 connects the predicate to session
inventory and canonical currentness; unknown or mixed facts reject.

Migration0202 connects the83-fact numbered-union predicate to exact/window inventory validation and
conserves member-identity evidence in reviewed admission scope. It retains independent terminal-document
checks and the existing approved, non-superseded player/club identity joins. A derived terminal cannot
mix with a reported-last claim or multiple sessions. Source eligibility still applies. Direct fixture
SQL verification covers valid2010 inventory and terminal identity revocation. Migration0203 supplies
exact source routing; genuine capture, registration and admission require target-specific execution evidence.

Completed-session parser v18 routes the exact2010 membership/Polo/Collingwood/additions sources.
Provider scope requires2010 national, v18 and exact article publication timestamps. The reviewed PDF
uses the actual runtime import timestamp as effectiveAt; no publication date is inferred. Migration0203
adds only the five exact source keys for2010 national and accepts member-identity evidence through the
existing registered identity review guard. Wrong URL/year/pathway reject. The Collingwood fetch exception
is exact-URL only. Gate field authorization remains unchanged: every emitted field still requires an
explicit reviewed mapping and archive request. Verify and retain governance, capture, identity and
promotion results for the authorized target; parser eligibility is not source permission.

Parser v19 (see "Capturing source evidence") changed only the shared 2020–2023 report routing. The
thirteen per-season parsers under `src/server/aflTradeIntelligence/source/` (2010 list and session,
2011–2019 sessions, 2011 and 2012 mini drafts) still read only `.article__date > time`, so a live
recapture of any 2010–2019 page refuses until they are changed under a later parser version. Their
existing captures stay valid.

Migration0204 requires session boundary and member-identity approvals to retain the exact source
observation, entity and season. A same-name approval from another season cannot substitute for it.
The identity loader preserves distinct subjects when collecting resolutions. Existing candidates
that omitted a required season-specific resolution must be rebuilt through authenticated successor
construction; registration alone does not repair their immutable resolution sets. Verify rejected
source/identity authority and exact replay before admission. No new source capture is needed when
the reviewed observations and approved subject decisions are already retained.

Reviewed status correction uses `prepareReviewedStatusCorrection` and migration0205 after session
coverage is authenticated. The successor changes only unresolved transaction/selection statuses to
single-source when complete usable legs, resolved parties and exact selection/session evidence
support them. It preserves custody, special rights, date precision and every prior record. Both
application and SQL owners authenticate the finalized parent and current approvals; successor
identity records must equal the parent's. Use the existing reconciliation repository for persistence
and replay. Status readiness does not establish canonical admission or entitlement exercise.

For future picks, custody source provenance follows the recorded observation year, while
`draft_season_year` remains the pick's target draft year. Do not require a later draft-year capture
for an earlier evidenced transfer or replace partial observation dates with invented timestamps.

The historical draft/trade reader accepts typed passed, unused, later-package and rookie-elevation
pick endpoints without a draft-selection row. It leaves drafted-player and actual-pick fields empty
and continues rejecting missing or mismatched selected endpoints and pick identities.

### Reviewed legacy trade-year bindings

Migration 0212 lets a reviewed acquisition binding use January 1–December 31 of the
immutable promoted transaction year when the original trade has no exact date or
stored precision. These are uncertainty bounds, not claimed event days. The year
must match the original promoted transaction and event season; narrower ranges,
other years and fabricated exact dates fail. Existing promotion, identity, review,
custody and source-ancestry checks still run. The reviewed departure/spell stores
the immutable binding; original event and asset records are unchanged. This does
not admit numerical valuations or convert year bounds into exact-day observations.

### Reviewed continuity references

The exact continuity parser emits season membership separately from a supported
observation cutoff. A final playing season does not imply December 31 membership;
retired rookie listing does not imply appearances. Rules named `reviewed-continuity-*`
require every referenced continuity artifact to have a current retained claim matching
the player/club and covering the cutoff. Migration 0215 also requires each claim to
enumerate every post-trade season from acquisition year + 1 through the observation
year; later membership cannot authenticate an earlier spell. At least one continuity
reference is required. Migration 0216 rejects unmatched and wrong-capability artifacts
rather than filtering them out of validation. Both player capabilities are dispatched by the external-ingestion runtime.
Withdrawal invalidates current reads. Partial calendar coverage remains explicit
and must not be treated as complete numerical outcome admission.

Departure currentness also requires the retained recorded player/club names to
match their immutable canonical identities (migration 0214); a reviewed claim for
one subject cannot close another subject’s acquisition.

### Entitlement evidence in promotion-backed releases

Migration 0218 derives each promotion's required capture set from its import runs and the evidence
referenced by authenticated entitlement snapshots for its exact corpus assets. The release loader
and SQL candidate guard use this same association set. Retained activation, exercise, revision or
identity-replacement evidence can therefore belong to a factual release without being an import
source of the original trade. Unrelated captures are excluded; canonical corpus membership stays
unchanged. Every included capture still passes scope, knowledge-cutoff, exact receipt and current
source-rights checks. Missing or withdrawn entitlement authority rejects construction. Existing
releases remain immutable; construct a successor with actual operation timestamps and verify replay.

### Historical pilot promotion anchors and trade years

Migration 0226 corrects the exact Jeremy Cameron cohort binding: a promotion-backed lineage's
`valid_from_season` and `valid_through_season` come from its source promotions' anchor years, while
the retained canonical trade can have an earlier event year. The reviewed Cameron source promotion is
anchored to 2021 and contains the exact 2020 trade. Binding requires that exact 2021–2021 anchor
range, rather than using the trade year as its source anchor. It still requires the exact 2020
canonical event, immutable release membership,
current Gate 2 and source rights, reviewed acquisition spell, postseason context and live dispatch
claim. Migration 0227 permits the immutable release to contain other transactions, while requiring
exactly one reviewed Cameron event version in its sealed membership. The reader authenticates every
member's bytes but returns only Cameron as the pilot cohort trade. These corrections grant factual
binding only. Migration 0228 binds the reviewed spell's native player and receiving-club IDs to
the unique approved player asset in that exact event's sealed release. It does not assume display
name-shaped IDs; the release member's retained hash authenticates the comparison. Numerical
qualification, grading and public activation follow separate checks.
