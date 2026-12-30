# AFL tipping

Statly tipping lets a signed-in user tip the winner of every AFL match and compare their tips with
friends in private comps. It runs on its own dedicated site (`tipping.statly.com.au`) with its own
landing page (`/tipping`), hub (`/tipping/hub`), tip sheet (`/tipping/play`), comps
(`/tipping/comps`), and standalone tipping shell: it shares sign-in, the fantasy database, and the
AFL fixture and results, and stays separate from fantasy leagues and players. The rules below follow
the AFL's own tipping game where it has a settled answer, and were chosen by the owner's standing
instruction on 2026-12-16 where a choice was needed.

## Tips

- A tip is one user's pick of the winner of one match (`Tip`, unique per user and match). These
  are the usual tips, and they count in every comp the user is in unless they have picked something
  different for one ([below](#different-tips-in-one-comp)).
- Each match locks at its scheduled start (`AflMatch.startTimeUtc`). A tip can be entered or
  changed until then. `saveTips` (`src/server/tipping/tipCommands.ts`) stores each tip with one SQL
  statement that succeeds only while the match is still `scheduled`, starts after the database's
  clock, sits in the requested season and round, and has the tipped club playing.
  The command reports which tips landed and why the others did not (`locked`, `club-not-playing`,
  `not-in-round`), and works out those reasons before it commits. Once the tips are committed the
  save answers with them, even if re-reading the round afterwards fails (`round` is then `null`).
  While the live guard runs, the fixture is refreshed hourly, and within the 15 minutes before each
  stored start (`etl/fixtureRefresh.ts`), so a match brought forward at short notice can take tips up
  to its stored start time.
- A match stays locked once its stored start has passed. If a later fixture refresh pushes the
  start back (a delayed bounce), the fixture ETL keeps the stored start and marks the match in
  progress (`holdStartedMatches` in `etl/fixtureIngest.ts`), so tipping does not reopen after other
  tipsters' picks and the tip split have been shown. The stored start can then read a few minutes
  earlier than the real bounce. A start pushed back by more than 6 hours is a postponement: the
  ETL takes the new start, so the match reopens for tipping until the replay starts.
- The margin match is the round's first match by start time (then by match id). A tip on it may
  carry a predicted winning margin from 0 to 300; a margin on any other match is refused.
- If a time change puts another match first after a tipster saved a margin, the margin stays on
  the match it was saved on: it still scores there, and the tipster can still change it there
  (`tipsterMarginMatch`). Once the match that now starts first has begun, that margin can be
  changed but not removed, because removing it would fall back on a margin error already known.
  `saveTips` also takes a margin on the match that now starts first (the tip sheet does not offer
  it); when both carry one, the earlier match's counts.
- If the match a margin was saved on moves to another round, the margin follows to the first match of
  the round it was given for (`carryMargins`), as long as the tipster has tipped that match and has no
  margin on another match of the round. The tip sheet shows it there, and it can be changed until that
  match starts. Clearing it brings it back; enter 0 to tip no margin.

## Different tips in one comp

Owner decision, 27 December 2026: a player can tip differently in a comp, and every match they leave
alone takes their usual tip.

- `TippingCompMember.ownTips` is the player's choice, off by default. It is offered when they start or
  join a comp while already in one that season, and on the comp page at any time until the season ends.
  Nobody else in the comp is told. Renewing a comp carries it over.
- `TippingCompTip` holds only what differs, one row per comp, user and match. `compTips`
  (`src/server/tipping/compTips.ts`) lays those rows over the usual tips by game, so a tip made before a
  home and away swap still counts. A match with no row follows the usual tip, including later changes.
- `saveTips` with a `compId` writes these rows under the same lock at the bounce, clubs and margin rules
  as a usual tip. One equal to the usual tip, club and margin, is removed instead. On the margin match
  a row with no margin means no margin in that comp.
- Scoring reads the rows whatever `ownTips` says now. Going back to the usual tips
  (`setOwnTippingTips`), and joining again after leaving, remove the rows for matches that have not
  started and keep the rest, so a match that has started keeps the tip it had. Once a round has started
  a row also stays if it, or the usual tip under it, has a margin, because the switch would move the
  margin after the first result is known.
  Such a row can only be changed after choosing different tips again. While its match is open, here or
  because a postponed match reopened, the comp page names it (`myTips.kept`).
- A save for a comp, and changing the choice, lock the comp row and then the `User` row, the order leaving and account deletion use.
- The Joker is one round for every comp, and the Gauntlet has its own picks. The tip split, reminders, the
  hub and match cards use the usual tips.

## Scoring

Scores are derived on read (`src/server/tipping/scoring.ts`) from the fixture, the current official
result (`AflMatchResult` with `supersededById IS NULL`, joined through `aflMatchJoinKey`, and read by
club name so a result stored with the clubs swapped still lines up) and the stored tips. Nothing
scored is stored, so a corrected result re-scores every comp the next time it is read.

| Case                                | Points                                                                                |
| ----------------------------------- | ------------------------------------------------------------------------------------- |
| Tipped the winner                   | 1                                                                                     |
| Tipped the loser                    | 0                                                                                     |
| Draw                                | 1 for everyone with a tip (nobody can tip a draw)                                     |
| Abandoned match                     | Void: nobody scores, and it does not spoil a perfect round                            |
| Started, no result yet              | Pending: not scored                                                                   |
| Started, no tip                     | The comp's missed-tip rule (below)                                                    |
| Perfect round (comp option, 0 to 9) | Bonus points when the tipster tipped every played match right; never with an auto tip |

- Each comp chooses what a missed tip counts as: `NONE` (the default for a new comp), `AWAY` or
  `HOME`. New comps started on `AWAY`, as the AFL game does, until 27 December 2026. Tipsters on other
  sites object to points for a tip nobody made, so it is now the owner's choice. Comps made before
  then keep their rule, and so does a renewal. The database column still defaults to `AWAY`, but
  `createTippingComp` always sets the rule. The rule applies at read time to a started match the tipster did not tip, including rounds
  played before they joined. Under `NONE` a missed match scores nothing, even a draw.
- On the margin match, the margin error is the gap between the actual margin and the prediction
  when the tipped club won, and actual plus predicted when it lost; on a draw, it is the prediction.
  A missing prediction counts as 0. An abandoned margin match adds nothing.
- The ladder ranks most points first, then the lowest total margin error; a full tie shares the
  place (1, 2, 2, 4). The comp page also shows perfect rounds, the current streak of correct tips, and each
  completed round's top tipster (points, then margin error).

- Finals count like any other round. The comp page says so, and tipping pages give finals their names
  ("Semi-finals") from the last home and away round (`countedRounds`).
- Once the comp's season is over (`isCompSeasonOver`), the comp page names the winner, or everyone
  who shares first place, unless nobody scored. Its code stops showing and joining is refused
  (`season-over`), because a newcomer's tips would already be in and could take first place.

## Comps

- A comp (`TippingComp`) has a name, an eight-character invite code, an owner and a season (the
  season being played when it is made, or the next one once that season is over; `compSeason`, below).
  Members (`TippingCompMember`) each choose a
  tipping name and can change it for that comp at any time, though not to a name another member has
  (`renameTippingMember`). An owner can run up to 10 comps in one season (earlier seasons' comps do not count);
  a comp holds up to 500 tipsters.
- Join by code or by pasting the invite link (`/tipping/comps?code=…`). Someone already in the comp gets
  a link to it; only that answer carries the comp id. Joining is rate limited per
  user because codes are short. A tipping page that sends a signed-out visitor to sign in keeps its
  query in `next` (the invite code, the tip sheet's season and round, a comp's round), and the
  fantasy host's `/tipping…` redirect to `tipping.statly.com.au` keeps it too.
- Only the owner can rename the comp, change its rules, issue a new code or remove a tipster.
  Removing a tipster also issues a new code, so they cannot rejoin with the old one. The scoring rules
  lock once any match of the comp's season has started, so nobody can re-score results already in.
- A member can leave. The owner can leave only as the last member, which deletes the comp.
- Once the comp's season is over, the owner can renew it for the next season (`renewTippingComp`, `POST /api/tipping/comps/:id/renew`). The renewal is a new comp with
  the same name (or a new one), rules and owner, a new invite code, and everyone in the comp at that
  moment, each keeping their join time so the next owner on account deletion is the same. The old comp
  stays as that season's ladder and its code is retired: the comp page no longer shows it, and
  joining with it is refused (`comp-renewed`) with a message to ask the owner for the new code, so a
  tipster removed from the renewal cannot get back in with last season's code. A comp renews once
  (`renewedFromCompId` is unique): the owner asking again gets the renewal back if they are in it,
  and a conflict (`already-renewed`) if they are not; anyone else gets `not-owner`. Renewing, removing
  and leaving take the same comp row lock, so they never interleave; removing or leaving the old comp
  after a renew does not change the renewal. Carried tipsters are not
  notified; the new comp shows at the top of their comps list with a note that they can leave.
  Deleting either comp keeps the other.
- Deleting a Statly account removes its tips (usual and per comp), Joker rounds, Gauntlet picks and memberships. Each comp it owned passes to the
  tipster who joined next, or is deleted when nobody else is in it.
- Saving a tip or a Joker, and making or joining a comp, lock the player's `User` row before they write
  (`src/server/account/accountRow.ts`), as saving a Gauntlet pick or a display name does. A save under way is removed
  by the deletion that waited for it, and one that waited for the deletion is refused
  (`account-deleted`).
- Leaving, removing a tipster and deleting an account lock the comp row before they read who owns it or
  who is in it. Deleting an account locks every comp it is in, in id order, so an owner's comp never
  passes to someone who is leaving or being deleted at the same moment.
- A comp is visible only to its members; to anyone else it reads as not found. The one exception is
  its name: anyone holding the current invite code sees it in the link's chat preview, signed in or not.

## Privacy before the bounce

Another tipster's pick for a match is returned only once that match has locked. The comp page's round
table lists locked matches only, and the tip sheet shows the share of all Statly tipsters who picked
each club (the tip split) only after the bounce, so the split cannot steer anyone's tip.

The comp's owner, and nobody else, is also sent who still has open matches to tip in the current round and
how many (`stillToTip`), so they can chase people up. It never says which matches.

## Fixture rows the AFL no longer lists

The fixture ETL only inserts and updates `AflMatch` (`etl/fixtureStore.ts`), so a match moved to
another round, or with home and away swapped, leaves its old row behind. The next
refresh marks the old row (`leftoverMatches` in `etl/fixtureIngest.ts`, `dataSource`
`footywire_fitzroy_unlisted`) and no fixture reader returns it again (`LISTED_AFL_MATCHES`): the round's
lock, rules, Joker, margin match and Gauntlet entry go by the matches still in it, and the fantasy
round no longer waits for a match that will not be played there. The row is never deleted, because
tips and Gauntlet picks point at it, and if the AFL moves the match back the next refresh takes the
row back with its tips. A row is marked only when all of this holds:

- the refresh read the whole season, and the page is whole: every club plays the same number of home
  and away matches on it, every stored club and round is there, and so is every match already final;
- the page no longer lists the match in its round, which includes a home and away swap. Finals never
  count, because each week of them is listed only when the week before is done;
- the match has not started, and has no result and no player stats.

A whole-season refresh that leaves out a match without marking it logs a warning that names the row, for
example when a cancelled match leaves the clubs' numbers uneven.

For a row the ETL could not mark, because its old start had passed before a refresh saw the move, there
is a second check. Every refresh moves a started match from `scheduled` to `in_progress`, so tipping
ignores a row still `scheduled` after a later refresh of its season, and of two rows for the same clubs
in the same round keeps the one written last (`liveFixture`). Fantasy does not have that check; its round
finishes once the old match is
[recorded as abandoned](../runbooks/monitoring-and-alerts.md#missing-afl-match-result).

A tip on a row for the same clubs in the same round still counts on the row that
replaced it, so a home and away swap keeps the tip, its margin and its place in the tip split
(`tipLookup`). If the tipster has a tip on both rows, the one on the current row counts. A tip on a
match moved to another round no longer counts; the tipster tips the moved match again. A Joker stays on
its round. A Gauntlet pick on it is treated as in "How a round goes" below.

## The Gauntlet

Everyone on Statly Tipping plays in one Gauntlet a season (`/tipping/gauntlet`,
`TippingGauntletPick`). Pick one club to win each round. Win or draw and you stay in; lose or miss a
pick and you are out. The last player in wins. The rules are in `src/server/tipping/gauntletRules.ts`
and are worked out on read, like tipping scores: nothing about who is in or out is stored. Only the
result is, once the Gauntlet is decided ("The result is final" below).

### Rounds and entries

- Home and away rounds from Round 1 count. The Opening Round and finals do not. The fixture does not
  mark finals and numbers them on from the last round, so trailing rounds with no more matches than a
  third of the season's clubs (six for 18 clubs) are taken as finals (`countedRounds`).
- A Round 1 pick is the entry, saved before the first Round 1 match starts. After that nobody can
  join, and a player already in can change their Round 1 pick until its match starts.
- An account needs a name of its own before it can pick, because other players see it. One with no
  name, or the "Tipster" that saving a tip gives a new account, is refused (`name-required`) and shows
  as "Player" anywhere it is already listed.

### How a round goes

| Case                                               | What happens                                              |
| -------------------------------------------------- | --------------------------------------------------------- |
| The club wins                                      | Still in; the winning margin is added to theirs           |
| The club draws                                     | Still in; nothing added                                   |
| The club loses                                     | Out                                                       |
| No pick when the last match they can use starts    | Out                                                       |
| The match is abandoned                             | Still in; nothing added; the club comes back              |
| Home and away swap, or the club has a new opponent | The pick stays with the club                              |
| The match moves to another round                   | Pick again; if it is too late to, still in, nothing added |
| None of the clubs they have left play that round   | Still in; nothing added                                   |

- A club can be picked once until every club in the season has been used, and then they all come back.
  A pick made ahead uses its club for saving other picks. Once a round is under way, going out for no
  pick depends only on the clubs used in earlier rounds.
- `saveGauntletPick` locks the result and then the account's `User` row, reads the season again and checks the time after
  that, so two saves at once cannot use one club twice. A pick is found by its match, or else by its
  club in that round, in the save and on the page alike.

### Winning

- Once a round is over for everyone still in, one player left has won.
- If everyone left goes out in the same round, the highest margin among them wins. Players level on
  margin share it.
- If several are still in after the last home and away round, the highest margin among them wins.
- Nothing after the deciding round counts.

### The result is final

Owner decision, 26 December 2026: once the winner is announced, a corrected AFL score or a deleted
account never changes the result, and nobody else is made the winner.

- Announced means stored (`TippingGauntletResult`, `src/server/tipping/gauntletResult.ts`). The page and
  the card name a winner only from there. The hourly `/api/cron/afl-results` run stores it
  (`announceGauntletResults`); reading a page never does.
- From the deciding round being over until that run, both say which round it finished in and that the
  result is shown after the next hourly check (phase `deciding`). They name nobody, leave out who was
  still in after that round, still tell a player who is out when they went out, and picks are closed. A
  correction made in that time still counts, and can put the Gauntlet back in play.
- The stored row holds the number of entrants, how many were left after each round, and the fixture and
  match results it was decided on. The finished page is worked out from those, so the standings, the
  margins and the winner stay as they were. `TippingGauntletWinner` has one row for each winner, or
  several when they share it. A Gauntlet nobody entered has no result and stores nothing.
- Runs and account deletions take one lock (`lockResults`), and a season's result is written once, so
  overlapping runs store one result. Saving a pick shares that lock, so no pick lands after a result or
  for an account that is being deleted. The order is always comps by id, the
  owner's comp lock, this result lock, then the player's `User` row.
- Deleting an account that played first stores the result if the Gauntlet is already decided, then
  removes its picks. If it won, its winner row stays with no user id, and it shows first as "Deleted
  user" with its margin and rounds survived but no picks. If it did not win, it leaves the standings,
  and the counts do not change. The page then leaves out the runner-up line if one of the players the
  win was between is gone, and the last-one-out line if that player is.
- A Gauntlet decided before results were stored is announced by the first run after the release, on the
  results current then.

### What other players see

Another player's pick shows once its match has started. Until then their row says only that it is
hidden, which is also what it says when they have not picked. Rows are in order of margin, then name,
and carry no user id. A page holds up to 200 rows, with the viewer's own always among them.

### Which round the page is on

The page stays on a round while one of its matches is still to start before the next round does, or
started in the last six hours and has no result. A player who can still pick in an earlier round is
kept on that one (`roundInPlay`).

### Waiting on a result

A match that never gets a result (cancelled, or abandoned and not recorded yet) keeps its round open,
and the Gauntlet cannot be won until that round is over. Statly never guesses a result or voids the
match itself. Six hours after such a match starts, if a player who could still win has picked from it,
the page names it to everyone (`waitingOn` in `gauntletRules.ts`), and moves to the next round so
players can keep picking. The hourly missing-result check alerts us nine hours after the
start, and `npm run record-abandoned` records the match as abandoned
([runbook](../runbooks/monitoring-and-alerts.md#missing-afl-match-result)). The players who picked from
it then stay in and get their club back, as in the table above.

### Known limits

- The fixture does not say when a match moved to another round, so a player whose match moved early
  and who never picked again stays in.
- The row a moved match leaves behind can be picked until the next fixture refresh. A pick on it has no
  match to lose, so that player stays in.
- If a result is corrected after the next round has started and before the winner is announced, a player it brings back may have no pick
  for that round, and goes out for missing it.
- A match put back for weeks holds up the winner until it is played, if a player still in has picked
  from it or can.
- A player who has gone out can still win on margin if everyone else goes out in the same round.
- Before the Gauntlet is decided, a deleted account drops out of it as if it had never entered, and is
  not in the count of entrants. If that leaves one player still in after the last round that is over,
  they win at once, with that round as the last and every round they played counted. That holds even if
  they have just lost in the round under way. If they then delete their account the win stays theirs, as
  "Deleted user", and goes to nobody who was already out.

## Side-games and match intel

- **Match intel (`src/server/tipping/matchIntel.ts`):** Every match card on the tip sheet
  derives objective AFL ladder rank, W–L–D record (falling back to the prior season's ladder before
  Round 1 results land), last-5 form pips, last-5 head-to-head results, and home venue record purely
  from stored `AflMatch` and `AflMatchResult` rows. The Gauntlet's
  picker shows the same details, from the same card parts
  (`src/components/tipping/sheet/matchCardParts.tsx`). Pre-bounce privacy is preserved: other tipsters'
  picks and tip splits still appear only once a match has locked.
- **Joker round (`TippingJokerRound`, `TippingComp.jokerEnabled`):** Each tipster may activate one
  2× Joker round per season before that round's first match bounces. Comps can opt in to Joker
  scoring before the season starts. The tip sheet offers it only to someone in a comp that has it on,
  and its season tip points never include it.

## Which season the tip sheet opens on

The tip sheet, the hub and the Gauntlet open on the season of the next match. A season stays open for
ten days after its last bounce (`tipSheetSeason`), so the Grand Final result stays up and a gap
between finals weeks does not jump to next season's empty fixture.

New comps and renewals go on the same season until its Grand Final has a result, then on the next one
(`compSeason`). Running out of listed matches does not end a season: each week of finals is listed only
when the week before is done, so on the night Round 24 ends there may be none. If the Grand Final never
gets a result, the ten days end the season instead. The Grand Final is the match four rounds after the
last home and away round, as the fixture ETL numbers it.

A comp shows no ladder rank on the hub or tip sheet until its season has a
result.

## When something goes wrong

- A page that fails keeps the tipping menu (`src/app/(tipping)/error.tsx`), and "Try again" asks the
  server for the page again.
- A failed save mentions the person's connection only when no answer came back. A server failure says
  the problem is at our end, unless the server sent a reason, which is shown as it is
  (`src/lib/tippingClient.ts`).
- Saves are refused with 503 while the rate limiter is down, and the message says that the problem is
  ours (`tippingRateLimited`). Only a 429 says there were too many requests.

## Not built yet

A confidence mode is a candidate for a later change.

## Local walkthrough

`npm run dev:seed:tipping` (loopback database only) writes a made-up 2090 season around the current
time and a five-tipster comp run by the development tester (code `DEVTIP27`). The same five are in
the season's Gauntlet: one is out, and the tester is in with no Round 3 pick. Open
`/tipping/play?season=2090`, `/tipping/gauntlet?season=2090` and `/tipping/comps`.

## Tip reminders

An account can ask for an email when it has matches left to tip (`User.tippingReminders`, off by
default, changed with `PUT /api/tipping/reminders`). It goes out once a round, between
24 hours and 2 hours before the round's first match, and never after that match starts. That is the time of day the match starts,
so nobody is emailed overnight. Only missing tips count, not a missing margin or Gauntlet pick, and a match with no usual tip is not missing when every comp the player is in has its own tip on it. The
address must be verified, because unverified ones are never emailed. Sending is covered in
[monitoring and alerts](../runbooks/monitoring-and-alerts.md#league-emails).
