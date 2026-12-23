# AFL tipping

Statly tipping lets a signed-in user tip the winner of every AFL match and compare their tips with
friends in private comps. It runs on its own dedicated site (`tipping.statly.com.au`) with its own
landing page (`/tipping`), hub (`/tipping/hub`), tip sheet (`/tipping/play`), comps
(`/tipping/comps`), and standalone tipping shell: it shares sign-in, the fantasy database, and the
AFL fixture and results, and stays separate from fantasy leagues and players. The rules below follow
the AFL's own tipping game where it has a settled answer, and were chosen by the owner's standing
instruction on 2026-12-16 where a choice was needed.

## Tips

- A tip is one user's pick of the winner of one match (`Tip`, unique per user and match). Tips
  belong to the user, not to a comp: one set of tips counts in every comp the user is in.
- Each match locks at its scheduled start (`AflMatch.startTimeUtc`). A tip can be entered or
  changed until then. `saveTips` (`src/server/tipping/tipCommands.ts`) stores each tip with one SQL
  statement that succeeds only while the match is still `scheduled`, starts after the database's
  clock, sits in the requested season and round, and has the tipped club playing.
  The command reports which tips landed and why the others did not (`locked`, `club-not-playing`,
  `not-in-round`), and works out those reasons before it commits. Once the tips are committed the
  save answers with them, even if re-reading the round afterwards fails (`round` is then `null`).
  The fixture is refreshed every 15 minutes while the live guard runs, so a match
  brought forward at short notice can take tips up to its stored start time.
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

- Each comp chooses what a missed tip counts as: `AWAY` (default, as the AFL game does), `HOME` or
  `NONE`. The rule applies at read time to a started match the tipster did not tip, including rounds
  played before they joined. Under `NONE` a missed match scores nothing, even a draw.
- On the margin match, the margin error is the gap between the actual margin and the prediction
  when the tipped club won, and actual plus predicted when it lost; on a draw, it is the prediction.
  A missing prediction counts as 0. An abandoned margin match adds nothing.
- The ladder ranks most points first, then the lowest total margin error; a full tie shares the
  place (1, 2, 2, 4). The comp page also shows perfect rounds, the current streak of correct tips, and each
  completed round's top tipster (points, then margin error).

## Comps

- A comp (`TippingComp`) has a name, an eight-character invite code, an owner and a season (the
  season of the next match to start when it is made, or the season after the latest fixture when
  nothing is scheduled). Members (`TippingCompMember`) each choose a
  tipping name. An owner can run up to 10 comps in one season (earlier seasons' comps do not count);
  a comp holds up to 500 tipsters.
- Join by code or by pasting the invite link (`/tipping/comps?code=…`). Joining is rate limited per
  user because codes are short. A tipping page that sends a signed-out visitor to sign in keeps its
  query in `next` (the invite code, the tip sheet's season and round, a comp's round), and the
  fantasy host's `/tipping…` redirect to `tipping.statly.com.au` keeps it too.
- Only the owner can rename the comp, change its rules, issue a new code or remove a tipster.
  Removing a tipster also issues a new code, so they cannot rejoin with the old one. The scoring rules
  lock once any match of the comp's season has started, so nobody can re-score results already in.
- A member can leave. The owner can leave only as the last member, which deletes the comp.
- Once the comp's season is no longer the one tipping is on, the owner can renew it for the next
  season (`renewTippingComp`, `POST /api/tipping/comps/:id/renew`). The renewal is a new comp with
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
- Deleting a Statly account removes its tips and memberships. Each comp it owned passes to the
  tipster who joined next, or is deleted when nobody else is in it.
- A comp is visible only to its members; to anyone else it reads as not found.

## Privacy before the bounce

Another tipster's pick for a match is returned only once that match has locked. The comp page's round
table lists locked matches only, and the tip sheet shows the share of all Statly tipsters who picked
each club (the tip split) only after the bounce, so the split cannot steer anyone's tip.

## Fixture rows the AFL no longer lists

The fixture ETL only inserts and updates `AflMatch` (`etl/fixtureStore.ts`), so a match moved to
another round, or with home and away swapped, leaves its old row behind. Every refresh moves a started match from
`scheduled` to `in_progress`, so tipping ignores a row still `scheduled` after a later refresh of its
season, and of two rows for the same clubs in the same round keeps the one written last
(`liveFixture`). A tip on a row for the same clubs in the same round still counts on the row that
replaced it, so a home and away swap keeps the tip, its margin and its place in the tip split
(`tipLookup`). If the tipster has a tip on both rows, the one on the current row counts. A tip on a
match moved to another round no longer counts; the tipster tips the moved match again.

## Side-games and match intel

- **Match intel (`src/server/tipping/matchIntel.ts`):** Every match card on the tip sheet and Gauntlet
  derives objective AFL ladder rank, W–L–D record (falling back to the prior season's ladder before
  Round 1 results land), last-5 form pips, last-5 head-to-head results, and home venue record purely
  from stored `AflMatch` and `AflMatchResult` rows. Pre-bounce privacy is preserved: other tipsters'
  picks and tip splits still appear only once a match has locked.
- **The Gauntlet (`TippingGauntletPick`, `/tipping/gauntlet`):** Pick one AFL club per round to win,
  with no club reused in the same season. A win or draw survives; a loss or a missed round eliminates
  you. An abandoned match neither eliminates you nor burns the club.
- **Joker round (`TippingJokerRound`, `TippingComp.jokerEnabled`):** Each tipster may activate one
  2× Joker round per season before that round's first match bounces. Comps can opt in to Joker
  scoring before the season starts. The tip sheet offers it only to someone in a comp that has it on,
  and its season tip points never include it.

## Which season the tip sheet opens on

The tip sheet, the hub and the Gauntlet open on the season of the next match. A season stays open for
ten days after its last bounce (`tipSheetSeason`), so the Grand Final result stays up and a gap
between finals weeks does not jump to next season's empty fixture. New comps and renewals still use
`currentTippingSeason`. A comp shows no ladder rank on the hub or tip sheet until its season has a
result.

## Not built yet

Reminders before the first lock of a round and a confidence mode are candidates for later changes.

## Local walkthrough

`npm run dev:seed:tipping` (loopback database only) writes a made-up 2090 season around the current
time and a five-tipster comp run by the development tester (code `DEVTIP27`). Open
`/tipping/play?season=2090` and `/tipping/comps`.
