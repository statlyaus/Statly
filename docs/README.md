# Statly documentation

This index lists Statly's current, maintained documentation. Source code and configuration remain the
authority when a document and implementation disagree; fix the document in the same change.

## Architecture

- [Public AFL Draft & Trade Outcomes](architecture/afl-trade-intelligence.md) — separate
  public/non-fantasy boundary, immutable source evidence, isolated PostgreSQL target, reviewed factual
  releases, and rollback.
- [AFL trade value-line method](architecture/afl-trade-value-line-method.md) — approved and live: each traded
  asset's value over time, pick-to-player credibility blend, matched-bid shares; retires grade rules v14–v18.
- [Statly Value method](architecture/afl-statly-value-method.md) — in build, not published: a match value
  fitted to results, in points or wins above replacement, to replace HPN PAV after its stage 2 gate.
- [AFL trade source-rights assessment](architecture/afl-trade-source-rights-assessment.md) — approved
  source policy: which providers the trade pages may use, and the conditions on that use.
- [Draft-pick identity rules](architecture/afl-draft-pick-identity-rules.md) — the six rules that tie a
  traded pick to the selection it became, enforced at finalization.
- [Official AFL ratingPoints source assessment](architecture/afl-player-rating-points-source-assessment.md) —
  evidence for issue #574; authorises no capture or use.
- [Runtime and data platform](architecture/data-platform.md) — current ownership boundaries and the
  accepted production target.
- [Authorization model](architecture/authorization.md) — access tiers, participant and manager rules,
  operator and scheduler credentials, and known divergences.
- [Realtime delivery](architecture/realtime.md) — Socket.IO, Redis, BullMQ, reconnect, and authority
  boundaries.
- [Hybrid repository and runtime ontology](architecture/hybrid-ontology.md) — symbolic authority,
  probabilistic inference, evidence lineage, and supported local capabilities.

## Domain

- [Fantasy model](domain/fantasy-model.md) — category head-to-head scoring, league/season scope, and
  default categories.
- [Drafts and waivers](domain/draft-and-waivers.md) — draft commands, persistence, roster projection,
  and waiver availability.
- [AFL tipping](domain/tipping.md) — tips that lock at the bounce, scoring from official results,
  private comps and their ladders.
- [Fantasy basketball](domain/basketball.md) — the separate NBA category track: categories, weeks,
  owner-only league profiles, NBA reference data, and data-source licensing.

## Development

- [Setup](development/setup.md) — Node, environment, Firebase, Redis, and local-stack setup.
- [Testing](development/testing.md) — supported checks and disposable database rules.
- [Dependency overrides](development/dependency-overrides.md) — reviewed npm override rationale.
- [Delivery](development/delivery.md) — pull requests, native auto-merge, archival policy, and
  post-merge verification.

## Product

- [League competition rules](product/league-competition-rules.md) — fixtures, lineups, scoring,
  standings, finals, and commissioner actions.
- [Design principles](product/design-principles.md) — AFL-first product quality, responsive data
  density, accessibility, and evidence expectations.
- [Style guide](product/style-guide.md) — the rules for colour, type, shape, components and copy, and
  the tests that check them.
- [Style decisions](product/style-decisions.md) — what the owner decided about the look and wording,
  and when.

## Runbooks

- [Public AFL Draft & Trade Outcomes operations](runbooks/afl-trade-intelligence-operations.md) —
  workbook/fitzRoy capture, factual release operations, optional valuation scheduling, health,
  incidents, recovery, and model-change review.
- [PostgreSQL go-live checklist](runbooks/postgresql-cutover.md) — provisioning, secrets, schema,
  deploy order, and smoke checks for the production fantasy database; not started.
- [Player identity consolidation](runbooks/player-identity.md) — reviewed production data operation.
- [AFL live player stats](runbooks/afl-live-stats.md) — turning on player stats during games, checking them,
  and turning them off.
- [Monitoring and alerts](runbooks/monitoring-and-alerts.md) — Sentry Crons monitors for the scheduled
  jobs, socket server and worker error reporting, and the Sentry settings only the owner can make.
- [Phone app release](runbooks/mobile-release.md) — store accounts, signing, submission, and the privacy,
  rating and review answers for the App Store and Google Play.
- [Browser extension release](runbooks/extension-release.md) — building the package, and the listing and
  privacy answers for the Chrome Web Store.

## Subsystem guides

- [Phone app](../mobile/README.md) — the Statly Fantasy app for iOS and Android.
- [AFL ETL](../etl/README.md) — Footywire/fitzRoy ingestion and validation.

## Documentation policy

- Keep enduring decisions, non-obvious boundaries, and executable runbooks.
- Keep historical narration, completed plans, screenshots, and implementation summaries in merged
  pull requests and Git history.
- Do not add absolute local paths, real credentials, environment files, or claims that have not been
  verified from the current repository or deployed environment.
- Run `npm run docs:check` whenever Markdown, environment examples, agent instructions, or internal
  links change.
