# League competition rules

This document records the intended competition contract. Implemented rules are owned by
`src/server/leagues`, `src/types/leagues.ts`, and the Prisma schema; a product change must update code,
tests, and this document together.

## Publication and scope

- Competition state is scoped to a league and `LeagueSeason`.
- Commissioners configure scoring, fixtures, lineup slots, locks, and finals before publication.
- Each lineup position (forwards, defenders, midfielders, rucks, utility) has 1 to 20 slots. The
  server refuses a changed count outside that range (400). A count saved before the limit existed
  stays until the commissioner changes it.
- Publication records the rules/version used to calculate the competition.
- Publication happens from setup, and once per season unless the fixture is withdrawn (below).
  Published rules are read-only: the server refuses another save or publish (409), so a live season's
  scores, standings, and lineups are never reset. There is no tool to change them after that.
- Publication closes the league to new teams. Fixtures cover only the teams in the league at that
  moment, so a join after it is refused (409, `competition-published`). A team that joins or leaves
  while publication is running makes it fail, and the commissioner publishes again. The confirmation
  says how many open spots will stay empty.
- Publication needs the lineup and interchange spots to fit the whole roster, bench included
  (`getLeagueRosterCapacity`), so the default 18 lineup and 4 interchange spots fit 18 roster spots
  and 4 bench spots.
- A coach who deletes their account after publication and before the draft starts leaves the league
  short of a team, so the fixture is withdrawn and joining opens again (owner decision 2026-12-23).
  The league goes back to setup: rules, scoring settings and the season year can be changed, managers
  can leave or be removed, and the commissioner publishes a new fixture for the teams then in the
  league. Nothing makes them publish before the draft starts, and once it starts joining is closed.
  Activity tells the league, without naming the team. The `MEMBER_REMOVED` audit row carries
  `fixtureWithdrawn: true`. Leaving and removal are still refused after publication. A fixture whose
  first round has been scored, or whose league has drafted, is never withdrawn. Owned by
  `withdrawPublishedFixture` in `src/server/leagues/fixtureWithdrawal.ts`.
- Commissioner overrides are authorized at the server boundary and retained in the competition audit
  history.
- Missing official AFL fixture data is represented as pending state; the UI must not invent a reliable
  lock time. A round published before its AFL fixture was loaded stays pending until the hourly
  scoring job finds the fixture: it then takes the round's first bounce as its start time and becomes
  scheduled, the same as if the fixture had been there at publication, and is scored once it starts.
  Publication is not reopened. The same hourly run keeps a scheduled round that has not started on
  its first bounce when the AFL moves that game: an earlier start is always taken, so player move
  locks and the Thursday lock follow it; a later start only while the round's lineups have not
  locked. A round that has started, locked or finished keeps its start time.
- The season status (`LeagueSettings.competitionStatus`) goes `SETUP`, then `PENDING` at publication,
  then `ACTIVE` when its first round is scored (live or final), then `COMPLETE` when every round,
  finals included, is `FINAL` or has no matchup (owner decision 2026-11-15). Finals rounds exist from
  publication, so `COMPLETE` means the grand final, or the last regular round in a league with no
  finals. Both changes are written in the round-scoring transaction. Starting the next season, or
  withdrawing the fixture before the draft, sets it back to `SETUP`.

## Starting the next season

- Only the league owner can start it, from the commissioner page. Co-commissioners cannot.
- It needs a `COMPLETE` season with a completed draft, and waits until the last regular round began 14
  days ago (`FINAL_ROUND_STAT_CORRECTION_WINDOW_DAYS`), because AFL stat corrections stop re-scoring a
  season once the league has left it. It also waits while a finished match has been reopened by a
  re-score and is not final again, because the recorded season counts final matches only.
- The league keeps its members, settings and history. Rosters clear. In a keeper league each
  team first picks who it keeps from last season's squad. A
  member who was removed or left stays out.
- The Bloodsucker, the first AFL round, the excluded AFL rounds, the trade deadline and the draft time
  are cleared, because each belongs to one season.
- Chat and boards start empty. A mute that is still running carries over, and the confirmation says so.
- Claims, trades and bites still open are closed. Last season's scores, lineups, standings, picks and
  fixtures do not change.
- It does not create a draft. The owner goes to draft setup next, and publishes the fixture as in a
  first season.
- The finished season's final ladder, finals results and premier are recorded as it ends. Members read
  them under Past seasons on the Standings tab, newest first, and nothing the league changes later
  alters them. Teams appear under their current names, and a deleted account as "Deleted team".

