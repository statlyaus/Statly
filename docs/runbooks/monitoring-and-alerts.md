# Monitoring and alerts

What tells someone that a scheduled job, the Socket.IO server or a BullMQ worker failed. Everything
goes to the one Sentry project the web app already uses; no other vendor is involved.

## What alerts where

| Failure                                                     | How Sentry hears about it                                                                                   | Code                                     |
| ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| Web route or server action throws                           | `onRequestError` in `src/instrumentation.ts`                                                                | existing                                 |
| A caught server failure is logged (`logger.error`)          | forwarded by `src/lib/logger.ts`                                                                            | existing (#1198)                         |
| A monitored cron run answers 400 or more, or throws         | `error` check-in on its Crons monitor                                                                       | `src/server/cron/cronMonitors.ts`        |
| A monitored cron never runs, or runs over 10 minutes        | missed / timed-out check-in                                                                                 | same                                     |
| Socket.IO server: uncaught exception or unhandled rejection | Sentry's Node handlers, flushed before shutdown                                                             | `src/server/socketioServer.ts`           |
| Draft worker: a job fails                                   | `reportJobFailure`, tagged `queue`, `job_name`, `league_id`, `season_id`, `draft_id` where the job has them | `src/server/monitoring/processSentry.ts` |
| Either worker: uncaught exception or unhandled rejection    | Sentry's Node handlers                                                                                      | same                                     |
| An AFL match result is missing 6 h after the game's end     | `logger.error` per game from the hourly `/api/cron/afl-results` check                                       | `src/server/etl/missingAflResults.ts`    |

Every process tags its events with `service` (`socket-server`, `draft-worker`;
web app events have none). Job failures are reported once, from the worker's `failed` event; the
job-level log lines are warnings so they do not report the same failure again.

## Cron monitors

Check-ins come from the API route after its auth check, so an unauthorised call never checks
in. Each check-in carries the monitor config, which creates or updates the monitor in Sentry; nobody
has to create monitors by hand. Schedules are UTC, matching `infrastructure/fantasy-production/scheduler.tf`.

| Monitor slug       | Route                   | Schedule (UTC) | Margin | Max runtime | Issue after |
| ------------------ | ----------------------- | -------------- | ------ | ----------- | ----------- |
| `cron-waivers`     | `/api/cron/waivers`     | `0 * * * *`    | 10 min | 10 min      | 1 failure   |
| `cron-scoring`     | `/api/cron/scoring`     | `0 * * * *`    | 10 min | 10 min      | 1 failure   |
| `cron-bloodsucker` | `/api/cron/bloodsucker` | `*/5 * * * *`  | 5 min  | 10 min      | 2 failures  |

An issue resolves after one good run. The waivers route runs hourly and processes waivers only in the
6 am Melbourne hour; every hourly run still checks in, so the monitor also proves the scheduler is alive.
The other crons (daily, injuries, trades, draft and lineup reminders, the other NBA jobs) are not
monitored: each monitor past the plan's included quota is billed. To monitor one, add it to `CRON_MONITORS` and wrap its route in
`monitorCronRun`; a unit test keeps each monitor's schedule equal to its Cloud Scheduler job in
`infrastructure/fantasy-production/scheduler.tf`.

On fantasy production (Cloud Run, since 2026-12-14) Cloud Scheduler calls these routes, and
`compute.tf` sets `SENTRY_CRON_MONITORS_DISABLED=true`, so no route checks in there: Sentry Developer
Free includes one cron monitor. A failed run still shows in Cloud Scheduler's job status and logs,
and anything a route logs as an error still reaches Sentry. Turning monitors back on, or adding them
for the other eight scheduled routes, is a Sentry plan decision for the owner.

`tests/unit/fantasyProductionSchedulerRoutes.test.ts` reads every job in
`infrastructure/fantasy-production/scheduler.tf` and fails when its route file is missing, does not
export the job's `http_method` (`POST`), or never reaches `isCronOrSchedulerAuthorized`, the shared
helper that accepts the scheduler's Google OIDC token as well as `CRON_SECRET`. #1904 fixed
`/api/cron/prune-lobby`, which exported only `GET` and answered every scheduled run with 405.

## League emails

Trade offers and trade results queue a `NotificationDelivery` row (`src/server/notifications`) for
each coach who has not turned that email off. The words follow where the trade ended up, so an accept
that finds the trade no longer possible says it fell through, and a veto vote below the threshold sends
nothing. Trades settled by the scheduled run (`/api/cron/trades`) email both teams, and an accepted
trade that waits for a commissioner emails every commissioner too. When another change ends a trade, such
as a dropped player or a deleted account, the rows are queued in that change's transaction
(`queueTradeOutcome`) and go out with the next five-minute run. A season that ends queues none.
The hourly `/api/cron/reminders` run queues draft and lineup reminders the same way.
`/api/cron/notifications/email` runs every five minutes and sends what is queued through Resend. The row never holds the coach's address: `User.email` is a
`@statly.local` placeholder, so the sender asks Firebase Authentication for the address at send time.

| Row status | Meaning                                                                                                                                                     |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PENDING`  | Queued, or tried by a run that stopped before it finished. If rows stay here, the schedule is not running or Firebase cannot be reached (the route is 500). |
| `SENT`     | Resend accepted it; `providerMessageId` finds it in the Resend dashboard.                                                                                   |
| `FAILED`   | Resend refused it. Tried three times in all, 15 minutes apart. `lastError` has the reason, with the address removed.                                        |
| `SKIPPED`  | Never sent and never retried. `lastError` says why.                                                                                                         |

A coach turns league emails off with "League emails" in Team settings, or from the link in the email.
Both store `emailNotifications: false` on the `LeagueMember` row. The link opens `/unsubscribe`, where a
button makes the change, because mail scanners open every link. Mail apps with their own unsubscribe
button post to `/api/notifications/unsubscribe`. Links are signed with `NOTIFICATION_UNSUBSCRIBE_SECRET`,
or `CRON_SECRET` when that is unset, so changing the secret breaks links already sent.

Each send counts its attempt first, so two runs at once never send the same row twice, and carries a
Resend idempotency key, so a retry after a lost reply does not send a second email. Queueing happens
just after the trade is saved and is best effort: if the process stops in between, the trade stands and
its email is lost.

A row is skipped when the coach has left the league or turned its emails off since it was queued, the
user has no Firebase account (test bots), the account is disabled or has no
address, the address is unverified, or the row is more than 24 hours old. Unverified addresses are left out because anyone can sign up with somebody else's
address. A coach verifies theirs from Account settings. The 24-hour limit means that a schedule that
was off, or a backlog, never ends in a burst of old emails.

Tip reminders use the same queue and sender (`src/server/tipping/tipReminders.ts`). The hourly
`/api/cron/reminders` queues them, with `eventType` `TIP_REMINDER` and one row per person per round.
Before sending, the sender checks again and skips the row if the person has turned reminders off,
has tipped every match, or the round has started. They are off until somebody turns them on under My
tips, which sets `User.tippingReminders`, and their unsubscribe link turns off only that.

To see one arrive, use two accounts you own in a test league. Verify the receiving account's address,
send it a trade offer from the other one, and wait five minutes.

## Phone notifications

Coaches with the Statly Fantasy app get phone notifications through Expo's push service, which passes
them to Apple and Google. The app registers its phone with `POST /api/account/push-devices` and removes
it with `DELETE` when the coach signs out. A phone belongs to the coach who signed in on it last, a coach
keeps their ten most recently used phones, and deleting an account deletes its phones.

They share the `NotificationDelivery` table with the emails, with `channel = 'PUSH'` and one row per
coach. `path` is the page of the app that a tap opens. A coach with no phone gets no row.

| Notification                                | Switched off by                                  |
| ------------------------------------------- | ------------------------------------------------ |
| Trade offers, results and trades to review  | "Trade offers" in Team settings                  |
| Waiver claim won or missed                  | "Waiver updates" in Team settings                |
| Draft reminders and your turn at the draft  | "Draft reminders" in Team settings               |
| Lineup reminders                            | "Lineup reminders" in Team settings              |
| Direct message                              | "League chat" in chat settings, or muting the DM |
| Mention, reply to your post or announcement | Its own switch in chat settings                  |

On Android each kind goes to one of the channels the app creates, which the coach can silence in the
phone's settings: `drafts`, `lineups`, `trades` (trades and waivers) or `chat` (everything from chat and boards).

A coach is never told about anything written by somebody they have blocked. The words name the other
team and the league, never what was written, because a phone shows them on its lock screen.

Social, draft and waiver rows, and the rows for a trade that another change ended, are written in the
transaction that saves the event. Rows for a step a coach takes in a trade are written just after it,
like the trade emails, so a process that stops in between loses the notice and keeps the trade. A draft pick or a waiver claim is saved even if its row cannot be written.

The request that caused the event tries the send at once and waits at most two seconds for it (one
second for a draft pick). `/api/cron/notifications/email` finishes the rest every five minutes. Its answer
has the counts under `push` and `pushReceipts`, and it is 500 if any of the three steps failed.

| Row status | Meaning                                                                                                                                                              |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PENDING`  | Queued, or tried by a request that stopped before it finished.                                                                                                       |
| `SENT`     | Expo accepted it for at least one of the coach's phones. A `lastError` here came from another phone or from the receipt.                                             |
| `FAILED`   | Expo refused it or could not be reached. Tried three times in all, at least a minute apart.                                                                          |
| `SKIPPED`  | Never sent and never retried: no phone is left, the turn at the draft has passed (another pick, a pause or its deadline), or anything else is more than an hour old. |

Each send counts its attempt first, so two runs at once never both send a row. If Expo's answer is lost,
the retry carries the same id and replaces the first notification on the phone.

Fifteen minutes after a send, the scheduled run reads Expo's receipts. A phone that no longer has the app
is deleted, from the first answer or the receipt. Any other failed receipt is logged as
`A phone notification was not delivered` with Expo's code; `InvalidCredentials` means that the Apple or
Google key held by Expo needs replacing.

## Stalled scoring round

`/api/cron/scoring` reports a league round that is still not FINAL 12 hours
(`STALLED_ROUND_GRACE_HOURS`) after its last known match start. Each one is logged as
`Round scoring stalled: league {leagueId}, season {season}, round {round} ({reason})`, an error that
opens its own Sentry issue, and the run answers 500 so `cron-scoring` stays red. It keeps alerting
every hour until the round is FINAL; later rounds of the league still score. The log context and the
route's JSON (`stalledRounds`) carry the detail for each reason:

| Reason                  | Detail                 | What to do                                                                                                                                                              |
| ----------------------- | ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `unavailable-stats`     | `missingPlayerIds`     | Lineup players have no stat totals. Check the round's stats ingest, then each player's Footywire link ([player identity](player-identity.md#footywire-stats-identity)). |
| `afl-matches-not-final` | `aflMatchIdsNotFinal`  | An AFL match in the round is not final in the fixture. Check the stats/fixture ingest for that match; if the source is wrong, fix the data.                             |
| `afl-results-missing`   | `waitingOnResults`     | A No Losers league waits on a stored AFL result. See [Missing AFL match result](#missing-afl-match-result).                                                             |
| `unresolved-matchups`   | `unresolvedMatchupIds` | Two-team matchups stayed unscored. See [unscored finalized matchups](unscored-finalized-matchups.md).                                                                   |

`unresolved-matchups` means a team that has players has no lineup, or a team has no players and the draft
is not complete. A drafted team with no players does not cause it: it
[forfeits](../product/league-competition-rules.md#forfeits) and the round finishes.

A league where no team has a rostered player and the active season's draft is not complete (it published
its competition but never drafted) is not scored and its rounds are never reported as stalled. The run lists it in `skippedLeagues` with reason
`no-rostered-players` and logs the warning `Scheduled round scoring skipped a league with no rostered
players` every hour, without failing. It needs no action from us: the commissioner has to run the draft.

The same run re-scores a FINAL regular-season round whose AFL stats were corrected after it was
finalised, for 14 days after the round starts
([rules](../product/league-competition-rules.md#standings-and-finals)). Each changed result is a
`FINAL_ROUND_RESCORED` audit row with trigger `cron`. If such a round cannot be re-scored (for
example `UNSCORED_MATCHUP_IN_FINAL_ROUND`), the run logs `Scheduled round scoring failed for a
league` and answers 500 every hour until it is fixed or the window ends; the league's other rounds
still score.

## Finals seeding failed

`Finals seeding failed: wrong number of seeds` is an error logged by round scoring when a league's
finals cannot be given their teams. It repeats every hour while a finals round has started and has no
teams. Once that round passes the 12-hour grace period it is also reported as stalled, with reason
`unavailable-stats` and an empty `missingPlayerIds`. The log carries `leagueId`, `seasonId`,
`fixtureVersion`, `finalsTeams`, `seedMemberIds` and `seedsWereFrozen`.

- With `seedsWereFrozen: false`, fewer teams have scores in this fixture than the finals need, even
  counting teams that have left the league. Look for member rows or regular-season scores that were
  removed.
- With `seedsWereFrozen: true`, the `seeds` in the league's first `FINALS_RESEEDED` audit row cannot be
  read. The bracket is never ranked again from the ladder.

Nothing repairs either case by itself. Agree a repair with the owner before writing to the database.
The next hourly run then fills the bracket and scores the finals. A league that is only missing a
finalist does not cause this: see [the rules](../product/league-competition-rules.md#standings-and-finals).

## Bloodsucker sweep

`cron-bloodsucker` closes due exclusive windows and runs due bites (see
[Bloodsucker bites](../product/league-competition-rules.md#bloodsucker-bites)). Its JSON answer lists
`closedLeagueIds`, `autoExecutedBiteIds`, `waitingLockBiteIds`, `unpairableBiteIds`,
`knownFailingBiteIds` and `failedLeagueIds`; any failed league answers 500 and checks in as error.
Two failed or missed runs in a row open a Sentry issue.

- **Failed league.** A bite that throws, or is still suspended (its matchup not FINAL) 2 hours past
  its deadline, fails **one** run: the log line `Bloodsucker auto-bite failed: league {leagueId}, bite {biteId}` (an error, so it
  reaches Sentry) names the league and bite, and the bite row records `failureCount`,
  `lastFailureAt`, `lastFailureReason` and `failureAlertedAt`. That one failed run is the alert.
  Later runs still try the bite every 5 minutes and count the failure, but answer 200 and list the
  bite in `knownFailingBiteIds` (log line `Bloodsucker auto-bite is still failing: league …, bite …`, a warning), so
  one stuck bite cannot keep the monitor red or hide another league's failure. A window close that
  fails (`Bloodsucker window close failed: league {leagueId}`) still fails every run until it works.
- **A bite the alert named does not fix itself by being ignored.** Later bites in that league wait
  for it (oldest grant first) and its victim stays frozen. Read the reason and fix the cause; the
  next run then runs the bite with no manual step. Bites that are failing now:
  `SELECT id, "leagueId", status, "failureCount", "lastFailureAt", "lastFailureReason" FROM "LeagueBite" WHERE status IN ('OPEN','WAITING_LOCK') AND "failureCount" > 0;`
- **Suspended bite (`BITE_SUSPENDED`).** A commissioner re-score run while an AFL match was not
  final writes the matchup back to LIVE while its round stays FINAL. The hourly scoring job rescores
  such a round until the matchup is FINAL again, then the bite runs; while it cannot, `cron-scoring`
  reports the round as stalled. A round cannot be force-finalized while an AFL match is not final,
  so if the AFL data stays wrong, fix the data; meanwhile a commissioner who is neither the
  Bloodsucker nor the victim (or the owner) can cancel the bite to unfreeze the victim.
- **Unpairable bite.** A bite whose Bloodsucker or victim has an empty roster at the deadline ends
  as `CANCELLED` with `cancelledBy = NO_PAIR`, audited as `BITE_CANCELLED` by the system, and is
  listed once in `unpairableBiteIds`. It is not a failure and needs no action.
- **League busy.** A sweep that cannot get the League row within 20 seconds (round scoring holds it)
  skips that bite without failing; the next run takes it.
- **Waiting bites.** A `WAITING_LOCK` bite is normal while a round is in progress and runs at the first
  run after the round ends. Overdue or waiting bites:
  `SELECT id, "leagueId", status, "deadlineAt" FROM "LeagueBite" WHERE status IN ('OPEN','WAITING_LOCK') AND "deadlineAt" < now() - interval '15 minutes';`
  A row there with no round in progress means the sweep is failing or not running; an `OPEN` row may
  also be waiting on its matchup going FINAL again or on an older bite.

## Missing AFL match result

Cloud Scheduler (`infrastructure/fantasy-production/scheduler.tf`) calls `/api/cron/afl-results` hourly at
:35 UTC. For every
AFL game in the PostgreSQL fixture (`AflMatch`) that started this calendar year (UTC) and whose scheduled end (start + 3
hours) was more than 6 hours ago, it looks for a current `AflMatchResult` row exactly as No Losers
scoring joins one: same season, round and two clubs in either order, read from each side's
`matchUid` (`src/server/etl/aflMatchJoinKey.ts`). Each game without one is logged as
`Missing AFL result: {home} v {away} ({match_uid}) …`, which reaches Sentry, and the run answers 500.
A stored current result in one of those rounds that no fixture game joins (so no player's stat row
either) is logged as `Unjoined AFL result: {matchUid} matches no fixture game …` and also answers 500:
its round waits on a result that is in fact stored, usually because Footywire's round label differs
from the fixture's. A missing result keeps alerting every hour until it is stored or the year ends
(owner decision 2026-11-15); Sentry groups the repeats for one game into one issue. The check itself writes nothing, but
the same run first stores the result of a Gauntlet that has been decided
([rules](../domain/tipping.md#the-result-is-final)); a failure there is logged as `Failed to announce the
{season} Gauntlet result` and answers 500, other seasons are still stored, and the next run tries again. It is not a Crons monitor
(billing), so a scheduler outage is silent; the waivers and scoring monitors cover the scheduler.

This is the tipping alert too. Tipping and the Gauntlet join results on the same key, so a match that
keeps the site-wide [Gauntlet](../domain/tipping.md#waiting-on-a-result) from being decided is one this
check names, whether or not any fantasy league uses it. The `match_uid` in the message
(`2026-R5-GEE-HAW`) gives the season and round.

What to do:

1. Look at the ETL logs (Cloud Run job `statly-etl`). No runs at all means the schedule is paused.
   - `AFL results fetch failed for {match_uid}`: a Footywire or fitzRoy failure, or a match Footywire lists
     in another round than the fixture does. Nothing was written. Each run looks for every started match
     with no result, however old, and tries a failed one alone every 10 minutes. If it never succeeds the
     run fails with `AFL results could not be stored for {match_uid}`.
   - `the requested matches are not posted yet`: Footywire has no score for the game. Go to step 3.
   - `Guard loop error`: usually the database could not be read.
   - `AFL results sweep failed`: the season sweep in the Monday and Thursday evening runs did not finish.
     That sweep is what finds a correction to a result older than 7 days; a newer one is re-read in each
     evening run (Thursday to Monday). More than 7 days after the last game start the sweep stops, so a
     later correction needs the hand run in step 2.
2. Re-run the ingest by hand from `etl/` with `DATABASE_URL` naming the fantasy database. For the
   season's last 18 matches: `npm run build && Rscript fetch_fw_results.R 2026 18 | node dist/processResultData.js`.
   Leave the count off to re-read the whole season (about 10 minutes, one page per match). Unchanged
   results are a no-op; a changed one (including a change back to an earlier score) supersedes the
   stored row, and the next hourly `/api/cron/scoring` run re-scores any No Losers round that used it.
   A failed re-score is logged as `Failed to re-score a No Losers round after an AFL result
correction` and the run answers 500. `FINAL_ROUND_RESULTS_UNJOINED` there means the corrected
   result no longer joins its game; the round keeps its FINAL scores until it does (see step 4). A
   round whose stats are unavailable is listed under `resultCorrections.pending` and retried each run.
   Once one has waited more than 12 hours after its correcting result arrived, it is `overdue`: the
   run answers 500 and logs it under `overdueResultCorrections` with the league, round and
   `correctedAt` (owner decision 2026-11-15). Find why the round cannot be recalculated (usually a
   lineup player whose stat row lost its identity link) and fix the data; the next run re-scores it.
3. If the ingest is healthy, look the game up in the AFL's own fixture. If it was postponed, leave it:
   the fixture takes the new start time. Record it as below only when the AFL has said that it was
   abandoned or cancelled and will not be replayed.
   A game abandoned without a result, or cancelled and never played, has no Footywire match page, so
   the ingest never records it and the fixture never marks it final. Its round then stalls in every
   league (`unavailable-stats`: its players have no stats), and the Gauntlet has no winner while a player
   who could still win has picked from it. Record it from `etl/` with `DATABASE_URL`
   naming the fantasy database, clubs as the fixture names them, home first (no hand SQL):
   `npm run record-abandoned -- --season 2026 --round 5 --home Geelong --away Hawthorn`.
   The Opening Round is `--round 0`. Add `--match-id {id}` if Footywire has a match id for it; otherwise the row's id is
   `abandoned-{matchUid}`. It writes one `ABANDONED` row (no scores, no margin), supersedes a stored
   result of the same game, and re-running it changes nothing. If Footywire posts a score for the game
   later, the next season sweep (step 1) replaces the record with it in the same way. From then on
   scoring reads the game as final and its players as did-not-play, so autosubs run and the next scoring run (hourly)
   finalizes the round. Tipping reads the row on the next page load: the match is void, and Gauntlet
   players who picked from it stay in with their club back. The fixture row itself is left alone: the fixture ingest may keep calling
   the game in progress, and that does not reopen the round. Only this command marks a game
   abandoned.
4. For `Unjoined AFL result`, compare the result's `matchUid` with the fixture game's `matchUid` in
   PostgreSQL `AflMatch`. A different round number means Footywire and the fixture disagree on the
   round; fix the source that is wrong and re-run the ingest.

## Web-vitals telemetry

Browsers post Core Web Vitals to `/api/analytics/performance`. The route validates, rate-limits, and
deduplicates each beacon, strips the query string from its URL, writes a structured JSON log line
(`Performance metric received`) for Cloud Logging, and answers `204` (`202` for duplicates). No
BullMQ queue, background worker, or Firestore collection is used, and no dashboard reads the
log lines yet. Cloudflare Web Analytics is planned but not installed.

## Settings only the owner can make

- **`SENTRY_DSN`** must be set where each process runs: Netlify (web app and crons, already used by the
  web app) and, at go-live, the Socket.IO and worker hosts. Without it nothing is sent and nothing
  fails. `SENTRY_DISABLED=true` turns it off; `SENTRY_ENVIRONMENT` names the environment for the
  socket and worker processes (default `NODE_ENV`).
- **Alert routing:** Sentry opens an issue for a failed or missed cron run and for each new error. Make
  sure the project's issue alert rule emails (or otherwise notifies) the owner, including for Crons
  issues (Sentry → Alerts, and each monitor's notification settings under Crons).
- **Billing:** three cron monitors. Check the Sentry plan's included monitor quota.

## Privacy

The socket and worker processes use the same `privateSentryDataCollection` as the web app (#1158): no
user info, cookies, headers, bodies, query data, queue job arguments or local variables, and no
tracing. Job failures send only the queue, job name, job id, attempt count and the league, season and
draft ids, never the job data.
