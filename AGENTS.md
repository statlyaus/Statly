# Statly Codex Guide

## Product

Statly is an AFL fantasy platform built around category head-to-head leagues. Teams compare selected
stat categories each matchup; leagues can record every category result or award one matchup result to
the team winning the most categories. The default real-data preset is goals, tackles, inside 50s,
intercepts, contested marks, rebound 50s, contested possessions, effective disposals, and score
involvements.

## Repository map

- `src/app`: Next.js pages and HTTP transport routes.
- `src/server`: shared domain services, repositories, workers, and read models.
- `src/types`: cross-boundary domain and API types.
- `prisma`: relational schema and migrations.
- `etl`: Footywire/fitzRoy ingestion into the live-stat boundary.
- `mobile`: the Statly Fantasy app for iOS and Android (Expo), its own npm package on the same API.
- `tests` and colocated `*.test.*`: regression and browser coverage.
- `docs`: canonical architecture, domain, development, product, and runbook documentation.

## Mandatory engineering workflow

For every request that creates, changes, fixes, refactors, reviews, or prepares delivery of
repository files, load and follow `.agents/skills/statly-engineering-workflow/SKILL.md`.

The workflow is mandatory even when a request does not explicitly name a skill. Work on one file at
a time. Complex changes and files over 300 lines require an approved proposed edit plan before
editing.

## Agent skills

### Routing

Use [`docs/agents/skill-routing.md`](docs/agents/skill-routing.md) as the Statly-owned routing layer
over the locked upstream skills. Do not recommend or invoke upstream routes that are not
installed in this repository, and keep domain, architecture, specification, and delivery records in
the Statly-owned locations defined there.

Delivery skills (review loop, council, file PR, PR findings, modernize, takeover, catch up, full
send, full stop) are explained in
[`docs/agents/delivery-skills.md`](docs/agents/delivery-skills.md); the agent offers the fitting one
at its moment.

### Issue tracker

Issues and specifications use `statlyaus/Statly` GitHub Issues only when tracker writes are requested.
See `docs/agents/issue-tracker.md`.

### Domain docs

Use the existing `docs/domain/` and `docs/architecture/` sources; do not create a parallel context or
ADR structure. See `docs/agents/domain.md`.

### Setup and upstream updates

The upstream `setup-matt-pocock-skills` skill is not installed. Where `to-spec` or `to-tickets`
expect its configuration, apply the Statly-owned constraints in
`docs/agents/setup-matt-pocock-skills.md` instead, without modifying vendored upstream skill files.

Run `npx skills update -p -y` only on a dedicated scheduled branch or pull-request branch, never
directly against `main`. Review upstream instruction changes and require the normal CI and pull
request gates before merging them.

## Sources of truth

- Prisma services own protected league, season, membership, draft, pick, roster, lineup, matchup,
  trade, and waiver state.
- Firebase Authentication owns identity. Verified Firebase UIDs must still pass league- and
  season-scoped authorization at the server/data boundary.
- Firestore is an ingestion or compatibility projection surface; it must not silently become the
  authority for protected fantasy state.
- Redis coordinates ephemeral queues, locks, caches, and Socket.IO delivery. Durable domain state
  belongs in Prisma.
- `src/types/fantasyCategories.ts` defines valid categories and the default preset.
- `src/server/leagues` owns league scoring, standings, fixtures, and competition rules.
- `src/server/draft` owns draft commands, persisted picks, projections, and realtime publication.
- Fantasy basketball is a separate track: `src/types/basketball.ts` defines its categories,
  `src/server/basketball/ingest` owns the global `Nba*` reference tables, and
  `src/server/basketball/leagues` owns the private, owner-scoped `Basketball*` league profiles. See
  [fantasy basketball](docs/domain/basketball.md).

See [documentation index](docs/README.md), [runtime boundaries](docs/architecture/data-platform.md),
and [fantasy model](docs/domain/fantasy-model.md). Draft-room reliability work may use
`.agents/skills/draft-reliability-loop/SKILL.md`.

## Setup and verification

Use Node 22 and npm:

```sh
npm ci
if [ ! -e .env ]; then cp .env.example .env; fi
npm run dev
```

Before each commit, run `npm run check:changed`. It checks only the files changed against `origin/main`
(committed, staged, unstaged and untracked): Prettier, ESLint, the matching typecheck once, and
`vitest related`. Use it instead of chaining those tools by hand.

Run checks relevant to the changed boundary. Before a pull request, run the full supported set:

```sh
npm run docs:check
npm run lint:ci
npm run typecheck
npm run test:unit
npm run test:int
npm run test:e2e
npm run build
```

Use disposable databases or fixtures for verification. Never use `prisma/dev.db` as a test target.

## Safety boundaries

- Never read, print, stage, or commit `.env*`, `.Renviron`, credentials, service-account JSON,
  Firebase exports, local databases, or generated test/build output. Only clearly named examples
  belong in Git.
- Do not mutate shared or production data without an explicit, reviewed runbook and authorization.
- API routes are transport adapters. Authenticate there, then call shared server logic that enforces
  membership, role, league, and active-season ownership.
- Draft picks, roster projection, queue/watchlist state, and waiver availability must converge from
  one persisted command boundary and survive refresh/reconnect.
- ETL uses Footywire through fitzRoy and fails closed; do not add mock fallback to production paths or
  normalize weak external identities inside rendering code.

## Review rules

1. Reject changes that authorize only in UI or route code while leaving the data boundary open.
2. Reject cross-league or cross-season queries, cache keys, events, and writes without explicit scope.
3. Reject realtime success that is not backed by persisted state and reconnect/catch-up behavior.
4. Reject Firestore or fallback data becoming canonical through an error path.
5. For UI work, preserve semantic tokens, keyboard access, accessible names, focus visibility, and
   mobile reflow; follow the rules in [the style guide](docs/product/style-guide.md) for tokens,
   components and user-facing copy; use `.agents/skills/product-design-review/SKILL.md` for
   product-level reviews.
6. Read review comments before calling a change reviewed, and confirm a review actually ran: a reviewer
   that skipped or exhausted its budget leaves nothing to read, so silence is not approval. Verify a
   claimed fix in the code or by reproducing it rather than trusting an "addressed in `<sha>`"
   annotation, which has been wrong in both directions.

## Done

A change is done when the requested behavior and owning boundary are correct, focused regression
coverage passes, relevant lint/type/test/build checks pass, browser behavior is verified when user
flows changed, documentation matches the result, every review comment carries a recorded decision with
any claimed fix verified, and the diff contains no protected or unrelated files. Delivery follows
[the pull-request runbook](docs/development/delivery.md).

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
