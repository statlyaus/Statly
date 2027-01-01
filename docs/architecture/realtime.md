# Realtime delivery

## Ownership

Socket.IO transports live draft, trade and social updates. Redis supplies multi-process Pub/Sub and ephemeral
coordination. Neither owns durable fantasy state.

Draft commands are accepted only through the server application boundary. That boundary authenticates
the actor, checks league membership and pick authority, writes the command result and outbox/event state
through Prisma, and then publishes realtime notification. A successful socket emission without a
successful persisted command is not a successful pick.

League trade threads and social channels use the same outbox pattern. `tradeService` writes a
`LeagueTradeOutboxEvent` row in the transaction that records each trade event, so the row is the
persisted fact. The Socket.IO process drains that outbox on the same tick as the social outbox
(`server/leagues/trades/tradePublisher.ts`) and emits one `trade:update` event per row to the league
season's social room, the room `social:join` admits after a membership check. The Trade Centre renders its
snapshot from Prisma on the server, so on each `trade:update` for its league, and again after a
reconnect, it refreshes that snapshot rather than patching browser state.

The daily cron (`/api/cron/daily`, `server/outbox/outboxRetention.ts`) deletes trade outbox rows older
than 7 days whatever their status (nothing reads one after it is announced, and nothing drains the
outbox on Netlify) and logs an error for rows of either outbox at the 8-attempt retry limit. Social
outbox rows are kept: they also back unread counts, channel sequences and read positions.

A private trade stage (`trade:proposed`, `trade:countered`, `trade:declined`, `trade:withdrawn`,
`trade:expired`) reaches only the two teams in the trade, read from the thread in the database
(`src/server/leagues/trades/tradeAudience.ts`). So does `trade:invalidated` for an offer that was
never accepted, since the league never saw it. Acceptance into review, vetoes, rulings, completion and
the invalidation of a trade already in review stay league-wide (owner decision 2026-11-15).

League chat polls every 10 seconds while no live room is delivering, and sends over HTTP, so a lost
Socket.IO connection alone shows the coach nothing. The chat pop-up says "Reconnecting…" only when
its unread summary request gets no answer or a server error, and "Offline" when the browser is offline
(`useSocialWidgetUnread`). It asks every 30 seconds while the room is down, so the words can lag.

The Trade Centre catches up like league chat (`useTradeCentreLiveRefresh`). While no live room is
delivering (no Socket.IO process, a disconnected socket, or a join the server never answers), it
requests `GET /api/leagues/<id>/trades/revision` every 10 seconds while the tab is visible and
refreshes only when the revision changed. The revision covers only the threads in the viewer's own
views (thread count, plus the count and latest time of their events), so another pair's private offer
never changes it. Each snapshot carries the revision it was read at, read before the rest of the
snapshot, so a change that lands mid-read costs one extra refresh rather than being missed.

League chat, the unread badge and the Trade Centre share that one room, and `social:leave` removes
the socket from it for all of them. The browser therefore joins through one counted subscription
per socket and league (`components/league/social/leagueSocialRoom.ts`): the first screen joins, the
last one to go leaves, and each reports `live` again after a reconnect, which is its cue to resync.
Closing chat cannot silence trade updates.

### League social catch-up