Owned by `src/server/leagues/startNextSeason.ts` and `src/server/leagues/seasonRollover.ts`; see
[fantasy-model.md](../domain/fantasy-model.md#starting-the-next-season).

## Category scoring

Each matchup aggregates the selected categories for active lineup players. Counting categories are
summed. Disposal efficiency is the team's ratio, total effective disposals / total disposals x 100,
never a sum or average of player percentages; a team with no disposals has no DE% ("–") and loses
that category to any opponent with a value regardless of direction (drawing only when neither team
has disposals). A season DE% (the standings tie-break and the team category profile) is season
effective disposals / season disposals, never a sum or mean of round percentages; a team with no
season disposals has none and ranks below every team that has one. Points for adds up the counting
categories only, without DE%. Time on ground % is display-only and cannot be selected as a scoring category
(both owner decisions, 2026-11-11). Category direction decides whether higher or lower wins; equal
values are draws. Screens follow the stored direction: the draft
room's category sort puts the best value first (lowest for `LOW_WINS`), and the matchup totals mark
each `LOW_WINS` category as "lower wins". Statly Z, the default draft and waiver ranking and the
auto-pick choice, sums each selected category's z-score against the available pool, negated for a
`LOW_WINS` category, so a higher value there lowers the score. Disposal efficiency is scored by volume,
as on Rankings (see [fantasy model](../domain/fantasy-model.md#matchup-calculation)). Its breakdown shows the raw stat and
the signed z-score, so the entries add up to the total.

A `LOW_WINS` counting category is summed like any other: an empty lineup slot or a starter who did not
play adds 0, which helps that team in a lower-wins category. This is the accepted rule, not a defect
(owner decision 2026-11-11, closes process-map finding roster-scoring-16).

- `H2H_EACH_CATEGORY` adds each category win/loss/draw to standings.
- `H2H_MOST_CATEGORIES` awards the weekly matchup to the team winning more categories; equal category
  wins produce a matchup draw.

### Forfeits

A team with no players forfeits, so one empty squad cannot hold up the round and the ladder for
everyone else (owner decision, 2026-12-23). It happens when a manager drops the whole squad, or an
account is deleted before the draft. In finals, a team whose coach has left the league also forfeits,
because a missing finalist gives the opponent a walkover (owner decision, 2026-12-23).

- A team forfeits only when the active season's draft is `COMPLETED`, every AFL match in the round is
  final with its stats loaded, and the team has no lineup players and no roster rows after default
  lineups were made. Until then the matchup stays unscored, because the team may still add players.
- A team whose whole squad joined too late to play the round (see [default lineups](#lineups-and-locks)) had
  nobody to field, so it forfeits the same way.
- A lineup with nobody in it counts as no lineup, because a drop or a trade can empty one. The team gets a
  default lineup and forfeits only if nobody in its squad could be picked.
- Any other team that has roster rows but no lineup does not forfeit. That is a data error, so its matchup, and
  the round, stay open. The same goes for a matchup where one team is empty and the other has players
  but no lineup.
- In a finals round, a team that has left the league forfeits even if it still holds players, whenever
  it left. The same timing applies: nothing is decided until every AFL match in the round is final. In
  the regular season a team that has left keeps playing its fixtures with the players it has.
- The opponent keeps its real totals and wins every category, `LOW_WINS` categories included. The
  forfeiting team's values are stored as `null` and shown as "–", never as a zero.
- When both teams are empty, both lose the matchup and every category. There is no winner and no draw.
- A `FINAL` forfeit stands. Players the team adds later do not change it, and it gets no lineup for that
  round. A stat correction still changes the opponent's totals, but not who won.
- A Bloodsucker that wins by forfeit gets no bite.

`loadRoundForfeits` in `src/server/leagues/roundForfeits.ts` decides who forfeits, and `scoreForfeit` in
`src/server/leagues/matchupScoringEngine.ts` scores it.

The default preset and valid category registry live in `src/types/fantasyCategories.ts`. See
[fantasy model](../domain/fantasy-model.md).

## Settings locks

Settings that shape a season stop being editable once the season they shape has started. The
league settings API refuses a changed value with 409, a `code`, and the reason; resending the
current value is accepted, so the commissioner can still save the rest of the form.

- **Scoring** (categories, category directions, scoring mode, lineup slots) locks when the
  competition is published. Publication writes `LeagueSettings.scoringSettingsLockedAt`; a league
  published before that write is locked from `competitionPublishedAt`. Withdrawing the fixture before
  the draft unlocks it until the next publication. Code `SCORING_SETTINGS_LOCKED`.
- **Draft structure** (position limits and bench, so roster and bench size, draft type, pick order,
  the league format and the Bloodsucker member) locks once the league's draft has started: it has
  left `SCHEDULED`, has a start time, has opened a live room, or has any pick. Picks count on their
  own as a defence: no path should leave a `SCHEDULED` draft holding picks, but one that does still
  counts as started. The same test (`hasDraftStarted`, `src/server/leagues/draftStarted.ts`) closes
  member removal and joining.
- One rule, `leagueJoinStatus` (`src/server/leagues/joinStatus.ts`), says whether a new team can join:
  the league is not full, its competition is not published and its draft has not started. The join
  command refuses by it, and every page that shows an invite (the dashboards, Overview, Teams and the
  commissioner page) hides the code and link by it. They come back when the fixture is withdrawn.
  Code `DRAFT_STRUCTURE_LOCKED`.
- Every member removal (or a manager leaving) and every ownership transfer is written to the league
  audit (`LeagueCompetitionAudit`, `MEMBER_REMOVED` / `OWNERSHIP_TRANSFERRED`) in the same transaction
  as the change, with the acting member (owner decision 2026-11-15).
- When the owner removes a manager, the league gets a new invite code in the same transaction, so the
  old code and link stop working and the commissioner screen shows the new one. A manager who leaves by
  choice does not change the code. The owner can also ask for a new code there at any time
  (`POST /api/leagues/:id/invite/rotate`, which co-commissioners may call too). A join checks its code
  again under the League row lock, so a join waiting on a removal cannot get in with the old code.
- Someone already in the league who opens an invite is told so and given a link to the league, whatever
  state it is in. Only that answer carries the league id.
- A removed manager can rejoin before publication with the current invite code. They come back as a plain
  manager: co-commissioner powers end with the old membership. Active teams in a league never share a
  name, whether it is set on joining, by the owner or by the manager.
- A commissioner moving a league can paste its teams, or last season's ladder, when creating it. Each
  imported team (`LeagueMigrationSlot`) keeps a spot in the league until its manager joins with the
  invite link and picks it, or the owner removes it. Once every other spot is
  taken, a new manager has to pick an imported team, and the league cannot be made smaller than its
  members plus its unclaimed teams. Two people picking the same team are settled under the League row
  lock: the first to join gets it and the other is told it has gone.
- When the manager of an imported team leaves or is removed before the draft, the team can be claimed
  again. Unclaimed teams lapse when the league starts its next season.
- Commissioners get a group chat reminder to copy on the league overview: draft night while a draft time
  is still to come and the league has enough teams to draft, then, once the draft is done, the next
  lineup lock in the seven days before it. The lock comes from the server (`resolveNextLineupLock` in `src/server/leagues/lineupService.ts`),
  and times are in the league's timezone. Statly sends nothing itself.
- Anyone holding the invite link sees the league before signing in: its name, categories, scoring mode,
  spots, draft time, and the imported teams with their coach names. No member names or account details
  are included (`src/server/leagues/invitePreview.ts`).
- Deleting a Statly account is refused, with nothing changed, while any of the account's leagues has
  a draft that has started and not finished (409, code `draft-running`, naming the league). Otherwise
  each league is handled under its League row lock: the membership ends and every open trade to or
  from the team closes as `INVALIDATED` (reason `PARTICIPANT_INACTIVE`), in the same transaction; before the draft, the team
  leaves the draft order, a departing Bloodsucker is cleared, as when a manager leaves, and a
  published fixture is withdrawn; after the draft, the order, slots and fixture stay. A league the account owned passes to an active co-commissioner,
  else the active manager who joined first (ties by user id), and keeps its owner only when nobody
  else is active. Both changes are audited with reason `ACCOUNT_DELETED`. Owned by
  `removeDeletedAccountFromLeague` in `src/server/leagues/memberCommands.ts`.

A save re-checks both locks inside its write transaction, under the League row lock and the
settings row lock. The draft start takes the same League row lock, so a save racing a draft start
either commits first (the start then reads the new values) or sees the started draft and is refused.

The settings response carries `locks.scoring` and `locks.draftStructure` (the reason, or `null`),
and the commissioner settings page shows locked fields read-only with that reason. Owned by
`src/server/leagues/settingsLocks.ts`.

## League formats

A league's format is `STANDARD` (the default), `BLOODSUCKER` (epic #1275) or `NO_LOSERS` (epic #1290).
A league has exactly one format. It is stored in
`LeagueSettings.leagueFormat`, not in the competition rules, and is independent of scoring mode and
category selection: every combination is valid.

In a **Bloodsucker** league one member, the Bloodsucker, skips the draft and takes a player from each
team it beats.

**Held back until the owner turns it on.** Every epic ticket is built: setup (#1278), draft
exclusion (#1279), exclusive window (#1280), shared roster swap (#1282), pinned waiver priority
(#1281), bites (#1283), the auto-bite sweep (#1284), the trade rules (#1285) and the screens
(#1286). Choosing Bloodsucker is still off unless `NEXT_PUBLIC_STATLY_ENABLE_BLOODSUCKER=true` (`isBloodsuckerSelectable`,
`src/lib/leagueFormatOptions.ts`). With the flag off the create page and settings do not offer it,
and create and settings refuse it with code `BLOODSUCKER_UNAVAILABLE`. A league already stored as
`BLOODSUCKER` keeps its format, sees the option, and can still change its Bloodsucker. Turn the flag
on (and remove it) when the owner decides the format goes live.

The setup rules (implemented in #1278, owned by `src/server/leagues/leagueFormat.ts`):

- The commissioner chooses the Bloodsucker (`LeagueSettings.bloodsuckerMemberId`) from the active
  members in league settings, or draws it in the draft lobby (see
  [Bloodsucker screens](#bloodsucker-screens)). A league is created with the format only; the member
  is set once managers have joined. A settings change that sets a new Bloodsucker is audited with
  `method: CHOSEN`.
- Waivers are rolling priority with no FAAB budget. Every league is rolling, so settings refuse only a
  FAAB budget, with code `BLOODSUCKER_REQUIRES_ROLLING`. Leagues are created with no budget.
- The format and the Bloodsucker lock with the draft structure (see [Settings locks](#settings-locks)).
- If the Bloodsucker leaves or is removed, the setting is cleared and the change audited. A
  Bloodsucker who is no longer active also counts as unset everywhere it is read.
- The draft cannot start while no Bloodsucker is set (readiness shows "Choose a Bloodsucker.") or
  while the league has fewer than 8 teams; 12 is recommended.
- Publication refuses a Bloodsucker league with no Bloodsucker (code `BLOODSUCKER_MISSING`).
- Every format or Bloodsucker change writes a `LEAGUE_FORMAT_CHANGED` competition audit row with the
  actor, the before and after values, and the reason.

- The Bloodsucker is left out of the draft order on every path that builds it and drafts nothing;
  the draft is sized for the other teams, and readiness blocks a player pool too small to fill the
  Bloodsucker's roster afterwards (#1279; see
  [Drafts and waivers](../domain/draft-and-waivers.md#snake-order-and-availability)).
  Draft start re-checks it under the League row lock: if the order still holds the Bloodsucker (the
  order is rebuilt after the setting commits), the start is refused until the order is rebuilt.

- After the draft the Bloodsucker has an **exclusive free-agency window** (#1280). It opens when the
  draft completes and closes at the earlier of 24 hours later or 2 hours before round 1's first
  game (`computeBloodsuckerWindow`, `src/server/leagues/bloodsuckerWindow.ts`). An unpublished
  competition has no round 1 yet, so the window runs 24 hours.
  - Inside it the Bloodsucker adds and drops freely, and waiver-only holds do not apply to it.
  - Every other member's adds, drops, waiver claims and trade proposals, accepts and counters are
    refused with HTTP 409, code `BLOODSUCKER_WINDOW_OPEN`, the close time in the reason (Melbourne
    time) and `closesAt` in the response. Pending trades stay pending until it closes.
  - If under an hour would be left (the draft finishes within 3 hours of round 1), there is no
    window and the auto-fill runs as the draft completes; the others wait only for that fill.
- When the window closes, each empty Bloodsucker roster spot is filled with the highest-Statly-Z
  unowned active player for the league's categories, ties to the lower player id
  (`closeBloodsuckerWindow`, `src/server/leagues/bloodsuckerAutoFill.ts`). The Bloodsucker also gets
  the default lineup for the first open round if it saved none, and one activity message is posted.
  The close writes one `BLOODSUCKER_WINDOW_CLOSED` competition audit row per completed draft, with
  the window, the rule version and the players added; a second run finds that row and adds nothing.
  Auto-filled roster rows carry `acquiredBy = BLOODSUCKER_AUTO_FILL`. The close runs from
  `/api/cron/bloodsucker` every 5 minutes (see
  [Drafts and waivers](../domain/draft-and-waivers.md#concurrent-writers)).
- **No gap after the window (E13, #1355).** Free agency does not open to the other teams at the
  close time. It opens when the auto-fill has run, which is when the `BLOODSUCKER_WINDOW_CLOSED`
  audit row for this draft exists (`hasBloodsuckerAutoFillRun`). Between the close time and the fill
  every other member's adds, drops, waiver claims and trade proposals, accepts and counters are
  refused with HTTP 409, code `BLOODSUCKER_AUTO_FILL_PENDING`; the Bloodsucker itself is not
  refused, but waiver holds apply to it again. A fill that fails is retried by every sweep and fails
  the cron run, so it is reported. To keep a failing fill from locking a league, the refusal stops
  60 minutes after the close time (`BLOODSUCKER_AUTO_FILL_GRACE_MINUTES`) whether or not the fill
  has run; the sweep still fills the roster when it next succeeds.
- The Bloodsucker is **pinned at waiver priority 1** (#1281, BR-15, BR-16). The order seeded at the
  end of the draft puts it at 1 and the drafters from 2 in the usual reverse-final-pick order. Its
  own wins never move it, so it wins every contested claim, including a second claim in the same
  run; any other winner goes last among positions 2 and up (`pinnedWaiverPriority.ts`,
  `src/server/waivers/`).

### Bloodsucker bites

A **bite** is a one-for-one roster swap the Bloodsucker earns by beating a team (#1283). Each right is
one `LeagueBite` row, unique per `(roundId, matchupId)`.

- **Grant (BR-17 to BR-19).** A right is granted inside the scoring transaction that writes a
  matchup's FINAL result, on the cron and the commissioner path alike
  (`syncBloodsuckerBites`, `src/server/leagues/bloodsuckerBiteGrant.ts`), only when the matchup is
  FINAL, in a `REGULAR` round, has the Bloodsucker in it, and `winnerMemberId` is the Bloodsucker.
  This is the same in both scoring modes. A draw, a fantasy bye, a `NO_MATCHUP` round or any
  `FINALS` matchup, or a win by [forfeit](#forfeits), grants nothing. Re-running FINAL grants nothing new. The row records the winner
  and its score version (`grantedScoreVersion`, 1 on the first grant).
- **Deadline (BR-27, E4, E9).** The earlier of 48 hours after the grant or 2 hours before the next
  regular round's first lock, but never sooner than 24 hours after the grant. No next regular round
  (a grant in the last regular round, whose bite executes during finals) or an unknown start gives
  48 hours. A right never expires unused (BR-20); the deadline only starts the auto-bite.
- **Result changes (BR-33, E4, E5).** Bites follow the matchup's own status, not the round's.
  - A re-score that takes the win away cancels an open or waiting right
    (`cancelledBy = RESULT_CHANGED`).
  - An executed bite always stands; a re-score that changes its winner is recorded and grants
    nothing new (BR-36).
  - A re-score that turns a loss or draw into a Bloodsucker win grants a right, or reactivates the
    same row a re-score cancelled (new `grantedScoreVersion`, new deadline), so win-loss-win gives
    one bite. A right a commissioner cancelled is never reactivated.
  - A matchup that drops back from FINAL leaves its right as it is until it is FINAL again. The
    hourly scoring job rescores a FINAL round that holds a scored matchup which is no longer FINAL
    (`scoreStartedLeagueRounds`), so the matchup is re-finalised without anyone acting and the bite
    runs again; a failure on such a round never stops the league's later rounds (#1343).
- **Audit (BR-38).** Every grant, cancellation and result change writes a `LeagueCompetitionAudit`
  row (`BITE_GRANTED` with reason `FINAL` or `GRANTED_ON_RESCORE`, `BITE_CANCELLED`,
  `BITE_RESULT_CHANGED`) with the actor (the commissioner who re-scored, or the system), the time,
  the matchup, the victim and the winner before and after.
- **Grant message (#1343).** After the scoring transaction commits, each open bite of the scored
  round posts one league activity message: "The Bloodsucker beat {team} {score} in round {n}
  and has a bite to make. If it has not chosen by {deadline}, the system makes the pick."
  (`publishBiteGrantActivity`, `src/server/leagues/bloodsuckerGrantActivity.ts`). It is keyed by bite
  and `grantedScoreVersion`, so re-running FINAL posts nothing new and a reactivated grant posts
  once more. It is best effort: a failure is logged, never fails scoring, and is posted by the next
  scoring run of that round.

- **Execution (BR-21, BR-24 to BR-26, E2, E5, E7, E8).** `POST /api/leagues/[id]/bites/[biteId]`
  with `{ takenPlayerId, returnedPlayerId }`, Bloodsucker only (`executeBite`,
  `src/server/leagues/bloodsuckerBites.ts`). The Bloodsucker takes any one player from the victim
  and returns any one of its own, whatever their slots or positions (E2 replaced the slot-group
  rule). Refusals, each HTTP 409 with its code unless noted:
  - `FORBIDDEN` (403): the caller is not the Bloodsucker.
  - `INVALID_INPUT` (400): the pair is missing.
  - `BITE_NOT_OPEN`: the bite is done, or changed since it was read.
  - `EARLIER_BITE_PENDING`: an older open bite comes first (E7, oldest grant first).
  - `BITE_SUSPENDED`: its matchup is not FINAL (E5).
  - `ROUND_IN_PROGRESS`: the newest started round is between its first lock and its end (E8, no
    bites during lock periods; this replaces the per-player lock check for bites), or a postponed
    match of an earlier round is being played.
  - `MOVE_TIMING_EXPIRED`: a round locked or a match started while the bite waited for the League
    row. Nothing changed; the same command can be sent again.
  - `TIMING_UNAVAILABLE` (503): an earlier round is still open and its match times cannot be read.
  - `ROSTER_CHANGED`: a player is no longer where the bite expects him.
  - `LEAGUE_BUSY` (503): round scoring or another move still held the League row after 8 seconds.
    Nothing changed; the same command can be sent again. Bite commands, the auto-bite and waiver
    settlement bound their wait for the row (`lockLeagueRowOrBusy`) and run in a transaction that
    outlasts it, because scoring can hold the row for up to 30 seconds and Prisma's default
    transaction lasts 5.

  The swap runs through the shared roster-swap primitive under the League row lock, so it is atomic
  and a concurrent trade, waiver run or second execution gives no lost or double move. Moved roster
  rows carry `acquiredBy = BLOODSUCKER_BITE`. In each side's unlocked future lineups the incoming
  player takes the outgoing player's slot when he is listed for it (UTIL and interchange take
  anyone); if he is not listed for a DEF, MID, RUC or FWD slot, that slot is left empty and he is
  on the bench for the manager to place, the same position rule a lineup save enforces. Scored and
  locked lineups never change. In an
  [earlier round still open](#earlier-rounds-still-open) a bite only takes players out. Pending trades
  with either player are invalidated and pending waiver claims that would drop either player are
  rejected, both with reason `PLAYER_BITTEN`. The bite records the taken player's slot in the
  victim's lineup for that round, a `BLOODSUCKER_BITE` team action is written, and after commit one
  activity message is posted: "The Bloodsucker beat
  {team} {score} and took {player}, sending back {player}." (BR-39, idempotent per bite version).

- **Victim freeze (BR-30, E7).** While any bite on a member is `OPEN` or `WAITING_LOCK`, that member's
  free-agent adds, drops and trade proposals, acceptances and counters are refused with HTTP 409,
  code `BITE_PENDING`. The drop check runs under the League row lock. The freeze counts bites of the
  league's active season only. Every waiver claim of that member, with or without a drop,
  stays pending, and settles at the first waiver run after the last bite is done. A trade with a
  frozen member on either side is held, not invalidated: the other team's acceptance and a
  commissioner's approval answer 409 `BITE_PENDING`, and a due veto-review trade waits and completes
  at the first cron run after the bite is done. An open offer still expires on time while held
  (owner decision 2026-11-15: acceptance is refused, not recorded, and the offer can be re-sent).
  The trade centre says the trade is on hold (`heldReason: 'BITE_PENDING'`) and does not offer
  accept or approve. Every trade command and the trade cron take the League row lock first, as
  waivers, bite execution and the scoring run that grants bites do, so a bite granted while a trade
  is completing is seen by one or the other, never missed by both.
- **Frozen from round end (E12, #1355).** The bite is granted in the transaction that makes the
  round FINAL, so there is no time between FINAL and the grant. The time before it is between the
  round's end (`LeagueCompetitionRound.endsAt`) and its scoring, when game locks have lifted and
  the loser is not known yet. For that time the Bloodsucker's opponent in a regular-season matchup
  is frozen whatever the score: the same adds, drops, trades and waiver claims are refused or held
  with code `BLOODSUCKER_RESULT_PENDING` (`findBiteFreeze`, `src/server/leagues/bitePending.ts`;
  the trade centre shows `heldReason: 'BLOODSUCKER_RESULT_PENDING'`). When the matchup is FINAL the
  opponent is either the victim of a granted bite (`BITE_PENDING` until it has run or been
  cancelled) or free at once. The check reads the league's current fixture version and active
  season only. A round with no end time is not covered: its players stay locked by their game
  starts until it is FINAL. A round that never reaches FINAL keeps the opponent frozen; the stalled
  round alert reports it and a commissioner's recalculation ends it.
- **Commissioner (BR-34, BR-35, E1).** `POST /api/leagues/[id]/bites/[biteId]/commissioner` with
  `{ action: 'cancel' | 'redo', reason, takenPlayerId?, returnedPlayerId? }`. The reason is required.
  A commissioner who is the Bloodsucker or the victim gets 403; another commissioner or the owner
  can act. `cancel` ends an open bite unused (`cancelledBy = COMMISSIONER`, never reactivated), or
  swaps an executed bite's players back as a new move. `redo` swaps an executed bite's players back
  and makes the new pair's swap, in one transaction. A redone bite is `EXECUTED` by that
  commissioner even when the system made the first pick: the auto-bite rule version and snapshot
  are cleared from the row and kept in the `BITE_REDONE` audit row, and a new `BLOODSUCKER_BITE`
  team action records the new pair. Nothing in history is rolled back (BR-36), and
  each writes `BITE_CANCELLED` or `BITE_REDONE` and posts an activity message. A commissioner who
  is the Bloodsucker or plays it in a round cannot recalculate or force-finalize that round: HTTP
  403, code `BLOODSUCKER_SELF_OVERRIDE`.
- Every execution audit row (`BITE_EXECUTED`) holds the actor, time, reason, matchup, both players
  and both rosters before and after.

- **Auto-bite (BR-27 to BR-29, E7, E8).** The `cron-bloodsucker` sweep runs every 5 minutes
  (`sweepDueBloodsuckerBites`, `src/server/leagues/bloodsuckerAutoBite.ts`). It picks up every `OPEN`
  bite past its deadline and every `WAITING_LOCK` bite, oldest grant first, each in its own
  transaction under the League row lock with a `version` re-check, so two sweeps at once execute a
  bite once.
  - The system takes the victim's highest-Statly-Z player and returns the Bloodsucker's lowest,
    ties to the lower player id (BR-28). Any rostered player is eligible (E2, E8). Statly Z is the
    draft room's score over all active players under the league's categories and directions; a
    player with no stat in any category ranks below every scored one.
  - The bite becomes `AUTO_EXECUTED` with no executing user, and stores `autoBiteRuleVersion` and
    `autoBiteSnapshotJson` (the time, the categories and both rosters with each player's Z, in rank
    order), so the pick can be replayed from stored data (NFR-2). The swap, lineups, invalidations
    and team action are the same as a manual bite. The audit row is `BITE_AUTO`, actor `system`,
    reason `DEADLINE` or `LOCK_RELEASED`; the activity message adds that the system made the pick.
  - A deadline that falls while a round is in progress (E8) turns the bite `WAITING_LOCK` once
    (audit `BITE_WAITING_LOCK`); it runs at the first sweep after the round ends. The Bloodsucker
    can still bite it manually once the round is over.
  - A bite with no pair, because the Bloodsucker or the victim has no player at the deadline, ends
    as `CANCELLED` with `cancelledBy = NO_PAIR` (audit `BITE_CANCELLED`, actor `system`, with both
    rosters), posts one activity message and unfreezes the victim; it is never reactivated. To keep
    a pair, a Bloodsucker holding an unexecuted bite cannot drop its last player: HTTP 409, code
    `LAST_PLAYER_BITE_HELD`.
  - Only bites of the league's active season run.
  - A bite that throws, or is still suspended 2 hours past its deadline, is recorded on its row
    (`failureCount`, `lastFailureAt`, `lastFailureReason`, `failureAlertedAt`) and fails one run,
    which is the alert; later runs keep trying and list it in `knownFailingBiteIds` without
    failing (see the [monitoring runbook](../runbooks/monitoring-and-alerts.md#bloodsucker-sweep)).
    Other leagues' bites run regardless.
  - A bite whose matchup is not FINAL (E5), or behind an older unexecuted bite (E7), waits for a
    later sweep. Lock periods come from the stored round windows; match times are read only while an
    earlier round is still open, and a bite waits for a later sweep when they cannot be read. Any other failure stops that league's sweep at that bite, as described above. A sweep that
    cannot get the League row within 20 seconds skips the bite without failing; the next run
    takes it.

### Bloodsucker trade rules

Both rules are checked on the server at every trade step: proposal, counter, acceptance and
commissioner approval (#1285, `src/server/leagues/trades/tradeService.ts`). A refused step gets
HTTP 409 and nothing is written. A trade the veto-review cron would complete is invalidated instead,
with the code as its reason. Standard and No Losers leagues skip both checks.

- **The Bloodsucker cannot trade (BR-31).** Any trade with the Bloodsucker on either side is
  refused with code `BLOODSUCKER_CANNOT_TRADE`. A commissioner who is the Bloodsucker can still
  review other members' trades.
- **No trade-back (BR-32).** A player taken in an executed bite (`EXECUTED` or `AUTO_EXECUTED`)
  this season cannot be traded to the member he was taken from, from either side of the offer:
  code `BITTEN_PLAYER_TRADE_BACK`. He can go to any other team. Cancelled and open bites, and bites
  from an earlier season, do not count.

### Bloodsucker screens

Built in #1286. The UI never uses the word "Vampire".

- **Lobby draw (BR-04b).** While the draft is `SCHEDULED`, the commissioner sees "Draw the
  Bloodsucker" in the draft room. `POST /api/leagues/[id]/bloodsucker/draw` draws one active member
  with `crypto.randomInt` and, in one transaction under the League row lock, sets the Bloodsucker
  and writes a `LEAGUE_FORMAT_CHANGED` audit row with reason `BLOODSUCKER_DRAWN`, `method: DRAW`,
  the winner, every candidate and `drawnAt` (`src/server/leagues/bloodsuckerDraw.ts`). Only then
  does any client see it. Every lobby client polls `GET .../bloodsucker/draw` every 3 seconds (no
  Socket.IO needed) and plays the same 6-second reveal, timed from the committed `drawnAt` and
  derived from the draw id, so a client joining or refreshing mid-reveal sees the same frame and one
  arriving later sees the winner. A draw is refused (409) outside a Bloodsucker league
  (`NOT_BLOODSUCKER_LEAGUE`), after the draft starts (`DRAFT_STRUCTURE_LOCKED`), while a Bloodsucker
  is set (`BLOODSUCKER_ALREADY_SET`), and while any winner drawn this season is still in the league
  (`BLOODSUCKER_ALREADY_DRAWN`), so clearing the setting cannot re-roll. After a draw the only change
  is choosing a member in settings. A drawn Bloodsucker who leaves (BR-07) may be replaced by a new
  draw. Each season has its own draw: the audit row names its `seasonId`, and only the active season's
  rows count. A row from before 2026-12-22 names none and counts while the league has had one season.
- **League banner (BR-40, #1343).** `GET /api/leagues/[id]/bloodsucker` gives every member the
  Bloodsucker, its won-lost-drawn record from the current fixture's FINAL matchups, and every bite
  this season with both players (`src/server/leagues/bloodsuckerReadModel.ts`). The banner is on
  every league tab: in full on the overview, and compact (no record line, no bite list) on the
  others. The Bloodsucker gets a link to each open bite, the victim of an open bite is told its
  drops and trades are held, and a commissioner the server would let act gets a "Cancel" or "Cancel
  or redo" link on each bite (`commissionerActions`, from
  `src/server/leagues/biteCommissionerActions.ts`). A bite is granted by the scoring job, so the
  page re-reads the summary on window focus, when it becomes visible, every 60 seconds while
  visible and on a tab change; it polls and needs no Socket.IO (NFR-7). A failed refresh keeps the
  last summary and says it may be out of date.
- **Matchup warning (US-8 AC2).** In the Match Centre, the Bloodsucker's opponent sees, while their
  regular-round matchup is still `SCHEDULED`, that losing gives up a player and that the returned
  player takes the same lineup slot (BR-25). Finals matchups get no warning.
- **Bite picker (US-6, NFR-5, NFR-8).** `/leagues/[id]/bites/[biteId]`, for the Bloodsucker only
  (`GET /api/leagues/[id]/bites/[biteId]`). Both rosters are grouped by where each player sat in
  that round's scored lineup after autosubs (DEF, MID, RUC, FWD, UTIL, interchange and bench); any
  player may be taken or sent back (E2). It shows the deadline, the time left in words, and the pair
  the auto-bite would pick now (BR-28). While the server would refuse a bite (`ROUND_IN_PROGRESS`
  under E8, `EARLIER_BITE_PENDING`, `BITE_SUSPENDED`) every player is disabled and the block is
  shown under its own heading with the code and the server's reason. Saving shows "Saving the
  bite…"; a refusal shows its heading, code and reason; success shows only after the server
  commits. Players are native radio groups, so the picker works by keyboard and screen reader, and
  it fits 375 px.
- **Commissioner control (BR-35, E1, #1343).** The same page, `/leagues/[id]/bites/[biteId]`, shows
  a commissioner who is not the Bloodsucker the cancel and redo form
  (`GET /api/leagues/[id]/bites/[biteId]/commissioner`, `loadBiteReview`). It offers cancel on an
  open or executed bite and redo on an executed one; redo picks from both rosters as they stand
  once the original swap is undone. The reason is a labelled, required field of up to 500
  characters. A commissioner who is part of the bite, or a finished bite, gets no form and the
  reason with its code. The server decides every command; a refusal is shown with its heading, code
  and message, and success only after the commit.
- **Refusal wording (NFR-5, #1343).** Bloodsucker screens head each refusal by its code
  (`refusalHeading`, `src/components/league/bloodsucker/bloodsuckerDisplay.ts`) and always show the
  code and the server's message; a code or bite status the build does not know gets a generic
  heading or its own name. The My Team drop keeps the code too, so `BITE_PENDING`,
  `BLOODSUCKER_RESULT_PENDING`, `BLOODSUCKER_WINDOW_OPEN` and `BLOODSUCKER_AUTO_FILL_PENDING` are
  named. No screen calls the recalculate route, so
  `BLOODSUCKER_SELF_OVERRIDE` has a heading ready but no screen to appear on.
- **Bite reads are season-scoped.** The picker and the commissioner view read a bite by league and
  active season; a bite of another season is not found.
- **Activity (BR-39).** One message per granted bite (see the grant message above) and, unchanged
  from #1283, one per executed bite: "The Bloodsucker beat {team} {score} and took {player}, sending
  back {player}."

In a **No Losers** league a player's stats count only as far as his AFL club's result allows. The
setup rules (implemented in #1291, owned by `src/server/leagues/leagueFormat.ts`):

- No Losers works with either scoring mode and any category selection and directions. It has no
  settings of its own, no Bloodsucker (choosing it clears one), and no setup rules beyond a standard
  league's: FAAB allowed, the standard team counts, and no extra readiness blockers.
- The format locks with the draft structure (see [Settings locks](#settings-locks)). Because No Losers
  changes scoring, moving into or out of it also locks with scoring when the competition is published
  (409 `SCORING_SETTINGS_LOCKED`), even before the draft starts. Every change is audited as
  `LEAGUE_FORMAT_CHANGED`, as above.
- League creation and settings explain the rule wherever the format is chosen (text in
  `src/lib/leagueFormatOptions.ts`): a win counts in full; a draw or a loss by 1 to 5 points counts
  half; a loss by 6 or more counts nothing. It applies to every category, low-wins included, so a
  losing player's clangers, frees against and turnovers are zeroed too.

Scoring (#1294; the rule is `src/server/leagues/noLosersResultRule.ts`, its wiring
`src/server/leagues/noLosersScoring.ts`):

- Each counted player's stats are multiplied by his club's stored result in the game his stat row
  belongs to: win 1, draw or loss by 1 to 5 points 0.5, loss by 6 or more 0, abandoned 1. Bench and
  interchange stay uncounted, a player with no stat row is unavailable as in any league, and
  autosubs never replace a starter because his club lost.
- The join uses the Statly match id (`matchUid`, e.g. `2025-R18-GEE-HAW`) that stat rows and
  `AflMatchResult` both carry, compared by season, round and the two club abbreviations in either
  order, since the stats feed and Footywire's match page may disagree on home and away (#1315); the
  stat row's club abbreviation then picks its side. The provider's club spelling is never compared
  with the result's club names.
- Footywire posts stats and results only for finished games. When live player stats are on, a player
  whose game is being played shows "Result pending" with his raw stats so far. While
  a round is live, a player whose game has a stored result shows his multiplier and counted stats;
  one whose finished game has no stored result yet shows "Result pending" with raw stats, and the
  team total stays provisional.
- A round cannot become FINAL while a finished game has no stored result or a counted player cannot
  be joined to his game's result. It stays LIVE, the matchup shows "Waiting on the result of {home}
  v {away}", a commissioner finalize is refused (`AFL_RESULTS_MISSING`), and the scheduled job
  reports the stalled round as `afl-results-missing` with the same lines.
- Season figures (`pointsFor`, category season totals, season DE%) use counted totals; raw totals
  remain on player pages.
- Standard and Bloodsucker leagues score exactly as before.

Screens (#1296; read-model helpers in `src/server/leagues/noLosersScreens.ts`, components in
`src/components/league/noLosers/`). Every state has words as well as colour, and works at 375 px:

- Each matchup box-score row shows a letter badge and text for the player's club result: "Won by
  12", "Half: drew", "Half: lost by 4", "Zeroed: lost by 20", "Abandoned: counted", "Result
  pending" or "Result unavailable". A halved or zeroed row keeps the raw line: the counted value with
  "of {raw}" under it, or the raw value struck through when zeroed. Screen readers hear the full
  sentence ("Zeroed: club lost by 20, not counted").
- A FINAL matchup is shown from its stored `LeagueMatchupPlayerScore` rows, so it always shows what
  was scored even if a result is later corrected; a live one from the stored results so far.
- The matchup page has an AFL results strip: every game of the round with its stored score and
  winner in words ("GEE won by 20"), "Result pending", "Playing · result at full time" (no in-game
  score exists) or the start time, and how many of each manager's counted (on-field) players are on
  each club.
- My Team squad rows and the free-agent list show the club's season win-loss-draw record from
  stored results (abandoned games left out), and free agents also show the league's current or next
  round's opponent. Facts only, no win probability.

## Calendar and fixtures

- Fantasy rounds are distinct from AFL rounds and retain stable fantasy-round identities.
- An excluded AFL round can be a fantasy no-matchup week. It is not a win, loss, or draw.
- An AFL club bye does not cancel the fantasy matchup; affected players have no game.
- Automatic fixtures use deterministic round-robin generation. Odd-team leagues require a schedule
  that distributes fantasy byes fairly.
- Manual or commissioner fixture changes invalidate/recalculate affected future competition state and
  create an audit entry. Completed finals remain historical records.
- A commissioner can swap two teams between fixtures of one regular-season round, byes included, until
  that round starts. Both fixtures change together or neither does.
- A league plays one AFL season, its active `LeagueSeason.year`. A league created (or drafting)
  after the AFL Grand Final defaults to next season; the Grand Final is taken as the last Saturday
  of September, Melbourne time, a fixed rule that does not wait for the finals fixture to be
  loaded. The commissioner can change
  the season only while the competition is in `SETUP` (`PUT /api/leagues/[id]/season-state`, 409
  otherwise), because publication builds fixtures and round timings from it. Owned by
  `src/server/leagues/seasonYear.ts`.

## Lineups and locks

Active scoring slots are `DEF`, `MID`, `RUC`, `FWD`, and optional `UTIL`. `INTERCHANGE` and legacy
`BENCH` state do not score unless a persisted lineup/autosub transition makes the player active.

Lineups autosave through authenticated, league-scoped server commands and expose saving, saved,
unsaved, failed, and locked states. The latest saved lineup may carry to the next playable round under
the current competition rules. It carries as the coach picked it: an autosub covers one round, so the
starter it replaced is back in his spot in the next round's default lineup.

A carried lineup keeps a player who has a bye or is injured. My Team then offers "Replace bye and
injured", which puts a fit squad player who suits the spot in his place, from the bench first and then
the interchange. It never moves a locked player, and nothing is saved until the coach confirms.

The default lock policy is the official start of each player's AFL match. The alternative locks the
whole round at Thursday 7:00 pm Sydney time (`Australia/Sydney`), whatever the league's timezone, so
the lock always falls before the Thursday night game; a configured round deadline overrides it. A
league has one configurable timezone, `LeagueSettings.timeZone` (default `UTC`), and it is for
display only. Competition rules carry no timezone; a `leagueTimeZone` key left in older stored rules
is ignored. Locked players cannot be moved, removed, or replaced manually. Official fixture
updates can change an unlocked player's lock time; an unknown start time remains explicitly pending.

A player whose AFL game has started in the round in progress cannot leave his roster until the round
ends (owner decision 2026-11-08), whatever the lock policy: a free-agent drop answers 409, a waiver
claim that would drop him fails at settlement, and a trade that includes him is refused at proposal,
counter, acceptance and commissioner approval (409, code `PLAYER_LOCKED`); a vetoable trade whose
review ends mid-round, and a commissioner review left with nobody to approve or vote on it, wait
and complete at the first run after the round ends. The check reads the
official fixture start times (the source lineup locks use), not a lineup row's stamped `lockedAt`; a
player whose game start is unknown is held once the round has started, and unreadable match timing
refuses the move (503) rather than guessing. A player who does leave a roster is removed from that
member's unlocked lineup rows from the round in progress onward. Scored rounds keep him, and so does
a round whose whole lineup has locked (the Thursday lock or a round deadline has passed), because
the manager can no longer fill his slot there; he leaves the later rounds. Owned by
`src/server/leagues/playerMoveLock.ts`.

Match timing is read before the move takes the League row lock, and the wait for that lock can last
many seconds. The check therefore also returns the next round lock (the Thursday lock or a round
deadline) or start, and the move compares it with the clock once it holds the lock, without reading
match timing again (`src/server/leagues/moveTimingGuard.ts`). If that time has passed, nobody moves:

- A drop, add, bite, trade acceptance or commissioner approval answers 409, "Nobody moved: the round
  just locked or a match just started. Try again." The next try judges the move afresh: it is
  refused for the usual reason if one of its own players has started, and otherwise goes ahead and
  leaves a locked lineup as it is.
- The trade cron and the auto-bite leave the move for their next run.
- A waiver run reads the timing again and judges the same claim before any later one, so waiver
  order holds.

### Earlier rounds still open

A postponed AFL match keeps its round, so a fantasy round can still be open after a later one has
started. The round in progress is always the newest one that has started; an older open round never
takes its place. In every round a player scores for one team at most, and points from a match he has
played stay with the team he played it for:

- An earlier open round holds only the players of a match being played, for three hours from its
  start. Players who have
  finished their match there, or are still waiting for it, can be moved.
- A move takes the player out of his old team's lineup there only if his match in that round has not
  started. The fixture decides that, not the row's `lockedAt`, which can hold the time the match was
  first set down for. Whole-locked rounds stay as they are. Without a readable fixture the move is
  refused (503).
- A lineup save refuses a player who is in another team's lineup for the round.
- A player who was locked in a round's lineup when he left the squad keeps his spot in it. A save
  never removes him, need not name him, and cannot use his spot; My Team shows him there as locked,
  marked "Left squad", with a line that says why.

A default lineup stands in for the one the coach could have had. It leaves out a player who is in
another team's lineup for the round, and one who joined the squad (by trade, waiver, free agency or a
bite, not the draft or the Bloodsucker's auto-fill) after the round locked or, when players lock one by one, after his own match
started. Each default is written under the League row lock against the roster of that moment; if the
league is busy it waits for the next run. Owned by `src/server/leagues/defaultLineups.ts`.

A lineup save takes the League row lock that drops, trades, waiver awards and add-and-drops take,
then re-reads the roster before it writes. A roster move therefore either commits first, and the save
answers 409 asking the manager to try again, or waits until the lineup is stored and then removes the
departed player from it, so a saved open-round lineup names a player who has left the roster only
if he had already played.
A save that cannot get the row within 8 seconds (round scoring holds it) answers 409 with a "try
again" message and stores nothing. The website and the app send the saved lineup they started from
(`base`). If another device has changed it since, the save answers 409 with code `LINEUP_CHANGED` and
stores nothing; the page then loads that lineup and lays the manager's own changes over it, to check
and save again. A client that sends no `base` skips this check. Owned by `saveMemberLineup` in
`src/server/leagues/lineupService.ts`.

The same rule keeps a free agent whose AFL game has started in the round in progress from joining a
roster until the round ends (owner decision 2026-11-11): free-agent Add
(`POST /api/leagues/[id]/roster/add`, through `src/server/rosters/freeAgentAdd.ts`) answers 409 with
code `PLAYER_LOCKED` ("<name>'s game has started; he can be picked up after the round ends."), and 503
with code `TIMING_UNAVAILABLE` when match timing cannot be read. A waiver claim for such a player stays pending
(owner decision 2026-11-15): the waiver run leaves it unsettled, and a later run settles it once the
round has ended.

### Lineup reminders

The hourly reminders run (`/api/cron/reminders`, `src/server/leagues/lineupReminders.ts`) emails and
sends a phone notification to coaches whose team needs a change. A coach whose lineup is ready hears
nothing, and neither does one with no matchup that round or no players.

- In the 24 hours before the lock: players on the field with a bye or on the injury list (a `TEST`
  listing still counts as available), empty spots on the field, or no saved lineup at all.
- In the last 2 hours: the same, for a coach who has saved a lineup. The run is hourly, so this lands
  1 to 2 hours before.
- After the round has begun, in a league where players lock one by one: a listed player on the field
  whose own game starts within 4 hours, one message for each such player.

No message repeats. The "Lineup reminders" switch in Team settings turns both
channels off. The injury list is read every 6 hours in season, so a player withdrawn closer to the
bounce than that is not caught: Statly has no feed of the final AFL teams.

## Interchange autosubs

- Autosubs resolve from official participation evidence after the applicable AFL round is complete.
  A player did not play when his stat row in a final match shows zero minutes, or when his club has
  a confirmed bye (recorded as a club bye). The provider writes rows only for players who took the
  field, so a player his club did not select has no row: he also did not play once his club's match
  in that AFL round is final and that same match has stat rows for his club that all map to Statly
  players (the club's team sheet is ingested and identity-mapped; an unmapped row may be the player
  himself under an unreviewed provider id). A player whose club's match was recorded as abandoned
  (see "Standings and finals") and who has no row did not play either. In every other case a lineup
  player without a row keeps the round waiting; it is never scored as a zero.
- Candidates are considered in persisted interchange order and must be eligible for the vacated slot.
- A non-playing candidate is skipped. If no candidate qualifies, the active slot scores zero.
- Each replacement contributes once; active/interchange state and the decision reason are persisted.
- Manual movement of an unlocked interchange player changes the later autosub candidates.

Autosub results must be deterministic and auditable from saved lineup state, fixture/participation
evidence, slot eligibility, and candidate order.

When two scoring runs of a round overlap, the first to make an autosub scores the round. The other
stands down: it scores nothing and answers `OVERTAKEN_BY_ANOTHER_RUN` (409 on the commissioner route).
The scheduled job reports that round as `stoodDownRound`, not as scored or failed, and leaves the
league's later rounds to the other run or its next one.

## Standings and finals

Standings preserve matchup and category wins/losses/draws plus totals used for deterministic ordering.
The selected standings tie-break category must be one of the league's enabled categories; its configured
direction applies to ordering. Remaining ties use stable competition data rather than browser order.

A round becomes `FINAL` only when every AFL match in it is final and every matchup with two teams was
scored. A [forfeit](#forfeits) counts as scored. A commissioner's finalize request on a round with an AFL match not yet final is refused
(`AFL_MATCHES_NOT_FINAL`, HTTP 409). An AFL match that is cancelled, or abandoned without a result,
never gets a Footywire match page, so the fixture never marks it final. Once an operator records it
with `npm run record-abandoned` (docs/runbooks/monitoring-and-alerts.md), it counts as final in every
league format, its players count as did-not-play, and a later fixture refresh does not reopen the
round. Nothing else marks a match abandoned. A `FINAL` round may still be recalculated, for example after a stat
correction, but every change to a `FINAL` matchup's stored result (status, winner, category
wins/draws, each side's category rows and points for) writes one `FINAL_ROUND_RESCORED` competition
audit entry per changed matchup, in the same transaction as the new scores. Its payload holds the
season, round, matchup, trigger (`manual` with the commissioner as actor, `cron`, or
`result-correction`), and the result before and after. A recalculation that reproduces the stored
result writes none. Standings are recomputed from the corrected round as usual (owner decision
2026-11-11, process-map finding roster-scoring-11).

AFL stat corrections are applied the same way in every league format. The stats ETL rewrites a
`PlayerMatchStat` row only when its source checksum changes, and each evening run re-reads the matches
of the last 7 days, so a correction can arrive after a round is `FINAL`. The hourly scoring job re-scores
a `FINAL` regular-season round when a stat row of its AFL round was written after the round's
matchups were finalised (with a ten-minute margin for a write that committed while the round was
being scored), with no actor and trigger `cron`. It does this only while the round started less than
14 days ago (`FINAL_ROUND_STAT_CORRECTION_WINDOW_DAYS`), and only for the league's active season and
current fixture version, so an older round or season is never touched. The re-score stamps the
matchups' `finalizedAt` again, so one correction re-scores a round once (twice at most when the
correction lands inside the margin). A recorded autosub is never undone, but the re-score runs
autosub resolution again, so a correction can add one: a bench player who now has a stat row can
replace a starter who did not play and had no eligible replacement before. Standings follow the new
result. Finals rounds are never re-scored for a stat correction: their winners advance the bracket
from the frozen seeds, so a corrected finals stat leaves the stored finals result as it is. A
corrected regular round still moves the ladder but never the seeds.

In a No Losers league an AFL result can be corrected after the round is `FINAL` (epic #1290 BR-23,
#1295). The ingest supersedes the stored result row with its reason. The hourly scoring job then
finds every round whose per-player scores (`LeagueMatchupPlayerScore`) still name a superseded result
and recalculates it the same way, with no actor (system). Each changed matchup's audit entry has
trigger `result-correction` and lists `resultCorrections` (superseded result id, the id that replaced
it, the reason). A matchup winner may change; standings follow. After the re-score the round names
only current results, so it is not picked again, and an unchanged re-ingest triggers nothing. Only
the league's active season and current fixture version are re-scored. A round the recalculation
cannot re-score yet (its stats are unavailable) is reported as pending in the scoring job's response
and summary, not as re-scored, and is tried again on the next run. A FINAL round is never demoted:
if a corrected result can no longer be joined to its game, the recalculation is refused
(`FINAL_ROUND_RESULTS_UNJOINED`), the stored FINAL scores stay, and the scoring job logs the failure
(#1315).

Supported finals sizes are 4, 6, and 8 teams. Seeding comes from finalized regular-season standings.
The seeds are fixed the first time every regular round is `FINAL`. The order is stored in the
`FINALS_RESEEDED` audit entry (`seeds`) that records the first finals fixtures, and every later
scoring pass for that fixture version advances the bracket from it. A re-scored regular round, such
as a commissioner recalculation or a No Losers result correction, still updates the ladder, but it
does not change the seeds or the finals already played. A finalist whose membership ends keeps
their seed and their place in the bracket, and [forfeits](#forfeits) every final not yet scored. A final
that was already `FINAL` stands.

When fewer teams are left in the league than the finals need, the teams that played the fixture and
have left take the last seeds, in ladder order among themselves, below every team still in the league.
They forfeit, so their opponents go through and the bracket is always full. The finals are not seeded
while a regular round is not `FINAL`, or while a matchup in a `FINAL` regular round is waiting to be
scored again. If the seeding was missed, the hourly scoring job does it when it reaches the first
finals round, then scores that round in the same run. If there are still too few teams, it logs an
error and leaves the bracket empty
([runbook](../runbooks/monitoring-and-alerts.md#finals-seeding-failed)).

Finals progression is persisted and recalculated only through the competition service. A drawn final is
resolved by the higher qualifying seed unless the published rules explicitly change before play.

That includes the Grand Final (owner decision 2026-12-22): the higher seed is the League Premier, and
the Standings page says the Grand Final was drawn. The seeds are the fixed ones above, never the
current ladder. The match itself stays a draw. If the seeds cannot be read, no premier is named. A
season whose Grand Final was not played has no premier, and a league with no finals series takes its
ladder leader.

A final that both teams forfeited has no winner, so it is decided the same way: the higher seed goes
through, or is the premier. There is one exception. If the higher seed had left the league when the
final was scored and the lower seed had not, the lower seed goes through. When both had left, the higher
seed still goes through, so the bracket can finish. Standings says that both teams forfeited the Grand
Final. A finalist who leaves after a final was scored does not change who went through or who the
premier is.

A team keeps playing its regular-season fixtures after its manager deletes their account, and its
results count to the end of the regular season. In a league with no finals series, it is the premier if
it finishes on top. The live ladder lists only the managers still in the league; the recorded ladder
lists every team that played.

## Commissioner changes

Commissioner authority never bypasses authentication, league membership, or the published-rules
boundary. Consequential overrides record the actor, time, reason, prior/new values, and affected state.
The UI must explain recalculation or invalidation before confirmation.

A commissioner can undo the last draft pick while the draft is paused; see
[undoing a pick](../domain/draft-and-waivers.md#undoing-a-pick).

After the draft, a commissioner can fix a roster from league settings: put a player on a team, take
them off it (onto waivers) or move them to another team, always with a reason. The move follows the
rules of any other: not once the player's game has started, not onto a full team, not for a team with a
Bloodsucker bite waiting, and not once the season is over. A waiver hold or claim does not stop it, so
a player dropped by mistake can go straight back. The player leaves the old team's unlocked lineups
and any trade offer they are in is invalidated; points already scored stay. League activity names the
commissioner, the move and the reason, and a `ROSTER_CORRECTED` audit row keeps them. A commissioner
cannot fix a roster when their own team gains or loses the player: another commissioner has to.

Scores have no manual override. Late AFL stat corrections re-score a round on their own.

A commissioner never approves their own trade (owner decision 2026-11-14). In a league whose trades
go to commissioner review, a trade with the owner or a co-commissioner on either side goes to a veto
vote instead, decided when it is accepted; a commissioner who is a party to a trade already in
commissioner review can reject it but not approve it. The vetoes that block a trade are the league's
threshold capped at the active teams outside the trade, so a veto can always pass. It is counted
when each veto is cast and again when the review window ends: if voters have left and the vetoes
already cast now meet the threshold, the trade is vetoed, not completed.

Further rules (owner decisions 2026-11-15):

- A veto vote that no team is left to cast is no review. In a league with no active team outside the
  trade, the trade completes when it is accepted.
- Commissioner review ends after the league's trade review hours, like a veto window. A trade the
  commissioner has not approved or rejected by then is approved by the trade cron. A commissioner
  cannot approve a trade after the league trade deadline; they can still reject it.
- Once the league trade deadline passes, the trade centre says so, offers no new trade, and hides
  accept, counter and approve. Decline, withdraw, reject and veto stay. A trade already in review
  shows when it goes through if nobody stops it.
- The trade builder checks both squads against the roster limit before the offer can be reviewed, and
  names the team that would be over it. The server checks again at every step.
- A trade already in commissioner review whose commissioner becomes one of its two teams (ownership
  moved, or a team was made co-commissioner) is moved by the trade cron to the review it would get
  if accepted now: a veto vote with a fresh window, or completion when no team can vote.
- The league rules in the trade centre are the same for every viewer. Each team carries
  `isCommissioner`, and the composer shows the review an offer to the chosen team will actually get.
- Two trades completing at once for the same team are checked against the trade limit and roster
  size one after the other, under the League row lock.
- A counter is checked against the trade limit like a new offer, so a team that has reached its
  limit cannot send one.
- Accepting a trade runs the same ownership, roster size, trade limit and Bloodsucker checks as
  completing it, whatever review it would get. A trade that fails them is invalidated at accept
  rather than sent to a veto vote or commissioner review that could only end invalidated.
- A trade keeps the player id a roster row in the league holds, even when that id is an older alias
  of a merged player, so the ownership check and the swap find the row. Any other id resolves to its
  canonical player.
- The trade cron reads past trades it must leave for a later run (a bite waiting, a player whose
  game has started), up to ten batches, so they cannot keep later trades from being processed.
- The trade cron runs every five minutes. It waits up to 5 seconds for a league another writer holds
  (round scoring), then skips that league's other trades for the run, and it starts no trade after
  15 seconds. What it skips is picked up five minutes later.

Owned by `src/lib/trades/tradeAcceptancePath.ts` (the review a trade gets) and
`src/server/leagues/trades/tradePolicy.ts`.

## Required regression coverage

Changes to these rules need focused tests for normalization, category direction/draws, standings,
round-robin/byes, locks, autosubs, finals progression, authorization, and audit records. User-visible
changes also require direct-load and responsive browser verification.
