# Statly Value method

Status: in build, not published. HPN PAV stays the unit on every public page until the owner switches.
The design is the "Long-term model" tab of the PAV grading review (2026-12-12). A throwaway prototype
on a synthetic league, never merged, showed the four layers work end to end and beat today's value
lines when the truth is known. Real football has to show it again, at the stage 2 gate below.

Statly Value measures a player's match in points of margin above a replacement player, and in wins
above replacement after dividing by points per win. The owner rules of the
[value-line method](afl-trade-value-line-method.md) carry over: first stint at the receiving club,
every trade zero-sum, chains linked. Only the unit and the forecasting engine change.

## Build stages

Each stage ships a sealed, content-addressed artifact and has to pass its own gate before the next one
reads it.

| Stage             | What it builds                                                                                                                                                                                | State                                                                             |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| 1. Data admission | AFL Tables field map and coverage tests (stats, time on ground, substitutes, 2011 to 2026); Fryzigg promotion; roles by clustering per-minute stat profiles; the player-match stat read model | Not started: needs the grading database restored and the owner's Fryzigg decision |
| 2. Layer 1        | Stat weights, role offsets, replacement level, points per win; the results gate                                                                                                               | Engine in place (below); not run on real data                                     |
| 3. Layer 2        | Ability by season: Kalman filter, ageing curve, draft-slot prior                                                                                                                              | Waits on the stage 2 gate                                                         |
| 4. Layer 3        | Share of match time and staying at the club                                                                                                                                                   | Waits on stage 3                                                                  |
| 5. Layer 4        | Simulated value lines for every 2019 to 2025 trade, in shadow                                                                                                                                 | Waits on stage 4                                                                  |
| 6. Switch         | Owner review, method page rewritten, trades restated, PAV retired                                                                                                                             | Owner                                                                             |

## Layer 1 as built

`modeling/statlyValueMatchDesign.ts` reads the player-match read model and refuses it unless it has a
content-addressed id, matches in play order with whole-point margins, every row on one of the two sides
with a valid role, a time on ground in (0, 1.5], whole non-negative counts, no repeated player in a
match, and players for both sides. Every row carries a role assigned by stage 1; the engine never
infers one.

Each match is one design row, home side minus away side: a home flag (0 for finals), the sum of each
fielded player's expected count of every stat, and his expected time on ground in each role. A
player's expected line uses only matches before this one: his own per-full-match rates, each earlier
match weighted 0.97 per match back, shrunk by four matches' worth towards his role's rates. Role rates
come from earlier seasons only, so the read model's first season is burn-in with no design rows. A
later match that fields a role with no earlier-season matches is refused, not dropped. With
`freezeAtSeasonStart` the expected lines read only earlier seasons, the like-for-like comparison with
season PAV.

`modeling/statlyValueRidge.ts` fits the margin with no intercept, the home flag unpenalized and the
other columns scaled before the penalty. The penalty is chosen from 1, 10, 30, 100, 300, 1,000 and
3,000 by leaving one training season out at a time; ties go to the smaller penalty.

`modeling/statlyValueLayer1.ts` publishes `statly-value-layer1-fit:<sha256>` carrying the read model's
id, the rules, the weights by stat, the role offsets, the home advantage and the cross-validation
table. A player's match value is his stat line under the weights plus his role offset times his time
on ground. Replacement level is the value per full match of players outside each club's 22 most-used
in a training season (by games, ties to the smaller player id), pooled over the training seasons and
held for later ones. A per-season level was noisier in the prototype. A shift common to every role
offset cancels against replacement, so value above replacement does not depend on how the penalty
splits the nearly collinear role columns. Points per win is the inverse of one extra point's mean
effect on win probability, read from out-of-fold predictions and their spread.

## Stage 2 results gate

Written before any real data is fitted, so the stop rule cannot move afterwards.

- Seasons: forward-chained. For each test season S from 2019 to 2025, fit on every designed season
  before S and score S.
- Statly Value: margin predicted from the season-start design (`freezeAtSeasonStart`).
- PAV baseline: one feature, each side's sum of fielded players' PAV ratings, plus the home flag,
  fitted by least squares on the same seasons. A rating is per-game PAV over the six seasons before S,
  each season back weighted half the one after, shrunk by five games to the league's per-game mean.
- Score: each match's squared error under PAV minus under Statly Value, averaged within each test
  season, giving seven season means.
- Pass: the mean of the seven season means is above zero by more than two standard errors of those
  seven means.
- Fail: stop. Layers 2 to 4 are not built on a metric that does not predict results better than PAV.

## Owner decisions pending

- Promote Fryzigg for the six metrics the review's Data section lists, after their coverage tests
  (stage 1).
- Wins above replacement or points above replacement as the public unit (stage 2).
- The P(ahead) threshold for naming a trade's leader (stage 5).
- Whether to show the discounted view (stage 5).
- The switch itself (stage 6).
