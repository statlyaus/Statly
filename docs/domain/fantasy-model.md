# Fantasy model

## Category head-to-head

Statly leagues compare the aggregate statistics of active lineup players in a weekly head-to-head
matchup. Each league selects categories and a direction for each category (`HIGH_WINS` or `LOW_WINS`).
Bench and interchange players do not contribute until a valid lineup or autosub transition makes them
active.

The two supported scoring modes are defined in `src/types/leagues.ts` and implemented by
`src/server/leagues`:

- `H2H_EACH_CATEGORY`: category wins, losses, and draws are added directly to the standings.
- `H2H_MOST_CATEGORIES`: the team winning more categories receives one matchup win; equal category
  wins produce a matchup draw.

The default real-data preset is defined in `src/types/fantasyCategories.ts`:

1. goals
2. tackles
3. inside 50s
4. intercepts
5. contested marks
6. rebound 50s
7. contested possessions
8. effective disposals
9. score involvements

The supported category registry, labels, formats, and aliases live in that same source file. Do not
duplicate the registry in documentation or UI-specific constants. League scoring maps each category to
the stats field the ETL stores through `src/server/leagues/liveStatsAdapter.ts`; every category has an
ETL source (see `etl/README.md`).

## League and season scope

A league is the tenancy boundary for membership, roles, teams, drafts, rosters, fixtures, trades, and
waivers. Season-dependent features also carry a `LeagueSeason` identity. Every protected query, write,
cache key, room, or event must retain the league and applicable season scope.

Every league has an active season (`League.activeSeasonId`): league creation and the development
test draft set one in the transaction that creates the league
(`startLeagueSeason`), and the 2026-11-08 season-scope migration gave one to every league that
lacked it. A draft's final pick needs it: the roster projection seeds waiver priority in that season. Season-scoped rows carry
`seasonId`, a foreign key to `LeagueSeason` that cascades on delete:

- social and trade rows, since they were added;
- `LeagueCompetitionRound` and `Draft`, both required since 2026-12-22. `Draft.seasonId` is unique:
  one draft per season, so a league keeps the drafts of its earlier seasons;
- since 2026-11-08: `LeagueLineup` (and its players and autosubs through the lineup),
  `LeagueMatchupScore`, `LeagueStanding`, `WaiverPriority` and `TeamAction` (waiver claims and drops).
  Existing rows were backfilled to the league's active season, and all five columns are required. Keys:
  one lineup per member, season and round; one ladder row and one waiver priority row per member and
  season.

Season-scoped services take the season from `League.activeSeasonId` through
`src/server/leagues/activeSeason.ts`, which throws `ActiveSeasonMissingError` instead of falling back
to league-wide rows. Waiver queries use the `inActiveSeason(leagueId)` where-filter from the same file
(the row's season is the league's active season), so a write needs no extra read. Republishing a competition clears only the active season's lineups, matchup
scores and standings, and standings are rebuilt from that season's final scores only.

A league's draft is the draft of its active season. Every server read of it goes through
`src/server/draft/activeSeasonDraft.ts`: `findActiveSeasonDraft` for a direct read,
`ACTIVE_SEASON_DRAFT` with `activeSeasonDraftOf` for a league's `drafts` relation, and
`activeSeasonDraftWhere` for picks and order rows filtered by their draft.
`tests/unit/activeSeasonDraftReaders.test.ts` fails on any server or API source that reads a draft by
league alone or takes the latest of a league's drafts.

The current fixture is the active season's: competition rounds of the active season at the league's
current rules version (`competitionRulesVersion`). `currentFixtureRoundWhere` and
`currentFixtureMatchupWhere` in `activeSeason.ts` express it, and every server read of a league's
rounds or matchups goes through them (`tests/unit/activeSeasonFixtureReaders.test.ts` fails on one
that matches the version alone or reads every season). A round of an older season is that season's
history, never current. A matchup is current when its round is. One with no round (legacy rows) names
no season, so it counts only while the league has had a single season. Round
recalculation refuses (`COMPETITION_NOT_PUBLISHED`) while a league with a published fixture version
is back in setup, and a lineup save in setup falls back to the setup lineup when the active season
has no round.

`LeagueMatchup` carries its season only through its competition round. `LeagueRosterPlayer` and
`QueueItem` carry none: they are the current season's, and a rollover deletes them.

### Starting the next season

