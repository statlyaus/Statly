-- A club can be picked again in a season: once a player has used every club, or when its match was
-- abandoned or left the round. saveGauntletPick checks this with the account's row locked.
DROP INDEX "TippingGauntletPick_userId_season_pickedClub_key";

-- Account deletion did not remove Gauntlet picks from accounts it anonymised, so a deleted player
-- would still count in the pool.
DELETE FROM "TippingGauntletPick" AS pick
 USING "User" AS account
 WHERE account."id" = pick."userId"
   AND account."email" LIKE 'deleted+%@deleted.statly.invalid';
