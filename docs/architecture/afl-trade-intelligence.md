# Public AFL Draft & Trade Outcomes

- Status: the public archive, exact approved AFL Tables/Footywire/Fryzigg policy factories,
  persisted Gate and factual-release registries, factual read contracts, normalized outcomes
  PostgreSQL migrations, durable object adapters, and the server-only public runtime composition
  exist. Disposable PostgreSQL rehearsals cover the factual-release lifecycle. Hosted infrastructure,
  production-grade provider custody, reviewed real-data releases, deployment, and production
  verification remain incomplete.
- Last verified against source: 2026-08-14

## Purpose

Statly's AFL Draft & Trade Outcomes capability is a public, non-fantasy research domain for historical
AFL transactions and the factual outcomes attached to them. Its first responsibility is to preserve
what moved, resolve public AFL identities and pick lineage, and report governed acquisition-spell
facts such as games, goals, votes, and awards. Trade results come from the value lines described in
[AFL trade value-line method](afl-trade-value-line-method.md) and reach the public only through one
owner-approved bundle ([Public trade pages](#public-trade-pages)).

The original workbook is a private, frozen migration baseline and golden fixture only. It is not a
production source, interchange format, request-time dependency, downloadable product, generated
release output, or manually maintained competitor to the reviewed public release. The long-term
authority target is an isolated hosted PostgreSQL database; permitted raw HTTP responses and the
temporary migration workbook belong in immutable object storage under their exact retention policy.
After historical reconciliation closes, production contains no workbook reader, fallback, export
job, workbook-shaped table, or public workbook link. Neither PostgreSQL nor object storage is
authoritative merely because it is described here.

The capability is distinct from protected fantasy trading:

- public reads do not require a Statly account, fantasy league, membership, or roster;
- no Statly user owns a public AFL trade, player, pick, valuation, or lineage record;
- club custody means control by a real AFL club at an effective point in time;
- `LeagueTradeThread`, `LeagueTradeOffer`, fantasy roster ownership, and league authorization remain
  owned by the protected fantasy domain; and
- internal review or publication controls use operational authorization, not fantasy roles.

## Version-one scope

Version one is constrained as follows:

- AFL men's transactions are the initial competition scope;
- the initial historical migration covers transactions from 1988 through 2025, after which recurring
  source captures and reviewed superseding releases replace workbook imports;
- annual acquisition evidence covers 2000 through 2025 and preserves `National`, `Rookie`,
  `Mid-Season`, `Pre-Season`, `Mini-Draft`, `Trade`, `Free Agency`, `Pre-Draft`, `Post-Draft`, and
  `Training Squad Selection` as distinct mechanisms;
- factual publication starts with games, goals, coaches votes, Brownlow votes, and evidence-bearing
  achievements where the approved source set and acquisition-spell rules support them;
- salaries, contract amounts, injury histories, commercial value, and causal-impact claims are out of
  scope unless a later reviewed source and release explicitly adds them; and
- workbook grades and legacy `Expected` and `Actual` fields are migration-only evidence and can never
  become Statly's authoritative assessment, grade, training label, or value unit.

## Source capability and evidence hierarchy

Source authority is field-specific. No provider wins globally, agreement is not treated as proof of
independence, and conflicts are never resolved by majority vote or silent overwrite. Each material
fact is published as `single_source`, `corroborated`, `disputed`, or `unresolved`. A dispute or
unresolved claim affecting a party, transfer direction, entitlement identity, custody edge, final
selection, or selected-player identity blocks every lineage-dependent assessment while preserving
the factual evidence for review.

| Fact                                                 | Primary evidence                                                 | Corroborating evidence                                        | Prohibited inference                                                          |
| ---------------------------------------------------- | ---------------------------------------------------------------- | ------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Transaction occurrence and parties                   | Draftguru trade records                                          | Official AFL transaction reporting where available            | A missing page does not delete a transaction                                  |
| Assets received and surrendered                      | Reconciled Draftguru party packages                              | Uniquely addressable detail and official transaction evidence | Display order does not imply transfer direction                               |
| Pick entitlement and custody                         | Statly reconstruction from transaction evidence                  | Official AFL current-order and trade-chain reporting          | A nominal pick number is not a stable entitlement identity                    |
| Final draft type, round, selection, club, and player | Footywire full draft tables                                      | Draftguru year pages and fitzRoy official-AFL player details  | Squad membership does not create a trade or custody edge                      |
| AFL player identity                                  | Official AFL provider identifiers through fitzRoy player details | Reviewed Footywire identities and aliases                     | Display-name equality does not merge players                                  |
| Games, goals, votes, and supported outcomes          | Governed fitzRoy provider observations                           | Other approved fitzRoy providers under field-specific policy  | Missing evidence is not zero and Footywire draft-table games are not imported |
| At-trade pick-value reference                        | Versioned HPN DPVC v3 formula artifact                           | Statly's first-stint pick curve from the value-line fit       | HPN values are not transaction facts, grades, or current player outcomes      |
| Trade result                                         | Statly value lines                                               | None; this is derived output                                  | Source grades or provider values are never imported as Statly results         |

fitzRoy 1.7.0 exposes no draft-order, pick-custody, pick-lineage, or trade-transaction function. Its
official-AFL player-details adapter is valuable for provider player identity, draft year, draft type,
draft position, recruited-from, club, and season evidence from 2012 onward, while its statistical
providers remain the outcomes lane. Footywire's structured full-draft history and official AFL
current-order reporting therefore require separate bounded HTTP capture adapters; they must not be
misrepresented as fitzRoy capabilities.

HPN DPVC v3 is a public reference formula, not a recurring scraped dataset or a source of factual
transaction claims. Its immutable benchmark artifact records the formula
`careerPav(p) = -30.36 * ln(p) + 146.95`, the `career_pav` value unit, supported national-draft
selection domain 1 through 90, 1993 through 2006 Draftguru cohort, father-son exclusion, reported
`R² = 0.73`, source URL, capture digest, version, and attribution. It is benchmark-only, permits no
extrapolation, and is ineligible for rookie, pre-season, mid-season, mini-draft, restricted-access, or
unresolved selection claims. HPN PAV cannot be added to a Statly player or pick estimate in another
unit.

## Product contract

The factual product answers three questions before any valuation is considered:

1. **What happened:** which AFL clubs participated and which players, picks, future-pick
   entitlements, or other recorded consideration moved.
2. **What each club received:** the resolved public identity, pick lineage, and real-club acquisition
   spell for every supported asset.
3. **What was subsequently recorded:** source-grain games, goals, votes, and awards, with an exact
   evidence cutoff, metric definition, coverage status, and release identifier.

A measured zero is distinct from missing, unavailable, unresolved, or not-applicable evidence. Public
outcomes describe recorded contribution and coverage; they do not by themselves establish causal
impact, objective fairness, or a trade winner. Each public response must identify the reviewed factual
release and its effective-through date.

The archive and factual outcomes must remain useful when numerical valuation is unavailable,
withdrawn, stale, or unsupported for a cohort. A failed valuation read on the public trade, trade
detail, or club page is logged and shown as "trade values temporarily unavailable" beside the factual
record; it never hides that record. The public value contract keeps four distinct views:

1. **At-trade decision value:** the distribution of future contribution knowable at the transaction
   date.
2. **Realized club contribution:** contribution delivered to a club after the transaction, stopping
   when the player leaves that club.
3. **Remaining value:** forecast contribution after a stated valuation date.
4. **Current outcome distribution:** a present-day combination of realized contribution and remaining
   value using an explicitly identified valuation bundle.

These views must never be silently combined with each other or with factual metrics. Every numerical
response identifies its value unit, valuation view, effective date, knowledge cutoff, publication,
valuation bundle, and uncertainty.

Permitted language describes model estimates, distributions, assumptions, and evidence. Public copy
must not claim objective fairness, causal certainty, or an unqualified winner or loser.

## Current repository state

The public archive now resolves one immutable active release from the isolated AFL-outcomes
PostgreSQL database. Server-only read helpers load only approved transaction, party and asset
versions that belong to that captured release, then project the public trade, detail and club views
without a Firestore fallback. No active release produces an honest empty archive. The migration
workbook is never queried by a public request path.

The previous versioned Firestore collections and mutable `draftMeta/currentVersion` pointer are legacy
compatibility data, not an archive authority. Public archive reads no longer resolve that pointer or
default collection names. PostgreSQL release registration, typed membership, validation and active
pointer changes use the isolated factual release boundary. This keeps public AFL records anonymous and
prevents fantasy User, League, roster or membership state from owning them.

The public `/draft/outcomes` page and `/api/draft-trades/outcomes` route now expose a strict
`afl-draft-trade-outcomes/v1` read contract for games, goals, coaches votes, Brownlow votes, and
evidence-bearing achievements. The boundary preserves checked zero, missing, partial, differing,
single-source, and unavailable states; requires exact release metadata, metric definitions, scope,
effective-through dates, and source references; structurally rejects fantasy/user identifiers; and
prevents unresolved player identities from carrying checked facts. An active read uses the metric
definitions captured with that exact release, validates each evidence reference and fact cutoff
against them, and rejects repository rows outside exact requested year and metric/status predicates.
The repository owns governed alias, abbreviation, normalization, and text-index matching semantics.
The production-shaped composition reads an active factual release when one exists, never calls a
workbook or Firestore fallback, and returns no rows when no release is active. The annual-workbook
evaluator is a pure staging/evaluation boundary, not a request-time importer or permission to publish
its values.

The migration-only workbook staging boundary treats the immutable `.xlsx` bytes as the raw evidence. A
bounded OPC/OOXML evidence reader validates content types, relationship types, and well-formed XML;
preserves physical sheet order and visibility, row and cell coordinates, complete cell/formula
attributes, styles, shared-string structures, workbook date epoch, cached values, errors, explicit
styled blanks, and every hyperlink relationship before a separate cooked-value reader interprets observable cell values. Cooked values
are staging conveniences, never a claim to be the original cell representation. One workbook creates
one artifact-level, append-only import run containing the all-row ledger and every issue. Its annual
and trade-year partitions are deterministic membership views over those same row identities, not
fabricated captures or duplicated source rows. The capture explicitly lists every AFL season covered
by the artifact, and persistence reloads and reparses the exact custody bytes under a transaction-level
advisory lock before writing authenticated raw-plus-cooked rows, independent sheet/hyperlink evidence,
partition membership, and exceptions atomically. Staging status
never grants release eligibility: reviewed normalization creates later evidence-bearing canonical
records and release membership. No workbook is generated from a release, offered to a user, or
accepted as a recurring production update after sourced cutover.

The trade-ledger subset has a separate content-addressed review boundary. It authenticates the exact
workbook import, every transaction row, every party row, and complete transaction grouping while
excluding the annual metric rows and their independent review issues. Each transaction begins
`pending`; an approval must bind that exact subject, resolve every party to a distinct canonical club,
and explicitly confirm that the assets beside a listed club were received by that club. Decisions
remain private migration-oracle evidence with publication prohibited. A workbook shadow-oracle fact
set can be constructed only when every exact subject has one current approved decision. Pending,
rejected, duplicate, superseded, or subject-mismatched decisions fail closed and cannot become factual
release members. Even a complete workbook review does not replace provider capture and reviewed
canonical promotion: it makes the frozen oracle comparable to provider-backed facts, not authoritative
on its own.

Migration `0049_workbook_transaction_reviews` retains that set, its exact subjects, immutable
decision history, and one guarded current-head pointer per subject in disposable PostgreSQL. Set
registration re-authenticates the approved private workbook capture, exact staging manifest, raw
artifact digest, and complete staged trade-row membership. Decisions use trusted database time and
must advance the exact current head; stale writes and mutation of retained evidence fail closed. The
three local commands are deliberately separate: `outcomes:workbook:prepare-transaction-review`
registers a set against an explicit retained import run,
`outcomes:workbook:inspect-transaction-review` exports pending/current review work, and
`outcomes:workbook:record-transaction-review` records one explicit operator decision with party-order
canonical club identities and direction confirmation. Each command authenticates the disposable
loopback runtime before reading private evidence or decisions. None auto-approves subjects, creates
provider facts, grants model rights, prepares a release, publishes, or activates anything.

The source-independent factual release boundary now defines content-addressed candidate, projection,
and activation-authorization manifests. A candidate pins the archive dataset, source snapshot and
evaluation sets, acquisition-spell rule, metric definitions, reconciliation and exception evidence,
counts, scope, effective-through time, and the complete Gate 0A receipt for every source snapshot. Each
receipt preserves the exact audience, access method, operations, field uses, retention, cache, rights
artifact, and decision that were evaluated. Its projection pins the exact list, trade-detail, club,
player, year, dashboard, and supporting API datasets plus a passed parity report. A separate
deterministic registry requires expected-revision compare-and-swap for registration and every
transition, rechecks current Gate 0A and Gate 4 decisions at activation, and requires Gate 4 and Gate 5
decisions to pin the exact factual release/projection. Gate 5 remains the comprehension/accessibility
decision; a distinct expiring operational authorization pins the environment, scope, release,
projection, parity report, expected revision, rollback window, and engaged write barrier. Activation
supersedes the prior release atomically; withdrawal removes the active pointer without silently
selecting a predecessor; recovery requires fresh validation, review, and authorization. Strict command
parsing and a content-addressed global event chain make malformed, accessor-bearing, forged, or
tampered in-memory state fail closed. A registry-derived selector can produce the exact public read
snapshot, but it is not mounted by the application because no durable approved registry exists.

The activation-time Gate 0A check re-evaluates the complete bound source-rights proposal and original
request at the activation timestamp. It therefore rechecks terms expiry, conditions, decision scope,
audience and commercial/geographic restrictions, operations, retention, cache, and the exact sorted
source fields consumed by each snapshot; every consumed field must have exactly one public-display use.
The operational authorization must also remain inside both its expiry and rollback windows at
activation. Selection is not permanently authorized by activation: every active capture loads the
current Gate 0A ledger and re-evaluates the bound source terms at the serving timestamp, so an expired,
withdrawn, superseded, or narrowed source decision fails closed even before an operator withdraws the
release.

The five-season provider rehearsal has reviewed player-match evidence that is not a member of the
transaction-shaped factual release contract. Migration
`0051_private_reviewed_evidence_evaluation` therefore adds a separate
`retained_private_review` lane instead of inventing factual-release ancestry. Migrations
`0081_corrected_local_review_lineage` and `0082_complete_local_reviewed_evidence` correct its local
capture lineage and define the completed-bundle contract that includes AFL Tables 2026 results. A
current content-addressed bundle must authenticate the two exact current review sets, every
deterministic current review receipt, seven retained source captures and immutable source
artifacts—five AFL Tables player-stat
captures for 2021–2025, one official-AFL player-stat capture for 2026, and one AFL Tables results
capture for 2026—and three exact source-rights artifacts. The current rehearsal bundle contains
48,781 reviewed candidates and 146,343 current decisions. PostgreSQL rechecks the complete review-set
health and exact artifact custody when the bundle is registered, whenever the append-only
authorization head changes, and whenever calculation admission is assessed. One missing,
superseded, altered, or normalization-incomplete capture invalidates the whole lane; partial counts
and zero-valued fallback are not admitted.

This lane is permanently private and non-production. It is not a factual release, dataset admission,
model-training input, public fact set, publication candidate, production activation, or live-capture
authority. Its decision schema and database trigger permit only derived calculations for internal
evaluation and fix every broader permission to false. The operator command is
`outcomes:modeling:record-private-reviewed-evaluation-authority`; it requires the authenticated
disposable loopback `statly_outcomes_test` runtime and an exact expected current decision ID for every
withdrawal or restoration.

The protected fantasy Prisma schema runs on PostgreSQL 16 in development and CI (statlyaus/Statly#760); its
production cutover is unexecuted, and it is not the migration path for this public capability. The trade engine
now has a separate normalized Prisma schema and forward-only PostgreSQL migration history, but no
deployed or authoritative relational store. Its selected deployment target is an independently
migrated managed PostgreSQL database, or an isolated database and role on an approved managed
PostgreSQL service, with separate credentials, connection budgets, migrations, backups, and restore
evidence. The public schema contains no `User`, fantasy `League`, membership, roster, or fantasy-trade
ownership relation.

The repository has a pure factual release selector over deterministic registry state. It also
contains a separate, source-independent PostgreSQL schema and native migration history plus an
injected-client registry adapter that persists the pure registry's emitted event chain and
expected-revision pointer in one read-committed transaction with an explicit global-head row lock
and revision compare-and-swap. The second migration adds immutable artifact custody, capture
attempts and successful snapshots, idempotent imports and source rows, public clubs and players,
reviewed identity assignments, matches and null-preserving metric observations, versioned AFL events
and typed assets, every workbook acquisition mechanism, draft selections, pick lineage, corrections,
acquisition-spell rules and versions, reconciliation, exceptions, and typed release membership. Raw
provider identities remain immutable; review creates an append-only assignment rather than rewriting
source evidence. Release and event-chain foreign keys prevent dangling evidence; native triggers
bind the active pointer to its exact activation event, require gap-free version chains, reject
mutation of analytical evidence, and admit only approved typed release members within the release
cutoff. Shared transaction-scoped locks serialize child insertion, release membership, and registry
publication. Event versions and their parties, assets, selections, observations, and lineage require
same-release source-capture provenance; player-bearing facts also require the exact reviewed
identity assignment in that release. Metric definitions are immutable versions, measured zero
remains distinct from unavailable evidence, and spell evidence cannot extend beyond the release
cutoff. Finalized import and reconciliation runs are append-only. Projection manifests remain
append-only versions so a superseded release can complete a fresh validation cycle, and projection
items carry an explicit non-null identity key within their exact projection. Reviewed acquisition
registration uses the existing spell and rule tables. The
`PostgresAflTradeAcquisitionSpellRegistrationRepository` exposes `registerReviewedRule`,
`registerReviewedSpell`, and `loadCurrentExact`; proposals are content addressed and scoped to
competition and test/nonproduction environment. Migration 0142 retains their canonical content,
review decision and actual registration time. Current reads recheck exact promoted event/asset
membership, the asset's identity decision, scoped reviewer authority, retained event and transfer
artifacts, and rule evidence. Corrections append a gap-free version for the same player, club and
spell; a later return creates a separate episode. Entry uses the incoming asset's event date, and an
outgoing event closes the inclusive interval on the previous day. Appearance dates never supply
missing acquisition dates.

Outside `test_fixture`, reviewed rule and spell registration writes its evidence first. The
repository takes a binding to the registered artifact store, stores each evidence artifact with
`putIfAbsent` and reads it back in full before it opens the registration transaction. That
transaction records each artifact's location, refuses evidence without a matching custody row, and
refuses any cited artifact, including the rule's evidence cited by a spell, that still has no
location, with the named `AflTradeArtifactUnlocatedError`. It also refuses while custody is
unhealthy (`AflTradeCustodyUnhealthyError`, migration 0250): the environment's latest custody
readback must have finished under 48 hours ago with zero failures. A readback run reads every located
`raw_source` row and a sample of the other located classes back through the store and appends one
`outcome_artifact_readback_run` row. A failed write or read-back therefore leaves no location and no
registration. A season (v3) spell cites no evidence bytes and is exempt. A reviewed HPN
nonparticipant cites a retained page, and outside `test_fixture` the HPN input build and its
current-authority read refuse it with the same `AflTradeArtifactUnlocatedError` when that page has no
location. A repository built from a registered store (`bindLocalAflTradeArtifactRepository`) carries
its store location, and every custody writer that writes through one records each artifact's
location in the transaction that writes its custody row.
`test_fixture` has no store, because a local store may only exist in `non_production`, so fixtures
keep the read-and-compare path. Reviewers register through `npm run
outcomes:spells:register-reviewed`, which binds the store before it reads any evidence file.

Evidence that no capture writer produces, such as an owner's approval record that a Gate decision
cites, is stored with `npm run outcomes:artifacts:store-evidence`
(`storeLocalAflTradeEvidence`). It follows the same order: the bytes are written to the registered
store and read back, then one transaction records the custody row, with the repository's read-back
receipt as its custody JSON, and the location. It checks custody health before writing. A retry
reuses the reference already recorded for the bytes.

The Gate decision ledger applies the same write-first rule (migration 0253). Outside `test_fixture`,
a new proposal or decision may cite an `artifact:` reference only once that artifact has a custody
location. For a proposal that covers `evidenceIds` and each condition's `verificationEvidenceIds`. For
a decision it covers `authorityEvidenceIds`, each condition result's `evidenceIds` and each reviewer's
`evidenceId`. `postgresGateDecisionLedgerRepository` checks before it inserts and refuses with
`AflTradeArtifactUnlocatedError`. Insert triggers on `outcome_gate_proposal` and
`outcome_gate_decision` refuse the same rows for any writer that bypasses the repository. Other
reference prefixes address database records and are not checked. The triggers fire on insert only,
and both tables already reject updates, so earlier rows and their exact replays are unchanged,
including the three 2026-09-29 v18 decisions whose cited approval record was never retained.

External canonical-target registration v2 uses the existing provider-resolution repository and
reviewed canonical-target SQL owner. Migration 0145 accepts a complete native-identity work item
from a current retained capture completion, an exact governed target snapshot, supporting custody
and current scoped technical reviewer authority. The explicit `create` or `reuse` decision is
separate from the later identity assignment. Creation leaves unavailable biography and club
metadata null; reuse requires the exact existing record. Conflicting current reviews for one native
subject cannot create a second canonical target. Source withdrawal blocks registration and replay
while preserving historical canonical records. Migration 0145 left normalization-backed v1
registration unchanged. Both entry points take the identity, sorted target/review and Gate locks
in the same order.

Neither registration version mints a second person under a name the canonical store already holds
(statlyaus/Statly#853, migration 0276). About 92 people had been minted twice, once by an external
v2 review and again by an AFL Tables v1 review, because neither owner looked for an existing
player. Both SQL owners now refuse to insert a player while an approved `outcome_player` has the
same normalised display name (lower case, every non-alphanumeric character removed), unless both
birth dates are known and differ. The error names each colliding player. A review that found a
different person lists each colliding id in its optional `distinctFromPlayerIds`: unique, in
ascending order, player-only (v2: `create` only), never the new id, and each an approved player with
the same normalised name. The check runs under one advisory lock per normalised name, taken last,
so two concurrent same-name creations cannot both pass. Replay and `reuse` insert nothing and skip
the check, so the existing duplicates stay as they are until an explicit reviewed repair.

Draft promotion proposal v2 assigns exact selection IDs to evidenced sessions, with consecutive
session ordinals within each draft year/type. Typed `draft_session` claims retain the official
date, name and selection numbers alongside the selection source. Reconciliation attaches that
evidence to each selection. A resolved selection with agreeing completed-session evidence can
establish recruitment without prior pick-custody claims for that slot. Its original pick owner
remains unknown, and no custody or trade lineage is manufactured. Incomplete or conflicting
custody for the slot still blocks this path. Migration 0143 checks the complete, disjoint selection union against
the candidate and verifies each session against retained claims. Finalization binds each session
to its own canonical event, selections and incoming player assets. Event roots include the session
ordinal, so corrections append versions of the same session. Existing v1 receipts remain readable.
Canonical import idempotency includes the reviewed promotion request, allowing a revised candidate
to reuse retained captures while preserving each prior import. Other import kinds retain their
capture/kind/parser uniqueness. The database binds new canonical imports to the exact open request.
The bounded completed-session parser supports exact reviewed 2016–2026 sources. It verifies
the contextual article date and the specific completed event statements assigned to each source.
For the one-night 2016 national draft, the completed 25 November report supplies the event-night
context, completion, Andrew McGrath/Essendon first boundary at pick 1, and Jake Waterman/West Coast
terminal boundary at pick 77. The prospective final-order article corroborates 25 November only,
and a separate 2019 retrospective supplies the completed total of 77 while retaining its own 2019
publication timestamp. These pages do not establish the intervening membership; that remains the
complete contiguous Draftguru inventory with reviewed identities. The completed report's incidental
Sean Darcy pick-40 prose conflicts with Draftguru and the separate Official AFL club list at pick 38,
so it is excluded from membership without rewriting either retained source. This parser and capture
admission feeds the generic combined-proof resolver, and migration 0150 admits only the three reviewed
article IDs and the exact retrospective-total/terminal-wrap pair. Disposable non-production coverage
exercises public reconciliation, promotion and replay, and current spell dependency checks. Genuine
capture completion, identity decisions, promotion, spell registration, and HPN inputs remain separate
governed execution stages.
For the one-night 2017 national draft, the completed 24 November report supplies the first selection,
terminal selection and event-night context; a separate post-draft article supplies the completed total
of 78; and the prospective final-order article supplies Friday-night date corroboration only. These
Official AFL pages do not establish the intervening selection membership, and the parser preserves
`Cameron Rayner` as recorded rather than normalizing it to Draftguru's `Cam Rayner`. A combined proof
therefore still requires the complete contiguous Draftguru inventory and a reviewed identity decision.
The 2019–2024 full-session reports additionally verify contiguous selection membership.
The 2025 national draft has no Official AFL page that enumerates its selections. For it alone
(coordinator decision 2026-10-16, issue 853), completed-session parser v20
(`source/officialAflDraft2025Sessions.ts`; every other season stays on v19) reads the two dated night
reports, each an exact reviewed Internet Archive snapshot, from their boundary sentences: night one
names the draft and its No.1 pick, a first round of 25 picks on Wednesday night, the last club in at
No.25 closing out the first round, and the draft continuing on Thursday night at No.26; night two
opens night two of the same draft, holds No.26 over from Wednesday night, and saw 35 players drafted
for a total of 60. Each statement must appear exactly once and agree with the reviewed range, the
contextual date must match in either the AMP or non-AMP template, and the night-two arithmetic
(60 − 35 = 25) must meet night one's last selection. The emitted `draft_session` claims (session 1,
19 November, selections 1 to 25; session 2, 20 November, 26 to 60) feed the direct session proof
unchanged. This is a weaker standard than a numbered list: the range is inferred from boundaries,
so these claims prove the sessions and never the membership. Reconciliation does not count a v20
session toward a draft's membership proof, and the 2025 draft's membership stays proven by the
Footyinfo board and the Draftguru year page (grade rule v5).
The 2026 national draft is read the same way by parser v21 (`source/officialAflDraft2026Sessions.ts`,
owner 2026-11-21: "Skip it, use AFL reports"), from two live afl.com.au night reports: session 1,
19 November, selections 1 to 19 (the No.1 pick on Thursday night, 19 overall selections, the final
selection at No.19, and night two opening at No.20 on Friday); session 2, 20 November, selections 20
to 65 (night two on Friday, its opening pick No.20 stated only in the report's own summary, a
65-selection draft and the final selection at No.65). `source/officialAflDraftBoundarySessions.ts`
holds the shared reading and the boundary parser versions. Reconciliation counts neither v20 nor v21
toward membership, and with no Footyinfo board for 2026 its membership stays unproven, so no 2026
matched bid is counted.
The 2018 national draft uses a combined-proof boundary because no retained Official AFL article
asserts the complete session membership by itself. Narrow claims retain their own source ancestry:
the 22/23 November schedule supplies calendar corroboration only; the first-night report supplies the
22 November observation; the McLennan report establishes pick 23 as the first selection on day two;
the final-selection report establishes Walsh/Carlton at pick 1, Friday's completed second round, and
Hayes/Western Bulldogs at the terminal pick 78; and the separate post-draft lessons article confirms
the completed two-day sequence and total of 78 national selections. The resolver accepts these facts
only with the complete contiguous Draftguru inventory, current reviewed boundary identities, one
explicit completion for every dated session, and an independent total document. Every fact ID is
attached to every derived session and selection so revocation invalidates the whole proof.

The 2019 completed club summary supplies all 65 selections across 18 receiving-club sections.
Scoped narratives place Dow's pick 21 at the end of the first round and Robertson's pick 22 first
on the second night. Thursday-night and previous-night statements in that same completed Thursday
review support 27 November (1–21) and 28 November (22–65). Every section, boundary identity and
scoped narrative guard is mandatory. Both session claims retain the same source capture; feeder
clubs, verdicts and measurements are not normalized. This exact reviewed policy does not introduce
a general rule for subtracting a day from publication dates.
The 2020 article supplies 59 numbered paragraph headings for the single 9 December session,
corroborated by the retained official one-night schedule. Four split headings and the pick-28
punctuation exception are restricted to that report; biographical and predicted draft-range fields
in the same paragraphs are excluded from normalized session evidence.
The 2021 reports conserve picks 1–20 on 24 November and 21–65 on 25 November; the second report uses
an exact paragraph marker and following selection list, corroborated by the retained official schedule.
Its conflicting prose reference to Arlo Draper's pick is excluded from session membership, which uses
the complete numbered list.
The 2022 reports conserve picks 1–21 on 28 November and 22–59 on 29 November; their round-heading
formats are explicitly scoped to the reviewed reports. The 2023 second-night report begins at pick 30;
the 2024 second-night report includes a first-round
recap, which is excluded from that session. Video dates and publication times alone cannot establish
a session.
New draft acquisition registrations require v2 direct-session evidence or v3 combined-session
evidence. A candidate containing partial session facts cannot be promoted through v1 or v2. The v3
database guard reconstructs dates, completed-session ordinals, selection boundaries, boundary
identities, the terminal selection, and the independent completed total from the exact retained fact
set before promotion, finalization, or a current acquisition read succeeds. Publication or capture
dates do not substitute for the actual selection date. Genuine official-source capture requires a
separate access/field review and a supported parser; the indicative-draft-order capability does not
authorize or parse completed recruitment announcements.

A traded player's arrival has no source day (Draftguru records a trade's year only), so the stated
source for its precision is the AFL's own announcement of each season's trade-period dates, captured
under the narrow per-season capability `official-afl-trade-period-dates` (statlyaus/Statly#869, the
shape of the pre-draft order capability of issue 853: an exact reviewed page per season in
`officialAflTradePeriodSourceScope.ts`, a recorded `-period-v2` Gate 0A decision, the local runner,
and the ingestion URL gate admitting only those pages at their stated opening day). Parser
`official-afl-trade-period-parser/v2` reads the one article paragraph that names the men's trade
period with its opening and deadline days (a key-dates list line, or a sentence whose deadline
follows in the next sentence), ignoring free agency, the AFLW period, selections-only sessions and
list lodgement, and emits one `trade_period_window` claim with explicit window precision. On a page
that names the trade period, v2 also reads a paragraph giving the period's "opening day" and
"deadline day" (the owner-supplied 2019 page, whose span starts at Trade Radio's opening day and so
is wider than the period itself) and a paragraph saying the period "officially starts today" and
concludes on a stated day, where today is the article's own `<time datetime>` as a Melbourne calendar
day (the owner-supplied 2021 opening-day preview). Nothing is
emitted when the page states no window, two windows, or a window outside the season or longer than
a month. 2019 and 2021 have no reviewed page; a substitute source is an owner decision. The window
becomes a promoted trade event's `date_precision` and a v4 arrival's entry precision (migration
0261), never a day for any trade. The promotion review command reads it from those capture rows
(`loadReviewedTradePeriodWindows`), never from the operator's transaction-date file, and migration
0263 makes both coverage validators refuse a window that no approved capture states for the season.

HPN construction and current reconstruction apply the same registered-spell predicate as both spell
checks in the projected SQL finalizer. Source-first classification comes from the original immutable
map assessment, so revocation or capture approval cannot grant a legacy exemption. Registered spells
must cover the appearance date within `observedThrough`. Historical finalized input loading remains
an immutable receipt reader. These boundaries do not establish genuine cohort acquisition evidence;
that requires retained sources, reviewed identities, canonical promotion and reviewed registration.

The injected `pg` pool adapter commits or rolls back as one unit and never discovers configuration.
This persistence slice remains inactive for production. The complete normalized migration history,
disposable real-PostgreSQL rehearsal, supported repository verification, production build, cleanup,
and review complete the engineering foundation only. Exact command results and execution identities
belong in the delivery record. No provider credentials are configured, and application composition
still selects no factual release. There is no provisioned durable object repository, hosted factual
PostgreSQL target, production registry, or trusted external decision-evidence registry for this
capability. These local contracts and rehearsals do not establish production durability, approve any
fixture decision, or make a release active in the application. Do not describe the analytical
PostgreSQL target, object storage, or factual release views as ready; do not
apply the protected fantasy schema or its migration history to them or introduce the public schema
into an unapproved target.

The source-independent Stage 2A rehearsal now exercises two explicit fitzRoy factual layers in the
disposable real-PostgreSQL harness. First, a deterministic `non_production` provider envelope passes
the Gate, attested capture, custody, decoder, field-map, normalization, governed player/club and match
resolution, appearance/metric fact, and factual-reconciliation contracts. That layer conserves and
exactly replays one private content-addressed candidate without publication. Second, the local release
rehearsal promotes reviewed baseline and replacement generations into separate immutable captures,
events, assets and gap-free acquisition-spell versions; seals their release candidates; and executes
registration, validation, approval, activation, supersession, explicit rollback, no-fallback
withdrawal, and freshly authorized recovery. The recovered replacement is verified across the
PostgreSQL read service, local API adapter, archive-page response, persisted projection, all declared
view artifacts, and release-pinned JSON, CSV and valid OOXML export bytes. This activation exists only
inside the generated disposable schema. It uses no live provider access, cloud service, schedule,
hosted deployment, production authority, or protected fantasy data.

The same disposable harness now proves local database recovery for that exact release state. It uses
the container's PostgreSQL 16 tools to create a custom-format dump, closes the scoped pool, destroys
the generated schema, verifies the schema is absent, and restores it in one transaction. New
connections must reproduce the sealed candidates, full 15-event lifecycle, recovered active pointer,
projection, service, API, archive response, and authenticated JSON, CSV and OOXML exports byte for
byte. This is disposable local recovery evidence only; it is not evidence for hosted retention,
point-in-time recovery, cross-host recovery, disaster recovery, or production restore authority.

The development-only reviewed-evidence lane has exactly seven governed source captures in a
caller-owned disposable `statly_outcomes_test` PostgreSQL database: five completed AFL Tables
player-stat seasons for 2021–2025, official-AFL current-season player-stat evidence for 2026, and one
separately governed AFL Tables completed-results capture for 2026. The six player-stat captures are
expected to contain 57,621 staged player-match rows in a real-data run. The seventh capture supplies
the third source-rights artifact and completed-match universe required by the corrected
reviewed-evidence contract. Capture rights, field maps, receipts, decoder provenance, raw-object
digests, and staging outcomes remain independently attributable to their source decisions. Local raw
custody uses the explicit `local_non_production_filesystem` profile and confers no hosted durability,
redistribution, production, or recurring-capture authority.

Those local capture-rights artifacts permit bounded capture, raw/hash retention, internal quality
evaluation and private derived-feature creation. Model training, public derived output, public fact
display and raw redistribution are blocked at both field-use and operation scope. Before any staging mutation,
the caller must authenticate the exact loopback `statly_outcomes_test` runtime nonce. Retained
historical rows become eligible only after the exact five-season evidence digest has three current
local receipts per admitted row and one complete-set admission decision. Retained official rows
become eligible only after one atomic exact-set review records current per-candidate identity,
concluded-match and local reconciled player-match approvals. Finalized normalization alone is
insufficient in either path.

The interactive `test_fixture` archive uses a separate deterministic volume corpus so local archive
behavior is not judged from a one-record page. It seals 783 transactions across 1988–2025: one
source-shaped 2025 rehearsal transaction and 782 unmistakably synthetic generated transactions. All
members traverse the same reviewed-identity, reconciliation, canonical-promotion, factual-release,
public-archive and projection boundaries. The expanded source-rights artifact authorizes only this
checked-in local fixture across its 1988–2026 evidence span; it grants no access to a provider,
workbook, live source or production environment. The private migration workbook remains outside
runtime composition and is not copied into this corpus. Generated evidence is labeled
`statly_local_fixture` with `fixture://statly/` references throughout identity, capture and
reconciliation state. The live provider-ingestion boundary does not accept that provider value.

Local filesystem custody must never be selected for a hosted environment. The `test_fixture` adapter
reports the distinct `fixture_filesystem` assurance with no custody profile and an
unencrypted-local-filesystem identity; it does not claim provider durability, encryption, retention,
residency, transport, or recovery assurance.

Local artifact repositories pass their explicit raw-object byte limit through to the filesystem
store. Its encoded-envelope limit includes base64 expansion and a bounded metadata allowance;
both limits are checked before publication and on reads. Direct low-level callers that omit a raw
limit retain the 192 MiB envelope ceiling. This prevents an accepted write from becoming unreadable
solely because encoding made it larger, without changing artifact identity or filesystem safeguards.

Custody rows prove which bytes an artifact is, not where they are kept. Migration 0246 adds the
`outcome_artifact_store` registry and the append-only `outcome_artifact_custody_location` table. A
store row names its environment, assurance, root locator and, once recorded, its mirror locator; a
local filesystem store may exist only in `non_production`, at most once there, at an absolute root,
and store rows are never deleted. A location row binds one custody row to one store and object key.
The key must end in the artifact's own `sha256/<aa>/<bb>/<sha256>` path, and the store's
environment must equal the custody row's. Location is a separate table, not a custody column,
because custody rows are immutable. A custody row with no location row has no known copy of its
bytes. For the local filesystem store, the object key is the repository directory relative to the
store root joined to the envelope's own key, so the key alone resolves the envelope file.
`bindLocalAflTradeArtifactStore` builds a repository from a store id rather than a directory: it
reads the store's root from its registration, so bytes written through it can always be located.

### Maturity-review acceptance criteria

The broader Statly data-platform maturity review identified contract drift, name-derived player IDs,
perspective-dependent match IDs, direct partial writes, missing-to-zero coercion, fragile live loops,
component-only tests, and multiple legacy writers in the fantasy statistics path. Those findings are
accepted as failure patterns to prevent here, not as a reason to combine the two authorities. The
public archive continues to use public AFL identities and has no foreign key to a fantasy player,
lineup, user, league, or roster.

The archive program therefore adds these explicit acceptance criteria:

- one versioned archive contract owns field names and metric-definition versions across capture,
  staging, PostgreSQL release records, public reads, supporting API datasets, and tests;
- provider player identities remain immutable observations and can publish only through a reviewed
  canonical public-player assignment; duplicate or renamed people remain quarantined until resolved;
- match identity uses a provider fixture identifier or a reviewed order-independent fallback over
  competition, season, round, home club, and away club; player perspective never forms the key;
- every capture writes to an immutable run and staging scope, records a manifest and checkpoint, and
  becomes visible only through one complete validated factual release; a failed run cannot mutate the
  active release;
- missing, unavailable, partial, quarantined, and measured zero remain distinct through capture,
  reconciliation, spell calculation, valuation, and public display;
- the end-to-end golden corpus executes representative Draftguru, Footywire-draft, official-AFL,
  fitzRoy, and migration-workbook fixtures through staging, identity review, release publication, and
  public reads, including duplicate names, renamed players, missing fields, a DNP, a bye, a disputed
  selection, and a corrected source row;
- production scheduling must provide durable locks, retries, checkpoints, missed-period
  reconciliation, freshness/completeness SLOs, alerts, quarantine counts, and rollback evidence; and
- every legacy writer is classified as supported, read-only diagnostic, historical migration, or
  prohibited. Firestore may receive a validated release projection during migration but cannot be a
  fallback authority or a direct ingestion target.

fitzRoy is the selected technical adapter family for obtaining compatible AFL statistical evidence.
Standing production approval covers the named AFL Tables, Footywire, and Fryzigg player-stat
capabilities for their exact reviewed fields and uses; it does not extend to other upstreams. Every
capture must name the
exact upstream, function/parameters, package version, retrieval time, source grain, and permitted
fields. The repository's existing Footywire-through-fitzRoy ETL supplies live-stat evidence for
fantasy calculations; that path neither supplies historical trade/pick lineage nor establishes
permission to retain, derive, display, or model data for this separate public product.

The executable capability contract is
`src/server/aflTradeIntelligence/source/fitzRoyProviderCapabilities.ts`. It pins fitzRoy `1.7.0`,
calls direct provider functions rather than source-selecting wrappers, and deliberately returns a set
of technical candidates rather than one global provider priority. A capability is not publishable
until its upstream has an approved source decision and representative capture evidence confirms its
season, schema, identity, null, duplicate, and correction behaviour.

| Evidence lane            | Direct functions in the capability contract                                                                            | Selection rule                                                                                                                                                                                             |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Match-grain player facts | `fetch_player_stats_afl`, `fetch_player_stats_afltables`, `fetch_player_stats_footywire`, `fetch_player_stats_fryzigg` | Official AFL and AFL Tables are primary candidates for different measured eras; FootyWire is a supplementary candidate from 2010; Fryzigg remains reconciliation-only until capture reliability is proven. |
| Match universe           | `fetch_results_afl`, `fetch_results_afltables`                                                                         | Select by competition, season, identifier coverage, and parity with the chosen player-stat lane. Never count a returned player row without a reconciled match universe.                                    |
| Player identity          | `fetch_player_details_afl`, `fetch_player_details_afltables`, `fetch_player_details_footywire`                         | Prefer stable provider identifiers; names and club/season context support review but cannot automatically merge ambiguous people.                                                                          |
| Coaches votes            | `fetch_coaches_votes`                                                                                                  | Treat AFLCA as its own upstream lane, available from 2006 subject to capture verification; per-round scrape failures are missing evidence, not zero votes.                                                 |
| Brownlow votes           | `fetch_player_stats_afltables`, `fetch_awards_brownlow`                                                                | Prefer match-grain evidence when supported; use the FootyWire season table as a separately captured reconciliation source.                                                                                 |
| Achievements             | `fetch_awards_allaustralian`, `fetch_rising_star`                                                                      | Verify each season and mode independently; fixed-position HTML parsing cannot establish completeness by itself.                                                                                            |

Three player-stat functions ignore `round_number` and return season data:
`fetch_player_stats_afltables`, `fetch_player_stats_footywire`, and
`fetch_player_stats_fryzigg`. Scheduling and idempotency are therefore provider-specific. AFL Tables
may combine a `fitzRoy_data` cache with a live delta and can conditionally replace numeric missing
values with zero; FootyWire may combine cached matches with newly scraped matches; and Fryzigg reads a
complete remote RDS object before filtering. Capture records must preserve those origins, and Statly
must never infer a measured zero solely from the normalized returned cell.

The pinned fitzRoy `1.7.0` source (commit `18097367c8c57ec333b1715ea10c7724871711e6`)
distinguishes FootyWire match identifiers from player display names. Its
[season fetcher](https://github.com/jimmyday12/fitzRoy/blob/18097367c8c57ec333b1715ea10c7724871711e6/R/fetch-player-stats.R#L298-L383)
extracts `Match_id` from match links, while the
[fresh match parser](https://github.com/jimmyday12/fitzRoy/blob/18097367c8c57ec333b1715ea10c7724871711e6/R/helpers-footywire.R#L65-L146)
returns `Player` text with team/opposition and match context, without extracting a native player ID.
Classify player identity as name-and-context-only; keep `identity.nativeId` null unless retained
source evidence establishes an identifier. Reuse the existing reviewed player, match, and club
identity assignments, not automatic name matching. This finding applies to the player-stat
capability, not the separate player-details function.

The local capture image now layers a separately hash-pinned FootyWire identity patch over that
upstream parser. Freshly parsed rows retain `PlayerLink` (the `pp-…` profile-link path segment, as
already used by the FootyWire draft adapter). Basic and advanced tables are joined only after their
match/team/profile-link keys are unique and match exactly; display initials and row position are not
identity keys. Invalid or absent profile links fail closed. The source link still requires reviewed
namespace and canonical-player resolution; it does not authorize an automatic identity assignment.
Cached rows remain governed by the name-and-context-only finding above: cache-only output may lack
the added field, mixed output may have null links, and historical retained captures are not changed
or retrospectively verified. The new image and added-field schema require their own exact review
before acquisition or admission. See the [capture runtime](../../etl/afl-trade-intelligence/README.md#footywire-profile-link-join)
for the offline contract and cache limitations.

Reuse the governed `etl/afl-trade-intelligence/capture_fitzroy.R` capture path and the generic
`createAflTradeHpnFieldMapCandidate` builder with explicit bindings to an exact retained decode map;
do not add a parallel FootyWire mapper or reuse the reduced legacy live-stat export for HPN. The
[basic/advanced table parser](https://github.com/jimmyday12/fitzRoy/blob/18097367c8c57ec333b1715ea10c7724871711e6/R/helpers-footywire.R#L156-L221)
derives columns from upstream HTML, so source inspection alone does not establish the complete HPN
field set or 2025 coverage. A retained capture still needs schema and null checks, reviewed identity
assignments, home/away interpretation, and reconciliation against the complete match universe. A
different retrieval host also does not prove independent underlying statistical provenance. Fryzigg's
[remote-object reader](https://github.com/jimmyday12/fitzRoy/blob/18097367c8c57ec333b1715ea10c7724871711e6/R/fetch-player-stats.R#L250-L295)
does not itself establish a fixed history floor or complete 2025 coverage. These technical findings
create neither a reviewed corroborating-source authority nor a model-method approval.

`development/localFootywire2025FieldMap.ts` supplies the provider decoder-map constructor for the
inspected cache-first, full-season 2025 return. It binds the exact 42 ordered field descriptors and
invocation arguments, requires caller-supplied review metadata, and uses the existing normalizer.
Raw annotated player names and missing statistics remain unchanged in the typed payload. The exact
`Status` labels `Home` and `Away` orient the row-relative `Team` and `Opposition` into a match
candidate; missing or unknown labels fail closed. Both club names and native IDs swap together.
`Status` does not establish match completion. The map supplies no native player ID or participation
claim: those require the existing identity and HPN reconciliation owners. A changed schema or
invocation is rejected. The map does not
authenticate its own review, broaden source-use rights, or admit the capture; the existing staging
repository and source authority still enforce those boundaries.

`development/localAflTablesRawEvidenceFieldMap.ts` separately preserves player-row evidence
without asserting measured statistics or participation. Its explicit `raw_evidence_only` policy
requires an empty metric interpretation and independent appearance review; the existing factual
map remains unchanged. Missing source IDs are not filled, and source occurrence keys are not
canonical player identities. The private canonical-reference adapter authenticates and reuses exact
existing custody rather than relaxing immutability. Capture completion retains and reads back the
receipt and snapshot before staging, so later staging failure does not lose the original authorization
chronology. Exact normalization and registration replays return the retained records without changing
raw source values, timestamps, authority or review evidence.

The disposable PostgreSQL harness probes the same loopback TCP path used by the workflow, waits for
the database rather than a socket-only initialization process, and removes only resources created
for that run. Its caller must provide enough bounded temporary storage for the admitted corpus.
Canonical club, match and person registration remains distinct from provider-identity assignment,
factual appearance admission, numeric-field approval and HPN admission. Operational run identifiers,
measurements, failures and recovery evidence belong in the runbook, issue or pull request; they do
not change these architecture boundaries.

An offline decode of those thirteen original signed captures confirmed numeric typed values for
all thirteen HPN input fields on all 113,036 rows. Missing, zero and nonzero values were counted
separately; this field-coverage audit does not approve their interpretation or supply independent
corroboration. FootyWire has basic [2008 match statistics](https://www.footywire.com/afl/footy/ft_match_statistics?mid=3520)
and a [2009 match page](https://www.footywire.com/afl/footy/ft_match_statistics?mid=4169), so fitzRoy's
2010 lower bound is not evidence that all earlier website data are absent. However, the inspected
2008 basic player table lacks marks inside 50, rebound 50s, one percenters and clearances. The
[fitzRoy helper source](https://rdrr.io/cran/fitzRoy/src/R/helpers-footywire.R) requires the advanced
table and rejects pre-2010 matches; the pinned season function also clamps requests to 2010 onward.
Advanced-page probes did not yield inspectable content, so complete earlier thirteen-field coverage
remains unverified. The existing HPN input contract still requires a different corroborating provider
for the complete match universe. Duplicate AFL Tables bytes cannot satisfy that requirement, and
this audit neither shortens the feature window or target horizon nor admits historical measurements.

The five-season staging owner now uses the existing durable local signing authority, with a
restart regression covering retained key identity and the shared receipt-verification tests.
Future captures can reopen that authority for receipt authentication. Previously lost ephemeral
keys are not recovered by this change, and old receipts are not re-signed.

The local runtime retains its Ed25519 capture-receipt signing key as a mode-`0600` file beneath the
ignored private artifact root. A restarted process therefore reconstructs the same verifier before it
authenticates a retained non-fixture snapshot. The key is local non-production custody only; it is not
a production KMS identity or provider-egress attestation. Runtime construction requires an absolute
artifact root and rejects a signing path that is a symlink, a non-regular or multiply linked file,
owned by another user, or not exactly mode `0600`; it does not silently repair insecure custody.

## Proposed target architecture

This is the proposed target, not evidence that its infrastructure is ready or authorized. An immutable
gate decision is audit evidence, not a replayable runtime permission.

```text
source-rights proposal
  -> externally authorized Gate 0A decision
  -> content-addressed Gate 0A evaluation receipt
  -> immutable Draftguru, Footywire-draft, official-AFL, and fitzRoy/upstream snapshots in object storage
  + private frozen workbook evidence during migration only
  -> staging, field validation, identity resolution, and exception review
  -> normalized source-grain facts in the isolated PostgreSQL target
  -> reviewed canonical promotions and the promotion-backed corpus
  -> immutable factual-outcome candidate and its corpus lineage
  -> externally authorized Gate 2 decision
  -> reviewed factual-outcome release and atomic release pointer
  -> release-scoped public outcome views and supporting API datasets
  -> public factual service, outcome explorer, trade detail, club, and year views
```

### Authority by concern

| Concern                                        | Proposed long-term authority                         | Constraint                                                      |
| ---------------------------------------------- | ---------------------------------------------------- | --------------------------------------------------------------- |
| Source permission and intended use             | Reviewed source-rights register                      | Technical access is not permission                              |
| Raw upstream snapshots and migration workbook  | Immutable content-addressed object storage           | Workbook is migration-only; retention follows exact terms       |
| Import runs, evidence metadata, and exceptions | Isolated outcomes PostgreSQL database                | References immutable source objects; failed rows remain visible |
| Public AFL identities                          | Isolated outcomes PostgreSQL database                | Source identities; no fantasy ownership or foreign key          |
| Trades, parties, assets, and club custody      | Isolated outcomes PostgreSQL database                | Normalized, relational, and bitemporal                          |
| Games, goals, votes, and awards facts          | Isolated outcomes PostgreSQL database                | Preserve source grain and null-versus-zero semantics            |
| Asset lineage and acquisition spells           | Isolated outcomes PostgreSQL database                | Versioned rules with conservation and custody invariants        |
| Reviewed factual-outcome releases              | Append-only PostgreSQL release records and views     | Independent pointer; candidates never leak into public reads    |
| Supporting public API datasets                 | Release-derived PostgreSQL projections               | Rebuildable from one reviewed release; never reverse authority  |
| Asset ledgers, value lines, and story bundles  | Private content-addressed artifacts                  | One owner-approved story bundle is public                       |
| Public HTTP routes                             | Thin transport adapters over release-scoped services | No workbook, raw object, staging, or unreviewed-candidate reads |

### Isolation contract

The public engine uses a separate database boundary even if an approved provider hosts it on the same
managed PostgreSQL service as another Statly workload. It has its own database, least-privilege roles,
pooled and direct connection secrets, migration history, backup and restore policy, connection budget,
monitoring, retention controls, and operational owners. The protected fantasy `DATABASE_URL` and
Prisma migration history are never accepted as trade-engine configuration.

The analytical schema owns public AFL source identities. It may store reviewed cross-source mappings,
but it must not reference fantasy users, leagues, memberships, rosters, league trades, or ownership
records. AFL club custody is a public football fact, not Statly-user ownership. A future cross-product
link is an explicit read-model mapping with independent authorization, not a relational ownership
edge.

The public site reads only release-scoped PostgreSQL read models selected by one atomic factual-release
pointer. A cache or rebuildable serving projection may accelerate those reads, but it does not become
authority and cannot select a different release independently. `draftMeta/currentVersion` continues
to select the legacy Firestore archive only during migration and is not the target release mechanism.
The engine can join an archive trade or factual outcome only through stable
public source identifiers and an exact archive dataset identity recorded by the corresponding
release. A missing or mismatched join yields an honest unavailable state; it never falls back to a
workbook lookup or legacy `Expected`/`Actual` field. When the archive selector serves no release, the
public trade and club pages say why: no reviewed release is active, the release is withdrawn while a
source permission is confirmed (`source_blocked`), or it is withheld until its factual review is
current (`gate2_blocked`).

Redis may coordinate locks, queues, and caches but never owns durable analytical state. A projection
failure must not cause Firestore, CSV, or a client fallback to become canonical.

### Advisory-lock ordering

The analytical schema serializes contested writes with transaction-scoped advisory locks taken inside
its SQL functions, rather than by widening isolation levels. Those locks are taken parent-first, then
in a sorted set: a function locks the entity it is acting on first, and any set of related keys is
ordered (`ORDER BY value`, `ORDER BY 1`) before it is locked, so two transactions touching the same
keys cannot take them in opposite orders.

A new or changed lock site must follow that order. Order the keys explicitly, and keep any set-based
lock loop sorted before it locks.

Two limits are worth stating for the next reader, because both were discovered by getting them wrong:

- **Nothing enforces the convention.** No check verifies that a multi-lock function sorts its keys, so
  it holds by author diligence. The one place it had been broken — a legacy registration function
  locking one family in document order while its successor ordered the same family — was found by
  reading the deployed function bodies and is fixed by `0232`.
- **Comparing lock families across functions is not evidence of a conflict.** The same outer prefix
  carries different id namespaces, so two functions can appear to take "the same two families" in
  opposite orders while their concrete keys can never collide. For example `outcome-release-parent:` is
  used with release ids (`^outcome-release:[a-f0-9]{64}$`) in one function and with spell version ids
  in another. A contradiction is only real once the concrete keys can be the same; family prefixes are
  not.

## Custody and provider capture

The source-independent custody boundary now supports arbitrary byte artifact references, exact
put-if-absent repository semantics with first-writer canonical metadata, bounded exact reads, and content-addressed complete-reference
read-back receipts. A source-snapshot manifest distinguishes workbook capture from fitzRoy capture and
binds the source register/provider/dataset/version, original filename or exact
upstream/package/function/arguments, raw artifact, Gate 0A proposal/decision/receipt, captured fields,
retention duties, and chronology. Source-rights proposals and Gate 0A receipts use versioned v2
contracts, while the v3 source snapshot requires a successful content-addressed fitzRoy capture
receipt for automated captures. A workbook must match its approved provided-artifact media type,
while a fitzRoy request and capture must identify one capability in the pinned capability registry,
fitzRoy version, and direct provider function. Workbook snapshots require a closed
extension/format/media-type match; fitzRoy argument artifacts must predate authorization. Its
in-memory repository is named and documented as fixture-only. Immutable object creation time is
separate from each capture's observation time, so a retry may reuse identical bytes while retaining a
new authorization, read-back, and capture receipt.

The durable-custody layer adds content-addressed profiles for raw source, capture metadata,
private derived artifacts, and public projections. Profiles separate encryption requirements,
maximum deletion deadlines, withdrawal duties, optional WORM minimums, residency, object limits, and
immutable infrastructure evidence. An impossible WORM/withdrawal or WORM/maximum-retention policy is
rejected. The provider-neutral repository derives profile-scoped fanout keys, performs only atomic
create-if-absent, preserves first-writer metadata, HEAD-checks before allocation, version-pins bounded
reads, and independently hashes returned bytes; an ETag is always opaque. Its injected S3 transport
uses `If-None-Match: *`, full SHA-256 checksums, KMS encryption, immutable metadata, version/ETag
preconditions, and bounded streaming. It cannot construct clients, discover credentials, list, copy,
delete, change ACLs, or manage buckets. Read-back v2 exposes fixture versus durable assurance and the
custody profile; source snapshots require raw-source custody appropriate to their decision
environment. fitzRoy capture uses separate raw-source and capture-metadata repositories.

These contracts and adapters neither capture the local workbook, choose or provision a storage
provider, authorize source use, nor prove that an external bucket's encryption, lifecycle, lock,
residency, audit, restore, or access policies are ready.

The provider-specific capture runtime seals direct fitzRoy execution behind Gate 0A. Its
R 4.5.1 image is pinned by immutable Rocker digest, its fitzRoy 1.7.0 dependency graph is locked, and
its R allowlist mirrors the executable capability registry. The coordinator content-addresses the
exact canonical invocation before evaluation, persists and read-back verifies it only after mechanical
eligibility, executes no provider process when Gate 0A is blocked, and accepts only the exact
unmodified RDS object plus canonical diagnostics.
It rejects runtime/image/lock drift, argument-digest mismatch, timeouts, oversized or zero-row output,
exact duplicates, warnings, missing or out-of-scope season/round evidence, and any returned field
outside the complete Gate authorization. Returned
field order, R class/storage semantics, missing/NaN/infinity counts, factor levels, timezones, and
observable season/round/date evidence are retained before normalization. It neither invents minutes
nor imports the fantasy FootyWire normalizer, Firestore processor, or public request path.
Every season-bearing function must match its one authorized season. Broader AFL Tables rescrapes,
historical official-player-detail requests, and player-detail functions without a season-bound source
request are technically disabled until Gate 0A can represent and authorize their full retrieval
scope.

fitzRoy does not expose raw upstream response bytes or dependable cache-versus-live origin for every
function. The exact RDS is therefore exact fitzRoy-returned evidence, not a claim of raw upstream
custody or source completeness; the diagnostic records `not_exposed_by_fitzroy`, and that limitation
remains a Gate 0B concern. Source policy for the exact AFL Tables, Footywire and Fryzigg player-stat
capabilities, exact per-capability decision factories, atomic durable Gate 0A persistence,
provider-keyed distributed admission, signed egress receipts, durable object custody and
capture-to-PostgreSQL staging composition are implemented. Production execution is permitted only
after the reviewed command has loaded the exact current field manifests and provider-condition
evidence and the deployment injects a conformance-tested object repository, pinned image executor,
clustered admission store, trusted egress keyring and isolated outcomes database. The fixture path
remains explicitly no-network. A production capture resolves Gate 0A and the exact rights artifact
from the durable repository immediately before retrieval, and staging independently authenticates the
signed egress receipt before accepting the source capture. Replaying a manifest's
embedded decision chain proves internal consistency but cannot by itself prove that no later
withdrawal or superseding decision exists.

After exact RDS custody, provider observations pass through a second, deliberately narrower boundary.
The pinned R decoder has explicit row, field, cell, cell-byte and output-byte bounds, verifies the RDS
digest and runtime identities, rejects unknown column or frame attributes, and emits ordered typed
values that keep integer, finite double, signed zero, typed missing, NaN, infinities, factor, date and
timestamp evidence distinct. TypeScript recomputes the ordered schema fingerprint and requires the
capture receipt value; a caller-supplied schema label cannot authorize drift.
The authenticated diagnostics row count is also an equality condition, not only an upper bound: a
decoder that emits a subset fails before normalization.

Normalization requires an immutable reviewed field map bound to the exact capability, fitzRoy version,
ordered schema, competition, invocation-argument digest and season range. Reviewed source fields define
natural keys, and required bindings or non-finite key components quarantine the row. Identity-only
player-detail maps may omit a source season field but remain scoped by the authorized capture season;
they cannot carry match, metric, or achievement claims. AFL Tables player-stat zeroes remain
quarantinable because that pinned path may replace missing numerics with zero. Missing votes, awards,
or player rows are never negative facts. Games are
not calculated here: a validated match-grain player row is only an appearance candidate until the
match universe and identities are reconciled.

Every decoded RDS row is staged once even when interpretation fails. Attached match, player, metric,
and achievement records are unresolved candidates, not canonical entities. Name-only candidates are
row occurrences; order-independent match fingerprints are review inputs rather than automatic match
assignments. One content-addressed normalization run binds the decoder version and digest, normalizer
version, exact field-map interpretation, and a digest of the ordered rows, candidates, and issues. It
writes the package under the capture-scope lock, then performs one database-enforced finalization
transition. Exact row/candidate/issue counts, a required-finalization trigger, late-child guards,
append-only triggers, and exact replay checks prevent partial or conflicting imports. Both successful
and failed attempts authenticate the embedded fitzRoy capture receipt rather than trusting caller
labels. This lane is always `publicationEligible: false` and cannot write canonical,
release, projection, Firestore, or fantasy state. Reviewed identity and match resolution is the next
boundary.

### Governed provider identity and match resolution

Provider candidates can enter canonical AFL reference data only through a versioned resolution case;
normalization itself never merges a name. Each proposal is bound to the finalized normalization run,
the exact approved field map, source row and candidate digest, the complete blocking-issue set, and an
approved native-ID namespace whose competition, capability, scope and season interval cover the
candidate. Overlapping current namespaces are forbidden. A provider-native player or club identifier
may therefore resolve only inside one current governed namespace, while a name-only player remains a
candidate occurrence and cannot create a reusable provider identity.

The decision boundary authenticates an operational principal independently of fantasy users and
requires current, retained custody for the review method, target snapshot, supporting evidence,
reviewer authority, alias policy and normalization policy. Caller-supplied roles or hash-shaped
references are insufficient. Each governed evidence reference is the SHA-256 of an exact canonical
JSON payload whose bytes are retained under the same digest and environment; the payload does not
contain its own digest or artifact identifier. Non-fixture evidence approval is commit-gated to an
environment-specific governance-registry database role that is distinct from the resolution writer,
so the resolution boundary cannot mint its own trust root. Reviewer authority is additionally bounded to the
proposal's provider, capability, competition and season. Blocking normalization issues require a
one-to-one set of current, approved issue-closure decisions. Native-ID namespaces carry the capture
environment and their approvals use the isolated governance-registry role; production and
non-production issue decisions use separately provisioned identity-issue reviewer roles. The
resolution application writer cannot self-approve either prerequisite, and fixture-only approvals
cannot cross into another environment. Resolution, review-decision and reusable-assignment histories are
single-root, linear, gap-free correction chains with monotonic knowledge time and serialized
compare-and-swap heads. Superseding or withdrawing a decision cannot leave an earlier assignment
silently current.

Canonical player and club targets must already be approved. A reviewed match target must bind the
same competition, season, round, UTC date and order-independent home/away fixture evidence as the
staged proposal, plus the exact current club-resolution and active provider-assignment decisions for
both sides. Canonical match rows are provider-neutral; provider-native and reviewed fixture keys live
only in governed match identities. Pre-existing provider keys are moved once into an append-only legacy
migration table and cannot be written back to the canonical row. Provider identity roots and
decision-versioned occurrences are append-only; only protected
derived heads are mutable. Rejected, ambiguous, incomplete or stale evidence remains quarantined and
publication-ineligible. This boundary still does not create match/player statistical facts, calculate
games or goals, publish a release, or write any fantasy ownership state.
Legacy NULL-namespace identities and legacy assignments are grandfathered for migration reads only;
new non-fixture inserts are rejected. Disposable `test_fixture` captures retain an isolated bridge for
the existing PostgreSQL regression harness and cannot authorize another environment.

## Source and data gates

Source permission and data sufficiency are separate decisions. Passing either gate cannot imply that
the other has passed.

### Gate 0A: permission to evaluate

Before collecting historical evidence, the exact proposed source use must be captured in an immutable
`source-rights:` artifact. A proposal may be human-authored or agent-assisted, but a production
approval must be an externally recorded human decision with immutable authority evidence. A content
address proves that reviewed bytes have not changed; it does not prove authorship, legal authority,
permission, or the truth of the evidence.

The source-rights artifact must declare:

- provider, exact dataset and version, intended purpose, competitions, season ranges, access mechanism,
  terms dates, and rights evidence;
- the exact acquisition profile: provided-artifact media type and delivery method, direct-provider
  client and version, or the pinned fitzRoy capability-contract version, package version, capability
  identifier, upstream provider, and direct function;
- an explicit allow, block, or not-applicable disposition for bounded evaluation capture, raw and
  metadata retention, internal evaluation, model training, feature derivation, public derived output,
  public fact display, and raw redistribution;
- field-level mappings and dispositions for archive facts, training, derived features, and public
  display, with omitted fields denied by default;
- automated-access identification, rate limits, burst limits, and cache limits when automation is
  proposed;
- raw-evidence, metadata, and derived-artifact retention limits and withdrawal deletion duties;
- exact attribution requirements, redistribution rights, geographic, commercial, and audience
  restrictions; and
- conditions and withdrawal actions, including collection stops, new-work stops, publication
  reassessment, deletion instructions, and retainable audit material.

The Gate 0A evaluator is fail-closed. It resolves the current append-only decision for the exact
environment, source-rights artifact, competition, season, access mechanism, geography, commercial
context, audience, requested operations, fields and uses, retention, cache duration, conditions, and,
for fitzRoy, the exact approved capability. It also enforces the capability's documented competition
and minimum-season limits. It returns only `mechanically_eligible` or `blocked`. Mechanical
eligibility means that the supplied records are internally consistent with the encoded decision; it
is not legal advice and does not create authority.

Each evaluation produces a `gate0a-evaluation:` receipt that hashes the complete request and result.
Raw evidence items reference that receipt and list their captured source fields.

Decision environments are isolated as `test_fixture`, `non_production`, and `production`. Fixture
authority is valid only in `test_fixture` and can never authorize non-production or production use.
Approved records expire at their revalidation time, can be superseded only by the next version in the
same gate, key, and environment, and can be withdrawn with explicit downstream actions. Durable ledger
persistence, deterministic provider-policy/Gate-record builders, atomic three-provider recording,
durable authority resolution, signed egress verification, provider-keyed admission, separate
raw/metadata custody, and the reviewed season-ingestion command are implemented. A deployed capture
still requires exact current field manifests and condition evidence plus provisioned isolated
PostgreSQL, Redis, KMS-backed object storage, the pinned R image, and the trusted signed egress
endpoint; implementation alone does not create an active factual release.

AFL Tables, Footywire, and Fryzigg player-stat capabilities have standing approval for bounded
capture, governed retention, internal evaluation, model training, derived features, public numerical
output, and public factual display. Raw upstream field redistribution remains blocked. Each capability
still requires its current content-addressed source-rights artifact, exact returned-field set, and
finite Gate 0A decision in the durable ledger. Product-owner approval also covers the bounded
Draftguru transaction/draft facts, Footywire draft-result facts, official AFL current-order facts, and
the attributed HPN formula described above; production execution still requires one exact current
machine record per capability, field set, use, environment, retention profile, and access method. The
workbook is governed only as private migration evidence, not as a recurring transaction or draft
source. The maintained [source-rights assessment](afl-trade-source-rights-assessment.md) records the
approved scope, controls, revalidation, and withdrawal duties.

The external page lane models these approvals as `provider_web`, never as provider APIs. Five
separate content-addressed policies bind exact capability, provider, dataset version, field set and
conditions, including a discovery-only Draftguru trade-index capability. One atomic ledger command
records or renews all five. The production ingestion
composition injects PostgreSQL, Redis admission, identified bounded HTTPS clients and KMS-backed
object custody; it resolves durable Gate authority both before and after retrieval. Every changed or
unchanged observation retains a content-addressed execution receipt for the full source-rights
artifact, exact Gate decision and ledger revision, complete request digest and URL, admission lease
and token digest, parser/field manifest, rate/cache/retention controls, egress evidence, and exact
observed artifact or prior capture. PostgreSQL re-authenticates that receipt against the current
unsuperseded Gate head and the proposal's exact source-rights reference before persistence; evidence
finalization additionally requires the lease to remain unexpired on the PostgreSQL clock. Every
non-null emitted claim leaf must also have an exact reviewed normalized-field mapping and matching
`archive_fact` Gate use, so parser output cannot silently broaden an approved manifest. Its
page-scoped operator command stages evidence only. A separate governed discovery command captures the
bounded Draftguru trade index, seals the complete in-range link inventory and atomically registers a
content-addressed historical plan containing every discovered detail schedule plus every year-page
schedule, including years with no trade link. The parser records no invented transaction date, and a
`304` resolves to the exact prior finalized index batch. A durable bounded-tick scheduler consumes
these immutable reviewed URL schedules, content-addresses each aligned occurrence, serializes competing workers,
retains immutable lease claims and append-only state events, reclaims expired work, applies bounded
deterministic retry and provider circuit state, and binds terminal success to the exact staged batch or
unchanged-observation attempt. It delegates retrieval to the same governed ingestion composition; it
does not implement another HTTP path. A restartable plan worker pages the frozen target rows in ordinal
order and advances only across terminal occurrences, so retries, leases and provider deferrals cannot
silently skip a source page. A plan-wide completion boundary then re-derives every target result from
the current terminal occurrence and exact finalized issue-free evidence batch under one PostgreSQL
lock. Fresh captures bind their batch directly; unchanged observations bind their attempt, prior
capture and prior batch. Late skips, dead letters, missing targets and parser issues cannot produce a
completion even when the worker cursor has advanced past an operationally terminal state. The
content-addressed completion conserves the frozen target set one-to-one and remains private.
For an explicitly reviewed private set of already captured sources, plan/completion v2 uses the same
durable owners with retained targets. Each target binds its full request, raw artifact, actual capture,
execution receipt, source-rights artifact, Gate decision and finalized evidence batch. This variant
requires no trade-index inventory or scheduler occurrence; v1 retains those requirements. Plan
registration verifies source and scope evidence bytes, including replay. Completion preserves the
original batch finalization times and records its own later completion time. PostgreSQL checks exact
membership, custody, retention and current source authority; an expired historical capture lease is
not treated as a new retrieval. Gate withdrawal serializes with current reads and replays and blocks
subsequent identity approval, reconciliation, promotion and current acquisition/HPN eligibility.
Immutable historical receipts remain available for audit. A
versioned reconciliation source-authority envelope binds its completion, plan, target/result roots,
completion-order batch root and canonical sorted candidate-batch root. That exact completion also
owns a content-addressed identity-review package. Provider-native subjects group only the exact
provider identifier; name-only subjects remain scoped by exact recorded spelling and season. Each
decision binds the complete observation work item, reviewed package, current revision, predecessor,
approved canonical target snapshot and independently retained reviewer authority. New observations
cannot inherit an older decision, and no normalized-name or fuzzy merge is an authority path. The
historical preparation command accepts only the completion ID; it loads batches and current reviewed
identity heads from PostgreSQL and never accepts a copied batch list or identity-resolution JSON.
Candidate v2 canonical bytes commit the
authority and exact source membership. PostgreSQL independently proves completion-to-candidate set
equality, issue-free finalized batches and two-way evidence conservation before finalization. The
first pass preserves unresolved names as blocking review issues; it never auto-merges identities.
Exact completion/current-decision inputs replay to the same candidate, while a successor decision creates
a new immutable interpretation. The v1 candidate remains readable for explicit legacy/correction
work, but it cannot claim the v2 completion authority. None of these commands
discovers an unbounded site, publishes a fact, chooses an identity, activates a release or calculates
a valuation. A separate reviewed promotion boundary derives its candidate scope, exact
draft-selection membership and counts from PostgreSQL. The only supplemental reviewed inputs are
draft-event date and official name because the selection sources do not expose those fields as stable
facts. A typed content-addressed decision and single CAS head bind the exact proposal, revision,
predecessor and current scoped promoter authority; direct generic review rows cannot authorize
promotion. An approved current decision then materializes the issue-free candidate into append-only
canonical event versions, directed assets, draft selections, selected-player assets,
pick-custody observations and pick realizations. It requires the candidate's exact current approval,
current player-identity decisions and independently retained `afl_trade_canonical_promoter`
authority; it is atomic, idempotent and cannot write release or publication pointers. One traded pick
entitlement and its eventual selection retain the same stable `pick_id`: `exercised_as` is a
realization relation, while `OutcomePickLineageEdge` remains reserved for genuine entitlement
transformations such as splitting, combining or substitution. The canonical pick row itself stays
append-only; when a later reviewed-lineage promotion knows facts that an earlier promotion stored as
empty (round, nominal pick number, original club), migration 0237 records them as a gap-free,
append-only `outcome_draft_pick_enrichment` version bound to that promotion, its approval and the
current reviewed pick-lineage registration. Enrichment fills empty facts only; a differing known
value is still an immutable conflict. A pick only draft selections define asserts no facts (a draft
session states none) and references a stored pick of the same draft unchanged. `outcome_draft_pick_facts(pick_ids, as_of)` resolves the
current facts, and release-bound readers pass the release cutoff. Recurring production still requires
deployment scheduling, execution and monitoring of the reviewed discovery plan, missed-period monitoring, reviewed
promotion of the historical candidate set, and a completed non-production backfill and reconciliation
rehearsal described below.

The bounded Draftguru transaction capture is likewise authorized only from retained evidence supplied
to the local authority loader: the product-owner authorization, bounded capture plan, public-use
review, and field-boundary review. Each document has an exact issue, provider, environment, scope,
decision, author and recording-time contract. The loader recomputes its canonical reference and
reads the exact retained bytes from private capture-metadata custody before any Gate ledger read or
append; an identifier alone cannot create authority.

The same loader preserves the issue-574 v1 package and accepts a separate
`local-genuine-draftguru-authority-evidence/v2` package for issue 579. The latter requires explicit
contiguous historical seasons ending in 2025 and matching scope and decision timing across all four
documents. Its dates cannot precede document recording; expiry and revalidation are bounded. The
generated issue-579 decision keys are separate from the legacy chain, and capture discovery must
stay entirely inside the supplied season range. This is compatibility support for retained reviewed
documents, not a new approval, source capture or dataset admission. It does not select historical
years on the operator's behalf, grant draft-result capabilities, or permit public use.

The scoped AFLCA capture permits only the reconciled `Coaches.Votes` field as a private training input.

### Gate 0B: data sufficiency

Gate 0B is a decision code in the gate ledger. The repository defines no default Gate 0B thresholds:
inventing defaults before those choices are externally reviewed would turn an unapproved policy
judgment into executable authority.

Automatic identity merging is prohibited. Ambiguous, unresolved, or conflicting identities are
quarantined. Manual resolution requires evidence.

### Gate 2: corpus and factual lineage

A corpus-to-factual-candidate lineage commitment proves that a factual candidate's facts belong to the
promotion-backed corpus. Gate 2 approves that exact corpus, lineage commitment, factual candidate, and
release. It does not require the public factual pointer to be active.

Synthetic or fixture data must never be represented as production evidence or used to approve a
production gate.

## Temporal contract

Canonical evidence is bitemporal:

- **effective time** records when a fact was true in the AFL domain; and
- **knowledge time** records when Statly could first use or later correct that evidence.

Publication time is separate from both. Queries must support:

- original-vintage results using only evidence knowable at the historical cutoff;
- frozen historical restatements using a named publication; and
- current resolution using the latest approved identity and lineage evidence.

Corrections append knowledge-time history. They do not overwrite the evidence used by an earlier
publication.

## Public domain model

The closed asset vocabulary contains players, current-pick entitlements, future-pick entitlements,
draft selections, packages, unresolved assets, and unsupported consideration. Players and pick
entitlements may carry numerical credit. Draft selections are intermediate identity records; packages
are structural containers; unresolved and unsupported consideration remain explicit but cannot
silently receive a numerical value.

An asset custody spell records the real AFL club controlling one asset over a half-open
effective-time interval in a particular knowledge version. Movement of the same asset between AFL
clubs changes custody; it does not create a new asset. Custody deliberately has no `userId`, fantasy
`leagueId`, fantasy `seasonId`, membership, or roster relation.

Player contribution to an AFL club stops when the player leaves that club. Multi-party trades remain
multi-party; the system must not fabricate independent bilateral trades.

### Factual outcome grain and validation

The factual corpus preserves evidence at the finest approved source grain rather than storing only a
dashboard total. Transaction rows, asset movements, player-match or player-season statistics, votes,
and awards remain distinct facts with their own natural keys, effective times, knowledge times, source
object references, and field-level rights dispositions. A derived acquisition spell joins those facts
under one reviewed rule version; it is not rewritten into a raw source row.

The initial public metric vocabulary may include games, goals, votes, and awards only where the
approved source supplies and defines them. Their source grains may differ: for example, games and goals
may be match observations while a vote or award may be an event- or season-level observation. The
normalizer must not fabricate a common grain, infer an award from statistics, or duplicate an
observation across both a player and its predecessor pick. Aggregates retain the exact metric
definition version, acquisition-spell rule, numerator, denominator, coverage status, and
effective-through date.

Every captured field passes checks appropriate to its declared source contract before it can enter a
candidate factual release:

- structural type, required/null, finite-number, range, and controlled-vocabulary checks;
- natural-key and duplicate checks at the declared source grain;
- season, round, match, club, player, and award/vote referential checks where applicable;
- public identity and real-club custody checks at the fact's effective time;
- source-object digest, upstream/provider, fitzRoy version and parameters, retrieval time, and Gate 0A
  field-use checks; and
- explicit reconciliation to measured, unresolved, conflicting, quarantined, not applicable, or
  unavailable status.

Missing, malformed, ambiguous, or unapproved fields are quarantined or published as unavailable. They
are never coerced to zero. A factual release records row and field counts, exceptions, unresolved
identities, lineage gaps, and metric coverage so incomplete evidence cannot improve its own quality
claim.

#### Implemented private factual authority boundary

The isolated outcomes PostgreSQL schema now implements the private factual boundary that precedes a
release. A finalized provider-normalization run is promoted atomically into an immutable source-fact
batch only when every decoded row is accounted for exactly once. The batch retains exact staged-row,
candidate, issue, closure, capability, source-scope, and finalization digests. Match-universe,
player-appearance, numeric metric, and achievement claims remain separate typed facts. Typed fact
tables retain fact content directly in `fact_json`; the immutable batch retains the enclosing fact
ID/hash wrapper, so readers and finalizers resolve match fields from `fact_json.match`. Each accepted
player or match reference must bind the current reviewed provider resolution and active reusable
assignment; represented clubs are real AFL clubs and must match the reviewed match side and occurrence
evidence. No fantasy user, league, roster, or ownership identity enters this boundary.

New source-fact batches retain the exact complete canonical receipt as text with a SHA-256 of the
full wrapper bytes, distinct from the batch-content digest. Existing JSONB receipts remain unchanged;
the database accepts exactly one representation. Text-backed replay compares exact bytes and the
wrapper digest inside PostgreSQL without returning the large receipt to the caller. Both replay
paths require approved, finalized custody. The full normalization still commits in one transaction.

Batch finalization compares schema-bound record copies after clearing the four mutable finalization
fields and the separately immutable canonical receipt text. Its small wrapper digest remains in the
immutable comparison. This avoids expanding a large receipt merely to discard it during that check;
all staging, child accounting, current identity and future-column protections remain. Finalization
does not resend the unchanged receipt. This storage representation does not grant source rights,
change batch identity, or replace genuine full-size persistence and replay verification.

Reconciliation is a second immutable step. An approved, versioned policy selects exact source facts,
records every input, preserves same-priority disagreements as conflicts, and advances a subject head by
compare-and-swap. A measured zero is retained as evidence. Missing, quarantined, unavailable,
not-applicable, or conflicting input never becomes zero. `games = 1` exists only as a derived
match-grain result when an observed player appearance and a reconciled completed match agree; providers
cannot submit `games` as a source metric.

Match-level source metrics retain `appearance_fact` club scope. Reconciliation validates their exact
linked appearance in the same approved batch, source row, player, match and season, including the
immutable player, match and represented-club evidence. It compares the appearance's represented club
with the result's `resolved_single_club` scope; an empty direct source club is not a missing club
resolution. Season metrics retain their direct scope checks. This linkage alone does not assert a
positive appearance or derive a game.

New reconciliation runs retain the complete canonical receipt as text with a checksum of the full
wrapper, separately from the run-content digest. Legacy JSONB receipts remain readable; exactly one
representation is required. Text-backed replay compares exact bytes and checksum in PostgreSQL and
requires an approved finalized run. Finalization compares typed row copies with the large receipt
removed before JSON conversion, while checking receipt immutability directly. Policy, source input,
result, evidence membership and subject-head checks remain unchanged. This storage choice preserves
one season run and all source memberships; it does not establish full-workload memory or disk capacity.
The owner transfers bounded UTF-8-safe chunks at byte offsets into a newly allocated PostgreSQL large
object, then converts its complete bytes into uncompressed temporary text. It unlinks that object
before inserting or comparing the permanent receipt. Successful calls remove the temporary table;
rollback removes the large object's creation and transaction-end cleanup covers temporary rows.
Transfer storage carries no factual authority, and the permanent checksum guard is unchanged.
Capacity checks must account for the overlapping large object and temporary text, large-object WAL
and catalog writes, and full-value conversion allocations during both persistence and replay.

Participation policies must preserve that ordering. A policy may require an authenticated current
completed match-universe fact and an exhaustive, retained conflict audit of the explicitly bound
current fixture evidence before accepting a private source appearance. It must not require the
appearance's later games reconciliation as a prerequisite for that same source fact. The audit must
cover every affected canonical fixture and every relevant current match-fact membership, preserve
quarantined or missing completion evidence as unknown, and reject contradictory usable completion
evidence without inventing source priorities. A match-only reconciliation run with no appearance
groups does not assess completion conflicts and cannot substitute for that audit. Source appearances
remain distinct from reconciled games and release authority. Corrections to a retained policy use a
new version and a separately dated review; earlier policies and candidate artifacts remain unchanged.

Acquisition-spell aggregation is also versioned rather than written into the legacy total. Each metric
version binds one approved real-club acquisition spell, one governed metric definition, exact current
reconciled match facts for the same player and club inside the spell interval, coverage counts,
effective-through date, and a compare-and-swap head. Partial coverage remains labelled partial and
conflicting or quarantined evidence withholds the value. Achievements and awards deliberately remain
separate season-, round-, or event-grain facts: they are never inferred from numeric statistics or
summed merely to fit the acquisition-spell metric shape.

Appearance membership (acquisition registration v3) is a deliberately narrower spell used only to
attribute HPN season PAV. Season PAV needs every appearing player in a season bound to exactly one
current spell, while reviewed entry spells need a promoted incoming asset that most league players do
not yet have. A v3 spell binds a player, represented club and season to the first and last reviewed
appearance facts and asserts nothing about entry, departure or trade custody, so metric, release,
valuation dataset, player PAV observation and postseason consumers reject it. Its boundary and
completeness facts count only while their player, match and club identity decisions stay current. It
must not be used where acquisition timing matters. Since migration 0248 season statistics bind season
spells only: the HPN input build and its finalization guard never bind a reviewed (v1, v2 or v4) spell,
and legacy spells recorded before registration existed keep their unchanged rule. A v3 spell may sit
inside any current reviewed stint for the same player and club and is not retired by it, so reviewed
spells prove arrivals and season spells prove who played for the club in a season. Retained input sets
bound to reviewed spells stop reading as current authority once a season spell covers the same rows,
and are replaced by replaying the season.
Season HPN input building and finalization evaluate each candidate spell's registration currency once
per input set rather than once per row (migration 0236), with the same currency rules.
Finalization reads its content JSON once per statement rather than once per row (migration 0240),
so its memory and time are linear in the season's size, with the same checks and exceptions.
Both evaluate identity-assignment continuity once per assignment case rather than once per row
(migration 0242), with the same rules and the same review-subject locks.
Its row-conservation and appearance-envelope checks cost time linear in the season whichever join
plan PostgreSQL chooses (migration 0243), with the same checks and exceptions.
The operations runbook records its storage and guard details.

An arrival-only spell (acquisition registration v4, migration 0247) splits a reviewed entry spell's
two claims. A v1 spell claims both how the player arrived and, through continuity evidence and
`observedThrough`, that he was still at the club up to a date; the second claim needs fresh evidence
every season. A v4 spell claims the arrival only: its entry is checked exactly as a v1 entry is (the
promoted event and incoming player asset, a current entry event, exact entry evidence, a current
review and an intact version chain), and it carries no `observedThrough`, continuity evidence or
departure. Continuity in a season comes from that season's v3 spell, which may sit inside a current
v4 stint for the same player and club and is not retired by it. A v4 spell may supersede a v1, v2 or
v4 spell for the same player and club, which is how a reviewed spell whose evidence was lost is
re-made. HPN season attribution never binds a v4 spell, and the postseason bounds helper refuses one,
since its stint end comes from season spells rather than from the record. v1 and v2 spells kept
excluding and retiring v3 spells until migration 0248 moved HPN binding onto season spells.

A traded player's arrival has no source day: Draftguru records a trade's year only. Migration 0261
(statlyaus/Statly#869) lets an undated trade carry its season's reviewed trade-period window as
explicit precision, the device draft sessions already use (migration 0195): the promotion's
transaction-date coverage accepts `occurredOn: null` plus a `datePrecision` window, the promoted
`trade` event stores it in `date_precision` with `event_date` NULL, and
`outcome_event_evidenced_date_bounds` proves a trade window from the finalized promotion's
transaction member and coverage. A v4 arrival entry may then be a window (as a v2 `windowEvent` is);
it is current only against an event of exactly that precision, and the spell starts at the window's
earliest day, so the first-stint season rule places an October arrival in the following season. An
exact-day trade and every draftee arrival are unchanged; a window is reviewed precision from a
stated source, never a substituted day. A year-only trade keeps its meaning with one exception
(migration 0281): a trade promoted before 0261 whose current version came from reviewed pick
lineage (`outcome_current_canonical_reviewed_lineage_transactions`, 0274) cannot gain a window,
because the deferred promotions skip it and a reviewed re-version would retire its reviewed pick
realizations and change reviewed pick ids (the 2020 Jeremy Cameron trade). For a v4 arrival only,
`outcome_reviewed_lineage_trade_arrival_window` gives such a current, approved trade version with
no day and no precision the one window that the season's approved, finalized
`official-afl-trade-period-dates` claims in its environment and competition state (the
capture-only rule of 0263). Distinct windows are counted, as the review command's
`loadReviewedTradePeriodWindows` reads them: a recapture restating the same window keeps it, while no
claim or two different windows give none, and an arrival registered on one window stops being
current once a capture states another. The event row stays undated, and
`outcome_event_evidenced_date_bounds` and every other reader keep their meaning. Any other undated
trade stays year-only.

A promoted event binds its entry evidence to the exact source captures behind it, so a v1 spell whose
capture bytes were lost could not be re-made: a re-fetched page is never byte-identical. A _source
capture successor_ (migration 0252, `outcome_source_capture_successor`) records, for one lost capture,
either a later approved capture of the same provider, dataset, competition, season and source URL
whose bytes are located (`recaptured`), or an owner-approved `omitted` decision for a page that can no
longer be confirmed (statlyaus/Statly#742: two Official AFL articles judged edited since review; the
cause was later found to be a site-wide date-wrapper rename, which parser v19 reads). Each carries
its own review decision and is append-only, with one per lost capture. Only v4 entries read
successors: `outcome_acquisition_arrival_event_current` is the promoted-event check with a cited
artifact counted as the lost capture it succeeds, and an omitted capture excused from the citation
set. A recaptured successor is also a capture in its own right, and a later candidate may bind it
natively (the 2020 Cameron trade promotion captured the 2020 Official AFL draft page that the
successor pass then recorded as the successor of the lost 2020 capture), so from migration 0257 a
cited artifact matches a candidate capture of itself or of the lost capture it succeeds. v1, v2 and
v3 entries keep the unchanged check.

The two claims are now held separately and joined only when read. A reviewed spell (v1, v2 or v4)
claims an arrival; a season (v3) spell claims that the player played for a club in one season. A
_stint_ is one arrival at a club plus the current season spells at that club that follow it, until the
earliest of the player's first season spell at another club or a later reviewed arrival at the same
club (delisted and redrafted). `outcome_acquisition_stint(player, club, arrival)` (migration 0249)
returns the arrival, the ordered seasons, the closing season and what closed it, the end date (the
last appearance of the last season inside a closed stint) and a status of `open`, `closed` or
`no_appearances`. An open stint, including a retired player's, reads to the latest season spell
registered. Every spell it reads must be current and not superseded, and it starts only at a current
reviewed arrival for the same player and club. This is the unit of the realized-value rule: a traded
player or a drafted pick is valued over the whole first stint at the receiving club, with no cap, and a
later return to that club is a separate stint that is excluded. Because an arrival claims a point in
time and no continuity, two current v4 arrivals for one player and club may coexist when their dates
differ (migration 0249). The first-stint rule (`valuation/stints.ts`, kept when #789 step 5 retired the
realized grade) reads first stints from season spells and reviewed arrivals in memory, as "Realized
trade grade: retired" describes. Phase 4 of the grading pipeline replaces that with set-based stint attribution in the
database.

Achievements now have their own governed reconciliation lane. Provider achievement claims remain
private inputs. A versioned achievement policy records every selected input, preserves unresolved and
conflicting evidence, and advances a canonical achievement head by compare-and-swap. Only the current
reconciled achievement version may enter a factual release; a raw provider award or vote is never a
public release member.

This boundary is private and dormant with respect to public publication. It does not authorize a
provider, run an external capture, activate a factual release, calculate a trade value or grade, or
write a public projection. Those actions remain behind their later rights, release, valuation, and
operational gates.

### Factual releases

A factual-outcome release binds an exact archive dataset, source snapshot set, metric registry,
acquisition-spell rule version, effective-through time, exception disposition, review decision, and
release identifier. The active factual pointer changes atomically only after reconciliation and review.
Public outcome list, trade detail, club, player, year, dashboard, and supporting API views all resolve
that same captured release.

The implemented source-independent manifest makes those bindings content-addressed and requires the
projection to name every public view and supporting API dataset plus passed parity evidence. The pure
registry models expected-revision registration, validation, review, activation, supersession,
rejection, withdrawal, and freshly authorized recovery. Every mutation extends a content-addressed
global event chain and authenticates the complete registry before selection or mutation.
Authentication validates every state transition, exact duplicated global/record metadata, stored
authority identifiers, pointer envelope, replayed pointer history, and every historical affected-record
snapshot and content address. Release-event histories must be continuous: each transition must begin
at the preceding transition's state. Historical snapshots apply the same release/projection pairing,
state-dependent projection, and Gate 4/Gate 5/activation-authority checks as the current record.
Activation
re-evaluates the exact Gate 0A source terms and request, rechecks Gate 4, separately requires the Gate 5
product decision, and requires an expiring exact-revision operational authorization with an open
rollback window and the write barrier engaged. The PostgreSQL adapter now persists this contract under
one locked expected-revision chain and is exercised in generated disposable schemas. Those local
`test_fixture` and `non_production` decisions and authorizations carry no external reviewer or
production authority.

The factual publication lane uses explicit compatibility versions. Existing archive-only records keep
the release-v1/projection-v1 contract unchanged. A factual candidate uses
`afl-trade-factual-release-candidate/v3` and must embed the exact
`afl-draft-trade-outcome-release/v2` manifest it is building. Release v2 carries a required
`sourceMemberSetSha256`; its typed members include finalized factual and achievement reconciliation
runs, current reconciled metrics and achievements, acquisition-spell metric versions, source captures,
archive event/lineage/spell records, and exact review evidence. The candidate is private and
unpublishable while open.

The PostgreSQL writer follows one fail-closed sequence under a release-membership advisory lock:

1. stage or verify the exact release-v2 manifest;
2. insert the complete, sorted typed membership and its private member-set root;
3. finalize the candidate only after current-head, cutoff, count, source-rights, and legacy-lane checks;
4. freeze every archive and factual membership table for that release;
5. insert or verify the staged manifest and append the registry event; and
6. admit only a projection-v2 that names the same candidate and source-member root.

Registration therefore cannot race a late member, and an exact retry remains idempotent after
registration. Candidate-backed releases cannot use release v1, release v2 cannot use legacy stat,
identity-assignment, or reconciliation membership, and mixed v1/v2 release-projection pairs fail
closed.

Release v2 deliberately preserves three different integrity roots. `sourceMemberSetSha256` commits
the private evidence and governed factual membership. `publicListItemSetSha256` commits the exact,
canonically ordered searchable list rows and no other view bytes. The projection's
`logicalDatasetSha256` commits the complete public website and supporting API dataset.
Projection v2 carries a derivation digest over its candidate and all three roots, so neither a
same-count list-row substitution nor a public-output substitution can pass parity. The roots must not
be equated: private custody, searchable rows, and public datasets are different evidence domains.

The searchable list rows are written before release validation through one atomic PostgreSQL boundary.
Each row retains canonical JSON, its SHA-256, and denormalized indexed fields whose parity is enforced by
the database. Finalization recomputes the versioned `publicListItemSetSha256` from the complete ordered
row membership, records the count and root once, and rejects all later rows. Validate, approve, and
activate events require that exact sealed set. Public reads authenticate the active projection and
sealed set once, then use indexed SQL filters and signed, query-bound keyset cursors; each returned row
is still checked against its retained canonical bytes and digest. This avoids re-reading and hashing the
entire projection on every page request without weakening the publication boundary. A cursor bound to
an earlier projection, query, or signing key is rejected; the public `/draft/outcomes` page then shows
the first page of the current results with a notice instead of failing.

This is a source-independent, dormant publication boundary. The contracts, migration gates, and
fixture repositories prove sequencing and integrity but do not provision hosted PostgreSQL or object
storage, grant provider access, create a production Gate 0A approval, materialize real public output,
or activate a production release.

A reviewed factual release does not approve or publish a trade value, and a missing trade value does
not hide an otherwise approved factual release.

Version one publishes through the website and its supporting APIs only. It produces no public XLSX,
workbook sheets, spreadsheet download, or spreadsheet export job. The private migration workbook
cannot be resubmitted as a recurring update after sourced cutover and cannot mutate the active
database or release.

## Public response contract

The public contract uses a closed 13-state availability vocabulary:

| State                       | Numerical payload | Meaning                                                                     |
| --------------------------- | ----------------- | --------------------------------------------------------------------------- |
| `not_calculated`            | No                | No calculation has been attempted for the requested view                    |
| `source_blocked`            | No                | Required source use is not approved                                         |
| `insufficient_data`         | No                | Approved evidence cannot support a result                                   |
| `identity_unresolved`       | No                | A required public AFL identity remains unresolved                           |
| `lineage_unresolved`        | No                | The attribution frontier cannot be reconciled                               |
| `model_not_approved`        | No                | No model is approved for the requested scope                                |
| `calculating`               | No                | An approved calculation is in progress                                      |
| `available`                 | Yes               | A current result with complete asset coverage                               |
| `available_partial`         | Yes               | A current result with explicit exclusions and narrower or adjusted scope    |
| `stale`                     | Yes               | The last approved result remains visible with an explicit freshness warning |
| `failed_previous_available` | Yes               | A prior approved result remains visible after the latest attempt failed     |
| `withdrawn`                 | No                | The selected publication was withdrawn                                      |
| `unsupported_trade`         | No                | The trade is outside the declared model or product scope                    |

Only `available`, `available_partial`, `stale`, and `failed_previous_available` may carry numerical
values. Every other state returns a reason, public message, constrained next action where applicable,
warnings, and methodology link without placeholder estimates, zero values, inferred winners, or model
internals. Payloads are strict and reject Statly user, fantasy league, membership, season, roster, and
ownership fields.

Every numerical result declares its valuation view, model vintage, effective time, knowledge cutoff,
valuation time, unit, per-club mean estimate and uncertainty, structured factors, comparison
probabilities, practical-equivalence probability, assessment, methodology link, and asset coverage. A
mean is explicitly identified and is not incorrectly constrained to lie inside a central quantile
interval. Probabilities
name the complete multi-club comparison set and reconcile to one with practical equivalence.

Coverage reconciles valued and excluded asset counts to the total. Every excluded asset has one public
reason. A comparison then declares exactly one basis:

- `complete_trade` requires complete coverage and supports only a complete-trade assessment;
- `included_assets_only` names exactly the excluded assets and limits the assessment to the included
  assets; or
- `model_adjusted_for_exclusions` names exactly the excluded assets, the approved adjustment method,
  and a public explanation, and may support a complete-trade assessment.

An incomplete result can never silently present included-assets-only probabilities as a whole-trade
conclusion. Comparison exclusions must exactly equal coverage exclusions, including for stale or
previously available results that retain partial coverage.

The public consistency envelope is `afl-trade-value/v2`. Publication, valuation-bundle, and projection
identifiers are lowercase SHA-256 content addresses with `publication:`, `valuation-bundle:`, and
`projection:` prefixes. The publication reference names the exact bundle and value unit; it does not
misrepresent one component model or dataset as the identity of the whole calculation. A response
selects one active publication, one explicit historical publication, or none. Numerical results require
one immutable selected publication and must use its declared value unit; active selection references
only a published publication; withdrawn results identify the withdrawn publication; a withdrawn
publication cannot serve any value-bearing result; and list items cannot override the response
publication. The retired v1 single-model metadata shape is rejected rather than silently interpreted.
Serving, publication, calculation, and knowledge-cutoff times must be chronologically consistent.

### Governed public delivery boundary

The public explorer, trade-detail and methodology server pages read through the same runtime as the
value APIs. The explorer requests a bounded list page for the `current` view; a full trade page
requests all four views. The runtime mounts no valuation publication, so every requested view returns
`not_calculated` with reason `no-active-publication`. That response has no publication reference,
model vintage, temporal context, numerical payload, winner, or estimated release time.

This unavailable result applies only to the additional evidence needed for Statly valuation. It does
not disable the existing historical AFL archive. The archive remains anonymous and separate from the
fantasy domain: public AFL trades and assets have no user, league, roster, or membership owner.

Public pages and APIs call the server-only runtime getter. `disabled` returns honest no-release and
no-publication services. `postgres` requires the read environment, the isolated database URL and the
signed-cursor key; it checks that the URL points at this application's outcomes database and fails
startup rather than falling back. Neither mode reads object storage or a local artifact root. Read
failures never fall back to legacy archive numbers.

Imported archive fields labelled `Expected` and `Actual` remain retained only in staging, audit, and
source-compatible export records. They are not rendered as public trade grades and never feed Statly
value, fairness, or winner calculations. Public archive and club-history surfaces instead render an
explicit unavailable state. The general methodology page must not imply that a production model is
running.

The current UI has local desktop and 390-pixel evidence for the no-publication archive and detail
states, including keyboard focus, no horizontal overflow, and no observed console or hydration error.
That evidence does not cover a numerical publication. The three named statistics providers are
policy-approved, but this work does not establish real capture completion or deployment readiness.

## Pick observations and the HPN pick benchmark

What one `draft-pick:` identity in an external reconciliation candidate may join, and how the database
enforces it, is specified in [Draft-pick identity rules](afl-draft-pick-identity-rules.md) (enforced
at finalization by migration 0273, issue 853).

The executable observation boundary requires complete, mature whole-draft cohorts at one fixed
football-contribution horizon. Each observation retains actual selection number separately from
nominal position and bid-match context and belongs to exactly one of six ordered, mutually exclusive
and exhaustive contribution categories, including a true no-return category. Active or otherwise
incomplete horizons are right-censored instead of being converted to completed zero-value outcomes.
Draft pathway and selection-access evidence remain explicit so that a benchmark cannot quietly treat
incomparable access rules as ordinary national-draft selections. Chronological train, calibration,
validation, and sealed final-test partitions are label-purged and preserve the declared embargo.

Two benchmarks serve different purposes and remain visibly distinct. The immutable HPN DPVC v3
artifact is the external, human-auditable reference for the original expected career PAV of an exact
open national-draft selection. For example, it records pick 14 as approximately `66.83 career_pav`.
It provides no residual distribution, interval, success probability, era correction, future-pick
state model, or evidence for another draft pathway. `R² = 0.73` is fit evidence, not 73% confidence.
The product may show an HPN baseline only with its attribution, unit, version, supported domain, and
benchmark label. It may not call that baseline a Statly production estimate or mix it with assets in
another value unit.

## HPN season PAV inputs and calculation

### HPN preparation and factual binding

HPN preparation is claim-fenced. Given one exact dispatch and live claim, it requires the exact
immutable private factual output already retained for that request, accepts one result capture plus
primary and corroborating player-stat captures under distinct source roles, and resolves one current
reviewed HPN map for each exact provider/capability/schema/season lane. Before input construction,
PostgreSQL admits each role independently under a live dispatch claim. The immutable,
content-addressed receipt binds the original accepted claim attempt, capture binding, source
capture, normalization run, source role, and projected map. That transaction alone may advance the
exact capture from `staged` to `approved`; it rechecks the current provider-map review,
projected-map review, reviewed source-use decision, and source rights after taking the same
candidate and reviewed-evidence locks as their owning writers. Concurrent calls converge on one
receipt per request and role. After a lease handoff, only the new live claimant may admit or replay
the original accepted binding; an expired claimant and superseded authority fail closed.

Only after all three receipts exist does preparation delegate input construction and calculation to
the existing content-addressed HPN repositories. Both repositories run inside one outer PostgreSQL
transaction that heartbeats and locks the live claim before input persistence, then revalidates the
claim immediately before commit. Claim loss or any calculation failure rolls back the input set,
calculation, and head together. Restart reloads accepted captures, revalidates and replays the
admissions, and reuses the existing HPN input/calculation records. The HPN receipts grant private
calculation source authority only: they are separate from factual admission and grant no
public-display, publication, production, or activation authority. Missing or stale source custody,
map approval, identity resolution, factual-universe coverage, or method authority fails closed
before downstream authority changes. The current public release pointer and publication Gates remain
untouched.

An immutable, request-bound HPN factual binding joins a player dataset/admission to the exact
current private factual refresh operation and an explicitly selected approved HPN reconciliation
run. The binding authenticates every retained HPN match/appearance input and every player spell
metric's numeric/appearance/match source membership against current normalized custody. Draft-trade
event captures remain the independent pick parent's authority, not player-match evidence. Binding
and replay require a live dispatch claim and the exact current reviewed/private factual heads. HPN
input preparation rechecks this same retained authority. The binding does not provision source data
or authorize missing rights. Migration 0130 adds the source-first form of the binding, which names
the source admission instead of a dataset/admission and a refresh operation. No application code in
the repository writes a dataset admission or a factual refresh operation, so the first form can only
bind rows that already exist.

Factual-output v2 permits distinct dispatch requests to bind the same sealed candidate and release,
while v1 keeps one-candidate/one-release uniqueness. Each v2 output is unique and immutable by request.

Private PAV authority calls `load_outcome_private_valuation_hpn_factual_input`. Its v2 branch calls
`load_outcome_admitted_player_factual_parent`, which requires a finalized dataset and admission.
Forward migration 0121 extends the existing HPN factual authenticator with an explicit
factual-output v1 branch while preserving v2. V1 authenticates retained source admission and factual
custody independently of a dataset, sharing the original insert validator and rechecking current
source rights, reviews, reconciliation policy and live claim. Both branches retain the existing
exact current factual-operation and HPN input checks. The v1 lifecycle uses an approved private
candidate with no public registry event; it does not invent a registry approval to satisfy the
distinct v2 lifecycle.

`PostgresAflTradePrivateValuationHpnFactualPreparation` accepts the existing source-first factual
preparation with an exact factual-operation/HPN-run selection, while preserving its admitted-dataset
constructor. Both paths retain the binding through the same SQL owner. Replay of the older factual
retention function alone is insufficient current-parent authentication because exact retention does
not recheck every mutable source permission or review.

The local HPN method authority reads an already registered method and authenticates its retained HTML
source bytes.

### Retained source use and same-request admission

The retained 2025 source records distinguish the archive-only capture request from the broader
receipt-bound Gate proposal. Static inspection on 8 September 2026 found that both proposals
explicitly include `derived_feature_creation` and `model_training`; their exact source-rights records
allow derived use for all 42 FootyWire fields and all 81 AFL Tables fields, while blocking public
display. FootyWire authority artifact
`artifact:a561578bf15a54a7921bf604ac2af88364940e5ac4fb2d75f28d778ca6952310`
and ingestion artifact
`artifact:d7d13cb68a5e8142702aa6b2a2afa05a0adb57f4d15bb50d82b61e6e93a5916c`
bind the capture above to Gate decision
`gate-decision:2a91a273bf45c93e31daa1ace8e94b772ac0d4769f27359511fd4730d500a0b3`;
its rights terms and Gate revalidation expire at `2026-09-09T12:34:19.130Z`.
The AFL Tables retained receipt/snapshot envelope
`artifact:a23cd6b63fd593ab0d787a80b6b9fce5cac70abe3fc92f875976ab917e7cca93`
binds Gate decision
`gate-decision:0c4722c1a13981f7c87ac17bb5f4faaea2f7f94d67a3f470fcb07655df055b46`,
whose rights terms and revalidation expire at `2026-09-09T14:03:51.676Z`.
The source-first rights helper checks the retained proposal's operation scope, so an archive-only
capture request does not itself block subsequent derived use within that grant. This is static
scope evidence, not a successful current-authority database check: the exact receipt-bound decision
must still be current and unexpired when used, or have the explicit retained-use renewal below;
all consumed fields, source custody and reviews
must pass their existing guards. No grant was renewed or capture re-signed by this inspection;
the separately scoped historical archive-only grant does not inherit these 2025 permissions.

Forward migration 0136 permits one immediate, explicitly linked private-use renewal through the
existing append-only Gate ledger. Its proposal names exactly one retained capture, the original
Gate decision and the original rights artifact. The current approved successor must preserve the
original provider, capability, context, conditions, limitations and field identities. It may renew
only previously permitted private retention, quality evaluation and derived-feature use for at most
30 days; capture, training, publication and redistribution are blocked. Expired, withdrawn, unrelated,
broader or further-successor authority fails closed. The original capture manifest and historical
source-use assessments remain unchanged. The shared private-use helper validates the fresh interval
at database time under the existing Gate lock; it does not backdate authorization across an expired
gap or claim that internal owner approval establishes an upstream licence. Generic capture, training
and publication checks do not acquire this retained-use exception.

Forward migration 0234 adds one more way a retained capture can stay usable: the latest decision in
its Gate chain may govern it when that decision is a general Gate 0A, not a retained-capture renewal.
The capture's original acquisition checks still run first and are unchanged. The latest decision must
be approved, current at database time, content-addressed, and not superseded. It must be scoped to
the capture's competition, season, fitzRoy capability and `derived_feature_creation`. Its own rights
artifact must be for the same provider and fitzRoy acquisition, and must permit every consumed field
for that season. It grants nothing beyond that rights artifact. A blocked, expired, withdrawn or
out-of-scope latest decision still fails closed, and a later retained-scoped decision still has to
satisfy the 0136 renewal rules. The change exists because a newer general permission for a source
previously made every earlier capture of that source unusable, and 0136 could not renew on top of it.

Forward migration 0137 validates source-first assessment field permissions independently of
JavaScript and PostgreSQL sorting differences. It compares complete field records in the same
database order, preserving duplicate counts and rejecting missing or changed permissions. The
original reviewed assessment array, canonical bytes, content address and source-rights lineage
remain unchanged; this correction grants no additional source-use authority.

Forward migration 0133 introduces an explicit same-request source-first admission path. Capture
binding v3 names `authorityKind: source_first`; its current source, decoder, field-use and claim
checks permit retained capture evidence to predate dispatch without claiming that it was recaptured.
Legacy capture bindings retain their original contracts. The primary numerical factual admission
remains v1. Supplemental admission v2 names that exact primary admission, request, source role,
capture, normalization, complete factual batch and reconciliation run. Request-and-role uniqueness
replaces request-only uniqueness; capture uniqueness and immutable admission custody remain intact.
An appearance-only or match-only supplemental batch does not need an invented numerical metric.
Its complete source membership, current identity decisions, assignment continuity, policy and
consumed-field permissions must still pass the owning validators.

All selected sources must be admitted and included in the private release before its finalization.
The factual output retains the primary admission and numerical run; a separate complete HPN run
can use the declared sources through the existing source-first factual binding. The v3 HPN
admission branch consumes that same-request admission and finalized release membership without a
second source-status promotion or an auxiliary dispatch request. The raw-data coordinator and HPN
preparation opt into this path explicitly; they do not fall back between legacy and source-first
authority. Returned custody is validated inside the transaction before it can commit.

Synthetic rehearsal fixtures can explicitly retain a missing decoded match status. Their capture
diagnostics report that missing value, their same-row match fact remains quarantined, and derived
games remain null with `match_completion_quarantined`. The default completed-match fixture is
unchanged. This fixture mode does not bypass the missing-match-universe guard, approve a genuine
appearance or infer completion from a player row. Genuine 2025 player sources require independently
reviewed participation evidence and separately retained completed-results evidence. Disposable
PostgreSQL coverage exercises primary, appearance-only and match-only results admission under one
request, exact replay, a predeclared three-source factual release, and the actual results-source v3
HPN receipt. Expiring only results permission makes the HPN currency check return false and blocks
receipt reuse while the unrelated appearance admission remains valid. Unknown database failures
still propagate; only the recognized source-expiry exception is translated to false. Restricted
mutation checks and both legacy admission suites remain covered. Supplemental reconciliation
precedes the final primary reconciliation so it cannot supersede a primary candidate's games head
before release finalization. The fixture records release creation using the current database clock
after admission, without rewriting source dates or factual cutoffs. These synthetic checks do not
establish a genuine HPN calculation.

Tests that replace private current-authority functions establish only their isolated downstream
behavior. In particular, passing projected-input or private-observation fixtures that substitute a
reviewed-bundle or HPN-factual validator does not prove the complete source-to-PAV lifecycle.
Integrated proof must execute those validators unchanged against admitted parents; historical
review-set identities and counts must not be relaxed merely to accommodate a smaller fixture.

### Historical HPN inputs

Historical HPN inputs have a separate, explicit custody boundary. Input-set v3 uses
`retrospective_as_recorded_by_input_creation` and a retained `knowledgeCutoffAt`; actual capture,
normalization finalization, factual finalization and spell recording must not exceed that cutoff,
which must fall between the historical event cutoff and input creation. The event dates are not
rewritten. V3 retains either legacy or projected mapping authority without mixing them, and is
private-only; projected maps remain non-production-only. Existing v1/v2 content identities and
capture-time rules remain unchanged. Forward migration 0118 extends the existing insert and
finalization checks rather than creating another input registry. Exact replay rejects a changed
knowledge cutoff or an attempted downgrade to the legacy request.

The existing private HPN preparation interface can explicitly carry this retained-input custody in
source-first mode. It binds the request, factual output and current factual run, plus all three exact
role/capture/normalization tuples, before forwarding the retrospective policy, cutoff and reviewed
nonparticipant decision IDs to the existing input owner. Legacy mode rejects the option; omitting it
preserves the existing path. The option does not select different mappings or grant source authority.

`PostgresAflTradeHpnPavInputRepository.loadCurrentFinalizedSeasonInputSet` additionally reauthenticates
retained input against current mapping, source, factual, identity and spell authority. It compares
the exact retained source custody and reconstructs the canonical content in memory to detect changed
membership; it does not persist a new input or recalculate PAV. Both build replay paths run this
same validation inside the existing transaction before returning a retained input. Withdrawing a
registered acquisition-spell review therefore rejects both current reads and build replay. The
ordinary finalized reader retains its historical-read behavior. A complete source-first PostgreSQL
regression covers both match sides, independently corroborated player rows, reviewed spell extension
through match day, exact replay, review withdrawal and unchanged historical access. Focused PostgreSQL coverage exercises projected v3 creation, replay,
both reads and rejection of changed source custody. Independent legacy v3 coverage exercises
registration, materialization and current reads, then appends a superseding mapping review: the
current reader rejects it while the historical reader still returns the retained input. The legacy
finalizer's player/club lock-key extraction is parenthesized in migration 0118, matching the projected
owner and fixing the SQL operator-precedence error exposed by that test. Neither input custody mode
nor a successful current-authority read supplies source-training permission.

### Identity, review and event currency

Player input authority also supports an exact `candidate_only` resolution when the provider has no
reusable native player ID. This strict player-only variant retains the current resolution decision,
canonical target and revision, with `assignmentDecision: null`; it does not manufacture a reusable
identity assignment. The repository and migration 0125 require the decision to name that exact
decoded row and identity candidate and reject superseded decisions or transplanted authority.
Existing assignment-backed player inputs and club/match assignment requirements remain unchanged.
This consumer compatibility does not issue identity reviews or register canonical targets.

Occurrence-review currency is distinct from shared identity-assignment continuity. Migration 0128
authenticates the complete immutable assignment chain from an occurrence's original assignment to
the current head. Later approved confirmations of the same target preserve that assignment;
retargets, inactive links, missing predecessors and revocations break it, including a change away
and back. A superseding review is accepted only when it is itself an approved same-target member
of the verified chain. Consumers still require the original occurrence's current resolution head,
so a superseded occurrence cannot become current through this rule. HPN inputs retain the original
assignment reference rather than changing their content whenever another occurrence is confirmed.
Chain-review and assignment-head lock contention fails closed without waiting on a new lock cycle;
the complete authorized operation may be retried. PostgreSQL tests cover repeated occurrences,
same-occurrence corrections, invalidation and two-connection contention. These tests use synthetic
upstream records, not genuine season-wide reconciliation.

External identity decisions follow the same principle from migration 0254. A promoted asset or draft
selection records the external identity decision that resolved its player, and seven checks (the
promoted-event and arrival-event functions behind reviewed spells, the canonical-identity trigger on
asset inserts, both release-membership validators and both special-entitlement lifecycle
authenticators) once required that decision to still be the subject's current head. A later review
of the same subject supersedes it, so a re-confirmation that changed no player broke every spell on
225 assets on 2026-10-06. `outcome_external_identity_current_decision(origin)` now follows
`supersedes_decision_id` forward through approved, same-subject, same-canonical-target decisions to
the current approved head, and each check accepts the recorded decision when that chain exists. A hop
that changes the target, a rejected or withdrawn hop or head, or a decision with no typed row
(fixture provenance) yields no chain, and the check runs against the recorded decision exactly as
before. The promotion-time resolution row and the reviewer-authority check stay bound to the recorded
decision; a later same-player review may be under another authority.

A reviewer's authority is judged when the reviewer decided, not when the decision is read (migration
0258). Every authority has a term and a season scope. The promoted-event, arrival-event and
departure-before-identity checks once tested the term against the read-time cutoff, so a decision
made under a valid authority stopped counting when the term ended: the per-season identity-reviewer
and promoter authorities behind the 2018 to 2024 decisions carried 30-day terms, and every reviewed
spell would have gone non-current on 2026-10-10. The five clauses now test the term against the
decision's own `decided_at`; an authority that was not valid when the reviewer decided still fails,
and an expired authority still refuses new decisions at insert time. The identity reviewer's season
scope is tested against the event's season (`outcome_event.season_year`, which a year-only trade
has where it has no date) rather than the promotion candidate's anchor, because a candidate may span
several drafts and a 2020 draftee's identity is reviewed under a 2020 authority; the promoter's scope
keeps the candidate anchor.

The promoted-event and arrival-event checks test the promotion candidate's retained sources once, not
once per joined row (migration 0259). The retained-sources check
(`outcome_external_candidate_retained_sources_current`) re-validates every retained source of a
candidate, and it sat inside the checks' large join. After 0258 tied the promoter's authority to
`review.decided_at`, the planner drove that join from the review decisions and evaluated the check on
every finalized candidate for every review row. In the reviewed subset promotion suite that was 83
loops of 5 candidates, 18 to 19 s per spell currency check, and three cases timed out at 120 s on CI
and on `main`. Declaring the function's cost did not change the plan. The check now runs once, beside
the `EXISTS`, for the candidate of the promotion the binding names. Results are unchanged:
`promotion_id` is the primary key, so that candidate was the only one the check could ever apply to,
and the function returns false for an unknown candidate. The three cases now take about 30 s each.

Event supersession is scoped to the cited asset from migration 0256. A reviewed spell, a draft
selection and a special-entitlement custody edge each cite one asset of one event version. Six
checks (the promoted-event and arrival-event functions behind reviewed spells, the version-chain
trigger's overlap check, and the three special-entitlement authenticators) once treated the whole
version as stale once any later version superseded it; the 2020 Jeremy Cameron trade promotion
re-versioned three whole draft nights for two or three players each and so broke 68 reviewed spells
on untouched assets. `outcome_event_version_superseded_for(event_version, player, selection_number)`
now answers whether a later version in the chain re-versions that player (or that player or
selection number for a draft selection), or re-lists the night without it: a successor carrying at
least half of the origin version's other players, or other selection numbers, with the cited one
excluded from the count, is a correction of that version and retires what it omits, while one
carrying fewer only adds. The schema records no asset removal and corrections are candidate markers
that the Cameron candidate itself carries, so coverage is the only signal; the Cameron versions carry
2 of 43, 3 of 58 and 3 of 44 and stay additive, and a two-asset trade corrected to drop one player
re-lists its one other player and retires it. A re-version of the cited asset itself still makes the
citation stale; a cited asset with neither a player nor a selection number keeps the whole-event
rule. Postseason observation, valuation cohort inputs and the special-correction dependency trigger
reason about whole events and are unchanged.

Factual observation contracts preserve that same distinction. An occurrence-only player carries
`playerIdentityId: null` and `assignment: null`, while the exact decoded identity candidate,
represented-club affiliation and match remain mandatory. Migration 0132 applies the existing
same-target continuity owner to factual match, appearance, metric, achievement and season-club
checks without replacing their original assignment references. Occurrence-only factual promotion
and HPN reads share a nonblocking review-subject lock and exact current-head check. This uses SELECT
authority rather than granting readers UPDATE permission merely to acquire a row lock. The typed
resolution writer and immutable-maximum head guard still own all legal head advances. PostgreSQL
regressions exercise both mapping scopes, replay, contention and retry, withdrawal, and a SELECT-only
consumer. These compatibility checks neither approve a genuine player occurrence nor turn an
unobserved appearance into a measured zero.

### Excluded rows, typed cells and calculation totals

Private retrospective input-set v4 additionally retains `excludedSourceRows` for explicitly
reviewed nonparticipants. These are separate source-custody members, not measured player rows:
they contain no calculated statistics or acquisition spell. Each supplied decision must currently
bind the exact decoded row and payload, resolved player/match/club, factual run, and retained report
artifact. An actual factual appearance or measured player-match cannot be excluded. Migration 0127
conserves every selected source row across measured and excluded membership and rejects missing,
transplanted or revoked reviews; current reads reauthenticate those decisions, while historical
reads preserve the original input. Omitting exclusions preserves existing v1/v2/v3 construction.
The five-exclusion PostgreSQL regression uses explicitly synthetic upstream evidence. It is not
admission of the five genuine 2025 unused substitutes or approval of any other missing value.

The HPN input owner and migration 0141 read typed cells from the retained fitzRoy `values`
envelope while preserving legacy flat payloads. Source hashes cover the complete original payload,
including envelope metadata. Malformed envelopes, ambiguous selected fields and invalid scalar
values fail closed; SQL distinguishes absent/invalid fields from explicit JSON-null missing cells.
Staged captures are accepted only for non-production projected maps with both current source-first
approval and exact capture/normalization binding. Creation and current reads enforce this same
rule; legacy maps still require approved captures.

HPN calculation totals sum the independently derived components after each component is normalized
to twelve decimal places, matching the shared numerical core. Migration 0119 aligns the independent
PostgreSQL total check with that order without relaxing component precision. Source-value comparison
must also be scoped to the exact calculation before joining expected and stored teams: migration
0120 prevents previously finalized seasons from appearing as unmatched teams in a later calculation.
Missing, extra or mismatched teams within that calculation remain invalid. Migration 0245 compares
each stored league, team and player value with its exact NUMERIC derivation within 1e-9 instead of
after rounding both to twelve decimals: double-precision values on a genuine season (AFLM 2024)
differed from the exact derivation by up to 1.35e-12, which straddled the twelfth decimal and blocked
finalization, while any real difference remains far above the bound.

## Trade stories and value lines

### Trade story read model

`valuation/realizedTradeStory.ts` builds the data for the private trade page (statlyaus/Statly#789)
from a sealed trade structure and the sealed value lines computed on it
([afl-trade-value-line-method.md](afl-trade-value-line-method.md), implementation order step 5). No
realized grade is read. `buildAflTradeStory({ structure, valueLines }, tradeId, names)` is pure: club and
player names and each pick transfer's label are injected, and a missing name, leg, line or onward leg
fails the build rather than being guessed. It refuses value lines that are not
`afl-trade-value-lines/v3`, do not match their content address, or were not computed on the given
structure (`inputs.structureId`). It serves the local private reader ("Private trade
page" below) and, for one owner-approved bundle only, the public reader ("Public trade pages" below).
Value lines themselves stay publication-prohibited: the publication runtime never reads this model.

It returns, for one trade:

- **Trade, checkpoint and sides:** the trade's year and clubs, the checkpoint its values are read at (the
  trade's latest net point, normally the last season end), the structure and value-lines ids, and for
  each club what it gave and received, highest value first. Each asset has its label, what it became, its
  value at the checkpoint and its value at the trade.
- **Nets:** each club's net on this trade, with its at-trade net beside it, and secondary, with its next
  moves. Both trade nets come straight from the value lines' per-club net points, so each trade is
  zero-sum. Each club's trade net also carries its line: the at-trade net, then its net at every
  checkpoint the value lines hold for the trade, oldest first; the last point is the net. The linked trades are the trade and, repeatedly, each later trade a club of the trade passed
  a pick it received into. A club's chain is the linked trades it is a party to. Its chain net is counted
  per value line: each line it received is +1 and each it gave is -1, valued at the latest chain trade
  that moved it, so a pick received and passed on nets to zero and cancels out even when the two trades
  read it at different slots. Owner, 2026-10-21 ("This
  trade alone"): the trade's own net is the headline; step 6 builds the chain view.
- **Players:** what each club of the trade ended up with along its chain, then the ones that got away:
  assets those clubs gave that none of them kept. Each has its club, how it was acquired, its value and
  whether the stint (or a matched-bid nominee's) is still open. Its acquired label is the asset's label
  (a player's name for a player leg), so a pending traded player is still named. The club it came from
  is named from the full club list, since a later trade can bring in a club none of the story's trades
  name; a missing name fails the build, and the page never prints a club id.
- **Lineage:** the linked trades plus each later trade an asset of the trade passed through, with
  per-trade nets, and each asset's hops from its first hop in the structure to its final leg, following
  the structure's onward links (a pick trail, or a special entitlement's reviewed custody successor). An
  earlier hop can name a trade that is not listed.
- **Events:** always empty for now. An event (for example a premiership) needs a `sourceId` naming a
  reviewed source record; an unsourced event is never shown.

**Values.** Each leg reads the value line the value lines give it (`assetKey`), the same line in every
trade a pick passes through. An asset's value in a trade is that trade leg's own point at the trade's
checkpoint, which the value lines carry (v3), else its at-trade point: exactly the point the trade's
nets count, so each side's known received minus given equals its net. A pick before its draft is read
at the latest hop's slot, so the same pick can read differently in two trades. Values are signed, never floored: a closed stint that cost
value is negative, and sorts and draws accordingly, with a pending value after every known one. What the
asset became follows the line: a drafted or traded player at his club (open or closed), a matched-bid
share of the nominee (`pick_matched_bid_share`, valued), a pick whose draft is still to come (valued at
its slot), not used (0), or pending. A player traded on has a line per receiving club, so unlike a pick
he does not cancel out along a chain.

**At-trade view.** Each leg's at-trade value and each club's at-trade net come from the value lines and
are shown beside the result, never subtracted from it.

**Pending.** A point with no value is pending with the line's own reason: a matched bid the board does
not price (`matched_bid`), a draft not in evidence, an unknown slot, a traded player with no stored fit,
or an unavailable leg. Nets leave pending assets out and list them, each as received or given, with its
reason. The old realized grader's evidence flags (single source, arrival unreviewed and so on) are not
carried (owner, 2026-10-21, "Drop for now").

### Asset ledger read model

`valuation/assetLedger.ts` builds one joined-up, private view of every player and every pick
(statlyaus/Statly#789), so a value such as Sam Darcy's first stint at the Western Bulldogs (father-son
nominee, 2021) has one home. Matched-bid shares and the private trade pages read from it. Like
the retired realized grades it is `non_production`, `publicationEligible: false` and `publicationProhibited: true`:
public pages stay on the publication runtime and never read it.

**Sources.** It invents no authority. Its facts are exactly the grading inputs, loaded by
`loadAflTradeGradingInputs` ("Realized trade grade: retired", **Inputs**): the finalized non-production candidate (transactions, transfers, draft selections,
Official AFL pick custody and pick outcomes, which cite Footyinfo board picks by id), the current HPN PAV calculation
per season from `outcome_hpn_pav_calculation_head` (so a season with duplicate calculations reads only
its governed head), those calculations' player rows, and the current v3 season spells and v4 reviewed
arrivals. `development/postgresAssetLedgerLabels.ts` adds labels only: approved `outcome_player`
display names and `outcome_club` current names. A player with no approved row is listed with a null
name, never a guessed one. The labels' approved players are also listed, so a registered player with
no stint in the covered seasons appears with no stints. `createAflTradeAssetLedger(inputs, labels)` is
pure. The labels are read in a second read-only transaction; they carry no facts.

**Players.** Every approved player and every player the inputs name, each with `stints[]`. A stint is
the shared first stint (`aflTradeFirstStint` in `valuation/stints.ts`, which the value lines read
through the ledger): it starts at the first season in evidence (a season spell or reviewed
arrival), ends in the first covered season the player appears for another club (that season still
counts there) or before a later reviewed arrival at the same club, and is open when it never ends inside
the covered seasons. A season at two clubs therefore ends the stint at each. Each stint names its club, start and end season (null while open), whether its arrival is
reviewed, whether it starts in the first covered season with no reviewed arrival, its PAV per season (0
for a valued season with no PAV row, flagged when the season is not official), the seasons with no
pinned calculation, its signed `total` and its `value` (the total floored at 0, as a grade leg realizes
it). A stint with no reviewed arrival may have begun before its first season in evidence. A return to a
former club is a stint of its own.

**Picks.** Every draft-pick id the candidate records, with its draft year and type, round and
original club (from the custody rows, then the traded entitlement, then the selection, with any field
those sources state differently listed in `identityDisagreements`), its custody hops (each trade it
moved in, with the trade id and the club that held it after, null where the candidate could not resolve
a club) and its outcome. Ids are never merged: pick-identity repairs are reviewed operations. Hops
follow the trade structure's onward trail (`createAflTradePickOnwardTransfers` over its graded
trades, with the latest custody holder as tie-break) when that gives one trail through every hop
(`hopOrder: 'trail'`). Otherwise, including when a hop's trade is one the structure does not hold, they
are `unordered`: sorted by season, Draftguru pick-trade sequence, date and transfer id. The outcome is
one of:

- `selected`: the selection, player, drafting club and number, and `firstStint`, the draftee's first
  stint at the drafting club from the season after the draft.
- `not_used`: stated not used by a club that took no nominee. Also, with `evidence: 'board_not_spent'`,
  a pick of a club that took a nominee whose matched-bid reading rests on the nominee count alone, when
  the draft's boards carry bid matches, none lists it as spent and none of the holder's bids in that
  draft has a spent pick that joins no slot and could be this pick (owner, 2026-10-21: "Yes, count it
  as 0"). An unjoined spend of the bidding club's own pick (its original club is the bidder) can only be
  a pick whose first trade took it from that club, so it blocks no other pick (owner, 2026-10-21).
  Each carries its `fate` (rule R2 of statlyaus/Statly#1050, `valuation/assetLedgerNotUsedPicks.ts`):
  `lapsed` when its `slot` (the latest usable Official AFL order number under its own pick id, else the
  number its last trade stated) is within 12 of the draft's `lastSelection` in evidence (every
  selection counts, whatever its status) or it states no number; `unknown` otherwise, when its newest
  order capture is unusable (older evidence never outranks it), or when an unordered trail's hops
  state different numbers. The value lines leave an `unknown` pick pending instead of 0.
- `relayed`: stated not used, but the holder traded the same draft's same stated number on in a
  different trade no earlier than this pick's last, as the first hop of another pick id, with that pick
  the only such match for this one and this one the only such match for it (rule R1 of #1050). A last
  hop that states no number takes the pick's latest usable Official AFL order number under its own id
  (`aflTradePickLatestOrderNumber`, R1 by order; owner 2026-10-25). It names
  that pick, transaction, transfer and number; the trade structure links the leg on as a `pick_relay`
  and the value lines carry the next pick id's line, so the relayed pick is never a line of its own.
  Ids stay distinct: a relay is a link in the structure, not a merge. An owner-reviewed relay
  (`AFL_TRADE_ASSET_LEDGER_REVIEWED_RELAYS`) names the onward transfer itself: no number joins it, the
  same checks apply less the number, `selectionNumber` is null and `reviewed` true, and the ledger
  refuses an entry the candidate does not bear out. A hop in `AFL_TRADE_ASSET_LEDGER_REVIEWED_TRADED_ON`
  is read as traded on whatever Draftguru states, so a pick id whose hops do not chain ends on its other
  hop.
- A stated not-used pick the owner reviewed as used (`AFL_TRADE_ASSET_LEDGER_REVIEWED_SELECTED` in
  `assetLedgerReviewedPickLinks.ts`, with the order and board rows it rests on) is `selected` with the
  reviewed selection; the ledger refuses the entry unless the selection, the cited order row and the cited
  board row all name the pick's holder.
- `matched_bid`: a not-used pick of a club that took a nominee. Its `basis` is `board_matched_bid`
  when Footyinfo board picks record the club's matched bid (listed), or `nominee_count` when the
  evidence says only that the club took a nominee in that draft, so the pick may have been spent
  matching the bid. It is `status: 'shared'` when exactly one board bid match lists it as spent, the
  year's rule prices the bid and its nominee is one candidate selection ("Matched-bid shares" below):
  it then carries the bid, the nominee, its counted points, its share and its `value`. Otherwise it is
  `status: 'pending'` with a `pendingReason` (`no_bid_spend`, `bid_unpriced`, `nominee_unresolved` or
  `spent_twice`). Never estimated, and 0 only through `not_used` with `board_not_spent` above.
- `passed`: a board-stated passed or removed pick.
- `future`: a pick not yet drafted, with its projected slot in the live Official AFL order (rule v6's
  lookup over the hop's own entitlement, including the previous draft's order as a proxy), or null
  when it has none.
- `unresolved`: with a reason, when the evidence does not say. A not-used pick without access evidence
  is unresolved, since it may have matched a bid.

A hop's stated outcome decides; hops traded on say nothing of the end. On an
ordered trail only the last hop may state an end, and two terminal hop outcomes are an
`outcome_conflict`. A stated selection in a draft before the hop's trade is unresolved. Without a terminal hop, the pick's usable selection decides. With none, a pick of a draft
after the latest draft year the candidate holds a selection in is a future pick, and any other is
unresolved: its draft has been run.

**Matched-bid shares (issue 789, owner-approved 2026-10-17).** The value-line method gives each pick
a club spent matching a father-son, academy or next-generation-academy bid a share of the nominee, in
proportion to the points it covered (`afl-trade-value-line-method.md`). The owner chose a swap in the
trade story, not a grade rule: the trade structure never reads bid matches, and the ledger's `bidMatches[]`
lists every board matched bid the candidate carries with its price and every spent pick's share. The
trade story reads each spent pick's share through the value lines (`pick_matched_bid_share`), so a
priced matched-bid pick is valued and counted in the trade's nets.

- **Price, by the draft year's AFL rule** (`valuation/matchedBidPriceRules.ts`). The bid's own `points`
  is the DVI of the bid slot (audited for every year against the AFL's figures). The board's bid-level
  `pointsUsed` is never the price: it nets the leftover pick at its final slot (2021 Sam Darcy: 1,889
  against a price of 2,013.6).

  | Draft        | Rule                                                                                                         |
  | ------------ | ------------------------------------------------------------------------------------------------------------ |
  | 2019 to 2024 | 2015 DVI. A first-round bid (the whole round) is 20% off; a later bid 197 points off; after pick 56, refused |
  | 2025         | 2025 DVI. 10% off selections 1 to 18, 84 points off 19 to 36, and from 37 the club's next selection          |
  | 2026 on      | 2026 DVI (54 slots). By the matching club's ladder position: see below                                       |

  The 2026 rule (AFL 1508240, examples AFL 1508308, DVI from afl.com.au/draft/draft-order; owner-approved
  2026-11-24) reads the matching club's final ranking that season, finals included: 1st-2nd pay a 20%
  loading and 3rd-4th a 10% loading on bids 1 to 18, and the DVI from 19 to 36; 5th-10th pay the DVI on
  1 to 36; 11th-18th get 10% off 1 to 36; from 37 every club's next pick pays. At most two picks match a
  bid up to 36, and a deficit over 412 DVI points (`maximumDeficitPoints`, a rule field) is refused. A
  19th club (from 2027) has no band. The rule's further condition, that a club owing a deficit holds a
  first-round pick in the next draft, is not modelled. A year with no rule, a band the rule does not
  state, a missing round or ladder position, a deficit over the rule's limit, or a price that is not
  positive is a refusal, never a guess. Arithmetic is in tenths of a point, so every price and share is
  exact.

- **Order and shares** (`valuation/matchedBidShares.ts`). The club spends its next pick first, so the
  board's spent picks must never rise in points. Each counts at its points when spent (the board's
  per-pick `pointsUsed`, its live slot), in full, until the price is met; the last counts only for what
  was still owed. Its remainder is the leftover pick, an asset of its own valued by its own outcome,
  listed with the board's leftover-points picks for that match (see "Leftover picks" below). A spent pick listed after the price is
  met is refused, and so is a board leftover pick that carries points when the rule leaves none over
  (its points would count twice). A shortfall is a deficit against the club's first pick of the next draft, recorded
  and never valued; under the 2025 next-selection rule a club that spent no pick owes its next
  selection. A spent pick's share is its counted points over the price; its `value` is the share times
  the nominee's first-stint `value` at the matching club from the season after the draft. On the seven
  boards captured with parser v2 on 2026-10-17 every one of the 54 bids is priced: three 2019 bids fall short (Liam Henry by 265.2,
  the AFL's 265), five 2025 bids owe a next selection, and the rest leave a remainder (Jamarra
  Ugle-Hagan 89, the AFL's pick 61).
- **Leftover picks** (`valuation/assetLedgerBidLeftovers.ts`; owner, 2026-11-26). The leftover pick
  has no trade of its own, so no line carries it: the bid's last spent pick carries it instead, at its
  whole value. The ledger records on each leftover what it became (`pricing.leftover.use`), only as the
  stored evidence states it. A Footyinfo leftover is the one listed pick that carries points, or the
  only one listed; it was spent on a later bid of the same club when that bid lists it as a spent pick
  (`spent`), else the board's own row of it (`leftoverPicks[].boardPickId`, the board pick of the same
  capture keyed `<year>:<type>:pick:<board id>`) says it was selected (`selected`, at the one candidate
  selection of that number by the matching club) or passed or removed (`not_used`). A Draftguru
  leftover is its one leftover row: spent on a later order bid, selected at the row's number by the
  row's player, or removed. Anything else is `untied` with the reason: no leftover pick listed (the
  2019 boards), two that could carry it, held or used by another club (`leftover_traded`), no row of
  it, no one selection, a selection a traded ledger pick already values (so nothing counts twice), or
  a later bid with no price or nominee. The value line of the last spent pick is its share of the
  nominee's line plus the leftover's selected player's whole line, or its share of the later nominee
  (and that bid's own leftover, in turn); an untied leftover adds nothing, so that line is as before.
  The ledger summary counts each leftover by what it became (`matchedBidLeftovers`).
- **Which ledger pick a spent pick was.** By its custody slot only: the board label's pre-draft number
  and the original club, on a usable Official AFL custody row of the same draft, naming exactly one pick
  id. The holder is not compared, because a club may acquire a pick on draft night to spend it. With
  no such row, it is the one pick traded exactly once, from its original club to the bidding club in
  that draft, whose trade stated the board's number (`trade_entitlement`; owner, 2026-10-21). Else, a
  spent pick on the owner-reviewed list (`valuation/assetLedgerReviewedBidSpends.ts`, five spends
  approved 2026-10-21, keyed by bid match and board pick) joins its listed pick (`reviewed`), which the
  bidding club must hold at the draft or the ledger refuses. A listed pick may carry more than one id:
  a recaptured trade page can re-key a pick (the parser-v3 eventual-selection join gave two 2025
  Brisbane spends and the Petracca trade's same-pick link new ids in the 2026 intake, 2026-11-22), so
  the spend joins whichever id the bidding club held, and an earlier candidate keeps its old id. A spent
  pick with no number (a leftover pick an earlier bid created), an unresolved original club, two
  custody pick ids, or none or two traded picks does not join, and a pick no bid lists stays pending. Only a pending matched-bid
  outcome takes a share; every other outcome is unchanged.
- **The nominee.** The one candidate selection at the bid's number in its draft, held by the
  matching club and naming the player the board's nominee resolves to. A nominee with no reviewed
  resolution names none, and the bid's picks stay pending. The selection need not have a usable
  status: a matched-bid selection is `unresolved` when its pick has no custody slot (the bid created
  it), as all 54 are on candidate `984689fa`, and that says nothing of who was drafted. A `disputed`
  selection, whose providers disagree on the player or club, names no nominee.
- **2026 bids, from Draftguru's post-draft order** (owner, 2026-11-24). Footyinfo has no 2026 board,
  so the order's own rows state each bid (`draftOrderBidMatches`, from the rows post-draft order
  reconciliation already read, `source/draftguruOrderBidMatchReconciliation.ts`): the nominee row
  ("Ess bid for Dougie Cochrane matched (Next Generation Academy) using picks 6, 22"), each spent row
  ("Used to match bid for Dougie Cochrane as pick 22") and any leftover row ("Created for GWS from
  leftover points after matching bid for Ethan Matthews"). A listed number ties the club's one spent
  row for that nominee spent as it; when the spent rows are not exactly the listed numbers none is
  tied. The order states slots, never points: the bid and each spent pick are valued at the 2026 DVI,
  a spent pick at the live slot it was spent as. The matching club's ladder position is the owner's
  input, recorded on the bid at preparation (`--bid-ladder`, below); without it the bid is refused
  (`ladder_position_missing`). In the ledger an order bid is `source: 'draftguru_order'`, listed after
  the boards' bids. A spent pick is the candidate pick whose transfer its order row's last hop ties
  (`order_row`); a row that ties no traded pick (the club's own pick) is `order_row_untied`, and no
  number joins anything. A pick with `basis: 'order_bid_spent'` takes its share only from an order bid;
  unpriced, it stays pending as before. Every other pick reads the boards only, so an order bid never
  turns a `nominee_count` pick into `not_used`. 2019 to 2025 records and lines are unchanged.

**Lookups.** `stintValue(playerId, clubId, fromSeason)` returns any player's first stint at any club
from a season, by the shared stint rule and arrival check (`valuation/stints.ts`; a reviewed arrival in the season
before `fromSeason` or in it), so a player traded in year Y is `stintValue(player, club, Y + 1)`.
`pickOutcome(pickId)` returns a ledger pick's outcome, or undefined for an id the ledger does not hold.

**Export.** `npm run outcomes:grading:asset-ledger` (`Scripts/export-asset-ledger.ts`) takes the shared
grading arguments (`Scripts/gradingArguments.ts`) and reads the genuine database through `AFL_OUTCOMES_DATABASE_URL` (loopback only, so
it runs on the grading VM). It seals the ledger under a content address (`asset-ledger:<sha256>`) and
stores it as `derived_private` in repository `asset-ledgers`. See the operations runbook, "Exporting the
asset ledger".

### Player-season games read model

`modeling/playerSeasonGames.ts` gives games played and PAV per canonical player, season and club for
the value-line method ([afl-trade-value-line-method.md](afl-trade-value-line-method.md), implementation
order step 1; statlyaus/Statly#789). It reads no candidate and no grade rule, and it is private like the
grading inputs.

**Source.** No new storage: each finalized HPN PAV calculation (`afl-trade-hpn-pav-season-calculation/v3`)
already states, per v3 season spell, `source.gamesPlayed` (the distinct matches the player has a primary
match row for at that club) beside the spell's `total_pav`. `modeling/postgresPlayerSeasonGames.ts`
reads, in one read-only repeatable-read transaction, the current non-production AFLM head per season for
one HPN PAV method, the finalized calculations' player rows, and each calculation's own factual appearance
universe (`outcome_hpn_pav_input_factual_appearance_member`, measured facts with `appeared = true`,
distinct matches). Player and club ids are the canonical ids the acquisition spells and the asset ledger
use. 2011 to 2018 come from the same governed season pipeline, so a season is read the same way once its
calculation is finalized.

**Rows and refusals.** One row per player, season and club with `games`, `pav` and the spell id. A season
is `available`, `no_head` or `not_finalized`; only available seasons have rows. The builder refuses a
non-consecutive season list, two rows for one player-season-club, a row with no game count and a row
outside the available seasons. `discrepancies` lists each player-season-club where the calculation's
games differ from its factual appearances, including PAV with no appearance and an appearance with no
PAV. It is empty on a sound calculation, and a fit must refuse otherwise.

**First stint.** `aflTradeFirstStintGames(model, playerId, clubId, fromSeason)` walks the available
seasons from `fromSeason`: a season counts with its games and PAV (0 and 0 when the player did not play
anywhere, as a season lost to injury does), and the stint closes in the first available season the
player appears for another club (that season still counts here if he also played here). This is the
first-stint rule's boundary (`valuation/stints.ts`) without its reviewed-arrival input. Seasons with no finalized calculation are listed in
`seasonsUnavailable`, not counted. Appearances cannot show a delisting or retirement (the stint stays
open with 0-game seasons) or a re-arrival at the same club with no game elsewhere in between (read as
one stint).

**Report.** `npm run outcomes:grading:season-games` (`Scripts/report-player-season-games.ts`) prints the
per-season coverage as one JSON line and writes nothing. See the operations runbook, "Reporting
player-season games".

### Value-line fit

`modeling/valueLineFit.ts` fits and back-tests the value-line priors
([afl-trade-value-line-method.md](afl-trade-value-line-method.md), implementation order step 2, "Fit
specification (step 2)"; statlyaus/Statly#789): the first-stint pick curve, the survival curve by slot and
tenure, and the credibility weights `k_games` (seasons) and `k_rate` (games), each from variance
components (owner decision 2026-10-19: development-adjusted additive effects on games and on PAV per
game replace the v1 rate blend). It is pure and deterministic: input
order does not change the fit id. Like the games read model, it reads no candidate and no grade rule.

**Inputs.** `modeling/postgresValueLineFitInputs.ts` reads every current canonical AFLM national-draft
selection of a consecutive run of classes (`outcome_current_canonical_draft_selection_picks`, the function
the promoter and the candidate guards read) in a read-only repeatable-read transaction, then the
player-season games read model over the seasons after the first class. A selection with no player, a
class with no selections, a season that is not available and any games discrepancy are refused.

**Output.** The fit is sealed under `value-line-fit:<sha256>` (`afl-trade-value-line-fit/v2`; v1 fits
stay stored as recorded). It holds
the rules, the fit window (classes, seasons with calculation ids, selections per class), stint diagnostics
(open, closed by move, re-draft or inactivity, never played, returns after an inactivity closure), every
coefficient (slot slopes per tenure band), `k_games` and `k_rate` with their variance components, the pick curve for
slots 1 to 90 beside HPN DPVC v3, and the back-test: bias, mean absolute error and RMSE by pick range and
checkpoint for the value line and the draft-slot-only baseline, calibration bins, an 80% interval by
range and checkpoint, the fitted curve against DPVC at the draft, and per-class totals. `npm run outcomes:grading:value-line-fit`
(`Scripts/fit-value-line.ts`) stores it as `derived_private` in repository `value-line-fits`. See the
operations runbook, "Fitting the value-line priors".

The fit's back-test values a checkpoint through `aflTradeValueLinePointAt`, the one evaluator the
value-line calculator also uses, and `aflTradeValueLineSlotCurve` rebuilds a slot's curves from a stored
fit's published parameters.

### Trade structure

`valuation/tradeStructure.ts` holds the structure of the graded trades with no valuation
([afl-trade-value-line-method.md](afl-trade-value-line-method.md), implementation order step 5,
"Retire the old rules"; statlyaus/Statly#789). `buildAflTradeStructure` is pure and seals
`afl-trade-structure:<sha256>` (`afl-trade-structure/v1`, `valuation/tradeStructureContracts.ts`): the
candidate id, each graded trade (year, clubs, legs sorted by transfer), the trades it names instead
(`no_transfers`, `club_unresolved`) and counts. The id does not depend on the candidate's row order.

Each leg names its transfer, asset kind and clubs, and its **onward link** when its receiving club passed
the asset on: a pick's unique trail (`pick_trail`, the pick-onward order of rule v12, with
`corroboratedBy: 'footyinfo'` when exactly one board pick routes the hop pair), a special
entitlement's reviewed custody successor (`special_entitlement_successor`, rule v7), or a stated not-used
pick's relay (`pick_relay`, rule R1 of statlyaus/Statly#1050, with the `selectionNumber` both trades
state; `pick_relay_reviewed` for an owner-reviewed relay, which no number joins). Relays are the asset ledger's (`aflTradeAssetLedgerRelayLinks`, injected as `pickRelays`); the
structure links one only when the onward transfer is a pick entitlement of another pick id in the same
draft, in another graded trade no earlier than the leg's, given by the club that received the leg, and,
unless the relay is owner-reviewed, both trades state the relay's number. A link is emitted
whatever became of the onward trade, even when its other side cannot be valued (the retired realized
grade dropped such a link as `traded_on_return_blocked`). Only the leadsTo cycle guard drops one, a
link whose onward trade leads back to its own trade.

The value lines read their trades, legs and
onward links from the structure (`afl-trade-value-lines/v3`, below), and the trade story reads the
structure and those value lines (above).

### Value lines

`valuation/valueLines.ts` computes the value lines ([afl-trade-value-line-method.md](afl-trade-value-line-method.md),
implementation order step 3, "Value lines (step 3)"; statlyaus/Statly#789): every traded asset's line at
each checkpoint and each trade's per-club nets on those lines, with each leg's at-trade view beside them.
It is pure and deterministic (trade order does not change the id).

**Inputs.** A stored value-line fit (its content address checked), the asset ledger read model, the
player-season games read model, the reconciliation candidate (transfers, custody orders, Footyinfo boards
and draft selections) and the candidate's sealed trade structure (above; its content address checked,
and it must be of the same candidate), the only source of trades, legs and onward links. A pick leg
follows the structure's onward links to its final hop, so a link whose onward side cannot be valued (a
special entitlement's, say) is still followed. An optional traded-player evaluator (`modeling/tradedPlayerValueLineContracts.ts`,
whose types are the fit module's own, re-exported) estimates traded players' open stints from the stored
traded-player fit (`modeling/tradedPlayerValueLineFit.ts`, below) and the evidence it read: its trade
seasons, each player's trade seasons in that window, its merged draft origins, its birth years and its games read model.
`createAflTradeTradedPlayerValueEvaluator` (`modeling/tradedPlayerValueLineEvaluator.ts`) assembles it and
refuses evidence that is not the fit's (another content address, method, season calculation or leg count
per trade season, or any leg's player or stage differing from the fit's `stageDigest` for its trade
season, even within one stage basis, as when a birth year changed). The calculator builds each leg's input as the fit does
(`aflTradeTradedPlayerFitLegInputs`): the stage by `aflTradeTradedPlayerStage` against his first trade,
and his earlier trades for the phases; a unit test holds every fixture leg at every checkpoint to the
fit's own point. Inputs that pin different calculations for a season (the fit, ledger and games read
model; the structure pins none), a games read model of another method, a checkpoint past the fit's last season or a tenure past the curves' horizon are refused.

**Output.** `value-lines:<sha256>` (`afl-trade-value-lines/v3`; v2 had no per-leg points, v1 named a
batch id): the rules, the
inputs (fit, traded-player fit, ledger, candidate and trade structure ids, each season's calculation), one line per asset (a pick, a traded
player's stint at the receiving club, or an unresolved transfer), each trade's legs with their at-trade
views and their points at each of the trade's checkpoints (the values the nets count), and per club the at-trade net and the net at each draft and season end, provisional while a leg is
pending. `npm run outcomes:grading:value-lines` (`Scripts/compute-value-lines.ts`) stores it as
`derived_private` in repository `value-lines`. See the operations runbook, "Computing the value lines".
The trade story reads them with their structure ("Trade story read model" above; implementation order
step 5). `aflTradeValueLineNetPoint` is the per-club net rule, exported so sample value lines net the
same way.

### Traded-player value-line fit

`modeling/tradedPlayerValueLineFit.ts` fits and back-tests the traded-player value line
([afl-trade-value-line-method.md](afl-trade-value-line-method.md), "Traded-player fit"; statlyaus/Statly#789;
owner decision 2026-10-19: a traded player's open stint is estimated like a pick). The prior is by career
stage (his age less 18 only for a mature-age draftee, one drafted at 21 or older whose
`outcome_player.birth_date` is known, owner decisions 2026-10-24; full birth-date age for everyone failed the
store gate, and this fit was saved by owner exception at 2.17 SE for pre-2011 entrants against the 2.0 gate;
every other player: seasons since the player's first canonical draft, else his first game, else assumed youngest; bands
1, 2-3, 4-5, 6-7, 8-9, 10-11, 12-13, 14+; a player with no canonical draft row takes his reviewed Draftguru
2000 to 2010 national selection, owner decision 2026-10-20) and phase (pre-trade, tenure 1, 2, 3+ at the receiving club), with three small
GLMs (survival, games per season, PAV per game), own form by the pick fit's credibility rule over every
career season through the checkpoint, and `k_games` and `k_rate` from the pick fit's variance components.
It reuses the pick fit's exported `solve`, `varianceComponents`, `errorRow` and `round`, so the pick fit's
id is unchanged. It is pure and deterministic. `aflTradeTradedPlayerValueAt` values one leg at a checkpoint
from the published parameters alone.

**Inputs.** `modeling/postgresTradedPlayerValueLineFitInputs.ts` composes read-only, repeatable-read
reads: the grading inputs for one candidate (`loadAflTradeGradingInputs`; its trade
legs, v3 season spells, v4 reviewed arrivals and PAV), the player-season games read model from 2011,
every canonical AFLM draft row of every draft type and year, the reviewed Draftguru 2000 to 2010 rows,
and the birth year of each leg's player whose `outcome_player.birth_date` is known
(`loadAflTradeTradedPlayerBirthYears`). Each player leg's stint is the asset ledger's
(`createAflTradeAssetLedgerStintValue`). Unreviewed legs and legs with no canonical player or receiving club
are counted, not trained on. The fit refuses an unavailable season, any games discrepancy, a stint with
seasons missing PAV or PAV that differs from the read model, a grading-input calculation id that differs from the
read model's, and a draft origin at or after the trade season.

**Output.** Sealed under `traded-player-value-line-fit:<sha256>` (`afl-trade-traded-player-value-line-fit/v3`;
v2 added the per-season `stageDigest`, so the stored v1 fit `044703d9…` needs a refit before the value lines
read it; v3 added the `birth` stage basis and the career start in the digest, so any v2 fit needs a refit too). It holds the rules, the fit window (trade seasons, read seasons with calculation ids, legs per trade
season by review state and stage basis, and `stageDigest`, the sha256 of each leg's player and stage (basis, origin, censoring, career start), sorted), leg diagnostics (open, moved, inactive, exclusions, left-censored and
unknown-band seasons), every coefficient, a prior table by band and phase, the expected stint PAV by stage
at trade, `k` with its variance components, and the leave-one-trade-season-out back-test: bias, MAE, RMSE
and standard error by checkpoint and stage band, stage basis and trade season, against produced-only,
stage-only and post-trade-only baselines, with calibration bins, an 80% interval and per-season totals.
`npm run outcomes:grading:traded-player-value-line-fit` (`Scripts/fit-traded-player-value-line.ts`) stores
it as `derived_private` in repository `traded-player-value-line-fits`. See the operations runbook,
"Fitting the traded-player value line".

### Private trade page

The value-line trade page (statlyaus/Statly#789) renders one trade's story ("Trade story read model"
above) for the local private reader at `/dev/afl-trade-stories/<tradeId>`. It shows value lines in
signed PAV, never letter grades.

**What it renders.** `AflTradePageModel` (`valuation/realizedTradePageContracts.ts`) is the story, the
season the values count to, a source label, and the asset ledger's matched bids that spent a pick of the
story. The page computes no value of its own, so a refitted pick curve or a new season changes it with no
code change. Top to bottom:

- **Header:** a headline from each club's net on this trade alone (owner, 2026-10-21, "This trade
  alone"; a chain total never sets it), those nets as the biggest text above the timeline, and a deal
  strip: one line per club of what it gave, highest value first, from the trade's sides.
- **Scarf timeline:** a sidebar with each club's net on this trade now (as of the model's season), the
  chain's trade and club counts and its biggest values; then the trade's highest-value players as
  club-coloured panels in the order they arrived, each trade, other clubs' deals and draft of the chain
  pinned along it, and each club's net on this trade at the end. It is a static SVG drawn on the server, with the same facts listed for screen readers. That list
  names clubs in full where the picture abbreviates them, lists every asset and pick a callout
  shortens to "and N more", and keeps a surname of more than one word whole ("van Rooyen"). One line
  above the band says how to read it (panels in arrival order, all one width whatever their PAV; pins
  for each trade, draft and event; the end block for where the trade stands; a solid diamond pin and
  a heavier box for a major event, so it differs by shape as well as colour), and a "Show the
  shortened notes in full" disclosure under it lists each callout that is cut short (2026-12-12 chart
  review). Its events slot shows the story's sourced events, which are empty for now.
- **This trade over time** (value-line method step 7): each club's line on this trade as a chart, at the
  trade, each draft and each season end, symmetric about zero so above the middle line is ahead. It
  leads with one line naming the club ahead at the latest checkpoint and its net in PAV. The y-axis
  steps by 1, 2, 2.5 or 5 times a power of ten (at least 5), two or three steps each side of zero.
  Each draft's x-axis label carries its year ("2020 draft"), and the chart's slider is described by
  the takeaway and the line under it (2026-12-13 chart polish). A
  point whose net leaves out a pending value is hollow. A readout above the chart is its legend: it
  rests on the latest checkpoint and follows the pointer, or the arrow keys on the chart's slider.
  The slider's value text reads each point out, so the readout is not a live region as well.
  Every point is also in a values table. A two-club trade draws its two sides: cobalt for the club
  first by name, ink for the other, never by who leads. On a trade of three or four clubs each line
  is the club's guernsey colour, else its trim, else the page ink, whichever first reaches 3:1 on the
  theme's surface (`valueLineChart.ts`), and a club whose colour looks like an earlier club's gets
  its own dash pattern. Every line keeps its end label: labels that would overlap are nudged apart
  inside the plot rather than dropped. The chart is drawn at its
  container's width, so it never scrolls sideways.
- **Trade details:** what each club gave, what every asset became, its value now and its value at the
  trade beside it, and each club's net on this trade with its at-trade net beside it (never subtracted).
  The net with each club's next moves follows as the secondary view. A net that leaves out a pending
  asset is starred, the at-trade net included, and the footer explains the star. An at-trade value not
  in yet gives the line's reason. A net that reads 0.0 is in neutral ink, and the headline is "Level so
  far" when the top two nets read the same to one decimal. The header names the checkpoint the values
  were read at (the end of a season, or a draft or trade period of the last season). The value-now
  column has no heading on screen, so screen readers hear each number with its name ("PAV at the
  trade 61.9, PAV now 96.7", "net now +50.9").
- **Matched bids:** a pick spent matching a bid is shown as a swap. Its card gives the AFL price, a
  points bar and table of the points and share of the price each spent pick covered, the pick's value
  (its value line: its share of the nominee's line), any leftover pick, and any deficit, which comes off
  the club's first-round pick in the next draft. Before the nominee's first season ends his value is
  read as projected from the bid slot, as an unplayed draftee's is. A 2026 spent pick is named by its
  live slot and route ("Pick 13 (from Melbourne via Port Adelaide)"). A draft board's label shows the
  site's club abbreviation and is read with the club's name ("R3 (GC) - Pick 42" is read "Round 3 (Gold
  Coast), pick 42"). The share is in the totals, to one decimal like every other value.
- **Players:** what each club ended up with, then the ones that got away, each with a still-at-club
  marker.
- **Lineage:** each asset of the trade followed through every later trade to what it became, with a
  `BID MATCH` node for a matched-bid pick. Any trade opens inside the map with a `#trade=<id>` hash
  and a link to its own page. Escape or Close returns focus to the button that opened it.

**Type scale.** Four sizes only (owner, 2026-10-18): 32px for the header nets; 24px for the headline,
section headings and card and net-box values; 15px for body text and list rows; 13px for captions,
labels and footers. Badges, icons and SVG chart labels are exempt, and the scarf sidebar's nets are
20px. `tradeStory.css` defines the sizes and a unit test rejects any other text size in the page.

**Copy.** Every number, name, pick, club, year and net on the page comes from the model, and every
sentence is a template over it. A sentence the data cannot support is left out, never written by hand:
no hometowns, no "best player", no dramatised labels. Pick numbers are written "pick N", draft slots
included ("taken with pick 18"), and a pick label is capitalised only where it starts a line. The mockups set layout, visual design and phrasing patterns only.

**Boundary.** `development/privateTradeStoryReads.ts` is the only way in. It answers only when
`NODE_ENV` is not `production`, `STATLY_ENABLE_DEV_TOOLS=true` and `AFL_TRADE_STORY_READER_ENABLED=true`,
for the verified local development user (the development-auth fallback is not accepted). Anything else
is not found. A unit test fails if any module outside the private route, the page components, the
sample modules, the story read model and the value lines imports them, so public pages stay on the publication runtime and keep showing
`not_calculated` without an active publication.

**Source.** Until the page reads sealed value lines and a ledger, `development/tradeStorySamples.ts`
serves the Jeremy Cameron chain (the story's test fixture) and Sam Darcy's 2021 matched bid, with shares
from `aflTradeMatchedBidShares`. The chain is a trade structure and value lines, sealed by
`development/tradeStorySampleLines.ts`, which nets each sample trade with the value lines' own net rule:
values at the 2026 season end are the mockups' first-stint PAV, and draft-night and at-trade values are
illustrative, from a sample slot curve. The page labels it as sample data.

### Public trade pages

**Decision (owner, 2026-11-15).** The value-line trade stories go public as the first trade product,
at `/afl/trades`, ahead of the database-backed publication runtime. Addresses are sport first, product
second (`/afl/trades`, later `/afl/draft` and `/afl/fantasy`, and other sports beside `/afl`). The
owner's 2026-09-19 approval of retained trade-grading evidence for "public data and grades"
([afl-trade-source-rights-assessment.md](afl-trade-source-rights-assessment.md)) is the source-use
basis; it is an internal product-use risk assumption, not a third-party licence.

**What may be shown.** One trade story bundle at a time, chosen by the owner. A bundle is built private
(`environment: non_production`, `publicationProhibited: true`) and its id is a hash of its content, so
it is never edited to mark it public. Publication is the owner approving one exact
`trade-story-bundle:<sha256>` id, held in `AFL_TRADE_STORY_PUBLIC_BUNDLE_ID`. Value lines, the asset
ledger and every other bundle stay private.

**Boundary.** `publication/publicTradeStoryReads.ts` is the only public way in. It serves the stored
bundle only when `AFL_TRADE_STORY_PUBLIC_ENABLED=true`, the bundle passes
`verifyAflTradeStoryBundle`, and its id equals the approved id. Otherwise every read is unavailable:
never the samples, never another bundle, never a partial page. A trade or club the bundle does not
hold is not found. The verified bundle is kept for the life of the server instance; a failed load is
retried on the next request. The publication-boundary unit test names this module as the single
public importer of the private story modules.

**Site front door (owner, 2026-11-15).** Trades go live before the fantasy app, so the public home
page (`/`), header and footer are about AFL trades and the draft record only. Nothing public links to
the fantasy app (`/login`, `/dashboard`, leagues); those routes still exist and are reached by address.
Putting fantasy back in the public navigation is an owner decision at fantasy go-live.

**Pages.** `/afl` (redirects to `/afl/trades` while the trades are its only section), `/afl/trades` (every trade by year and club, with one open beside the list; under 1024px the open trade replaces the list, keeps an h1 for screen readers and takes focus on its heading),
`/afl/trades/<trade>`,
`/afl/trades/clubs/<club>`, `/afl/trades/method` and `/afl/trades/general-managers`. A club page's
address is the club's display name as an address word (lower case, every run of other characters
one hyphen: `richmond`, `western-bulldogs`, `gws`), the same word as the list's `?club=` filter. The
page finds the club through the list and answers not found for a word two clubs share. The first
addresses used the bundle's club id (`/afl/trades/clubs/club%3A03f9…`); those still work and move
with a 308 to the club's word, as does the word in any other letter case (`/Geelong`). The redirect comes from the page, not a static rule, because the ids
live in the bundle, not the build; it carries the same CDN cache header as the page. The private
reader keeps the club id. The trade and club pages are the private pages'
components: the bundle source marks its models `audience: public`, which swaps the private notice for
the public one, points every link at `/afl/trades`, and drops the component's own `<main>` (the public
layout has one). While the reader is unavailable every page says so; an unknown trade or club is not
found. The list shows each club's net at the trade's latest checkpoint, a * while that net is
provisional, and what the club received; `development/tradeStoryListResults.ts` reads these straight from
the sealed value lines and structure, because building all 286 full stories for one page takes about
12 seconds. In production the stored bundle is an object in a private Google Cloud Storage bucket, under
`afl-trade-story-bundles/`, keyed by the bundle id's hash (`publication/publicTradeBundleStore.ts`), so
approving a different id never reads an older bundle. `POST /api/admin/afl-trade-story-bundle` (bearer
`CRON_SECRET`) stores an upload only when it verifies and its id equals the approved id; the same
route's `GET` reports whether the approved bundle is stored. A local run sets
`AFL_TRADE_STORY_PUBLIC_BUNDLE_PATH` (an absolute path) and reads that file instead. The go-live steps
are in the operations runbook, "Public trade pages: go live".

**Method page.** `/afl/trades/method` is "How Statly values trades" (owner, 2026-11-20): a
click-through story in `src/components/aflTradeMethod/` that follows Jordan Dawson through PAV, from
the season's pot of value to his trade's value line, with a 2022 to 2026 season picker and numbered
references below it. It is laid out at a fixed 1180 × 880 and scaled to fit the screen under the
header; phones get a stacked layout. Its numbers are fixed in `dawsonExample.ts`: his season working
from `hpnPavCore.ts` over the genuine AFL Tables rows, and his trade from bundle 1e9e6025, so they match
the trade page exactly. The design is first cut; the owner is iterating on it.

**General managers.** `/afl/trades/general-managers` (owner, 2026-11-26) ranks every club's head of
football since 2019 by the net PAV of the trades made while they held the role (the reader can re-sort
the table by per trade, either way round), and the home page shows
the five furthest ahead and behind. `components/aflGeneralManagers/generalManagerLadder.ts` credits each club side from the list
results (the net the trade pages show) to the person in the role in that trade period (October,
November in 2020); two people at once split it, the one leaving keeps a handover month, a side with
nobody in the role is counted apart, and a projected side waits for a season, as on the trade ladder.
The tenures are reference data in `components/aflGeneralManagers/generalManagers.ts`, researched from club releases and news reports
with the sources on every row and reviewed in the pull request that changes them; a row resting on one
source or an inferred month is `confirmed: false` and its person carries an asterisk. The list
managers and recruiters stay private: on 2019-2026 trades neither shows a person effect above chance.

**List filters and preview.** `/afl/trades?year=2024&club=geelong&sort=biggest&trade=<id>`
(`tradesListQuery.ts`): the year, club, order and the trade open in the preview live in the address,
so a list and its open trade can be shared and work without scripts. With no year named the list shows
the latest year, or every year once a club is chosen; with no trade named (or one the list does not
show) the preview opens the first row. The layout is the owner's F6 design (2026-11-22):

- **Rail** (`TradesRail.tsx`): from 1280px a rail of years, clubs and order, each with its trade count
  under the other filter; narrower, a plain form of two selects. The current choice is heavier type
  with a cobalt underline; sun marks only the open trade's row.
- **List** (`TradesListPage.tsx`): one row per trade, led by the chosen club's side or else the club
  ahead, so a two-club margin is never shown twice.
- **Preview** (`TradePreview.tsx`, `tradesPreviewModel.ts`): the headline and nets, the trade tree in
  its compact layout (680 units, no notes or end labels, sparser column labels), the basis line, and
  "Where next": the same player's other trades, the linked trades on the trade page, and every trade of
  each club. The preview's story is one `loadStory` lookup in the already loaded bundle (about 80 ms).

From 1024px the list and preview sit side by side and scroll on their own; narrower, a chosen trade
shows alone with a link back to the list. Every list link has `prefetch={false}`.

**Search.** The search box looks through every year (`?q=`, `matchesTradeSearch`). Every word must be in
the trade: its year, its clubs by name, nickname or abbreviation (`lib/teamLogos.ts`), or what they
received. The server answers, so the page carries only the trades that match. A new search moves the
year filter to every year, a year picked during it narrows it, and clearing it goes back to the year
before. Greater Western Sydney is searched as GWS, so "sydney" finds the Swans and "western" the
Bulldogs. A search is at most 100 characters, and the counts beside the filters follow it. A club's "Every … trade" count is the list's own count; the result beside it leaves projected
trades out, as the ladder does.

**Home page and stories.** While the reader is available the home page (`components/aflTradesHome/`)
is the trade pages' front page: the owner's "Every October, footy goes to market" collage, the Jeremy
Cameron year band, the trade ladder (every club's combined net, W–L so far and Win %, for the trade
years picked on its strip in the browser, sortable by column), the biggest wins as a deck of cards that
magnifies under the pointer like the macOS Dock (each card draws the winner's net PAV at the trade and at every
season end since, from the list's `line`, and lists what came in by `receivedValues`), and a chart of each season's
biggest win (a year with no season played since draws its biggest projected win dashed), all from the
same reader's list. `/afl/stories/jeremy-cameron` (`components/aflStories/`) is a
hand-written story, not bundle data: its facts are in `cameronChapters.tsx` with the sources named at
the foot of the page, and a change to them needs a source. Story components never import the private
trade modules.

**Projected trades.** A trade no season has been played since (no `season_end` point in its value
lines, `aflTradeValueLineProjected`; the 2026 trades until 2027 is played) is a projection (owner,
2026-11-21): each player is valued from his PAV before the trade, each pick from its slot. Its page
says "ahead on projection" (headline, collage, share card), the list and club pages label its result
"projected", and the ladder and biggest wins leave it out until a season has been played. It is read
at request time, so no stored bundle changes.

**Too early to call.** While any part of a trade has no value yet (owner, 2026-12-26), no club is named
as ahead: a missing value counts as 0 in the nets, which favours the club that gave it. The headline,
share text, metadata, share card, collage, tree margin and chart say "Too early to call" or name no club
(`tooEarlyToCall`). The list row says it too, with its first club's net small beneath, and "Biggest result
first" puts these trades last. The ladder's W–L counts the trade for
neither club, and it is no season's biggest win. The nets that exist still show, with a *, and a total
that includes one is starred on the club and general managers ladders alike. A past
checkpoint with a value missing names no club either.

**Traded on after the last season valued.** The value lines end at a season's end, so a player traded in
the trade period after it still has an open stint in them. The story finds his later trade in the same
bundle's structure (`tradedOn`) and his card says where he went and when. His value is sealed and zero-sum
with the nets, so it keeps what he was expected to add until new value lines close his stint.

**Trade collage.** Every public trade page opens with `TradeCollage.tsx`, drawn only from that trade's
story: each club's guernsey sketch in its colours (`aflStories/guernseySketch.ts`), its net on a taped
note, what it received, and a band of who was ahead at each checkpoint of the net line. It adds no
facts of its own. The private page keeps the plain header.

A public trade page has one Share button at the end of its breadcrumb bar
(`components/ui/ShareButton.tsx`, after Apple's Collaboration and sharing guidance). It opens the
browser's share sheet with the page title, the headline as text and the page link, and copies the
link where there is no sheet; the link then shows the share card in chats and feeds. Private pages
have no Share button. The trades list (its filters, not an open trade), club pages, the
general managers ladder and the Jeremy Cameron story carry the same button, sharing the page's own
title, description and address. League invites use the same button, with one line saying who the
link lets in (`lib/leagues/inviteAccess.ts`).

**Club page.** Every club's page (`components/aflClubTrades/ClubTradesPage.tsx`; owner, 2026-12-26) is
one layout filled from the served bundle by `buildAflTradeClubPage` (`valuation/clubTradePage.ts`),
which adds no value of its own: nets and chains come from `buildAflTradeClubChains`, and each asset is
read as its trade's own page reads it. No club has hand-written copy. The page has five parts:

- A poster of the club's best trade, with a switch to its worst. The headline names only players the
  club itself had, and never says it gave up one it drafted itself with a pick that came back; the
  sentence under it says where its other picks went.
- Its total, trade ladder place and record. "No result yet" counts trades too early to call and
  projected ones, so the record matches the ladder's.
- One chart of every trade by year, with the picked trade beside it. Its key names only the kinds of bar
  drawn. On a wide screen the bar under the pointer is named on the chart; on a narrow one, where the
  picked trade sits below, a line over the chart names it.
- Its result against each other club, with a link to that club's own page. In a trade of three or more
  clubs, each club's row is named and valued by what passed between the two.
- Its six largest pick chains, played trade by trade. A pick can be valued at one date in the trade that
  got it and another in the trade that passed it on, so the last step says how much of the chain's net
  comes from that (`redated`).

A folded list of every trade closes the page. Before serving a new bundle, run
`tests/e2e/public-club-addresses.test.ts` with `PLAYWRIGHT_TRADE_BUNDLE_PATH` set to it: the test opens
every club's page, and a trade the builder cannot read fails there instead of on the site.

**Trade tree.** On public trade pages the lineage map is "Where the trade went" (`TradeTree.tsx`,
`tradeTreeModel.ts`; owner's design, 2026-11-17): the trade branches to each club and then to a lane
per asset, running through time to the player it became. A lane is the receiving club's colour, an
outline while still a pick, and hatched ink at another club; its thickness and end number are PAV.
Each lineage asset carries its leg's value line (`line`, at-trade view then every checkpoint) for this.
It is drawn three times, one per screen (owner, 2026-11-28): the full chart from 1024px, the trade
list's preview-size chart (680 units, its 14-unit text 11.6px or more) from 640px, and below 640px
the phone tree (`TradeTreePhone.tsx`), the same knot, branches and lanes redrawn 303 units wide with
each club's name as a heading over its lanes, the player over each lane, the pick and its path in a
note under it and the PAV at the right. Names are read in full (Apple's column views guidance,
2026-12-13): a player, or the club under him, too long for the Player column takes a second line
instead of "…", and the full chart writes each club's name beside its square, on two lines where
one is too short. Only the preview-size chart abbreviates a club, where not even one word fits left
of the knot. On the phone an away player's club that will not fit after his name leads the note
under the lane, unless the note already names it. A list of every lane is the screen-reader text at
every width and is never shown. It sits directly under the hero
collage, before the club summary and the scarf (owner, 2026-11-22). The private page keeps the lineage
map at the foot of the page.

Its key (`TradeTreeKey.tsx`, owner, 2026-11-28) is a row of icon buttons, one per kind of mark the
trade draws, each named in a word or two under its icon ("Receiving club", "Other club", "Left both
clubs", "Still a pick", "Traded on"; UI audit, 2026-12-03). Hovering with a mouse or focusing one
previews it and a press pins it: its meaning shows in full under the row and its marks light up. The
chart is hidden from screen readers, so a highlight means nothing to them: each button is read by its
name with its meaning, with no pressed state, and the line under the row is hidden from them. Every bar, branch and trade ring carries a `data-key`, and a
sun copy of each sits in the chart's `tt-halo` layer, shown by the stylesheet for the kind in use, so
the chart stays server-rendered. A two-club trade's full tree also gets the margin rail
(`TradeTreeRail.tsx`, `marginMotion.ts`): the upper club's `nets.tradeAlone` line, the same net the
rest of the page gives, drawn as a knob on a rail beside the PAV column. It shows from 1440px, where
the tree card grows past the page column so the chart's text stays 13px or more. Wherever it does not
fit (the trades list preview at every width, trade pages under 1440px and phones) the same margin is
a strip below the graph, running the tree's full width at its text size, the two clubs named at its
ends and the checkpoint over the number (owner, 2026-11-28). On the first view the rail plays the
trade season by season while the lanes open column by column, then the players fade in; a tree
already in view, and reduced motion, keep the drawn final state.

**Sources shown to readers.** AFL Tables is the primary player-statistics source for every HPN PAV
season; Footywire (or Official AFL) only corroborates it. Trades, drafts and pick custody come from
Draftguru and Official AFL, draft boards from Footyinfo, and the PAV method and published values from
HPN. The public pages credit each and state which values are provisional or pending.

## Public value and methodology API

The runtime mounts no valuation publication, so these routes return unavailable results. The contract
below still fixes what a numerical response must contain.

`GET /api/draft-trades/valuations` accepts a bounded page of public trade IDs and one view.
`GET /api/draft-trades/[tradeId]/valuation` first confirms the trade exists in the legacy public
archive, then returns one to four requested views. Both are anonymous transport adapters over the same
runtime-selected read service.

The list projection is intentionally distinct from the full detail projection. A numerical list item
contains side expected and median values, one central interval, finishes-ahead probabilities,
practical equivalence, assessment, value unit, compact coverage, warnings and confidence. Strict
validation rejects detail-only uncertainty components, explanation factors and exclusion records in
list items, preventing the explorer from becoming a batch simulation-detail endpoint. Full detail
reads retain the richer valuation result contract, including fifth/tenth-percentile downside,
ninetieth/ninety-fifth-percentile upside, low-return probability and elite-outcome probability.

The public UI consumes those contracts without recalculating value distributions. One central grade
policy derives presentation grades from the validated summaries so explorer cards, trade detail,
valuation detail, and club history cannot drift. When any list item is value-bearing, mobile and
desktop explorer cards render per-trade summaries with the assessment, grade, expected and median side
values, central interval, finishes-ahead and practical-equivalence probabilities, coverage,
confidence, calculation date and methodology link. Full detail renders the published club grades and
distributions, asset attribution, resolved lineage, per-view values, current
realized-plus-remaining components and explanation factors. Balanced assessments remain explicitly
too close to call. Partial, stale and previous-available states retain their public caveat; below-threshold
coverage renders `Grade unavailable`.

Numerical detail also requires a public asset-attribution projection. Each original traded asset has
a stable asset ID, canonical public kind, receiving AFL club, lineage root, uniquely credited lineage
frontier, and a value or explicit exclusion for every numerical view in the response. Current asset
value must equal realized plus remaining value. Per-view exclusions must match coverage records and
valued asset estimates must sum exactly to each receiving club's published total, preventing ancestor
and successor double-counting from passing the API boundary. This is real AFL club attribution only;
the contract rejects user, fantasy league, roster and owner fields.

When no numerical publication is selected, detail returns no asset attribution and a lineage summary
whose counts, edge total and maximum depth are `null`. Unknown lineage is never represented as zero.
Raw evidence, lineage graphs and operational review data remain behind the analytical boundary.

Every numerical result and numerical list summary has structured confidence dimensions for model
calibration, data coverage, identity, lineage and source freshness as applicable. The public overall
confidence level must equal the weakest included dimension. Confidence therefore cannot be raised by
averaging strong model evidence over a weak identity, lineage, coverage or freshness boundary.

`GET /api/draft-trades/methodology` is the stable public model-metadata boundary. A published
response must identify the exact valuation bundle and value unit, both governed model components,
the primary outcome definition, training period, calculation time, all four valuation views,
supported data coverage, known limitations and material changes from the previous release. Those
fields must match the same captured publication and projection metadata used by value reads. The
endpoint returns `methodology: null` and `no-active-publication`; it does not invent a model
version, training period, calculation date or outcome definition.

List and detail reads return the requested views as `not_calculated` and call no projection
repository. The read services reserve `source_blocked` for a publication with ineffective source
authority. Repository failure, revision drift, mismatched publication/projection/scope, missing
trade or view members, and invalid chronology fail closed as typed serving errors.

## Remaining production delivery milestones

The repository contains the governed engineering foundation for source custody, reconciliation,
factual releases, player approximate value, pick-value observations, and value lines. That
foundation is not equivalent to a live factual dataset. Completion is reported by milestone, never
as one blended percentage:

| Milestone                 | Current state | Completion evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ------------------------- | ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Engineering foundation    | Complete      | Normalized migrations and contracts, disposable real-PostgreSQL rehearsal, supported checks, build, cleanup, and review are complete.                                                                                                                                                                                                                                                                                                                                                                                        |
| Non-production operations | Partial       | The source-independent fitzRoy private-candidate, full factual-release, and disposable dump/destroy/restore PostgreSQL rehearsals are complete, including local parity, rollback, no-fallback withdrawal, recovery, and restored parity. A separate governed local rehearsal retains, stages, and explicitly reviews five completed AFL Tables seasons plus the exact current official evidence set. A reviewed real-data factual release, hosted services, hosted restore, and alert burn-in still need execution evidence. |
| Factual production        | Not complete  | No reviewed real-data factual release has been activated and verified across every public read/export surface.                                                                                                                                                                                                                                                                                                                                                                                                               |

The remaining work proceeds through these independently verifiable gates:

1. **Provision the isolated production boundary.** Create hosted outcomes PostgreSQL, immutable object
   storage, Redis-backed scheduling/leases, least-privilege service roles, secrets, backups, restore
   targets, dashboards, alerts, and a tested deployment path. Provisioning grants no data or
   publication authority.
2. **Operate recurring source capture.** Load the exact current Gate 0A records and field manifests,
   then schedule Draftguru trade/draft capture and fitzRoy-backed player-detail/stat capture with
   conditional requests, rate limits, immutable readback, drift quarantine, retries, and complete
   historical backfill accounting.
3. **Reconcile and promote canonical facts.** Resolve provider identities and clubs without display-name
   joins; conserve every source row and issue; promote reviewed transactions, directed assets, draft
   selections, pick entitlements, and stable pick lineage. A future pick remains unresolved until its
   exact selection and player are authenticated; while its draft has no selection in evidence it is
   pending and raises no lineage issue (see provider-stated pick outcomes below).

   **Pick-side deferral** (statlyaus/Statly#869, migration 0264, `source/pickLineageDeferral.ts`).
   Every reconciliation issue is `blocking` unless the candidate was prepared under an approved owner
   `reconciliation_scope` decision naming its completion. With it, issues whose subject is pick-side
   (`lineage_unresolved`, `pick_outcome_unresolved`, `pick_identity_conflict`, and
   `identity_unresolved` on a `selection:` or `pick-outcome:` subject or on the
   `transfer:…:original-club` role, the club whose future pick is traded) are recorded `deferred` and
   the candidate carries `pickLineageDeferral: { decisionId }`; player-side issues, including the
   `transfer:…:from`, `:to` and `:player` roles, stay blocking. A pick whose original club is
   unresolved has an evidence-addressed pick id and an unresolved status, so its lineage issue is
   deferred with the identity and the promotion writes the directed asset with no origin, no
   custody observation and no realization. The
   stored `issue_count` is the blocking count, so the promotion gate keeps its meaning;
   `deferred_issue_count` and `lineage_deferral_decision_id` sit beside it under a CHECK and an insert
   trigger that requires the current approved decision for exactly that completion. A deferred
   candidate without the option is byte-identical to today's, and a candidate prepared with the
   option that defers nothing carries no key. Promotion of a deferred candidate writes every
   transaction and directed asset, no custody observation or `exercised_as` realization for a
   deferred pick, and nothing of a draft that holds a deferred selection (the review covers only the
   drafts written; `outcome_external_draft_sessions_exact` compares against the promotable
   selections); the receipt records the decision and count, and the written counts are what the
   typed-count finalization checks. A draft whose every candidate selection is already current
   canonical under a finalized promotion is recorded as `promotedDrafts` at preparation (migration
   0265: `outcome_current_canonical_draft_selection_ids`, checked on candidate insert and re-checked
   by the promoter; since 0266 a selection is current unless
   `outcome_event_version_superseded_for` retires it, the same asset-scoped rule that keeps draftee
   spells current against a scoped later version) and left to that promotion, with the realizations into it skipped and counted,
   so the session-less metadata path never creates a second root for a session-keyed draft. Since
   migration 0278 every one of those selections must also name the candidate's own player
   (`outcome_current_canonical_draft_selection_players`; a selection with no player compares its id
   alone). A draft current canonical except for draftees an identity repair re-targeted records those
   selections as `resyncedSelectionIds` (checked on insert by
   `outcome_external_candidate_resynced_selections_current`): nothing of the night is written as a
   draft, and the v1 or v4 proposal carries one `promoted_session_resync` coverage entry per current
   session version holding a changed slot, with that version's date, precision and official name read
   from canonical state at review. The promoter writes one later version of that session root carrying
   only the changed slots under the new player and current identity decision, keeping each
   re-versioned row's pick id and club (migration 0279: a re-sync repairs the player alone, so a
   selection `unresolved` only on the pick side is written, and the unusable-record count refuses
   only a disputed one or one without a player or club). It refuses if the
   version is no longer current or its root is not session-keyed, and refuses a re-sync version that
   would retire a recorded slot it does not carry under 0256 (it must change fewer than half of the
   other slots). An ordinary draft write keeps #721's rule and must carry every recorded slot of its
   predecessor. `outcome_external_draft_sessions_exact` checks that the re-sync entries cover the
   re-synced selections exactly. Since migration 0282 a candidate that deferred no issue (a
   completion with no pick-side issue, such as 2018) keeps its deferral decision when it lists
   something under it and writes no draft whole. Its receipt records `deferredIssueCount: 0`, and the
   database chooses the deferred coverage branch by `lineage_deferral_decision_id` rather than by
   `deferred_issue_count`. Since migration 0283 a session proof's boundary identity check accepts a
   cited decision that leads through approved same-subject revisions, re-targets included, to the
   subject's approved current head. A later reviewed identity repair of a boundary draftee no longer
   voids an already-finalized promotion's proof; a rejection or withdrawal still does. Such a version's draft asset is evidence for an arrival-only (v4)
   spell (`outcome_external_promoted_session_resync_version`; the v1 to v3
   `outcome_acquisition_promoted_event_current` has no such clause; since migration 0280 that check
   relies on the promotion insert guard's proof of exact coverage for a deferred candidate instead of
   re-running it, because the candidate facts and proposal it read cannot change, and the candidate's
   promotable and re-synced selections read its lists once) and keeps the evidenced date
   bounds of the version it supersedes. The receipt counts `resyncedSelectionCount`. Since migration
   0284 a selection whose one current row carries its slot's number-only pick id (promoted before
   the pick-identity rules) while the candidate names a pick with usable, undeferred custody that no
   other current selection carries is recorded as `rekeyedSelectionIds` (checked on insert by
   `outcome_external_candidate_rekeyed_selections_current`; a special-entitlement-cited row is never
   re-keyed). It is re-promoted in the same re-sync version under the candidate's pick, same player
   and club, so its draftee asset is re-versioned and a spell starting at it must be re-registered.
   Preparation lists per session root only the slots that keep the version additive, so a large
   repair takes several passes. The receipt counts `rekeyedSelectionCount`. The old
   draftee's selection is retired by number, but its asset stays current under 0256. It is excluded
   from arrivals only because its identity decision is no longer current (0254), and a reader of a
   night's current assets sees both players at that number. See "Repairing promoted draftees" in
   `afl-draft-pick-identity-rules.md` for the special-entitlement caveat. A
   transaction whose trade event is current canonical under the same stable key from a finalized
   promotion, with every candidate transfer a promoted asset on that version, every pick
   transfer under that asset's pick id and every player transfer naming that asset's player, is
   recorded as
   `promotedTransactions` the same way (migration 0267: `outcome_current_canonical_transactions`,
   `outcome_external_candidate_promotable_transactions` behind the coverage validators and the
   unusable-record count; the pick-id condition is migration 0274's
   `outcome_current_canonical_transaction_picks`, so a trade whose pick the identity rules re-keyed
   is written again as a superseding version; the player condition is migration 0277's
   `outcome_current_canonical_transaction_players`, so a trade whose player an identity repair
   re-targeted is written again with the new player and the decision that names it; a version from
   reviewed pick lineage is exempt from both conditions, so its reviewed pick ids are never replaced
   by reconciliation's) and written as nothing, with the realizations into its transfers skipped;
   the special-entitlement gate applies only to the transfers written, and the receipt carries the
   skipped count and ids. A pick the promotion would define that is already canonical with
   different facts and no reviewed lineage registration is retained under the deferral, referenced
   unchanged with no facts written, and the receipt lists `retainedPickDefinitionIds` with
   `retainedPickDefinitionCount` (decided from the stored facts before the receipt is addressed, so
   a replay derives the same list); without a deferral it is the immutable conflict. A stable pick
   the written transfers number differently is defined, under the deferral, from its one usable
   custody observation in the candidate's full custody (a deferred pick's unwritten observation
   included) and listed as `custodyDefinedPickIds` with `custodyDefinedPickCount`, each
   asset keeping its trade-time number; with no such single custody row, or more than one, the
   pick is defined without a number (and without a round when the transfers disagree on it). A custody observation without a usable status is recorded as
   `deferredCustodyIds` (migration 0268 checks each is an unusable candidate custody row, on insert
   and at promotion; the unusable-record count ignores it) and written as nothing, counted on the
   receipt as `deferredCustodyCount`. A usable custody row that records an observation already
   canonical under a finalized promotion, matched by pick, observation time and holder (the
   `outcome_pick_custody_observation_key` unique key, not the custody id: a custody id addresses its
   evidence and a re-captured page gives the same observation new evidence) with the same draft,
   recorded round and pick and original club and no predecessor on either side, is recorded under its
   own custody id as `promotedCustodyIds` (migration 0274: `outcome_current_canonical_pick_custody`,
   checked on insert and at promotion, ignored by the unusable-record count) and written as nothing,
   counted as `promotedCustodyCount`; writing it would collide with the canonical row. One whose facts
   differ is not recorded and still refuses. A deferred-lineage promotion is excluded from the
   promotion-backed corpus scope and refused as a member, so nothing deferred is ever published.
   Reversal is later reviewed lineage or a new candidate without the deferral.

   **Provider-stated pick outcomes** (`pick_disposition`, Draftguru trade parser v2) are kept apart
   from governed lineage. For each received pick, Draftguru states the player the receiving club used
   it on, "traded on", or "not used". A candidate records these as `pickOutcomes`: a `selected`
   outcome names the receiving club's one undisputed selection of the stated player in the pick's
   draft, a "not used" pick whose draft is still to be held is `pending`, and anything that does not
   match is `unresolved` with a blocking issue. Whether a draft is still to be held is read from the
   evidence, not the anchor season (`isAflTradeDraftPending`, statlyaus/Statly#789, 2026-10-14): the
   draft is pending when it is at or after the candidate's anchor season and the candidate holds no
   draft selection and no Footyinfo board pick in that draft year and type (a board prints only
   selected, passed or removed picks, all outcomes of a held draft). A capture of the next draft's
   indicative order raises the anchor to that draft's year before anyone is selected, so the anchor
   alone would turn those picks `stated` and their lineage unresolved. A draft before the anchor
   season has been held, so missing selections there stay a gap, never pending. The same predicate
   excuses a pending draft's transferred pick from `lineage_unresolved`, and the candidate contract
   refuses a `pending` outcome in a draft that has a selection or board pick. Each disposition's
   evidence rides on its transfer, so the candidate's child tables conserve it. Outcomes are single-source
   and may feed only `provisional` grades (owner decision D, statlyaus/Statly#789); governed lineage
   still requires a proven custody chain. A pick's endpoint is never inferred from pick numbers:
   measured against Draftguru's stated outcomes, same-club number matching misattributed about one
   pick in eight, because bid matching and compensation picks renumber the draft.

   **One pick across renumbered pages** (`pick_eventual_selection`, Draftguru trade parser v3,
   statlyaus/Statly#886). A pick traded on several pages carries each page's own number. Before the
   draft that is the pre-draft order's slot, and on draft night it is the live slot after bids, so
   the slot rules give the same entitlement different pick ids and the grader's traded-on link
   misses. On 2026-10-12, in all 63 draft-night `traded_on_return_unlinked` legs of batch seven, the
   onward trade was captured but carried a different pick id. Each Draftguru pick row's giving side
   names the player eventually selected with that pick, whatever the page numbered it, so v3 emits
   v2's claims unchanged and then one `pick_eventual_selection` per traded pick: the player's
   Draftguru native id, or "not used". Every `pick_eventual_selection` row is cited on the directed transfer it names, admitted to a group or not, so the candidate conserves it; a statement naming no transfer of its page is a `pick_outcome_unresolved` issue.

   Reconciliation (`joinEventualSelections`) groups a draft's Draftguru pick transfers by that native
   id. Two transfers from one provider need no identity resolution to match. A group is admitted only
   when its transfers walk the pick from club to club in exactly one order: each step's sender is the
   previous step's receiver, every transfer is used once, and seasons and stated days never go
   backwards. A club may hold the pick more than once (a pick swapped back on draft night, as Hugh
   Boxshall's was in 2024). A group that branches or merges (a matched bid that consumed several
   picks for one player), a closed loop with no first holder, or one with two possible orders is left
   as the slot rules made it. In an admitted group, every member takes the one custody pick that any
   member reached. With no custody pick, every member takes a player-keyed pick id. With two custody
   picks, the slot rules have usually joined a later transfer, numbered by the live draft-night
   order, to another entitlement whose pre-draft slot carries that number. The group then takes the
   pick it reached first, provided the pre-draft order (observed before draft night) names as that
   pick's holder a club the group delivered it to before any member reached the other pick.
   Otherwise both joins rest on pre-draft numbering, every member is unresolved, and a
   `lineage_unresolved` issue names both. A Footyinfo board route can settle both refusals (see
   "Footyinfo national draft boards" below). Without v3 claims nothing changes. Re-keying can change
   the pick id of a transfer an earlier candidate promoted, so the promoted assets whose id would
   change are counted before such a candidate is prepared.

   **"Not used" picks and nominated players.** A received pick is "not used" only on draft night:
   it was spent matching a bid or it was passed. No AFL publication records which picks a matched bid
   consumed, so the candidate records the sourceable fact instead. The Draftguru national-year page
   (parser v2) states each selection's access (open, academy or father-son, the nominations reached
   through a matched bid), and each stated not-used national pick carries `nominationBasis`: whether
   the receiving club took a nominated player in that draft (`club_took_nominated_player`, with the
   count), took none (`club_took_no_nominated_player`), or the draft lacks complete access evidence
   (`no_access_evidence`, with no count, because unknown is not zero). Only `draftguru` evidence
   captured at `draftguru-national-year-page/v2` or `/v3` counts. A draft is covered only when its membership
   is proven independently of that page, and the candidate's selections in the draft are exactly the
   proven numbers. Membership is proven by the reviewed official AFL completed-session claims listing
   selections 1 to N with no gap. For the 2025 national draft only, which has no official page that
   lists its selections (its v20 session claims are read from night-report boundaries and never
   count toward membership), a reviewed Footyinfo board may prove it instead (owner decision
   2026-10-14, issue 789; see
   "Footyinfo national draft boards"); the outcome then names `draftProvenBy: footyinfo`. For the
   2026 national draft only, which has neither a listing page nor a board, its v21 night-report
   ranges prove it when together they run 1 to N with no gap and no overlap and every number is a
   candidate selection or an owner-reviewed re-listing (`source/reviewedDraftRelistings.ts`: Gold
   Coast's 63 and 64, owner 2026-11-22). A re-listed number counts only while the night-two row the
   list cites is in the source set; it is never a selection, so never a nominee, and it also closes
   that number's gap in the session check for the boundary parser the registry names for the draft.
   The outcome names `draftProvenBy: official_afl_sessions`. Another draft needs a new owner
   decision. Within a draft an official session proves (or the night ranges prove), every selection
   must carry exactly one stated category: the rule before 2026-10-14, applied alone, so every
   official-proven outcome is unchanged by construction. Within a board-proven draft, it is enough instead that every
   selection names a resolved club and each of the receiving club's selections carries exactly one.
   A partial or disputed page therefore never yields a negative for a club whose rows it omits. The outcome cites
   the receiving club's year-page rows and, for the proof, its official session rows or its Footyinfo
   board `draft_selection` rows; it cites a board-pick row only for a matched-bid nominee (below). Categories match
   the reviewed forms exactly (blank, `Academy`, `Academy (NG)`, `Father-Son(<father>)`); any other
   text quarantines the row. Parser v3 also reads the 2019 page's club-qualified forms
   (`Academy(<club>)`, `Academy (NG)(<club>)`): an academy nomination only when the named club is the
   selecting club, and, with ` - Not Matched`, an open selection only when the named academy club is
   another club (it declined to match the bid). On a page with only the plain forms v3 emits exactly
   what v2 emits.

   **A nominee the board records as a matched bid (issue 789, 2026-10-16).** Draftguru's access
   category can miss a nomination. The owner asked about 2020 pick 41, which Hawthorn traded to
   Collingwood (Draftguru trade `2020-picks-collingwood-hawthorn-37`, picks 41 and 42 for 62, 69 and
   a 2021 second-rounder). Draftguru states both picks "not used". Its 2020 year page marks
   Collingwood's pick 23, Reef McInnes, `open`, yet the reviewed Footyinfo 2020 board records that
   selection as a matched bid: GWS bid on him as an academy player and Collingwood matched, spending
   picks as points. So Collingwood counted no nominee, and pick 41 was worth 0
   (`club_took_no_nominated_player`), when the pick most likely funded that match. A selection of
   the receiving club now also counts as a nominee when Draftguru marks it open but exactly one
   selected Footyinfo board pick in the same draft, held by the same club at the same number,
   records a matched bid (`routeLabel: 'matched_bid'`, so the board names the bidding club and the
   basis: academy, next generation academy or father-son). The board's holder is the club that
   matched; a matched bid by another club, or a board selection with no matched bid, counts nothing.
   Each board pick record states the bid's basis (`matchedBidBasis`), and the outcome names the board
   picks that alone made a selection a nominee (`matchedBidBoardPickIds`) and cites their rows.
   Draftguru's academy and father-son categories still count on their own, and an outcome they alone
   decide names no board pick, so it is unchanged. Only the count changes: draft membership and
   access completeness are proven exactly as above. The candidate contract allows
   `matchedBidBoardPickIds` only on a `club_took_nominated_player` count at least as large, and only
   for selected matched-bid board picks the receiving club held in the pick's draft.

   **Valuing a not-used pick (owner decision, 2026-10-08, statlyaus/Statly#789; retired with the
   realized grade, #789 step 5).** In the MVP grade,
   a stated not-used pick is valued by its `nominationBasis`:
   - `club_took_no_nominated_player`: **0 realized value**. Nothing was drafted with the pick, and the
     club took no nominee it could have funded. This is a modelling rule, not a measured fact, and the
     grade states it.
   - `club_took_nominated_player`: **excluded** from the trade's realized total, and the trade is
     `provisional`. The pick may have funded a matched bid, but the nominee is already the `selected`
     outcome of the pick actually used for him, and one matched bid consumes several picks. Crediting
     each consumed pick with the nominee's first-stint value would count him once per pick.
   - `no_access_evidence`: **blocking**. Unknown is not zero.
   - `board_pick_passed_or_removed`: **0 realized value**, as for a club that took no nominee. A
     Footyinfo board pick states this pick was passed or removed (issue 853). The board lists a pick
     spent matching a bid as points, never as a board pick, so this pick funded no nominee. It is
     read where the access evidence is missing, and before a count whose draft membership the board
     itself proved; see "Footyinfo national draft boards".

   A not-used pick is never credited with any player's value. The rule applies to realized value only.

   **A stated not-used pick its club traded on (issue 789, 2026-10-16).** Draftguru reports a pick's
   final fate (such as "removed - not enough list spots") on every trade page the pick passed
   through, so each intermediate hop of a pick traded several times is stated "not used". On the
   genuine candidate five such hops were valued 0: Melbourne to Adelaide (2021 fourth round),
   Brisbane to Hawthorn (2023), and Collingwood to Hawthorn, Hawthorn to Essendon and Essendon to
   Richmond (2024). When the candidate holds a transfer of the same pick id from the receiving club
   in a later trade, that transfer is direct evidence the club traded the pick on, so the
   reconciler records the outcome as a stated `traded_on` with `statedDisposition: 'not_used'`; only
   the final holder's hop stays not used. The onward transfer is found by the rule the trade structure
   follows (`source/pickOnwardTransfer.ts`): the next edge of the pick's unique trail (see "Ordering
   undated pick hops" below), else the receiving club's transfers of the pick in another trade no
   earlier than this one. A transfer of the same pick by another club, or by this club before it
   received the pick, changes nothing. The contradiction stays auditable on the outcome and blocks
   nothing. The candidate contract refuses `statedDisposition` on anything but a stated traded-on
   outcome whose club gave the pick away in a later trade, by the ordered rule or by the unordered
   rule #952 shipped (so a candidate reconciled before the ordering rule still parses), and a
   derived candidate (a reviewed scope or a special entitlement resolution) keeps such an outcome
   only while it holds that onward transfer. Two same-day trades cannot be ordered by date, so a
   hop whose onward trade falls on the same day stays not used unless the pick's trail orders it.

   **Ordering undated pick hops (issue 789, 2026-10-16).** No Draftguru transaction carries a date,
   so when a pick cycles within one trade period every rotation of its transfers chains club to
   club, no trail is unique, and the final holder's hop links back into the first trade: the
   reconciler marked it traded on and the grader blocked the ring (four trades in the v10 dry run:
   2019 #50 Hawthorn, Melbourne, North Melbourne, Hawthorn; 2019 #64 West Coast, Brisbane,
   Essendon, West Coast; 2020 #70 Brisbane, North Melbourne, Collingwood, Brisbane; 2024 St Kilda,
   Essendon, St Kilda). Two rules, shared by the reconciler, the candidate contract and the trade structure,
   now order them:
   - **The Draftguru pick-trade sequence.** A pick-only trade's event id ends in a number
     (`2019-picks-melbourne-north_melbourne-8`, `aflTradePickTradeSequence`). It is unique per
     season, its maximum equals the season's trade count, it agreed with the chain order in 87 of
     87 consecutive numbered pairs on the genuine candidate, and trades the Official AFL custody
     snapshots already reflect have lower numbers. Within one season, a trade with a higher number
     cannot precede one with a lower number. Player trades carry no number and stay unordered, and
     seasons still order across seasons. The rule is inferred from that agreement, not stated by
     Draftguru, and was approved by the coordinator on 2026-10-16 under the owner's full permission.
     A trail must respect it against every earlier trade on the trail, not only the one before.
   - **The custody holder as a tie-break.** When more than one trail survives, the trails whose
     last transfer ends at the pick's latest custody holder (`aflTradePickCustodyHolders`: the club
     its one latest Official AFL indicative order observation names, when that row is usable) are
     kept, and used only when exactly one remains. A newer unusable or overlapping observation gives
     no holder. Otherwise the pick stays ambiguous, as before.
     2019 #64 and the 2024 swap back resolve by the sequence alone; 2019 #50 (the Frost trade is a
     player trade) and 2020 #70 (two player trades) need the holder. The recommended long-term source
     is a captured Draftguru `/trades/year/YYYY` page for each season, so the order rests on reviewed
     source evidence rather than an inferred id pattern.

   A `pending` not-used pick, one whose draft is not yet in evidence (its year is at or after the
   candidate's anchor season and the candidate holds no `draft_selection` and no Footyinfo
   `draft_board_pick` for that (draftYear, draftType), `isAflTradeDraftPending`,
   statlyaus/Statly#927), is no longer
   blocked when the live draft order holds its slot. Under rule v6 the retired grade valued it
   provisionally from that slot; the value lines place it at that slot (`aflTradePickOrderSlotOf`). A pick with no resolvable
   original club (a compensation or assistance pick) stays pending.

   **Traded-on picks and bundled trades (owner decision, 2026-10-08, statlyaus/Statly#789; retired with
   the realized grade, #789 step 5: a traded-on pick now carries its own value line to its final hop).** A pick a
   club received and then traded on is worth what the club got back for it. When it was the only asset
   the club gave in the onward trade, it is worth that trade's whole realized return. If a returned pick
   was itself traded on, its value follows the chain the same way. When the club gave a bundle, the
   bundle's realized return is allocated across the assets given in proportion to each one's realized
   value: what each given asset became for the club that received it, in the same whole-first-stint
   PAV the grade uses. No single-season figure is used anywhere. This is the relative-value allocation
   accountants use for a lump-sum purchase of several assets (IFRS 3, ASC 805), measured on realized
   value. When every given asset's realized value is 0, the return is split equally and labelled
   `equal_split_tiebreak`. Grades along a chain overlap and are not additive, so a separate tree view
   reports what the club finally landed and gave up.

   **Pick projection (owner decision, 2026-10-08, replacing the 2026-10-06 "no projection in the MVP"
   rule; the realized grade that used it is retired, #789 step 5).** The MVP has a pick projection. It is the at-trade view of a pick (and, under rule v8, of a
   future pick at the slot it eventually took, which is hindsight). It never feeds the
   realized grade or the bundle allocation, so a change of projection never changes a grade, with one
   exception the owner directed on 2026-10-14 (issue 789): a pick whose draft is not yet in evidence
   is valued at the projection of its slot in the live draft order, because "careers run
   continuously" and every grade is provisional (rule v6). The MVP
   uses the HPN Draft Pick Value Chart v3.0 (https://www.hpnfooty.com/?page_id=22741): pick value =
   −30.36 × ln(pick number) + 146.95, in career PAV, fitted on the 1993-2006 drafts excluding father-son
   picks (R² 0.73). Pick 1 is about 147, pick 10 about 77 and pick 30 about 44. It is the existing HPN
   reference benchmark (`hpnPickValueBenchmark.ts`, schema `hpn-dpvc-v3-pick-value-benchmark/v1`): a
   public reference formula, not a captured dataset, so no Gate 0A capture applies. Its source page is
   retained as an immutable evidence artifact, and the content-addressed `hpn-pick-benchmark:` record
   that cites it is the pinned projection version. It is registered under the standing owner approval
   for the attributed HPN formula, following "Registering the HPN reference benchmark" in the
   operations runbook. It covers national-draft selections 1 to 90 only, with no extrapolation;
   other picks have no projection. A curve fitted only
   from Statly's 2021-2026 PAV is unsound, because draftees have at most a few seasons. HPN's fit uses
   completed careers. Its limits are stated with every use: the fit predates academies, bid matching and
   compensation picks, it is an average per slot, and it excludes father-son picks. Every grade batch
   records the benchmark record it used. Displaying these values publicly needs a separate
   `public_derived_output` decision and HPN's permission.

   **Planned: recalibrated projection.** Once PAV for 2011-2020 is backfilled, drafts from about
   2011 to 2015 have ten or more seasons. Then HPN's curve can be recalibrated on modern drafts,
   including the effect of academies and bid matching. The result is a new projection version with its
   own schema, added beside the v3 benchmark and never overwriting it. It needs its own
   owner decision. Earlier batches stay reproducible by the version they name.

   **Realized trade grade: retired (statlyaus/Statly#789, value-line method step 5).** The MVP
   realized grade (`afl-trade-realized-trade-grade-batch/v1`, rules v1 to v19: first-stint legs,
   traded-on returns, the relative-value, projection and hybrid bundle splits, projected pending and
   excluded legs, and the at-trade views it sealed) is deleted with its command. Trades are now valued
   on intrinsic value lines (`docs/architecture/afl-trade-value-line-method.md`): the trade structure
   (`valuation/tradeStructure.ts`, `afl-trade-structure/v1`) holds the trades, legs and onward links
   with no value, the value lines (`afl-trade-value-lines/v3`) value every asset at each checkpoint,
   and the regrade is the value lines' per-club nets, which the trade story reads. Sealed batches stay
   in evidence storage as history; nothing reads them. What the value lines still share from the
   grader is kept under non-grade names: a pick's slot in the Official AFL order (rule v6) and its
   stated pre-draft board number (rule v19) in `valuation/pickSlots.ts`, and the first-stint rule (a
   stint ends in the first covered season the player appears for another club, or before a later
   reviewed arrival once its own arrival is reviewed; uncovered seasons run through with their PAV
   missing) in `valuation/stints.ts`. The candidate facts below are unchanged.
   - **Pick custody from the pre-draft order (issue 853).** A pick traded as a future pick is keyed
     by year, round and original club; once the order is published Draftguru records the same pick
     only as `Pick N`, so the onward trade never shared the first trade's `pickId` and the leg stayed
     `traded_on_return_unlinked` (139 picks behind 190 blocked trades in the first batch). The bridge
     is the Official AFL pre-draft order, which annotates each slot with its origin.
     `source/draftCorroborationAdapter.ts` reads the reviewed order tables as parser
     `official-afl-draft-order-parser/v4` under the existing `official-afl-indicative-draft-order`
     capability: every `ROUND <n>` row is one `pick_custody` claim with the slot, the round, the holder
     and the original club as of the page's stated date. The original club is the holder when the
     slot is unannotated, the `tied to`/`held by` club when named, otherwise the last club the chain
     says the pick was received `from`; a club name may follow an article ("from the Western
     Bulldogs"). A compensation, assistance, concession or priority pick has no original club: that is
     a fact the claim carries, not a parse issue (v2 recorded it as one, which kept every order page
     out of a retained plan, since retention requires an issue-free batch). Migration 0260 adds the
     capability to the retained plan target's capability check, which until then refused its target
     rows (`23514`). A note whose last link is
     not a recorded club is `unsupported_order_annotation` and keeps no original club. A page must
     name the next year's traded selections under a `<year+1> DRAFT SELECTIONS TRADED` heading
     (2025: `FUTURE SELECTIONS TRADED`), and its slots must run 1..N, or nothing is emitted. v4
     reads the 2025 live page as well: its round headings sit in a single table cell, its stated
     "As at conclusion of pick swaps window on <Month day>" must be the observation date, and its
     per-club "YOUR CLUB'S PICKS" lists must be 18 recorded clubs naming exactly the table's slot
     holders, or nothing is emitted. On the 2019-2024 pages v4 emits exactly what v3 emitted. The
     reviewed pages (`source/officialAflDraftOrderSourceScope.ts`) are one article per season for
     2019-2022 and, for 2023 to 2025, three Internet Archive snapshots of the live order page, which
     the capture and ingestion URL gates admit by exact match only. 2025 is the 13 November 2025
     snapshot, the first after the pick-swap window closed on 7 November (115 slots); later 2025
     snapshots show a shorter order and are not reviewed. Post-night-one order pages carry no origin
     and are not captured. 2026 (issue 789) is the 14 October 2026 snapshot of the live page, the
     order as it stood that day, before the season's pick-swap deadline, read by
     `official-afl-draft-order-parser/v5`; 2019-2025 stay on v4, and each scope entry names its
     parser, which the ingestion gate, the capture runner and the per-season decision key follow. v4
     reads nothing from the 2026 page: each `ROUND <n>` heading is an `h4` just before its own
     table, the club lists are headed "EVERY CLUB'S PICKS", and the page states its date only as
     "Updated: October 14, 2026". v5 keeps v4's rules and accepts those three forms. It also
     requires a stated date, and every stated date must be the observation date. The page has 97
     slots in five rounds (20, 22, 19, 18 and 18). Seven of them, all compensation picks, have no
     original club. A custody row with no original club is `unresolved` in reconciliation and
     no join path below reads it.
     Reconciliation (`source/externalEvidenceReconciliation.ts`) then joins a `Pick N` transfer to a
     custody row with that slot number. A numbered pick joins a slot with the same number, or a
     differently numbered slot (a pick that shifted before draft night) only when both the transfer
     and the slot are unique for that sender-and-receiver pair in that draft. With earlier observations of the slot, the sequence of holders
     decides, as before. With only the pre-draft observation, which cannot show earlier holders, the
     candidate's own transfers must: the sender is the original club or was delivered the slot (by
     number, or as the future pick that became it), and the receiver is the order's holder or has
     traded that slot number with it. An earlier observation is never read this way once a later one
     exists. This join re-keys a slot chain, never a single transfer: the `Pick N` transfers that
     shared a number key and whose clubs traded that number among themselves all take the custody
     `pickId` when any of them is joined, because re-keying one hop alone orphans the grader's
     traded-on link to the next (batch two on statly-grading-1 lost 31 legs that way). If any
     transfer in the chain matches two custody rows, or the chain would map to two custody picks,
     the whole chain keeps the slot-based fallback id and stays unlinked. A slot observed more than
     once keeps the per-transfer rule, so a premature or interrupted observation still leaves its
     hop unresolved. Nothing is
     inferred from the pick number alone: of 209 `Pick N` receipts, 31 do not sit at the AFL slot of
     that number.
   - **Draftguru post-draft national order (2026 intake).** Owner approval 4 of the 2026 intake
     (2026-11-23) added capability `draftguru-post-draft-order`, on the Draftguru national-year
     page's terms, for the one page
     `https://www.draftguru.com.au/years/2026/provisional-draft-order/post-draft`. Draftguru's trade
     pages look a pick up by its old number after draft-night renumbering, so they can state "Pick
     not used" for a pick that was used (Hawthorn's first-round pick in the Merrett trade, used at 17).
     The order page states each pick as the draft left it. Parser `draftguru-post-draft-order/v1`
     (`source/draftguruPostDraftOrderAdapter.ts`) emits one `draft_order_pick` per row of its "Full
     Draft Order" table: round, final number, holder, origin, trade hops with their Draftguru trade
     ids, and outcome (selected, spent matching a bid, or removed). Points and games are never read.
     Migration 0292 admits the claim kind and the capability in a retained plan. Captured only by the
     local runner, like the national-year page.
     - **How reconciliation reads it** (`source/draftguruOrderReconciliation.ts`, gated to
       `ORDER_ORIGIN_DRAFTS` = 2026 national). Every row is one `draftOrderPicks` record, so the
       candidate conserves it (migration 0293 counts those records at finalization). Each hop ties to
       the candidate transfer in its trade, to the hop's club, from the previous hop's club (the
       original club for the first hop; for a compensation pick, the trade's other club when the trade
       is between two clubs). Hops and transfers of one slot pair when the counts match: by stated
       round, else lowest stated number with the earliest row (final number, or rank within the round
       when a spent row has none). Otherwise a hop ties only to the one transfer that agrees with its
       row: for a selected row, the transfer whose own pages state the same player; else the transfer
       whose stated entitlement, or custody pick's, is the row's origin, and only when every other
       transfer left positively names another entitlement. Last (owner, 2026-11-26), a spent row whose
       chain is one traded leg ties to the one transfer left that names its origin and states the very
       number it was spent as, when every other transfer left states another number and names another
       entitlement or none (Carlton's pick 15, Adelaide's first-rounder that came to Carlton in a live pick
       swap and was used to match the bid for Cody Walker as pick 15, beside a pick 53 with no
       custody); a second transfer
       that could be the row's leaves it untied. Only the trade page's own
       round and original club can refuse a tie: a custody pick joined by a trade-time number may be
       another entitlement after draft-night renumbering (2026: Brisbane's first-rounder sat at 20 on
       the earlier order, where Essendon's second-rounder was traded). A transfer two slots could take
       ties to neither. A tied row's statement (its selected player, or not used) replaces the trade
       page's. A selected row's tied transfers join its player's group, so its untied hops that state
       the same player stay one pick; a tied transfer whose custody pick contradicts the row's origin
       leaves that custody pick for its player's own id, so the custody pick stays with its own chain; a spent or removed row's tied transfers are one pick walked in hop
       order, taking the entitlement its origin states. At the last hop, a selected row makes the
       outcome `selected` (with `statedDisposition: 'not_used'` where the page said "not used"), or
       `unresolved` when the candidate holds no such selection. A spent row is basis
       `order_bid_spent`, and the ledger keeps it `matched_bid` pending `bid_unpriced`, since no 2026
       price is published. A removed row is basis `order_pick_removed`, and the ledger reads it as
       `passed` citing the order row. Earlier hops are `traded_on`. An untied "not used" pick is basis
       `order_not_listed` (ledger `not_used`, rule R2 then deciding its fate) when no row could be it,
       and `order_ambiguous` (ledger `unresolved`, never a spend or 0) when one could: a row with an
       untied hop in the pick's own trade and direction, or a late row without origin (picks 54 to 65)
       that the receiving club holds in the pick's stated round. Candidates without order rows are
       byte-identical.
   - **Footyinfo national draft boards (issues 853 and 789).** The owner approved Footyinfo as a
     provider on 2026-10-12, as a source rights record shows. The capability is
     `footyinfo-national-draft-board`, and parser `footyinfo-draft-board-parser/v3` (v1 until
     2026-10-17, v2 until 2026-10-18; v1 and v2 captures replay exactly) reads
     `source/footyinfoDraftBoardAdapter.ts`. It covers one page per draft year, 2019 to 2025,
     captured only by the local runner on the grading VM; the deployed runtime refuses the provider.
     - **Where the picks come from.** The board's rendered table lists only selections. Every pick,
       including passed and removed ones, is in the board data the page embeds as serialized router
       state. A bounded literal reader parses that data without evaluating it: it accepts objects,
       arrays, strings, numbers, `!0`/`!1`, `null` and `void 0` behind optional `$R[n]=` slots, and
       refuses a back-reference or code. Each selection must match its table row on number, club,
       player link, route, points and note, or the page emits nothing.
     - **What it emits.** One `draft_board_pick` per selected, passed or removed pick (migration 0271
       admits the kind and lets the capability join a retained plan). Each states the holder, the
       round, the number and player when selected, the club route the board prints, the route label
       and any matched bid, the points and the note. Each selection is also a `draft_selection`, so
       reconciliation already counts Footyinfo as a second provider for a selection's status.
       A Footyinfo selection row only corroborates when another provider states the same selection.
       If its player or club has no reviewed resolution, the row is cited on the selection but not
       counted. It can then neither make the selection unresolved nor null its player. A Footyinfo-only
       selection resolves like any provider's.
     - **Matched-bid points (parser v2, issue 789).** On a page it accepts, v2 emits exactly v1's
       rows (ordinals and keys), then one `draft_board_bid_match` per matched bid. It also checks
       every pick's bid fields, so it can refuse a page v1 accepted (no reviewed board does). A
       retained v1 capture stays valid as recorded (`PINNED_PARSER_VERSIONS`), and a capture naming
       any other parser version is refused rather than read as v1
       (`source/footyinfoDraftBoardBidMatches.ts`; migration 0287 admits the kind). It feeds the
       matched-bid shares of the value-line method (`afl-trade-value-line-method.md`: each spent pick
       takes a share of the nominee's value line in proportion to the draft points it covered). Each
       record states the nominee's board id, number, round, club and player; the bidding club and
       basis; the bid's `points` and the board's `pointsUsed`; every spent pick (`consumedPicks`:
       board id, label, original number and club, holder, points used); and every leftover-points
       pick the board says the match created (`leftoverPicks`: board id, holder, points or null).
       The spent picks were points-used board picks, which v1 drops; v2 accounts for every one.
       - **Observed rule (all seven boards, 54 bids, 2026-10-17).** The spent picks' points are
         never fewer than `pointsUsed`. In 28 bids they are equal. In 21 the excess is exactly the
         points of the one leftover pick of that bid that carries points (2021 Sam Darcy: 2,024
         spent, 1,889 used, 135 in Western Bulldogs pick 61). A leftover pick with no points (passed,
         or created to fill list spots) carries none of it. Five 2025 bids state no `pointsUsed` and
         no spent pick: the club held no pick to spend. A leftover pick links to its bid through its
         one `created_from_points` hop (`related_pick`); it may since have moved club or been spent
         on a later bid.
       - **Validation (fail closed, one `invalid_page` issue and no claims).** Every spent pick must
         be the board's own record of a pick spent on that nominee (status `points_used`,
         `purchased_from`) with the same points, holder, original club, original number and label;
         every points-used pick is spent by exactly one bid; `pointsUsed` is present exactly when
         spent picks are; the excess rule above holds; every leftover-points pick names one matched
         bid; and every number is a non-negative integer. The claim schema repeats the excess,
         presence, holder and uniqueness rules.
       - **Reconciled (migration 0288, 2026-10-17).** Each bid-match row is one
         `draftBoardBidMatches` record of the candidate (`source/footyinfoBoardBidMatchReconciliation.ts`),
         present only when a board states a matched bid, so earlier candidate ids are unchanged. It
         states the nominee's board id, number and round; the matching club, the bidding club and the
         nominee through their own `footyinfo` resolutions; the basis, `points` and `pointsUsed`;
         and each spent and leftover pick with its clubs. A spent or leftover pick names its clubs by
         board code only. A code resolves to the one club that every `footyinfo` club entity with
         that code on the same board resolves to. An entity with no resolution, two entities
         resolving apart, or a code no entity carries leaves the club null and is a
         `board-pick:club:<code>` identity issue, pick-side as for the board picks. Finalization
         counts the evidence the records cite (0288's clause, beside 0272's), and the repository's
         membership check reads them, so a v2 batch is conserved. The identity-review package
         observes each bid match's matching club, bidding club and nominee, and 0288 teaches the
         insert guard and canonical-target registration the same identities: a bidding club can
         appear nowhere else on a board. Nothing in reconciliation reads the records; the asset
         ledger computes the shares from them ("Matched-bid shares" under the asset ledger).
         The owner recorded the `-board-v2` decisions on 2026-10-17 (ledger revision 103), and the
         seven boards were captured under them the same day.
     - **Pick origins (parser v3, issue 789, owner decision 2026-10-18).** On a page it accepts, v3
       emits v2's rows and order, and each `draft_board_pick` also states `originalClub` (the board's
       `original.team`) and `originalNumber` (`original_number`, null when the board states none). A
       pick with no original club, or whose route does not start with it, refuses the page; the
       claim schema repeats the route rule and requires both fields or neither, so v1 and v2 claims
       are unchanged. On the seven stored boards the original club is the route's first club on all
       432 routed picks and the holder on 465 of 470 unrouted ones; the other 5 are late-pick trades
       the board prints no route for. A pre-draft number is stated on 377 of 443 selected, 163 of 191
       passed and 13 of 261 removed picks. Reconciliation resolves the original club through the same
       `footyinfo` club lookup as the holder. On all seven boards every original club is also a holder
       or route club of its own board (checked 2026-10-18), so the identity-review package already
       observes it and no identity-package or database change is needed; a board where it was not
       would fail closed with a blocking `board-pick:club:` issue. Reconciliation carries
       `originalClubId` and `originalNumber` on the `draftBoardPicks` record, present only from a v3
       row, so earlier candidate ids are unchanged. Grade rule v19 reads them (below).
     - **What reconciliation reads (`source/externalEvidenceReconciliation.ts`).** Every board row
       is one `draftBoardPicks` record of the candidate, so the candidate conserves it whether or
       not it is read. Each record has its holder and route resolved club by club through `footyinfo`
       club resolutions. A club with no resolution leaves the record unusable and is one
       `board-pick:club:<code>` identity issue, which is pick-side and so deferrable. The
       completion's identity-review package (`externalIdentityReviewWorkBuilder.ts`) holds every
       board row's holder, route clubs and selected player as subjects, so a club that appears only
       in a route or as the holder of a passed or removed pick still loads its current reviewed
       decision. Before this, a 2025 completion left Port Adelaide's routes unresolved because it
       made no 2025 selection. Migration 0285 teaches the database's two copies of the observation
       rule the board-pick claim: the identity-review insert guard and canonical-target
       registration's rebuilt work item. Rule 5 skips a record whose route did not resolve
       (migration 0286). A record whose board pick states a matched bid also names the bid's basis
       (`matchedBidBasis`, 2026-10-16), so a board candidate reconciled since has a new id.
       The key is present only when a board is reconciled, so earlier candidate ids are unchanged.
       Three uses follow.
       - **Onward hops.** Some eventual-selection groups are refused by the walk above: a closed loop,
         a merge or two possible orders. Some reach two custody picks with nothing to choose between
         them. For these groups only, reconciliation reads the board route of the pick the player was
         selected with. The player's Draftguru selection rows must name one number and one club. The
         board must list one selected pick with that number, held by that club, whose player resolves
         to the same canonical player and whose route resolves fully. Each member whose sender and
         receiver form one hop of the route is admitted, provided no other member and no repeat of
         the route shares that hop. The admitted members are re-keyed in route order, and at least
         two must chain in time order. Members of another pick are left as they were, such as a pick
         a matched bid merged into the group. Where a walk reaches two custody picks and the route
         names every member's hop in order, the custody pick whose original club starts the route is
         the pick. The board row is cited on every hop it keyed. The trade structure's onward rule is
         unchanged: the re-keyed hops share one `pickId`, so the existing trail or later-trade link
         finds the onward trade. Nothing is inferred from a pick number. The number only joins two
         statements about one named player's selection.
       - **Not-used evidence.** A stated not-used national pick with `no_access_evidence`, or with a
         count whose draft membership the board itself proved (below), takes
         `board_pick_passed_or_removed` (citing `boardPickId`) when exactly one board pick matches:
         same draft and round, held by the receiving club, with a route that hands it from the
         sending club to the receiving club once. When the transfer names the original club, the
         route must start there. That pick must be passed or removed. A selected match, a pick with
         no round, or two matches leave the pick as it was. The board pick is read before a
         board-proven count because it states the pick's own fate; a count an official session
         proved is never replaced, so official-proven outcomes are unchanged.
       - **Draft membership (owner decision 2026-10-14).** No reviewed official page lists the 2025
         national draft's selections. For it alone (`FOOTYINFO_BOARD_PROVEN_DRAFTS`, `2025|national`;
         another year needs a new decision), a board proves which selections the draft had when no
         official AFL `draft_session` claim that lists selections exists for that draft (a parser
         v20 claim, read from night-report boundaries, does not count), its selected picks run 1 to N with
         no gap, every selected board pick names one resolved club, and the candidate's selections in
         the draft are exactly those numbers. The access categories still come from the Draftguru
         year page, and the outcome names `draftProvenBy: footyinfo` and cites the receiving club's
         board `draft_selection` rows. Only for a board-proven draft may the categories be complete
         for the receiving club alone (every selection naming a resolved club); an official-proven
         draft keeps the earlier all-selections rule, so its outcomes are unchanged by construction.
         A board makes no claim that it is complete: the 1-to-N run and the equality with the
         candidate's selections are the only guards. Where an official session exists it alone
         proves the draft.

       Rule v2 of the retired grade lifted `single_source_pick_outcome` for outcomes that
       Draftguru and Footyinfo corroborate; the trade structure names a route-corroborated trail
       (`corroboratedBy: footyinfo`).
   - **Inputs.** `development/postgresGradingInputs.ts` (`loadAflTradeGradingInputs`, types in
     `valuation/gradingInputs.ts`) loads them for the asset ledger, the value lines and the
     traded-player fit in one read-only,
     repeatable-read transaction, one query per table: the finalized non-production candidate (its
     content address re-checked), the current HPN PAV calculation per requested season from
     `outcome_hpn_pav_calculation_head`, those calculations' player rows (`total_pav` per player and
     club), and approved spell versions recorded by the cutoff that nothing recorded by the cutoff
     supersedes. v3 (`afl-trade-acquisition-registration/v3`) spells are the season appearances. v4
     spells are the reviewed arrivals, and on statly-grading-1 these are draft-night arrivals only,
     so no traded player has one yet. "Current" here is approval plus no successor, not the per-row
     registration currency check, which takes about 0.6 s a row (about 3.6 s before 0259). On
     statly-grading-1 (2026-10-08) the governed check,
     `outcome_acquisition_spell_registration_current`, agreed with this proxy on all 247 v4 arrivals
     (247/247, 15 min). After 0259 the same check took 2.5 min, still 247/247 (2026-10-09). Phase 4
     adds set-based currency. A season without a finalized current calculation is refused, never
     guessed. Migration 0259 is not a dependency: the reader never calls the functions it
     rewrites.
   - **No letter grade.** A trade's result is each club's value-line net. The Statly grade policy
     converts probability distributions and does not apply. Asset letter grades stay prohibited.

4. **Activate factual production independently.** Build the exact factual corpus and candidate,
   generate sealed public projections and exports, complete factual and operational review, activate
   the pointer atomically, and verify trades, drafts, outcomes, clubs, years, APIs, and exports resolve
   the same release and effective-through instant.
5. **Retire migration-era runtime paths.** Remove workbook and Firestore selection from public runtime,
   remove legacy wording and spreadsheet access, and retain the workbook only as private offline
   reconciliation evidence when its retention decision permits it. Finish real-PostgreSQL concurrency,
   browser, accessibility, load, security, canary, withdrawal, rollback, and restore verification.

The program is complete only when the factual production milestone passes, scheduled capture no
longer depends on a workbook, and withdrawal/last-good recovery has been rehearsed against the exact
deployed release.

## Migration and rollback

After a real isolated analytical target is approved, the public engine may proceed independently of
the protected fantasy PostgreSQL cutover:

1. record the exact Draftguru, Footywire-draft, official-AFL, AFL Tables, Footywire-stat, Fryzigg,
   fitzRoy player-details, HPN-formula, and migration-workbook decisions and uses, then provision
   isolated object storage and the hosted PostgreSQL database, roles, pooled/direct secrets, backups,
   monitoring, and restore target without granting either authority;
2. review the isolated public-outcomes schema, then apply only its PostgreSQL-native migration history
   to that isolated target;
3. rehearse database migration, object retrieval, backup restore, and rollback on disposable
   infrastructure;
4. capture permitted Draftguru, Footywire-draft, official-AFL, and fitzRoy/upstream responses as
   immutable source objects with digests and retention metadata; retain the workbook only as a frozen
   private migration object;
5. stage and validate every field, resolve public AFL identities, and retain all exceptions without
   coercing missing evidence to zero;
6. reconcile source-to-canonical row, field, natural-key, identity, lineage, and digest counts;
7. build acquisition spells and source-grain factual metrics with deterministic, versioned rules;
8. create a factual-outcome candidate, generate its website and supporting API views, and prove
   release parity;
9. obtain factual review and separate operational authorization, then atomically activate the exact
   factual release under an expected-revision write barrier;
10. verify the outcome explorer, trade, club, player, year, dashboard, and supporting API reads all
    resolve the same release and effective-through date;
11. remove spreadsheet access and spreadsheet export jobs after sourced shadow reconciliation passes; and
12. verify the retired Firestore and workbook read paths cannot be selected and retain legacy evidence
    only under its separately approved retention plan. Do not infer authority from provisioning,
    migration, import, deployment, or projection success.

Before the first analytical write, rollback may remove the unused target database and objects
according to the approved retention policy. After writes are accepted, preserve the database and
immutable source evidence and use a forward fix or reviewed reverse migration. An analytical
rollback never switches the protected fantasy database or its credentials. A factual rollback
withdraws or supersedes the factual release through its own append-only registry. Reactivating an
eligible prior release requires fresh validation and authorization, and public history is never
rewritten in place.

## Release evidence

The factual capability is production-verified only when exact upstream and migration-evidence
decisions, immutable-object retention/retrieval evidence, hosted PostgreSQL and credential isolation
from protected fantasy state, field-level validation, identity/lineage/acquisition-spell
reconciliation, and factual website/API release parity, migration and restore rehearsal, API
contracts, responsive and accessibility evidence, operational alerts, rollback exercises, and
representative production reads/jobs all pass.

Passing the factual manifest and lifecycle fixture tests proves content integrity, transition rules,
stale-revision rejection, exact selection, and no-fallback withdrawal behavior. The disposable
fitzRoy factual-release rehearsal additionally proves the implemented PostgreSQL transactions and
local API, projection, export, and archive-page parity against its deterministic candidate. Neither
that fixture lifecycle nor the separate governed local capture proves complete human review, parity
against a fully reconciled real corpus, hosted cache invalidation, hosted backup/restore, disaster
recovery, or a production release.

Selecting the isolated target in design does not mean it is provisioned, ready, authoritative, or
approved. The current external blockers are exact machine-recorded source decisions and field uses,
approved retention/redistribution terms, provisioned object storage and hosted PostgreSQL, reconciled
real identities and lineage, reviewed metric definitions, and authorized factual releases. Reports
must name every skipped or failed gate and keep factual outcomes unavailable when their requirements
do not pass.

## Retired grading programme

The "Valuation production" programme is removed: its feature datasets, player and pick model runs,
prepared input sets, valuation publications and projections, local valuation worker, and the
development workbook grades. Trade grades come from the value lines ([Value lines](#value-lines)).

- Its tables and migrations remain in the outcomes database and its migration history.
- The kept season PAV preparation code has no caller in this repository, but season runs outside the
  pull-request path use it.
- Commit 573640d is the last one that holds the removed code.

## Related documentation

- [Runtime and data platform](data-platform.md)
- [Protected fantasy PostgreSQL cutover](../runbooks/postgresql-cutover.md) — related platform context,
  not an analytical-engine prerequisite
- [Product design principles](../product/design-principles.md)
- [Player identity consolidation](../runbooks/player-identity.md)
- [Public AFL Draft & Trade Outcomes operations](../runbooks/afl-trade-intelligence-operations.md)

### Special-entitlement factual dates and corrections

Reviewed external promotion preserves year-only trade occurrences as a null day plus the retained
season year. Factual archive readers retain that precision. The existing canonical event-version
owner remains responsible for promotions and supersession.

Migrations `0152` through `0159` add reviewed issuing awards, canonical custody, activation/exercise,
complete-state revisions, and explicit old-identity/new-identity replacement. The source owner is
`src/server/aflTradeIntelligence/source/postgresExternalCanonicalPromotionRepository.ts`.
Awards, lifecycle facts, revisions and replacement relationships retain their exact scoped approvals
and source-capture evidence. A current selection claim prevents competing exercises. Same-right
corrections append complete revisions; identity corrections require their separate reviewed
relationship and retire the old identity against further writes. An unused award can be replaced
without inventing custody or lifecycle records.
Migration `0160` separates live entitlement authority from cutoff-selected historical provenance.
Historical reads authenticate the latest revision or current replacement identity first, then return
only the retained facts available by the requested cutoff, including the baseline award approval.
Archive realization filtering follows both its trade event and its selection's draft event within
the selected immutable archive.

`promoteWithSpecialEntitlementRevisions` commits canonical corrections and all dependent right
revisions in one transaction. `replaceSpecialEntitlementIdentity` additionally retires the source,
transfers the current reservation and retains the old snapshots. A deferred database constraint
rejects canonical supersession that strands current custody or exercise. Dependency authentication
and event insertion share the canonical event lock so concurrent admission cannot evade this check.
Contended dependency authentication or recursive history readback raises SQLSTATE `40001`; the
caller must roll back and retry the whole operation, never continue a partially failed transaction.

Private factual release assembly retains historical snapshots and follows reviewed identity chains
to current facts. Withdrawn current authority prevents fresh assembly; it cannot revive an old
approval. Already sealed archives remain immutable. Public selected-archive reads select the latest
version within that archive, rather than using mutable global currentness to rewrite an old archive.
Private entitlement approvals and lifecycle details are not added to the public projection.

These persistence and fixture checks do not establish genuine admission, public activation or
scientific eligibility. Genuine data must still pass the existing target, provenance, source,
review, corpus and release gates. The parameterized PostgreSQL regression is
`tests/outcomes-integration/afl-external-canonical-promotion-postgres.test.ts`.
