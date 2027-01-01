# Drafts and waivers

## Authority

The draft is a server-authoritative command system. Prisma owns draft configuration, order, picks,
queue/watchlist state, event/outbox records, and canonical roster projection. Socket.IO publishes
persisted results; it does not decide or store picks independently.

Every draft belongs to a league and to the league season it was created in (`Draft.seasonId`, the
league's active season), one draft per season. After the owner
[starts the next season](fantasy-model.md#starting-the-next-season) the league has no draft until a
commissioner sets one up, and no start time, so nothing starts it early. Draft slots stay as they were
last season until that draft is created, which shuffles them when the pick order is random (see
[Setting the order](#setting-the-order)). The league's draft is its active season's: readers go through
`src/server/draft/activeSeasonDraft.ts` (see [fantasy-model.md](fantasy-model.md#league-and-season-scope)),
and waiver priority seeds from the picks of that draft only. A commissioner creates and schedules it
from the league's Draft tab (`/leagues/<id>?tab=draft`); `POST /api/drafts` refuses a request
without a `leagueId` (400), so no draft creates its own league. Only the development tool
`/api/create-test-draft` does that. The tab offers the setup form only once the league's saved draft
settings have loaded, because creating the draft saves what the form shows; if they fail to load it
offers a retry instead. One header on that tab (`summariseDraft`) says whether the draft is not set
up, scheduled, live, paused or completed, and links to the room or, once it is done, the results.
A start time saved before the league has two drafters makes no draft yet: each successful join runs
setup convergence again (`convergeDraftSetupAfterJoin`), so the second team brings the draft with it.
A join makes none once that time has passed, because the worker could start it within seconds of the
league filling; the commissioner sets a new time. A failure there is logged and never fails the join.
Both ways of making a draft open its room at once (`lobbyStatus: 'COUNTDOWN'`). The room treats that
status as scheduled (`isDraftBeforeStart`), so the commissioner can still start early. The `/drafts`
hub lists the active season's draft of each league the viewer has an active team in
(`src/server/draft/readModels/memberLeagueDraftsReadModel.ts`, also behind `GET /api/drafts/list`),
each linking to its league's Draft tab. `/drafts/create` and `/drafts/settings` redirect to `/drafts`.

Key implementation boundaries:

- Live draft room route: `src/app/(app)/drafts/[id]/page.tsx`.
- Live room shell: `src/components/draft/UnifiedDraftRoom.tsx`.
- `src/server/draft/domain`: capacity, snake order, and draft rules.
- `src/server/draft/services`: application commands, readiness, scheduling, projections, and realtime
  publication.
- `src/server/draft/repository`: persisted read/write boundary.
- `src/app/api/drafts`: authenticated HTTP transport adapters.
- `src/server/rosters`: canonical roster capacity and projection.

## Pick flow

An accepted pick is persisted before it is broadcast. A pick command must:

1. authenticate the actor and authorize league/draft participation;
2. read the current persisted draft version and turn;
3. validate status, player availability, roster capacity, and pick authority;
4. commit the pick, next turn, roster projection, and event/outbox state in one
   `DraftRepository.transaction` Prisma transaction;
5. schedule or reconcile the next timer with an idempotent identity; and
6. publish or enqueue external effects only after commit, using the outbox retry/reconciliation path.

The pick that completes the draft writes every `LeagueRosterPlayer` row and seeds `WaiverPriority`
(`RosterProjectionService.projectDraftInTx`) in that same transaction. If the projection fails, the
final pick and the `COMPLETED` status roll back together, the draft stays `LIVE`, and the pick can be
retried.

The seed is reverse final-pick order: the member who made the last pick is priority 1. In a
Bloodsucker league the Bloodsucker, who has no picks, is seeded at 1 and the drafters follow from 2
(#1281, BR-15, BR-16). It stays pinned there: a win by the Bloodsucker leaves the order alone, a win
by anyone else sends that member to the end, and the first claim of a league with missing rows
renumbers the Bloodsucker back to 1 (`src/server/waivers/pinnedWaiverPriority.ts`).

Stale, duplicate, or concurrent commands must be rejected or converge to the same committed result.
Client success is never inferred from a local timer reaching zero or an optimistic row update.

A pick names the pick number it was made for (`expectedOverall`). The server refuses it with a 409
once the turn has moved on, so a late retry or a second tab cannot land the choice on the manager's
next pick; the same player resent for a pick the member already made returns that pick unchanged.

Every shared draft mutation also increments the draft-scoped event sequence and writes its sequenced
outbox record in the same transaction. Sequence values are never inferred from timestamps, Redis
ordering, or browser receipt order. Pre-v2 outbox rows with no sequence remain legacy history and are
not synthesized into the v2 stream.

## Snake order and availability

Snake order reverses the league member order on alternating rounds. Persisted overall pick, round,
slot, and member identifiers must agree; do not derive an alternative order only in the browser.

The order holds the drafting members only, in slots 1..n with no gaps, because a turn is found by
its slot. Every path that builds or rebuilds it (join, leave, draft creation, setup convergence, a
commissioner's change) writes it through `writeDraftOrder` (`src/server/draft/draftOrderWriter.ts`). In a Bloodsucker
league (BR-09) the Bloodsucker is never in the order: it takes membership `draftSlot` n+1, after the
drafters, which orders fixtures, tie-breaks and the dashboard but never picks. Picks, rounds and
readiness count the drafters only, so a 12-team Bloodsucker league snakes over 11 slots. Capacity
also reserves one roster for the Bloodsucker (BR-10): if the pool left after the draft cannot fill
it, readiness blocks the start with `bloodsucker_pool_shortage`. Before the draft starts, the commissioner can draw the Bloodsucker in the room; every client
replays the committed draw from the revision poll (#1286, see
[Bloodsucker screens](../product/league-competition-rules.md#bloodsucker-screens)). The Bloodsucker watches the draft
room without a turn.

A player is available only when the canonical league-scoped ownership and draft state allow the pick.
Roster projection after a pick must make that player unavailable to the next manager and to league
waiver/free-agent surfaces. Player identity aliases may be accepted for compatibility, but persisted
ownership uses the canonical ID.

### Setting the order

`LeagueSettings.pickOrder` is `RANDOM` by default. A random order is drawn on the server with
`crypto.randomInt` (`src/server/draft/domain/draftOrderPlacement.ts`) whichever path creates the
draft: the first settings save, a join or a Bloodsucker draw through setup convergence, or `POST /api/drafts`
without a submitted order. The Draft tab's setup form does submit one, the order it shows or, when
nobody pressed Randomise, one shuffled in the browser. A `MANUAL` league keeps its slot order. While the draft is `SCHEDULED`:

- A manager who joins takes an evenly random place in a random order, which keeps the whole order
  random without moving anyone else about, and goes last in a manual one. A manager who leaves closes
  the gap.
- Setup convergence places a missing drafter by the same rule and never reshuffles the rest.
- The league's managers see the order on the Draft tab's draft card and can move teams or press
  Randomise. Each change is `PUT /api/leagues/[id]/draft/order` with the draft id and either every
  drafter's member id (stored as `MANUAL`) or `randomise: true`, which the server draws (stored as
  `RANDOM`). It answers 409 when the draft is not the active season's, when it has started, or when
  the ids are not exactly the current drafters because a team joined or left. Each change writes a
  `LEAGUE_FORMAT_CHANGED` audit row with reason `DRAFT_ORDER_CHANGED` and the order before and after.
- Changing the pick order from manual to random in league settings redraws the order, with the same
  audit row. No other settings save touches it, and the form sends the pick order only when it was
  changed there, so a form opened before the order was set cannot redraw it.

Every one of these takes the League row lock that `startDraft` takes and checks the status after it,
so a draft that has started never has its order changed. `POST /api/drafts` takes it too and answers
409 when the submitted order does not name the league's current members. An open draft room is not
told about a new order before the start, as with joins and settings; it shows it on its next load.

### Pre-draft pick swaps

While a draft is `SCHEDULED`, a commissioner can swap equal numbers of round picks between two
drafting teams via `POST /api/leagues/[id]/draft/pick-trades` (or clear all swaps via
`DELETE /api/leagues/[id]/draft/pick-trades`). Overrides are stored in `DraftPickOwnership` keyed by
`(draftId, round, originalSlot) -> ownerMemberId` (absent rows default to the slot occupant in
`DraftOrder`), and every swap writes a `LEAGUE_FORMAT_CHANGED` audit row (`DRAFT_PICKS_TRADED` or
`DRAFT_PICKS_RESET`) under the League row lock. Because swaps require equal counts on both sides,
every drafting team retains the exact same total picks (`rosterSize + benchSize`). Changing the draft
order (or shrinking the roster below a swapped round before start) clears pre-draft pick swaps so
slot overrides never point at stale slots. `calculateDraftTurn`, `DraftProjectionService`, and
`buildDraftRoomSequence` all resolve pick ownership through `DraftPickOwnership`, so live turn
enforcement, auto-pick, roster projection, and the pick train reflect traded picks consistently.

### Keeper and dynasty retention

`LeagueSettings.keeperCount` (`0..22`, default `0` for redraft, configurable at league creation or in
draft settings before the draft starts) controls how many active players from the previous season's
final roster (`LeaguePriorRosterPlayer`, snapshotted during `startNextSeason` or imported pre-draft
by a commissioner via `POST /api/leagues/[id]/keepers` with audit reason `PRIOR_ROSTERS_IMPORTED`)
each drafting team may retain before the draft starts, optionally gated for non-commissioners by
`LeagueSettings.keeperLockAt`. Selections live in `LeagueKeeper` scoped to
`(leagueId, seasonId, memberId, playerId)` and are managed through `GET` and
`PUT /api/leagues/[id]/keepers` under the League row lock (`LEAGUE_FORMAT_CHANGED` audit row with
reason `KEEPERS_UPDATED`). When `startDraft` runs, each drafting team's locked keepers are
materialised as `Pick` rows (`isKeeper: true`) in that team's earliest owned pick slots (honouring
`DraftPickOwnership` swaps and positional roster limits), removed from all pre-draft queues, and
skipped automatically by `findNextUnfilledPick` / `buildNextDraftState` so the live draft opens on
the first unfilled pick and projects kept players straight onto each team's roster. A keeper who has
left the AFL list or fits no open spot is not placed; league activity then names the player and
the team. Until the draft starts, player lists show a kept player as that team's (`loadKeptPlayers`), not as a
free agent.

A coach who joins in place of one who left takes over that team's prior-season squad and any keepers
it had saved, and league activity says so (owner decision, 2026-12-27). `inheritDepartedSquad` does it
inside the join, under the League row lock. The squad of an imported team goes only to whoever claims
that team; any other squad goes to the next coach to join, longest departed first. A coach who comes
back to their own squad keeps it. `startNextSeason` also carries over the squad of a coach who deleted
their account mid-season, and a roster import takes from a waiting squad only the players it imports.
A squad nobody has taken when the draft starts goes into the player pool.

## Queue and watchlist

Queues and watchlists are user- and draft-scoped. Server commands validate membership, player identity,
duplicates, and visibility. Auto-pick has one rule for every league, as ESPN and Yahoo do it (owner
decision, 2026-12-12): the manager's queue in order, then the highest Statly Z player, skipping any
player the team can no longer fit. A player fits while one of the league's position limits for his
listed position (dual positions suit either) or a bench spot is still open, counting the team's
drafted players placed as well as they can be (`src/lib/draft/autoPickRosterFit.ts`). If
nobody left fits, it takes the first queued player, then the highest Statly Z player, so the draft
still finishes. There is no per-league auto-pick strategy; an older stored `strategy` is ignored.
Auto-pick records the same command path as a manual pick; it must not write a separate roster
shortcut. Drafting from the
watchlist takes the same two steps as the player grid's Select: the first press arms the pick and the
second confirms it. The player card and the comparison have the same two-step Draft button on the
coach's turn, and close once the pick is confirmed. In the room a manager reorders the queue by dragging a player's grip, or with the
up and down buttons in edit mode. The order being saved stays on screen until the save settles, and a
failed save falls back to the queue the server holds. A player's Queue button adds him or takes him
off, and presses made while a save is under way go in the next one (`useQueueChanges`). A watchlist
change that fails is undone and the room offers Try again. Taking off a watched player who has a note
asks first, because the note is deleted with the entry, and so does closing the player card with an
unsaved note. On the coach's turn the room sounds a footy siren, twice more at ten seconds left, and puts "Your pick" in
the tab title; the mute choice is remembered on that device. Shared room snapshots,
state broadcasts, and Pub/Sub events never contain queue contents or queue size. The authenticated
actor-scoped queue and watchlist APIs are the only browser hydration boundaries for that private
strategy. `DraftPrivateStateService` resolves the active draft member from the authenticated user;
transport payloads cannot select a member. Legacy `memberId` input is tolerated only for migration and
is ignored. Private responses are non-cacheable, and Prisma remains the only authority—local or
in-memory shadow stores must not restore stale strategy state.

Each private change also writes a `LobbyActivity` row. `pruneLobbyActivity`
(`src/server/draft/lobbyActivityRetention.ts`) deletes rows older than `LOBBY_ACTIVITY_RETENTION_DAYS`
(default 30, a whole number from 1 to 3650) across every league and season, since the table has no
league or season column. `/api/cron/prune-lobby` runs it synchronously and returns the real
`deleted` count, or 400 for an invalid retention. Cloud Scheduler
(`infrastructure/fantasy-production/scheduler.tf`) calls it
once a day at 17:30 UTC (owner decision, 2026-11-20); like every cron it does nothing in trades-only
mode. Picks live in `Pick` and are never pruned, so the draft history page is unaffected. By hand, `tsx Scripts/prune-lobby-activity.ts` only counts unless given `--apply`.

### Player research

Coaches research players in both the league's `Players` tab (`/leagues/<id>?tab=players`, promoted into
the primary pre-draft navigation alongside `Overview` and `Draft`) and the draft room (`PlayerGrid`).
Both read league-scoped `Statly Z` scores (`src/server/draft/readModels/draftPlayerReadModel.ts` and
`GET /api/leagues/[id]/players`), respecting the league's selected categories and `HIGH_WINS` or
`LOW_WINS` directions. Before the draft is complete the `Players` tab leaves out rostered players.
Once it is `COMPLETED` the tab lists every active player with who owns them
(`src/server/leagues/leaguePlayerResearchReadModel.ts`), an ownership filter that starts on everyone,
and the matching Add, Claim, Trade or View roster link in the player's drawer; the links are the ones
the player page's league availability uses. The draft room has its own route and still leaves out
drafted players. Each player carries up to three recent stored seasons (this year, last year, and
2 years ago) with per-game averages and season totals, year-over-year `Statly Z` change, club
transfers from `PlayerSeasonStat.club`, and fantasy lineup position changes from
`Player.previousPosition`. Both pool endpoints also enrich available players from `src/server/players/draftPoolIntelligence.ts`
with consensus `ADP` (from completed multi-round `Pick` history), active-league rostered percentage,
club home-and-away bye rounds from `AflMatch`, season `TOG%`, and matched Footywire injury diagnosis
and return ETA (`InjuryListEntry.injuryRaw` and `returnRaw`). In the client (`src/lib/players/positionalVorp.ts`),
`PlayerGrid` computes live positional `VORP` (Value Over Replacement Starter across the league's
`DEF`/`MID`/`RUC`/`FWD` starter counts and active punts) and Rank-vs-ADP value deltas, supports
filtering to avoid or target mid-season bye rounds (`R11`–`R16`), and flags 3+ mid-season bye stacks in
`DraftWatchlist` and `DraftQueue`. Coaches can also pin up to four targets into a side-by-side head-to-head
comparison drawer (`PlayerComparisonDrawer`, scoring category wins, ties, punted `Statly Z`, and
positional `VORP` across either per-game averages or season totals), expand round-by-round role splits
(`Full season`, vest-free `Full games >=50% TOG`, `From R13`, and `Last 5 games` with an interactive
`Exclude <50% TOG` toggle, volume-pooled `DE%`, and match `Statly Z` consistency from
`GET /api/players/[id]/matches`) inside `PlayerResearchDrawer`, and open player research directly from
their `DraftWatchlist` or `DraftQueue` rows. Coaches can tag targets privately with tier/fade labels
(`[Tier 1]`–`[Tier 3]`, `[Sleeper]`, `[Avoid]`) and free-text scouting notes stored in
`DraftWatchlist.notes` (preserving sequential `DraftWatchlist.priority` order), filter the grid to
hide or isolate `Avoid` players, export the active filtered/punted board to CSV, bulk-import a custom
ranked player list into `DraftQueue`, inspect a live 9-category squad build analyser (`SquadBuildAnalyzerPanel`)
across their drafted squad, pre-draft queue, or watchlist (showing positional fill, category strength/weakness,
mid-season bye distribution, and next-pick focus), and launch a league-matched practice mock draft
(`/drafts/practice?leagueId=<id>`) directly from the league `Players` tab, `Draft` tab, or pre-draft lobby.
That practice draft values players by the league's own categories, with a lowest-wins category counted in
reverse (`scorePracticePool`); with no league it keeps `PRACTICE_NINE_CATEGORIES`.
An unfinished practice draft and the last finished one are kept in the browser, so the first can be
resumed and the second's report opened again from setup.
Before a commissioner creates the active season's draft, the league
`Players` tab still serves the full multi-year research board; once the active season's draft exists
and is not `COMPLETED`, its Watchlist and Queue actions write to the same authenticated
`/api/drafts/[id]/watchlist` and `/api/drafts/[id]/pre-queue` endpoints as the draft room.

## Scheduling

A draft needs at least `MIN_LEAGUE_TEAMS` (4) teams to start (owner decision 2026-11-15). The Draft tab,
the readiness blocker `insufficient_members` and `DraftApplicationService.startDraft` all read that one
constant; `startDraft` is the one that binds, because the room button and the scheduled worker both
go through it. A draft that is already running is not affected.

The pick total is set again at the start, because teams join and leave after the draft room is made.
`startDraft` locks the League row, reads the draft order after the lock and works the total out from
it: a full roster for each team in the order (the Bloodsucker is never in it), capped by the active
player pool. It refuses to start when the order no longer matches the league's active
drafters (save the settings, or ask the commissioner to, so the order is rebuilt) or when there are
no players to draft. Saving league settings changes the total only while the draft is `SCHEDULED`; a
started draft keeps the total it started with.

The catalogue sync can still retire players while a draft runs, so the pool can run out before the
last planned pick. When an auto-pick finds no queued or active undrafted player, it ends the draft
where it stands instead of failing: the pick total drops to the picks already made, the draft becomes
`COMPLETED`, and the rosters and waiver priority are projected in the same transaction as a normal
last pick. The `draft:completed` outbox event carries no pick. Its payload has
`reason: 'PLAYER_POOL_EXHAUSTED'`, the pick the draft stopped on and `plannedTotalPicks`, the total it
started with. The pool is shared by every team, so none of the remaining picks could have been filled.

Draft start times are stored as instants with an explicit league timezone for display and scheduling.
The lobby-open and draft-start BullMQ jobs are keyed by draft id and carry it with the league id; the
worker acts on that draft only after checking it still belongs to the league and is `SCHEDULED`.
Rescheduling or cancelling replaces only that draft's jobs, never another draft's in the same league.
A start job without a draft id (enqueued before this keying) is refused and logged rather than
resolved to "the league's draft"; the worker start pass below still starts that draft at its saved start time.

Scheduled starts do not depend on BullMQ keeping a job. Every league settings save, after draft
setup convergence, queues the draft's start job for its start time when the draft is `SCHEDULED`
and the time is in the future, or removes its jobs when the time was cleared; a queue failure is
logged and never fails the save. On every reconciliation tick (30 seconds), each worker runs a
start pass before the pick-timer pass and without the timer lease
(`src/server/draft/services/DraftStartReconciler.ts`). It reads `SCHEDULED` drafts from Prisma,
queues the start job for one due before the next tick, and starts one whose start time has passed,
then arms its first pick timer. A refused start (for example too few teams) is logged and posted
once per start time to the league's Activity feed, the channel draft reminders use, as a
`DRAFT_START_REFUSED` system message that gives the reason and says the commissioner can fix it and
press Start or set a new time. The post is keyed by draft and start time, so workers that refuse
it one after another post it once, and a failed post is retried on the next tick. A refusal because the draft has already left
`SCHEDULED` is a lost race with another start, not a refusal, and is not posted. A draft may start late by itself only within 15 minutes of its start time; past that
it waits for the commissioner to press Start or set a new time (owner decision, 2026-12-12). A
start job re-reads `LeagueSettings.startAt` when it runs, and does nothing if the time was
cleared, moved more than 5 seconds later, or is more than 15 minutes past. The lobby job queues
the start job before publishing the opened lobby, so a failed publish cannot lose the start.
Creating a draft never sets `startedAt`; only the start does.

In production the worker runs only while a draft needs it. `/api/cron/draft-worker` starts it for a live
draft whose pick deadline is due within 15 minutes (or overdue within 60 minutes), or for a scheduled
draft with at least `MIN_LEAGUE_TEAMS` teams due within 15 minutes, and Start, Resume and an overdue
pick made by hand start it at once; it stops itself 10 minutes after the last one
([runbook](../runbooks/postgresql-cutover.md#turn-the-draft-worker-on-and-off)). Leagues may configure live pick clocks from 15 seconds to 10 minutes or slow-draft clocks from 30
minutes up to 24 hours (`MAX_PICK_SECONDS = 86400`); slow drafts display hour-aware countdowns,
support an optional automatic overnight quiet-hours window (`LeagueSettings.overnightPauseStartHour`
and `overnightPauseEndHour`, evaluated in `LeagueSettings.timeZone` by `src/lib/draftQuietHours.ts`
so `pickDeadlineAt` skips quiet hours and `pauseDraft`/`resumeDraft` preserve only active remaining
time), and wake the worker only once a pick enters the 15-minute lead window. The same route runs the
start pass itself every five minutes, so a league with too few teams still gets its
`DRAFT_START_REFUSED` post although no worker runs for it.

Draft structure (position limits and bench, draft type, pick order) can change only while the draft
is `SCHEDULED`; the league settings API refuses a change after that with 409
`DRAFT_STRUCTURE_LOCKED`. See [settings locks](../product/league-competition-rules.md#settings-locks).
Clock commands commit Prisma timing state and an outbox event without depending on Redis. Outbox
delivery and the worker's startup/periodic repair loop both reconcile the latest persisted LIVE clock
into an immutable, revision-addressed BullMQ job. They never schedule from stale event data. Missing
jobs are recreated, while older revision jobs may wake but must fail the worker's persisted-version
guard. Cron may wake reconciliation, but is not a second source of truth for turn expiry.

Pause, resume, commissioner intervention, and completion must cancel or replace stale timers. A late
timer job validates the current draft version and turn before doing anything.

### Draft reminders

Each reminder is a post in the league's Activity feed, and an email and a phone notification to each
coach. The commissioner's "Post draft reminders in league activity" checkbox is stored as
`Draft.remindersEnabled` (default on) when the draft is created. Cloud Scheduler
(`infrastructure/fantasy-production/scheduler.tf`) calls `/api/cron/reminders` hourly, and
`sendDueDraftReminders`
(`src/server/draft/draftReminders.ts`) posts at most two reminders for each `SCHEDULED` draft: one
when the start is within 24 hours and one when it is within 2 hours, so the second lands 1 to 2 hours
before. A draft scheduled under 2 hours out gets only the second. A league with a start time but no draft created yet gets none. The times come from
`LeagueSettings.startAt` at run time, so a rescheduled draft gets fresh reminders for its new start.
Each post is written in one transaction with a `DraftReminderDelivery` row (league, season, draft,
kind, start time); the row's unique key on draft, kind and start time means two overlapping runs post
once. A league whose post fails is retried by the next run while the reminder is still due, and the
route answers 500 with the failed league ids. The email and the phone notification
are queued after the post is saved and are best effort. A coach's own "Draft reminders" switch turns
those two off; it cannot mute the league-wide post. Like every cron, the function does nothing in
trades-only mode.

### Who manages the draft

Start, pause, resume and auto-picking an overdue pick belong to the league's managers: the owner and
co-commissioners, while each is an active member (`leagueManagerUserIds` in
`src/server/leagues/activeMembership.ts`, the same rule as `getLeagueMembershipAccess().canManage`).
The draft order does not grant or remove these rights, so a commissioner who is not in the order, such
as the Bloodsucker (#1279), keeps the controls and still never picks. The draft aggregate carries
`managerUserIds` for the server check, and the room snapshot and `GET /api/drafts/[id]` carry it so
the room shows the controls to the same users.

### Undoing a pick

A commissioner can take back the last pick while the draft is paused (`undoLastPick`,
`POST /api/drafts/[id]/undo-pick`). The request names the pick the commissioner saw, so a second click
or a pick made since is refused instead of taking back another. The pick row goes, the turn returns to
that team with a full clock, and the draft stays paused until a commissioner resumes it. Undoing again
takes back the pick before it. Kept players are not picks and stay. A completed draft cannot be paused,
so its last pick cannot be undone this way.

The same transaction writes the clock change, a `draft:pick-undone` outbox event, a `DRAFT_PICK_UNDONE`
audit row and a league post naming the commissioner, the team and the player, and it queues a phone
alert for that coach unless they undid it themselves. Rooms load the board again on the event, or when
the turn goes back. The player returns to the pool, but not to the queues the pick removed them from.

### Live clock contract

Prisma `pickStartedAt`, `pickDeadlineAt`, `pausedRemainingSeconds`, and `schedulingVersion` are the
durable clock state. BullMQ is a wake-up mechanism: an expiry job must pass its scheduling version and
`requireExpired` guard into the transactional auto-pick command. Socket.IO must not run a second
countdown or accept a client request to start one.

`POST /api/drafts/[id]/auto-pick` is a manager's way to make an overdue pick when no expiry job made
it. Its JSON body must carry `expectedSchedulingVersion` (the clock revision the room is showing), and
the route always passes `requireExpired: true`, so it answers 400 without the version, 409 when the
clock has not run out or the draft has moved on, and 403 for anyone who does not manage the draft.

The clock always auto-picks when it runs out, as ESPN and Yahoo do (owner decision, 2026-12-13), so an
absent manager never stalls the draft. There is no league setting to turn it off, and every live clock
gets an expiry job. The one limit is an outage of more than an hour: a clock that far overdue no longer
starts a worker, so the draft waits for someone to make the overdue pick or press Resume. A late or
missing worker does not turn the deadline into extra time: a manual pick
that arrives after the deadline is not saved. The server makes the auto-pick for that turn instead,
through the same `autoPick` command and scheduling-version fence the expiry job uses, and answers 409
"Your pick window closed and the pick was made for you." The route publishes the committed auto-pick.
If the expiry job or a commissioner made the pick first, the manual pick gets their conflict instead,
never a second pick. Whether the deadline has passed is decided by the database clock (`now()` in the
pick transaction, `DraftRepository.isPickDeadlinePassed`), for both the late manual pick and the expiry
auto-pick, so a web host and a worker host whose clocks disagree cannot both think they won. A manual pick needs an open roster spot for the player, checked the same way as
auto-pick (`createAutoPickRosterFit`), and the bench counts as open, so a full position does not block
a pick while the bench has room. Without a spot the pick is refused with a 400 that names the position,
such as "No open roster spot for a midfield player". The web draft room, the
practice draft and the app make the same check, so such a player's button is off and reads "No spot". A resent pick the server already saved is replayed
before this check. An expiry job can lose a race to a pause, a manual pick or the
final pick. The auto-pick command checks the scheduling version first, so a stale job gets
`conflict:Draft scheduling changed`, and the worker logs any `conflict:` result as a skip instead of
failing and retrying the job. The exception is `conflict:Pick clock has not expired`: the job fired
on the worker's clock but the database clock had not reached the deadline, so the job fails and
BullMQ retries it.

`clockDurationSeconds` is captured for the current turn and is immutable for that scheduling revision.
Changing league settings affects a later turn; it cannot stretch or reset the clock already on the
clock. The overnight pause, and the time zone it is read in, move the deadline of a slow clock, so
changing either is refused with `DRAFT_CLOCK_RUNNING` while the draft is `LIVE`: pause it first. A LIVE clock is valid only when it has a positive captured duration, start, deadline, no paused
remainder, and a deadline at or after its start. Durable convergence repairs malformed legacy anchors
with a compare-and-swap transition, increments the scheduling revision, and writes a
`draft:clock-repaired` outbox intent. If another process wins, the loser reloads the winner rather than
applying a second repair.

HTTP hydration and Socket.IO reconnects expose the same discriminated clock payload:

- `LIVE` includes an absolute persisted start and deadline;
- `PAUSED` includes the persisted remaining seconds;
- non-running states carry no synthetic deadline; and
- every payload includes the scheduling revision and a server-time anchor.

The browser interpolates a LIVE deadline once per second for display. Missing clock anchors render as
syncing, local zero renders as finalizing, and neither state initiates an auto-pick. Fifteen seconds
after the deadline (`OVERDUE_GRACE_MS`) with the same pick still current, the clock shows "Pick
overdue": the manager on the clock reads "Your time ran out. Picking now gives you your auto-pick: your
queue first, then the best-rated player who fits." while the room would take their pick, a manager gets "Make the pick now",
which calls the auto-pick route and then reads the board back from the database, and everyone else is
told the commissioner can make it. The board may be
out of date while a resync is pending, or while the live socket is not `connected` and no database read
(a snapshot or the 5-second persisted-pick poll) has landed in the last two poll intervals. Then the
room treats the clock anchors as missing, so the clock renders as syncing rather than counting, and it
disables Select and Draft with the reason "Reconnecting. Picks are paused until the board is up to
date." A room kept current by those reads stays pickable without the socket: the server still rejects
an out-of-turn or taken pick. The server clock is unaffected and keeps running. Pause freezes the
persisted remainder. A reconnect snapshot is applied by revision without clearing an already hydrated
player catalogue, then events after the snapshot boundary are replayed. Revision gaps force a fresh
persisted snapshot.

## Reconnect and recovery

On direct load, refresh, or reconnect, the client buffers v2 events, requests an authenticated
generation-scoped baseline, and atomically applies the persisted snapshot, contiguous replay, and live
suffix. Gaps trigger resynchronization; exact duplicates are ignored; conflicting duplicates are
rejected. A generation that loses to navigation, retry, disconnect, or v1 fallback cannot later commit
its acknowledgement. Current turn, drafted players, roster projection, queue state, and readiness must
converge without relying on the previously open tab.

Persisted reconciliation remains active in both LIVE and PAUSED states so a missed resume event cannot
strand the room on a frozen clock. Without the socket, a SCHEDULED room also reads the draft back every 15
seconds, in the background, so a start made elsewhere reaches it. A v2 room whose socket dropped
accepts a database snapshot, so a pending resync can clear. While live updates keep failing (five failed
attempts in a row, a handshake refused after a token refresh, or realtime switched off), the room says
"Live updates are down" with a "Reload to reconnect" button, and adds that picks still work only while
the board is current. Because shared snapshots omit private strategy state, every winning
socket baseline also refreshes the authenticated member's queue and watchlist through scoped HTTP
routes. Hydration requests are generation-ordered and cancellable: an older response cannot overwrite
a newer reconnect, visibility refresh, or successful mutation.

Recovery is snapshot-relative, not full event sourcing. The snapshot establishes sequence `S`; replay
captures a fixed head `H` and returns only persisted events in `(S, H]`; the buffered socket stream
continues at `H + 1`. An absent row, unsupported event, invalid payload, cursor ahead of the durable
head, or incomplete replay requires another authoritative snapshot rather than a partial commit.

## Waivers

Waiver ownership is league-scoped and derived from canonical roster/player identity. A draft pick or
roster mutation must update the same ownership boundary used to calculate availability. Availability
and waiver priority are read from Prisma only; Firestore keeps no ownership, availability or priority
copy. Each league's Waivers tab reads a member's claims, FAAB balance and activity feed
from Prisma. Its player list leaves out only rostered players: a waiver-only player (a pending claim,
or a drop since the last run or still inside its waiver period; see `docs/domain/fantasy-model.md`)
is listed and claimable there, because free-agent Add refuses him. Free-agent Add also refuses (409)
a player whose AFL game has started in the round in progress, until the round ends, and refuses (503)
when match timing cannot be read (see [league competition rules](../product/league-competition-rules.md)).
The list runs best Statly Z first. A player with no stats in the league's categories has no score: he
comes after everyone who has one, and the table says "No stats" (`src/lib/waivers/freeAgentOrder.ts`).
A player page's claim link fills the claim form once; after that the coach's own choice, Cancel or a
finished claim stands.
The list's search runs on the server over every available player. A failed search says so and offers a
retry, never "no free agents match", and an older answer never replaces a newer one. The league overview
does the same for its trade offers, waiver bids and matchup: a part that did not load says so on its
own, and the rest of the overview still shows.
On a full roster, free-agent Add is "add and drop": `POST /api/leagues/[id]/roster/add` without a
`dropPlayerId` refuses with 422 `ROSTER_FULL` and `details.dropCandidates` (the manager's players
whose game has not started this round), and the player page offers them in a drop picker, with a
link to My Team. With `dropPlayerId`, `src/server/rosters/freeAgentAdd.ts` drops that player and
adds the free agent in one transaction under the League row lock, the lock plain drops and bites
take: the drop player must be on the caller's roster in this league (409
`DROP_PLAYER_NOT_ON_ROSTER`) and his game must not have started (409 `DROP_PLAYER_LOCKED`). The drop
goes through `src/server/rosters/rosterDrop.ts`, shared with the plain drop route, so it gets the
same lineup cleanup and 24-hour waiver hold. A refused add drops nothing, and the response reports
the drop that committed (`dropped`). `/waivers`, linked from the main navigation and the dashboard, redirects to that tab for
the requested league (`?league=`) or the viewer's most recently joined one, and to the dashboard when
the viewer has no league. `/rosters` does the same for the league's Roster tab; it no longer reads
Firestore free agents or offers its own claim buttons.
Processed claims (won or lost) are published as `WAIVER_SUCCESSFUL` and `WAIVER_FAILED` system messages
in the league's social Activity channel; submitted and cancelled claims, and their bids, stay private.
Free-agent adds, plain drops and completed trades are published there too (`FREE_AGENT_ADDED`,
`PLAYER_DROPPED`, `TRADE_COMPLETED`, `src/server/rosters/rosterMoveActivity.ts`). Each post is written
in the transaction that moves the players, so a retry that moves nobody posts nothing. A trade is
published when it completes, never when it is offered, and without its note or votes.
A failed claim keeps its reason (`TeamAction.details.failureReason`, written as it is rejected), which
its owner reads in My claims; a claim rejected before this was stored shows none.
The commissioner's Waivers tab has "Process due claims", which calls
`POST /api/leagues/[id]/waivers/process`. It settles the claims due by now, and any other pending claim
on the same players, as the daily run does; every other claim waits.

Waiver state is season-scoped (2026-11-08). Claims and drops (`TeamAction`) and each member's priority
and FAAB balance (`WaiverPriority`, one row per member per season) carry the season they were created
in. Every waiver read and write is filtered to the league's active season, so a claim from an earlier
season never shows, settles or holds a player, and balances start again in a new season. Starting the
next season cancels the claims and drop holds still pending in the old one. Submitting a claim takes
the League row lock and checks the transaction window again under it, so a claim racing the rollover
either commits first and is cancelled by it, or is refused (409); a league another writer holds for
more than 8 seconds answers 503. The waiver run settles only claims of the season that is active once
it holds that lock.

A coach can change their own pending claims on the Waivers tab through
`POST /api/leagues/[id]/waivers/update`: who a claim drops, and in a rolling priority league the order
their claims are taken in (`details.priority`; a new claim goes last). In a FAAB league the higher bid
is taken first. A change keeps the claim's bid and the run that decides it. It takes the League row
lock, writes only claims still pending, and is refused (409) while a waiver run holds its lease, since
the run has already read the claims, and when the order sent is not exactly the pending claims. A
commissioner can cancel another coach's claim but not change it.

Claims validate membership, league settings, player availability, optional drop ownership, roster
capacity, and priority/FAAB rules at the server boundary. Roster capacity is the league's
`rosterSize` plus `benchSize`, the same total the draft fills (`src/server/rosters/rosterCapacity.ts`,
shared with trades), so a team with a full drafted roster can still claim with a drop. Only an active
member can submit a claim, and a pending claim whose member has since been removed from the league is
rejected at settlement ("Team no longer active"), which releases its bid. Submit refuses, before
storing the claim or reserving a bid: a drop player who is not on the member's roster in that league
(409), a claim that would not fit the roster without a drop (409), a second pending claim this season
by the same member for the same player (409), and a bid that is not a whole number (400). Roster fit
uses the same `checkClaimFitsRoster` helper settlement uses
(`src/server/waivers/WaiverProcessingService.ts`), and settlement checks again because the roster can
change while a claim waits. At settlement a claim whose drop player's AFL game has started in the
round in progress fails ("<name>'s game has started; he can be moved after the round ends."), with no
debit and no roster change; submit does not refuse it, because the claim may settle after the round
ends. A run reads match timing for every claimed and dropped player once, before any claim settles,
and reads the active players' identity groups once too, outside the League row lock. If match timing
cannot be read the run stops and every claim stays pending. A settled drop also
removes the player from the member's unlocked lineups from the round in progress onward, and from an
earlier round still open if his match there has not started (see
[league competition rules](../product/league-competition-rules.md#earlier-rounds-still-open)). The duplicate check runs after the submit locks the member's waiver
priority row, so two identical submits at once store one claim. Processing must be deterministic and
safe to retry; failures do not partially assign the same player to multiple teams.
The submit route returns the claim it stored (id, canonical player, drop player, bid). The Waivers tab
waits for it: it confirms only that stored claim, and on a refusal keeps the bid and shows the server's
reason. In a FAAB league, FAAB remaining shows a loading state until the first waiver snapshot answers,
and "Unavailable" when the balance (or, after a failed first load, the league's settings) did not load;
bids are refused while the balance is loading or unavailable, rather than standing in the league budget.
In a rolling-priority league (no budget), the waiver wire hides the FAAB bid field and shows the
member's current waiver priority (`WaiverPriority.priority`, or "Not set" before priority is seeded) and
pending claim count. The league overview follows the same split: a FAAB league shows "FAAB bidding" and
the viewer's own balance, never another team's.

Waiver settings live in Prisma's `LeagueSettings`. A league uses FAAB when `faabBudget` is set (each
member's budget); otherwise it uses rolling priority order. `waiverRule` has one value, `ROLLING`: the
old weekly rule never reset anything and was removed on 2026-12-12 (owner decision), with every league
moved to `ROLLING`. The settings API ignores an incoming `waiverRule`, so an old client that still
sends the weekly value is saved as rolling. Commissioners set or clear the
budget through the league settings API (`waiver.faabBudget`: a whole number of at least 1, or
`null`). The minimum bid is 1 and the waiver period is 24 hours. A claim falls due when its own waiver period ends, but claims on one player compete together: when any claim on a player is due, every pending claim on that player is settled at that run by priority or bid, so a claim made a few hours earlier cannot win only because it fell due a day sooner. The waivers page shows that run as the claim's decision day (`loadClaimDecisionTimes`), and shows no day once the run has passed and the claim is held over. Free-agent search, position and order are applied on the server to every available player before paging, so page one holds the best of the whole pool. The budget is locked once the active season has any waiver
claim, because members' balances are derived from it when a claim first touches them. Firestore holds no waiver settings.

### Concurrent writers

PostgreSQL runs writers concurrently, so budget and pick state are written as guarded updates rather
than values read earlier and written back. A FAAB reservation increments the reserved total first and
then checks it against the balance, rolling back when it is over. A FAAB debit is a decrement guarded
by the balance, so two debits both apply or the second is refused. Waiver transactions stay at READ
COMMITTED; draft transactions run at Serializable and retry serialization failures. A pick that hits a
unique key is re-read outside the aborted transaction: it is replayed as idempotent only when the slot
holds the player that call sent, and refused otherwise. Two first claims in a league can both create
priority rows; the second keeps the first's rows, but the two members can end up sharing a priority
number, because priority is not unique. That is accepted. Waivers run automatically once a day, at 6 am Melbourne time: Cloud Scheduler (`infrastructure/fantasy-production/scheduler.tf`) calls
`/api/cron/waivers` hourly, and each call settles the claims that were due by the latest 6 am
Melbourne run, so the time holds through daylight saving. The tick in the 6 am hour does the day's
run; later ticks that day retry what it left, and a claim that falls due after 6 am waits for the
next day's run. Leagues are processed one at a time, the league with the oldest due claim first. A
league whose run throws keeps its claims pending and the others still run, but the route then
answers HTTP 500 with the failed league ids and logs an error, so the scheduler records a failed
run; the next tick retries it, so a league busy being scored at 6 am is settled within the hour
after. A call stops starting leagues after 20 seconds, inside the scheduler's timeout, and lists
the leagues it left in `deferredLeagueIds` for the next tick. A second
scheduled function calls `/api/cron/bloodsucker` every 5 minutes; for now it only closes Bloodsucker
exclusive windows that are due and auto-fills the Bloodsucker's roster (#1280), under the League row
lock, and it too answers HTTP 500 with the failed league ids. A draft that completes with no window
left closes it at once instead of waiting for that run. Only one waiver processing run per league proceeds at a
time: it holds a lease in `League.waiverRunStartedAt`, and a second run is refused as already running
(HTTP 409) rather than debiting and awarding the same claims again. A run that dies releases the
lease implicitly after 15 minutes. Each claim settles in one transaction: it is taken only while still
`PENDING`, then the roster check, the FAAB debit, the roster change, the pending-bid release and the
priority advance commit together. The settlement first takes the League row lock, so it serialises with
the other League-row writers (the Bloodsucker window close, bites, round scoring). It waits up to 20
seconds for the row in a transaction that lasts 45, because scoring can hold it for 30; a league still
busy ends the run with `LeagueBusyError`, the claim stays `PENDING` and the next run settles it. The drop must
remove exactly one row and the add is a create, never an upsert: a drop player or an added player
that another writer moved mid-settlement rolls the claim back to `PENDING` instead of taking a player
from its new owner (#1281, edge case E3). The roster check comes before the debit, so a claim that cannot be
awarded is never charged. A run that dies part way leaves the claim untouched for the next run to
settle once, and an unexpected error ends the run rather than settling later claims ahead of it.
The Firestore claim projection and activity are written after the commit and cannot change an outcome.
`tests/integration/postgresConcurrency.test.ts` exercises each of these races, and a run that dies
after the debit, against PostgreSQL.

## Reliability verification

For affected flows, verify:

- direct load, refresh, reconnect, sequence gap, and duplicate event handling;
- manual pick, queue/auto-pick, pause/resume, completion, and stale timer rejection;
- concurrent pick attempts and server error recovery;
- roster capacity and projection after every accepted pick; and
- drafted/owned player removal from waiver and free-agent availability.

Use `.agents/skills/draft-reliability-loop/SKILL.md` for the focused recurring workflow.