`socialCommands` writes a `SocialOutboxEvent` row in the transaction of each social write (chat
message, post, reply, moderation action). The Socket.IO process drains that outbox
(`server/leagues/social/socialPublisher.ts`) and emits `social:*` envelopes to
`social:league:<leagueId>:season:<seasonId>`, the room `social:join` admits after a membership check
(see [Room names](#room-names)). The browser hook
(`useLeagueSocial`) loads the REST snapshot first, applies sequenced envelopes, and resyncs after each
reconnect once the room is rejoined.

A chat event carries its conversation (`SocialOutboxEvent.conversationId`, the envelope's
`conversationId`). A DM's or group's event reaches only the sockets of that conversation's current
members, read from `SocialConversationMember` at delivery (`privateConversationAudience`), never
taken from the envelope; league chat and conversation-less events go to the whole league season
room. League chat reads, its latest sequence and its read position ignore DM and group rows. The
summary's `unread.chat` is league chat only; `unread.conversations` counts each unmuted DM's and
group's new messages after the member's own read position, and the chat badges show the sum. The
summary also carries `leagueConversationId`, read and never created (the first league message
creates it). It is one SQL statement (`getLeagueSocialSummary`), access rules included, because every
open tab asks for it again on every event; a caller it cannot answer goes to
`requireLeagueSocialAccess`, which refuses them or sets up the season. The hook ignores a `social:message`, `social:moderation` or `social:read-state`
envelope whose `conversationId` names another conversation; while `leagueConversationId` is still
null, an envelope that names one triggers a resync instead of being applied.

While no live room is delivering (no Socket.IO process, a disconnected socket, or a join the server
never answers), the hook requests `/summary` every 10 seconds while the tab is visible and reloads
the snapshot only when a channel's latest sequence advanced or the season changed. An unanswered join is "realtime
unavailable", not an authorization failure; only a refused join shows one. Until the Socket.IO
process runs in production, this poll is the only delivery path on the Netlify deployment.

A resync reads the latest page (50 messages). When that page has older messages behind it and
shares none with the list on screen, more arrived than one page holds: the page replaces the list
(keeping anything newer that realtime already delivered) and "Load earlier" pages back from it,
rather than merging and hiding a gap in the middle of the conversation. The outbox sequence is
shared by every league, so the browser cannot detect a gap from sequence numbers alone.

When the latest page does overlap the list, the resync also reads back through earlier pages, four
pages in all at most, until every chat message on screen has been read again, so an edit or removal
made while the connection was down shows on any of them. Messages older than those four pages leave the
screen, and "Load earlier" continues from there. The server's version of an item wins unless that item changed on screen
after the resync began (a realtime event, or the coach's own action), which is newer.

The unread badge (`LeagueSocialWidget`) joins the room itself, so it is live before chat is first
opened, and requests `/summary` every 30 seconds while no live room is delivering. The chat
button counts league chat plus the member's DMs and groups; Posts (the message board) and Activity have their own items and
badges in the league menu, and each opens the league social page on its one view
(`/leagues/<id>/social`, `?view=board`, `?view=activity`). Unread counts are new content only (`social:message`, `social:activity`, `social:post`, `social:reply`); edits,
removals and read receipts are in the same outbox but are never unread. A `social:read-state`
event is delivered only to the sockets of the member it belongs to, and each event costs one
membership lookup per member, not per socket.

Every social write (anything but GET) counts against one per-member, per-league ceiling of 120 a
minute in `withLeagueSocialRoute`, so edits, deletes, read receipts and preferences are never
unlimited; routes that create content keep their own stricter limits. Social text has invisible and
bidirectional-override characters removed before it is validated, so a message cannot be blank or
read differently from what was typed. A mute or unmute commits with a `social:moderation` event that
names nobody, which is how the muted member's open screens learn they can no longer send.

A coach reacts to a chat message with one of six emoji (`SOCIAL_REACTIONS`) through
`PUT /social/messages/<id>/reactions`, which needs what sending a message in that conversation needs.
Reactions are `SocialMessageReaction` rows. Only a page of messages carries them, without those of
coaches the reader has blocked; a message sent, edited or delivered live leaves them out, which means
unchanged. Each change is one `social:reaction` event naming who reacted as its `author`, so live
delivery skips anyone who has blocked them. It is never unread, and it advances the chat sequence, so a
polling screen reloads. The phone app does not show reactions yet.

League chat and direct messages show a sent message at once (`useUnsentMessages`). Each conversation's
messages go one at a time, in order. One that fails stays in the list with its reason until the coach
tries again or discards it, is kept in the browser across a reload, and keeps its idempotency key, so
trying again never posts it twice.

A member can edit and delete their own chat message (`PATCH` and `DELETE` on
`/social/messages/<id>`; the author check is in `socialCommands`). Both publish `social:moderation`
carrying the whole message, which other browsers apply in place, recomputing whose message it is;
any other moderation event (posts, replies, restores, mutes) reloads the snapshot. A changed reply is
also applied to its discussion if that is open, since the snapshot has no replies.

A member can edit and delete their own posts and replies in the same way (`PATCH` and `DELETE` on
`/social/posts/<id>` and `/social/replies/<id>`). A lock stops new replies only: what is already
there can still be corrected or deleted by its author. A muted member can delete but not edit.

Every path that finds a chat message by its id checks its conversation
(`requireMessageConversationAccess` in `socialConversations`). A league chat message (or one with
no conversation) is open to every member. A DM's or group's message exists only for its current
members: anyone else gets `NOT_FOUND` from edit, delete, report and restore, so an outsider cannot
learn it exists or take its retained copy through a report. Editing, or the author deleting, a DM
message is refused (`FORBIDDEN`, "This coach has left the league") once the other coach's league
membership is inactive; the DM stays readable. A commissioner who did not write a DM or group
message can remove it only while an open report on it exists, and moderation never restores one. A
coach in the conversation who may not remove a message is refused with the reason (`FORBIDDEN`).
Reporting the same content again while the member's first report is open returns that report. An
author whose league membership is inactive shows as "Former member".

The league's managers (owner and co-commissioners) review open reports at
`/leagues/<id>/social/reports`, served by `GET /social/reports` and `POST /social/reports/resolve`
(`socialReports`). All open reports on one message, post, reply or coach make one case. It shows the text
each report retained, never the conversation id or any other message; a report with no retained copy
falls back to that one live item. A manager never sees a case about something they wrote, and
resolving one answers `NOT_FOUND`; if no other manager exists the case stays open and the server logs
the report ids. Resolving closes the open reports first and then removes the content, or leaves it
up, in one transaction: a second manager gets `CONFLICT`, and so does a removal of something already
taken down, which leaves the report open to dismiss. A manager removing content directly closes its
open reports too; an author deleting their own does not. No event announces a report. The top-bar
bell counts the cases for managers each time it loads (on each new page, on opening the bell, and
when the tab becomes visible again).

Direct messages have their own routes under `/social/conversations`, served by
`socialConversationCommands` and `socialConversationQueries`. `GET` lists league chat and the
member's DMs. `POST /direct` sends a message to a coach by league member id; the first one creates
the DM, both member rows and the message in one transaction, so no route makes an empty DM, and two
coaches writing first at the same moment still get one DM through its unique key. `GET` and `POST`
on `/<conversationId>/messages` read and send by conversation id, and `POST /<conversationId>/read`
and `/<conversationId>/hide` move the read position and hide the DM. Each route finds the
conversation in the league's active season, so an earlier season's DM is `NOT_FOUND`, then applies
`requireMessageConversationAccess`: reading needs a current member row, sending also needs the other
coach to be an active member of the league. A DM opens only with another active coach of the same
league. League chat's id works on the same routes and goes through the league chat commands; it
cannot be hidden.

Hiding a DM sets the coach's `leftAt`, which takes it out of their list, their unread badge and its
realtime audience, and makes its messages `NOT_FOUND` to them. When either coach sends, or the DM is
opened again, both rows' `leftAt` is cleared in the same transaction, before the message's event is
queued, so both coaches receive it. `POST /direct/open` with `{ memberId }` opens the existing DM
with that coach (hidden or not, and read-only if they have left) and returns its `conversationId`,
so the new message picker can show the history first; with no DM yet it returns null and creates
nothing. It counts only against the social write ceiling, not the `message` limit. A coach who rejoins the league
gets their old member row back (`memberCommands`), so their DMs from this season come back as they
were.

A DM's read position is the coach's `SocialConversationMember.lastReadSequence`. `POST /read` only
moves it forward (an older sequence changes nothing; one from another conversation is refused) and
queues a `social:read-state` event carrying the `conversationId`, which reaches the reader's own
sockets only. Each row of the conversation list carries `latestSequence` and `latestActivityAt`, the
newest outbox event of that conversation other than read receipts, and the list carries the highest
`latestSequence` of all. The 10-second poll compares that one number with the last it saw and
reloads only when it moved. A read receipt never moves it, so a poll never learns that the other
coach has read a message. The browser marks the open thread read when a message from the other coach
arrives in it, only while the direct messages panel is showing. A reload keeps earlier history the
coach has loaded, and an edit, delete or removal of a DM message changes that thread only. DM sends
count against the same `message` limit as league chat (20 a minute). A DM message's idempotency key is stored behind the season and the DM's key, and the
conversation is part of the request hash, so one client key used in two DMs sends two messages and
a retry by member id or by conversation id returns the first result.

Chat GIFs persist only the GIPHY id (`SocialMessage.giphyId`); the browser resolves renditions with
the public `NEXT_PUBLIC_GIPHY_WEB_SDK_KEY`, and the GIF picker is hidden while that key is unset.
GIPHY's API terms forbid caching or proxying media URLs, so the server stores none. Coaches can send
GIFs in league chat and in direct messages. A beta key is limited to 100 calls per hour shared by
every member, and each member's browser makes its own calls. GIFs that a chat shows together load in
one call (`loadGiphyGif`). Opening the picker, each search, each "Load more GIFs" and each GIF that
arrives while the chat is open cost one more. Past the limit a GIF shows as a link to GIPHY. Raising
the limit needs a GIPHY-approved key, which GIPHY prices on application. The production build takes
the key from the GitHub repository variable of the same name.

### Reports, blocks and refused words

Each new report also queues one email to Statly's moderators (`moderationReportEmail`), so someone
outside the league sees it. It goes to `MODERATION_EMAIL`, or the published contact address when that
is unset. `NotificationDelivery.userId` must name a user, so the row hangs off the reporter with event
type `MODERATION_REPORT`, and `emailDispatcher` sends that type to the moderation address: never to the
reporter, never with an unsubscribe link, and never skipped for being old. The email holds the reason,
the reporter's note, up to 1,000 characters of the reported text, the author's team and account id, and
the league and report ids. It leaves out the reporter's name and the rest of a private conversation. It
is queued after the report commits, and a failure is logged and never fails the report.

A coach can be reported as well as what they wrote (`contentType` `member`, `contentId` the league
member id). The report keeps their team name as it was. The commissioners' page can only close such a
report: removing a coach stays in league settings.

A block (`SocialBlock`) is between two accounts and holds in every league. `POST /social/blocks` with
`{ memberId }` makes one, `GET /api/account/blocks` lists the caller's own and
`DELETE /api/account/blocks/<blockId>` lifts one. The rules live in `socialBlocks`:

- The blocker stops seeing the blocked coach's league and group messages, posts and replies, and they
  leave the blocker's unread counts, reply counts and conversation previews. The DM between them leaves
  the blocker's list and returns when the block is lifted.
- The blocker gets no bell notice, email or phone notification for what the blocked coach writes.
  `listUsersBlocking(authorUserId, recipientUserIds)` is the check every sender uses. Blocking also
  deletes the bell notices the blocked coach had already caused.
- Social events carry the message, post or reply itself, so `broadcastLeagueSocialEvent` drops an event
  for each socket whose user has blocked its author.
- Neither coach can open, send to or edit in their DM. Both get "You cannot message this coach.", which
  does not say that a block is the reason.
- The blocked coach still sees what the blocker writes in the league. Activity, trades, rosters and
  matchups are unchanged, except that the blocker does not see the note on the blocked coach's trade
  offers.
- The reports page ignores blocks, so a commissioner still sees every reported word.

Messages, posts, replies, DMs, trade notes, team names, league names and display names are refused when
they contain a slur (`src/server/moderation/objectionableWords.ts`). Ordinary swearing is allowed. The
check runs on the server, sees through spacing, look-alike characters and repeated letters, and leaves
surnames and suburbs that merely contain a listed word alone. The list is stored encoded so that the words do not sit in the source.

### Room names

`server/realtime/roomNames.ts` is the only place room names are built, and every name carries league
and season scope. Ids containing `:` are refused, so one name can never spell another.

| Room                         | Name                                         | Scope                                                                           |
| ---------------------------- | -------------------------------------------- | ------------------------------------------------------------------------------- |
| Draft (canonical, v1 and v2) | `draft:<draftId>`                            | One league's one draft (`Draft.leagueId` is unique), so it cannot span seasons. |
| Draft (v1 compatibility)     | `<draftId>`                                  | As above; only v1 clients join it.                                              |
| League social and trades     | `social:league:<leagueId>:season:<seasonId>` | One league season.                                                              |

League social and trade threads are per season (`SocialMessage`, `SocialPost`,
`LeagueTradeThread` and their outboxes all carry `seasonId`), so their room is too: an event for one
season never reaches a socket in another season's room of the same league. Membership is
league-level (`LeagueMember` has no season), and it admits a member to the league's active season,
the season every social and trade read serves. `social:join` therefore resolves the season on the
server (`ensureActiveLeagueSeason`, as the social HTTP routes do). A client may name the season it is
showing; the join is refused unless that is the active season, never trusted. A rejoin moves the
socket out of any earlier season room of the league, and `social:leave` leaves every season room of
the league. The cross-instance Redis channel is `social-events:<leagueId>:<seasonId>`.

When the owner starts the next season, `startNextSeason` queues a `social:season-started` event on the
ended season once the rollover has committed. It goes through the social outbox like any other event, so
it reaches that season's room on every Socket.IO instance and is retried if Redis is down. Each
browser in the room joins again, the server moves it to the new season's room, and `live` makes chat,
the badge and the Trade Centre's subscription carry on there; chat reloads and starts empty. Failing to
queue the event is logged and never fails the rollover.

A browser that misses the signal moves when a response names a season other than the one its join was
answered with (`followLeagueSocialSeason`): the social summary, read by chat and the unread badge on
each resync and when the tab becomes visible again, or the message or post the coach has just sent.
The server still picks the season on that join, so an out-of-date response cannot move the socket
back. One socket's joins and leaves for a league run in the order they arrive, so an older join that
finishes late cannot either. Each gets 10 seconds, after which the next one runs; a join that timed
out, or whose socket has disconnected, enters no room and is not answered. The browser drops an event from any season but the one it has joined.

There are no league-only rooms. Waivers, matchups and rosters have no Socket.IO room; trades share
the season social room. Each season has its own `Draft`, so a room named by draft id is season-safe.

## Process model

- Next.js serves pages and HTTP transport routes.
- The Socket.IO process owns rooms, connections, and bidirectional delivery.
- Draft and telemetry workers consume BullMQ jobs.
- Redis coordinates Socket.IO Pub/Sub, queues, locks, rate limits, and short-lived caches.
- Prisma services own durable draft, pick, queue/watchlist, roster, and event records.

Production Socket.IO is a long-running process, not a serverless request handler. Multi-instance
deployments require the official Redis adapter and load-balancer affinity when polling transport is
enabled.

## Connection and catch-up contract

Clients must be able to recover after refresh, reconnect, duplicate events, and out-of-order delivery:

1. Join only rooms the authenticated user may access.
2. Load the persisted snapshot/read model before treating the room as ready.
3. Apply sequenced events after that snapshot.
4. Ignore duplicates and request resynchronization when a sequence gap is detected.
5. Recompute current turn, availability, and roster projection from persisted state.

Optimistic UI may improve responsiveness, but it must reconcile to the server result and surface a
rejected command. Browser state must not become a second draft authority.

### Draft protocol v2

Protocol v2 makes the catch-up contract explicit. A client starts buffering `draft:event:v2` before
it asks to join and supplies a monotonically increasing, tab-local generation. The server authenticates
the socket, authorizes durable draft membership, subscribes the canonical `draft:<id>` room, and then
builds one acknowledgement containing:

- a canonical snapshot at sequence `S`;
- a contiguous replay of persisted outbox events in `(S, H]`; and
- the fixed replay head `H`.

The acknowledgement is successful only when the replay is complete through `H`. The client validates
the entire snapshot, replay, and buffered live suffix before applying one reducer commit. It ignores
duplicates, rejects conflicting duplicates or gaps, and advances its cursor only after every event in
the commit is valid. Any malformed envelope, sequence gap, buffer overflow, or incomplete baseline
abandons that generation and starts a fresh snapshot cycle.

Only a live `draft:started` carries the whole board (`data.state`), which the web client reads to find kept
players. Every other event is sent without it, live as in replay: the event already says what changed,
and repeating every pick after each pick grows with the draft. The server still builds the
authoritative state for each state intent and refuses to publish an event that disagrees with it. The
v1 `draft:state` Pub/Sub message keeps its shape with empty `picks` and `participants`, because
servers on older code require both arrays and none reads them.

One generation owns shared draft state at a time. After a v2 acknowledgement wins, v1 snapshots and
shared v1 deltas cannot mutate the draft. Private queue/watchlist updates remain actor-scoped and are
hydrated only after the winning shared baseline. A client may fall back to v1 only before v2 ownership
is established. The server invalidates and drains pending v2 cleanup before accepting that v1 join, so
a late rollback cannot remove the fallback subscription.

When the draft room client sees a sequence gap or a reconnect, it keeps the room on screen with
picks paused and resyncs in the background. The resync reads the draft and its whole persisted pick
set with the HTTP cache bypassed, and only a baseline that includes the picks lifts the pause. A
failed read is retried after 1, 2 and 4 seconds and so on, capped at 15 seconds, until one lands or
the room closes; only the first load shows an error screen. A pick request that gets no answer within
10 seconds is reported as unconfirmed and the room is read back. When a connected v2 socket has not
delivered a saved pick within 5 seconds, the client puts the pick on the board and rejoins for a
fresh baseline.

Protocol v1 remains a temporary compatibility path for clients that omit capabilities or explicitly
request v1. An explicit unsupported capability set fails; it does not silently downgrade. The legacy
in-memory websocket manager is v1-only and is not an authority for Prisma-backed v2 rooms.

## Timers and workers

BullMQ owns delayed auto-pick and background execution. Expiry jobs use immutable identities scoped by
draft scheduling revision. Outbox delivery reconciles the latest Prisma clock immediately, and workers
repeat that reconciliation at startup and on a bounded interval under a distributed lease. Stale jobs
are harmless because execution revalidates persisted status, deadline, and revision. Cron and Firebase
Functions may wake or enqueue work, but they do not decide which player is selected.

A draft outbox flush keeps going until its draft has nothing pending. After it marks its events
published it claims the draft again and publishes whatever arrived meanwhile, such as a pick made
while it held the claim or a clock repair written during the flush. It stops after five rounds and
leaves the rest to the socket server's sweep. Every flush claims under its own locker id, and the
published and failed marks only touch rows that id still holds, so a flush whose claim expired cannot
unlock or settle rows another flush has taken over. The batch sweep picks the least-failed drafts
first, then takes each chosen draft's events in sequence order, so an earlier failed event always
leaves before the events behind it. The Socket.IO server waits for its draft pub/sub subscription,
for up to 10 seconds, before it accepts connections; if the subscription fails or is slow it logs,
listens anyway and keeps retrying.

Once a member's removal (or their own leave) commits, the members route publishes
`draft:member-removed` on the league draft's pub/sub channel. Every Socket.IO instance takes that
user's sockets out of the draft's two rooms and the league's social rooms, leaves their other
leagues alone, and sends each socket `league:membership-removed` with the league and draft ids, so
the draft room shows a plain message and stops rejoining. The eviction is best-effort: a failure is
logged and the removal still succeeds, because joins, reads and commands check membership on their
own. A league with no draft has no draft channel; its social room drops the member at the next
broadcast, which the removal's own activity line triggers. Opening a scheduled lobby writes a
sequenced `draft:lobby-opened` outbox event in the same transaction, carrying the unchanged
scheduling version as its revision. The lobby job flushes it like any command, so the outbox sweep
redelivers a failed publish and v2 rooms receive it in sequence; reopening an open lobby writes
nothing.

Draft room reads tolerate a Redis outage. The draft and picks routes and both socket joins still
converge the clock in Prisma, but if BullMQ cannot take the expiry job they return the persisted
state instead of failing, so members can keep picking. After one failure, reads in that process skip
Redis for 10 seconds rather than each waiting out the command timeout. Each deferred read increments
`draft_clock_scheduling_deferred_total{reason}` with `scheduling_failed` or `cooldown`. The worker's
reconciliation interval re-arms the pick timer once Redis is back.

Production startup fails closed when required Redis connectivity is unavailable. Tests and production
builds may use explicit repository-supported disabled modes; they must not silently carry into a real
deployment.

## Operational signals

Draft metrics use bounded labels only; draft, league, user, socket, generation, revision, and error
message values must never be labels.

- `draft_clock_convergence_total{outcome}` records exactly one terminal result per convergence call:
  `not_live`, `valid`, `repaired`, `concurrent`, or `failed`.
- `draft_outbox_flushes_total{source,outcome}` records command, per-draft repair, and batch-repair
  drains as `empty`, `success`, or `failed`. The batch repair takes pending events with the fewest
  failed attempts first, so events that keep failing wait at the back and are never dropped.
- `draft_outbox_events_total{outcome}` counts events in successful or failed delivery attempts. It is
  attempt volume, not a unique-event count: a retry may first be `failed` and later `published`.
- `draft_realtime_state_preparation_retries_total{reason="concurrent_clock_transition"}` records a
  scheduling/projection revision race that required another authoritative read.
- `draft_realtime_v2_joins_total{outcome}` records one terminal acknowledgement per v2 join.
- `draft_realtime_v2_baseline_attempts` and `draft_realtime_v2_replay_events` describe successful or
  exhausted baseline work and the accepted replay size.

Alerting should be ratio- and duration-based rather than firing on a single self-healed event. Treat
any sustained `failed` convergence, outbox failure, or `internal_error` join rate as actionable. A
rising `sync_unavailable` share, baselines repeatedly reaching three attempts, or replay sizes near the
250-event ceiling indicates catch-up pressure and should trigger inspection of outbox continuity,
Redis delivery, and database latency. `repaired`, `concurrent`, and preparation-retry increases are
early warnings; confirm they return to baseline after deployments or traffic spikes.

Operator order of operations is: verify Prisma clock and event sequence first, inspect pending/failed
outbox rows second, verify worker/Redis health third, and only then inspect client reconnect logs. Do
not repair a stuck room by emitting a socket event or editing Redis; run the persisted reconciliation
path so the outbox, expiry job, and reconnect snapshot converge together.

## Security

- Authenticate connections before joining protected rooms.
- Authorize every command again at the domain boundary; room membership is not authorization.
- Authenticate private queue and watchlist transports before parsing their payloads, then resolve the
  active draft member from the authenticated actor inside the server service boundary. Legacy
  `memberId` input is ignored and never selects another member's state.
- Include league and season scope in room names, cache keys, locks, and events.
- Keep user-scoped queue and watchlist contents out of shared room snapshots and Pub/Sub payloads.
- Mark private strategy responses `private, no-store`; Prisma is their only authority. Do not retain
  an in-memory or browser-local shadow store as a fallback.
- Restrict production origins and transports through environment configuration.
- A malformed client message is logged and refused, and never crashes the realtime server. Every
  socket handler checks its payload and acknowledgement and catches its own errors
  (`server/realtime/socketHandlerGuards.ts`); an unhandled rejection is reported to Sentry without a
  shutdown, and an uncaught exception still shuts down, with a non-zero exit code.
- Do not log tokens, full service-account values, or private payloads.

## Verification

Realtime changes need focused service tests plus browser or API evidence for the affected flow. For
drafts, verify direct load, refresh, reconnect/catch-up, concurrent or stale commands, roster
projection, and resulting waiver availability. The project-local
`draft-reliability-loop` skill contains the focused checklist.