`startNextSeason` (`src/server/leagues/startNextSeason.ts`, `POST /api/leagues/[id]/seasons` with the
`fromSeasonId` being left) moves a finished league to its next season. Only the league's owner may;
co-commissioners get 403. It runs in one transaction under the League row lock, so two calls make one
season and the second gets 409. `loadSeasonRolloverState` (`src/server/leagues/seasonRollover.ts`)
holds the conditions, and the commissioner page asks the same function, so it never offers a rollover
the command refuses. The transaction:

- freezes the ended season's result (below) before anything else changes;
- creates the `LeagueSeason` and makes it active. Its year is the one after the season just played, or
  the season now being drafted for if that is later;
- sets the competition back to `SETUP`, unlocks scoring settings and clears the draft start time (the
  worker would otherwise start the new draft from last season's), keeper lock deadline, trade deadline,
  Bloodsucker, first AFL round and excluded AFL rounds. Every other setting (including `keeperCount`)
  is kept. `competitionRulesVersion` is not reset, so a new fixture never reuses a version an older
  season's rounds hold;
- snapshots every active member's final roster into `LeaguePriorRosterPlayer` for the new season
  (defining each team's eligible keeper pool), then deletes rosters and pre-draft queues, and creates
  no draft: the commissioner sets one up next;
- closes what was still open in the old season: pending claims and drop holds become `CANCELLED`,
  trades `EXPIRED`, bites `CANCELLED` and open chat reports `CLOSED`, all three with reason
  `SEASON_ENDED`;
- copies mutes that are still running to the new season. Chat, boards and Activity start empty.

After it commits, open tabs are told to move to the new season's chat; see
[realtime](../architecture/realtime.md#room-names).

The ended season's result is `LeagueSeason.finalResultJson`, built and validated by
`src/server/leagues/seasonResult.ts`: the rules used, the ladder in final order, the finals, the finals
seeds, the Grand Final teams, the Bloodsucker and the champion. A ladder is ranked from settings that
belong to the league (categories, directions, tie-break, `draftSlot`) and change afterwards, so a past
season is only read from this column and never ranked again. It holds member ids and numbers and no
names, because account deletion has to be able to remove a name. A season with no result, or one that
fails validation, shows "Final standings were not recorded". `GET /api/leagues/[id]/seasons`
(`pastSeasons.ts`) returns the past seasons to active league members, with team names read from
`LeagueMember` whether or not the member is still in the league.

The live ladder and the frozen one both come from `loadSeasonLadder`
(`src/server/leagues/seasonLadder.ts`). The live one reads `LeagueStanding`, which scoring keeps for
active members only. The frozen one counts every team's final regular scores with
`calculateStandingsRows`, as scoring does, because a departed manager's row stops at their last round
or is deleted by a rebuild. The champion of a finals series comes from
`resolveGrandFinalChampion` (`seasonChampion.ts`) on both. Its outcome is `GRAND_FINAL_FORFEITED` when
both finalists forfeited.

The old season's draft, picks, rounds, matchups, lineups, scores and standings are never written.
A round recalculation that was already running when the season changed writes nothing: it takes the
League row only while the season it read is still active. A waiver claim is checked again under the
same lock. A league settings save sends the `seasonId` its form was loaded with and is refused (409
`SEASON_CHANGED`) once that season is no longer active, because the form sends every field and would
put the old draft time, trade deadline and Bloodsucker back.

Firebase identity establishes who the user is. Prisma membership and role data decide what that user
may see or change in a league. Owner, commissioner, member, roster owner, draft participant, and waiver
claimant permissions are domain decisions, not client navigation decisions.

Every league is created in Prisma, so a league with no Prisma row is legacy data and is treated as not
found. The user league list (`GET /api/leagues/user/[userId]`) and the league draft read
(`GET /api/leagues/[id]/draft`) answer from Prisma only and never read Firestore league documents.

Membership changes run as Prisma commands in `src/server/leagues/memberCommands.ts`, which check the
persisted owner and active membership in the same transaction as the write. The owner may remove a
manager, and a manager may leave, only until the draft starts or the competition is published,
whichever comes first; removal renumbers the remaining draft slots and rebuilds the draft order.
After either, rosters, fixtures, and standings depend on every team, so managers are not removed: the
command refuses with 409, code `draft-started` or `competition-published`, and the commissioner page
shows the same reason (`memberRemovalBlock`). Joining closes at the same two points: the join refuses
with `draft-started` (400), or with `competition-published` (409) once the competition is published, because
publication built fixtures only for the teams it had and a later team would never play. Publication
holds the League row lock that joins and removals take, and refuses (asking the commissioner to
publish again) if the active teams changed after it read them. Deleting an account is the one departure
allowed between publication and the draft. It withdraws the fixture in the same transaction
(`withdrawPublishedFixture`, `src/server/leagues/fixtureWithdrawal.ts`): the league returns to `SETUP`,
its publication date and scoring lock are cleared, and `competitionRulesVersion` goes up, so no round
is current and joining opens again. The withdrawn rounds stay stored until the next publication deletes
them. Ownership transfer makes the previous owner a manager.
Firestore member documents are written afterwards as a compatibility projection. The member list,
member update and team settings routes treat a league with no Prisma row as not found; they never
decide existence, membership or a write from Firestore.

Once a join, leave or removal has committed, the route posts it to the league's Activity feed
(`MEMBER_JOINED`, `MEMBER_LEFT`, `MEMBER_REMOVED`; `src/server/leagues/memberActivity.ts`), so
members see who came and went. An account deletion posts only when it withdrew a fixture, and says "A
coach left the league" because the team name is erased. A failed post is logged and leaves the
membership change in place.

New board posts reach members through the bell in the top bar. The post's transaction writes
one `LeagueNotification` row per other active member whose switch is on in social notifications:
announcements, trade discussions, or all message-board posts, which covers every category
(`src/server/leagues/social/socialNotifications.ts`). Removing a post deletes its rows. The bell
(`/api/notifications`) lists and marks them across the user's leagues, each limited to that league's
active season. Its footer opens the notification switches of the league on the page, or else of the
league last opened. A reply notifies the post's author when "Replies to my posts" is on, never for
their own reply. Removing a reply deletes its row, and removing a post deletes the rows for it and its
replies; restoring either does not notify again.

League chat has mentions. Typing `@` and a letter in the league chat composer lists the league's
other active members by team name, and the message stores each pick as `<@memberId>`, so old
messages show a team's current name. A member who has left shows as "@former member". A new
message notifies each active member it mentions whose "Mentions" switch is on, never its author.
Edits and restores never notify, and removing the message deletes its rows. DMs and groups have no
mentions. The two in-app badge switches are not wired yet.

The bell also covers a coach's own trades and waiver claims (`src/server/leagues/moveNotices.ts`).
The transaction that records a trade event writes one row for each team in the trade except the
coach who acted, including when a roster change or a bite ends the trade; a single veto that does not
end it writes none. When an accepted trade starts to wait for a commissioner, each commissioner gets a
row too, which is marked read once the trade leaves that review, whoever or whatever decided it. Acting
on a trade marks the coach's own notices for it read. The transaction that
settles a waiver claim writes one row for the coach who made it, won or missed with the reason, and
nobody else's claim is mentioned. The league's "Trade offers" and "Waiver updates" switches turn these
off along with the phone notification. The words and the link are built when the bell is read, so a
trade link opens that one trade (`tradeId`), or says it is not in the coach's lists: a commissioner
cannot see another pair's trade once it is settled.

Each row points at exactly one source: a post, a reply, a message, a trade event or a waiver claim
(CHECK-enforced).

A coach who has blocked another gets none of these notices for what that coach writes; see
[blocks](../architecture/realtime.md#reports-blocks-and-refused-words).

For the owner and co-commissioners the bell also shows one item for each league with reports
waiting for them ("2 reports to review"), which opens the reports page. It is counted from the open
`SocialReport` rows and has no `LeagueNotification` row, so marking everything read leaves it; it
goes when the reports are handled. Reports about something the manager wrote are not counted. The phone app does not list them.

## League creation defaults

The normalization boundary in `src/server/leagues/createLeagueContract.ts` supplies defaults when a
client omits optional values:

- 12 maximum teams
- private visibility
- UTC timezone
- automatic fixture generation
- `H2H_EACH_CATEGORY` scoring
- rolling priority waivers with no FAAB budget (the only waiver rule)
- the `STANDARD` league format; a `BLOODSUCKER` league is independent of scoring mode, can never use
  FAAB, and has its Bloodsucker member chosen later in
  settings or drawn in the draft lobby; a `NO_LOSERS` league is independent of scoring mode and has no setup rules of its own
  (see [league formats](../product/league-competition-rules.md#league-formats))
- the real-data nine-category preset
- normalized active lineup slots and category directions
- the AFL season of the draft date, or of the creation date when there is none: next season once
  that year's Grand Final has passed (see
  [league competition rules](../product/league-competition-rules.md#calendar-and-fixtures))

Clients may expose additional choices, but they must submit values supported by the server contract.

## Matchup calculation

For each category, active player totals are aggregated for both teams and compared in the configured
direction. The result records home/away totals, the category winner or draw, category win counts, and
the overall matchup result. Each category's aggregation rule lives on its definition in
`src/types/fantasyCategories.ts` (`aggregation`, `sum` by default) and is applied in one place,
`aggregateLineupCategoryTotals` in `src/server/leagues/matchupScoringEngine.ts`.

Disposal efficiency is a ratio, not a sum or an average of player percentages (owner decision,
2026-11-11): team DE% = total effective disposals / total disposals x 100 across the team's counted
players. A player with no disposals adds 0 to both totals. A team with no disposals has no DE%: its
value is stored as `null`, shown as "–", and it loses the category to any opponent with a value
regardless of direction (drawing only when neither team has disposals) — including in a No Losers
league when a team's counted players are all zeroed. The player totals therefore carry `disposals`
(the ETL's `disposals`, or kicks plus handballs when both are reported) even though it is not a
category.

A season DE% follows the same rule: season effective disposals / season disposals x 100, never a
sum or mean of round percentages. One player's season DE% is pooled the same way, by
`src/lib/players/ratioStats.ts`, for Rankings, the draft list, auto-pick, free agents, lineup and
trade stats and the player page. A Statly Z scores it by volume: how many more effective disposals a
game he has than the pool's rate would give him from the same disposals, so a good percentage from
few disposals counts for little. Each round's stored category row for a ratio category
(`LeagueMatchupScore.categoriesJson`) keeps both sides' numerator and denominator as `homeRatio` and
`awayRatio` (`{ numerator, denominator }`), so no schema change is needed. The standings tie-break
total and the team category profile pool these (`aggregateFinalizedCategoryTotals` in
`matchupReadModel.ts`); the profile's league average for DE% is the league's pooled ratio. A round
with no disposals adds 0 to both sides and is not counted as 0%. A team with no season disposals has
no season DE%: it ranks below every team with a value, in the tie-break and the profile, whatever the
direction. A round stored before the parts were kept adds nothing to the season ratio until it is
recalculated.

In a No Losers league each counted player's totals are multiplied by his club result before
aggregation (see [league formats](../product/league-competition-rules.md#league-formats)); ratio
inputs are multiplied too, so a halved player's disposals count at half weight in DE%.
`LeagueMatchupScore.categoriesJson` stays team totals only. The per-player breakdown is its own
table, `LeagueMatchupPlayerScore` (league- and season-scoped, cascading with the matchup): one row per
counted lineup player per scored side, with the outcome (`RESULT`, `NO_STAT_ROW`, `RESULT_PENDING`
or `UNRESOLVED`), club result, signed margin, multiplier, the `AflMatchResult` row id used, raw and
counted totals, and the result rule version. A row was chosen over a versioned block inside the
score so each result row id is a real foreign key (a result row cannot be deleted while a score
uses it) and a result correction can find the scores it touches: the hourly scoring job re-scores
any round whose rows name a superseded result (#1295). Rows are replaced on
every recalculation of the matchup, and aggregating a side's counted totals re-derives its stored
categories. Standard and Bloodsucker leagues write no rows. The matchup read model shows a FINAL
No Losers matchup's player rows from these stored rows (counted values, raw values where halved or
zeroed, and the club result), never from a recomputation (#1296).

A [forfeited matchup](../product/league-competition-rules.md#forfeits) is marked on its stored category
rows, with no schema change: every row of both teams' `categoriesJson` carries `forfeit` (`home`, `away`
or `both`), read from that row's own side, so the away team's row has home and away swapped. The
forfeiting team's values are `null`. When both forfeit, each score row has `matchupLoss: true` and every
category as a loss, and the matchup has no winner and no category wins or draws. A `both` row still says
`winner: 'draw'`, so read `forfeit` first. `isDoubleForfeit` in `src/lib/leagues/forfeit.ts` tells one
from a draw by the matchup's totals alone. `LeagueSeason.finalResultJson` keeps the same optional
`forfeit` on each final.

`pointsFor` (and each player's `total` on the matchup card) adds up the count categories only. A
ratio category is a rate, so DE% is left out. Neither value orders the standings or is shown on a
screen; they are kept on score and standing rows and in the matchup API.

The matchup read model (`loadLeagueMatchupReadModel`) returns the viewer's own matchup by default.
`?matchup=<id>` returns another matchup of the same round and active fixture; any other id is ignored.
`leagueMatchups` lists every two-team matchup of the round, scored the same way as the open card.
Every league member can therefore see every team's lineup for the round, before lock as well as after.

A team's page (`/leagues/[id]/teams/[memberId]`) is My Team with nothing to change and a Trade button for
each player. It reads `GET /api/leagues/[id]/lineups/[round]?memberId=`, which never writes to the team
being viewed: no default lineup is saved, no lock is stored. A coach's own team page goes to My Team.
Recent results and category ranks come from `GET /api/leagues/[id]/teams/[memberId]/insights`, asked for
after the lineup so they never hold it up.
Each player row also carries his AFL club and `game`: a bye, or the opponent, state and start time.
A score is present only once a final result is stored (`playerGames.ts`), because Footywire has no
in-game score.

Time on ground % is read and shown for players but is not a scoring category (owner decision,
2026-11-11): it is marked `selectable: false`, and league creation and the settings save refuse it.

A stat the provider did not report is unavailable, never a real 0 (owner decision, 2026-11-09);
a reported 0 stays 0. `src/server/leagues/liveStatsAdapter.ts` leaves a missing, null or non-numeric
value out of a player's totals and lists it in the row's `unreportedCategories`. A lineup player who
played but whose row lacks a stat one of the league's scoring categories is computed from (for DE%,
effective disposals and disposals) counts as missing, exactly like a
player with no row: the round stays unscored, the player is in `missingPlayerIds`, and the stalled-round
alert reports him once the grace period passes. Players confirmed as not playing (zero minutes in a
final match, a club bye, or left out of a mapped team sheet) are not affected.

A player with no disposals is the one exception. He has no efficiency and no effective disposals to
report, so when the row reports 0 disposals (or 0 kicks and 0 handballs) those missing values are
empty, not missing: he adds 0 to both sides of his team's DE% and does not hold the round.

While new teams can join (`leagueJoinStatus`), Standings numbers a blank place for each one still to
come, up to the league's `maxTeams`. An unclaimed imported team is named on its place. Blank places go
once the draft starts or the fixture is published.

Standings retain both matchup and category records. `H2H_EACH_CATEGORY` ranks by the accumulated
category result; `H2H_MOST_CATEGORIES` ranks by matchup wins/losses/draws while retaining category
totals for deterministic secondary ordering and display.

In a Bloodsucker league the same scoring transaction also grants, cancels or reactivates the
Bloodsucker's bite rights (`LeagueBite`, one row per won matchup) from each matchup's own FINAL
status and winner, so a right never exists without the result that earned it. After that
transaction commits, each bite it granted posts one league activity message, best effort
(`src/server/leagues/bloodsuckerGrantActivity.ts`; see
[Bloodsucker bites](../product/league-competition-rules.md#bloodsucker-bites)).

## Fixtures, lineups, and finals

League settings own the fantasy schedule, selected AFL window, lock policy, lineup slots, fixture
generation, and finals format. A fantasy bye/no-matchup week is different from an AFL club bye. Player
locks follow the configured policy and must not be inferred from browser time alone. The Thursday round
lock is always 7:00 pm `Australia/Sydney`; `LeagueSettings.timeZone`, the league's only timezone
setting, is for display.

Autosubs are resolved from saved lineup state and participation evidence. They must be deterministic,
persisted, and auditable; a player contributes at most once. Commissioner changes to published
competition state require an audit record and recalculation of affected future state.

Finals fixtures are published empty. `fillFinalsFixtures` in `src/server/leagues/matchupReadModel.ts`
fills them after a round becomes FINAL, and again at the start of scoring a finals round that still has
no teams. It ranks the seeds only while none are frozen in the `FINALS_RESEEDED` audit row: active
members first, then teams that have left but have scores in this fixture. `loadRoundForfeits` reads a
departed finalist from `LeagueMember.isActive`, not from its roster, because deleting an account after
the draft leaves the team's roster and lineups in place. `departedFinalists.ts` compares
`LeagueMember.leftAt` with the final's `finalizedAt`, so a result does not change when someone leaves
later.

The full product contract is in [league competition rules](../product/league-competition-rules.md).

## Transactions

Free-agent adds, waiver claims, and trade proposals, counters, and acceptances open only once the
league's draft is `COMPLETED`. Every transaction route asks one server guard,
`src/server/leagues/transactionWindow.ts`, before it writes; until then the request is refused with
HTTP 409, code `DRAFT_NOT_COMPLETE`, and the reason "Adds, waiver claims and trades open once the
league draft is complete." A league with no draft is treated the same way. Withdrawing, declining,
cancelling, and commissioner review are not transactions and stay available. Once the season is
complete (`LeagueSettings.competitionStatus` `COMPLETE`) the guard refuses adds, drops, waiver claims
and trade offers again, code `SEASON_COMPLETE`, until the league starts its next season.

In a Bloodsucker league the same guard then keeps adds, drops, waiver claims, and trade proposals,
counters, and acceptances closed to every member but the Bloodsucker until its exclusive window ends:
HTTP 409, code `BLOODSUCKER_WINDOW_OPEN`, with the close time (see
[league formats](../product/league-competition-rules.md#league-formats)). Callers pass the acting
member, so the guard can tell the Bloodsucker from everyone else. After the close time the guard
stays closed to the others until the auto-fill of the Bloodsucker's roster has run, code
`BLOODSUCKER_AUTO_FILL_PENDING`, for at most 60 minutes.

A member with a Bloodsucker bite waiting on them (`LeagueBite` `OPEN` or `WAITING_LOCK`) is frozen
until every such bite is done: free-agent adds, drops and trade proposals, counters and acceptances
are refused with HTTP 409, code `BITE_PENDING` (`src/server/leagues/bitePending.ts`), and their waiver
claims stay pending. The freeze starts at round end: from a round's end time until its matchups are
FINAL, the Bloodsucker's opponent is frozen the same way with code `BLOODSUCKER_RESULT_PENDING`. A trade with a frozen member on either side cannot complete until the bite
is done: acceptance and approval answer `BITE_PENDING`, and the veto-review cron holds it. The trade centre
marks such a trade as on hold and does not offer accept or approve. A bite not made by its deadline is made by the system: the 5-minute
`cron-bloodsucker` sweep (`src/server/leagues/bloodsuckerAutoBite.ts`) takes the victim's
highest-Statly-Z player for the Bloodsucker's lowest, never while a round is in progress or a postponed match of an earlier round is being played. A bite with no
pair (a roster is empty) ends cancelled as `NO_PAIR`, and a Bloodsucker holding a bite cannot drop its
last player (`LAST_PLAYER_BITE_HELD`). A bite itself is a roster swap through `src/server/leagues/rosterSwap.ts`
under the League row lock (see
[Bloodsucker bites](../product/league-competition-rules.md#bloodsucker-bites)).

In a Bloodsucker league the Bloodsucker is never part of a trade (`BLOODSUCKER_CANNOT_TRADE`), and a
player taken in an executed bite cannot be traded back to the member he was taken from for the rest
of the season (`BITTEN_PLAYER_TRADE_BACK`, read from `LeagueBite`). Both are HTTP 409 at proposal,
counter, acceptance and commissioner approval (see
[Bloodsucker trade rules](../product/league-competition-rules.md#bloodsucker-trade-rules)).

A player is waiver-only, winnable only by a claim at the next 6 am Melbourne waiver run, while he has
a `PENDING` waiver claim in the league's active season (until a run settles it, even once it is due),
or was dropped since the last waiver run or is still inside a drop's waiver period.
`src/server/waivers/waiverOnlyPlayers.ts` decides this for both the free-agent add, which refuses
with HTTP 409 and code `PLAYER_ON_WAIVERS`, and the player availability panel, which offers Claim
instead of Add. The panel asks the same transaction guard for all the viewer's leagues in one set of
reads (`getTransactionWindows`). While a league is closed to the viewer, an unowned player reads
`closed` there with the guard's own reason and is not counted as available.

## Data boundaries

Prisma owns protected fantasy state. Firestore match-stat documents are external scoring evidence and
compatibility projections. Normalize category names and player identity before they reach scoring;
never repair ambiguous identity by silently creating or merging protected rows in a read path.
