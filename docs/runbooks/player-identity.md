# Canonical player identity consolidation

This migration removes duplicate `Player` rows while preserving ownership independently in every
league. It is deliberately a reviewed data operation: name and club matches are candidate evidence,
not proof that two records represent the same person.

## Rollout order

1. Deploy the additive `PlayerExternalIdentity` schema and application compatibility code.
2. Put roster, draft, waiver, lineup, and trade mutations into maintenance mode.
3. Take a `pg_dump` backup outside the repository and verify that it restores into a scratch
   database.
4. Generate a proposal from the production database.
5. Review every mapping. Set `reviewed` to `true`, and fill in `reviewedBy` and `reviewedAt` without
   changing `sourceFingerprint`.
6. Run the planner. Any blocker must be resolved by correcting the manifest or underlying data; do
   not bypass blockers.
7. Apply the same reviewed manifest while writes remain paused.
8. Confirm the apply output reports every reviewed mapping as applied, then re-enable writes.

The planner blocks same-league ownership conflicts across both normalized and legacy roster data,
pending actions that still reference aliases, malformed legacy rosters, and unsafe relational
collisions. Ownership in different leagues is expected and remains separate.

## Commands

Set `DATABASE_URL` and `STATLY_PLAYER_IDENTITY_PRODUCTION_DB` to the same production
`postgresql://` address. The command rejects non-PostgreSQL addresses, a host or database name that
differs between the two, and the `statly_fantasy_dev` and `statly_fantasy_test` databases.

Practice runs without `--production` need `DATABASE_URL` and `STATLY_VERIFY_DB` set to the same
disposable database whose name starts with `statly_verify_player_`.

Generate the proposal:

```sh
npm run player-identity:consolidate -- --production --propose > player-identity-manifest.json
```

Review the plan without changing data:

```sh
npm run player-identity:consolidate -- --production --manifest player-identity-manifest.json
```

For apply, also set `STATLY_PLAYER_IDENTITY_BACKUP` to the verified `pg_dump` file (non-empty and
less than 24 hours old):

```sh
npm run player-identity:consolidate -- --production --manifest player-identity-manifest.json --apply
```

Apply aborts if the player dataset fingerprint changed after proposal. Generate and review a new
manifest instead of editing the fingerprint. Apply changes PostgreSQL only; it writes nothing to
Firestore.

## Verification

- The command reports every reviewed mapping as applied.
- No retired alias remains in mutable player foreign keys.
- A player can have at most one normalized owner per league; ownership in other leagues is unchanged.
- Draft, queue, roster, waiver, lineup, trade, and player-detail requests accept a retired alias but
  persist or return the canonical ID.
- Waiver lists show one row per canonical player and exclude every player owned in that league.
- Historical trade snapshots, completed actions, and social records are not rewritten.

## Rollback

1. Keep maintenance mode enabled and stop all roster, draft, waiver, lineup, and trade writes.
2. Restore the verified `pg_dump` backup as the complete relational source of truth.
3. Verify the restored player rows, league-scoped ownership, and waiver availability.
4. Re-enable writes only after they check out.

## Footywire stats identity

The ETL keys every `player_match_stats` row by its own Footywire player id (`player_uid`, for
example `ply_marcus_bontempelli`), not by a Statly `Player.id`. Live matchup totals
(`loadLivePlayerTotalsForRound`) turn that id into a Statly player only through a reviewed
`PlayerExternalIdentity` row with provider `footywire` and a recorded `verifiedAt`. A row with no
reviewed link keeps the ETL id, reaches no Statly player, and is logged as unlinked. The read path
never matches by name.

Links are written only by this reviewed operation. It never merges, edits or deletes `Player` rows,
and it never moves an existing link. It also sets `playerId` on the player's `PlayerMatchStat` rows
stored before the link existed, so rankings do not show one player twice.

1. Generate a proposal from one season's ETL stats. This reads the database and writes
   nothing:

   ```sh
   npm run player-identity:footywire -- --production --propose --season 2026 > footywire-identity.json
   ```

   `mappings` lists ETL players whose normalized name and club match exactly one Statly player with
   no Footywire link yet. `unmatched` lists every other ETL player with `NO_CANDIDATE` or
   `AMBIGUOUS` and its candidate ids. These are the players to review.

2. Review every mapping and every unmatched player. Remove wrong mappings and add reviewed ones as
   `{ "externalId": ..., "playerId": ... }`. Then set `reviewed` to `true` and fill in `reviewedBy`
   and `reviewedAt` (ISO time).
3. Check the plan. It writes nothing, and it exits non-zero when anything is blocked.
   `statRowsToLink` is how many stored stat rows the apply would give a `playerId`, in every season.
   `sharedExternalIds` lists mapped ETL ids seen at more than one club in a season: their stat rows
   are left alone, and the mapping itself needs another look before you apply:

   ```sh
   npm run player-identity:footywire -- --production --manifest footywire-identity.json
   ```

   Blockers are:
   - an ETL id already linked to a different player;
   - a player who already has a different Footywire id;
   - an ETL id mapped twice;
   - a player id that does not exist.

   Fix the manifest. Do not bypass a blocker.

   Then read `statRowsByPlayer`. It lists the rows behind `statRowsToLink` for each ETL id by season
   and club, for example `"ply_josh_smith": "2012 SYD: 21, 2026 WBD: 9"`. Look for a season or club
   that is not this player's: a season before their debut, or a club they never played for. That is
   an older player with the same name. A change of club between seasons can also be a trade, so it
   is not a blocker; check the player's career before deciding.

   When the mapping points to the wrong player, remove it and check the plan again. If its id is
   listed under `unchanged` it is already linked, and removing the mapping does not undo that, so
   report the existing link for review.

   When the mapping is right for the current player and only the older seasons belong to someone else,
   keep it. A current player without a link has no live stats, and a round with that player in a lineup
   stays unscored. Apply, then straight away take the older player's seasons off the current player:

   ```sql
   UPDATE "PlayerMatchStat"
      SET "playerId" = NULL
    WHERE "footywirePlayerUid" = '<ETL id>'
      AND "playerId" = '<player id>'
      AND "season" IN (<the older player's seasons>);
   ```

   Applying the manifest again, or importing those seasons again, fills the rows again, so repeat the
   SQL after either. The current player's match log still shows the older games, because it follows the
   ETL id.

4. Apply. One serializable transaction writes every new link with `verifiedAt` = `reviewedAt` and
   sets `playerId` on the stored stat rows of every mapping, new or unchanged, that have none; or it
   writes nothing. A stat row's `lastUpdatedAt` does not move. Applying a manifest again therefore
   repairs the rows of links made earlier. The output reports `statRowsLinked`:

   ```sh
   npm run player-identity:footywire -- --production --manifest footywire-identity.json --apply
   ```

Without `--production`, the command needs the disposable `statly_verify_player_*` database
described above.

To undo an apply, clear `playerId` on the stat rows of the links it created, then delete those links,
in one transaction. The links are the `footywire` rows carrying that manifest's `reviewedAt` as their
`verifiedAt`, in UTC. Clear the stat rows first: once the links are gone nothing says which rows they
filled. Use SQL, not Prisma, so `lastUpdatedAt` does not move:

```sql
BEGIN;
UPDATE "PlayerMatchStat" AS s
   SET "playerId" = NULL
  FROM "PlayerExternalIdentity" AS i
 WHERE i."provider" = 'footywire'
   AND i."verifiedAt" = '<reviewedAt in UTC>'
   AND s."footywirePlayerUid" = i."externalId"
   AND s."playerId" = i."playerId";
DELETE FROM "PlayerExternalIdentity"
 WHERE "provider" = 'footywire'
   AND "verifiedAt" = '<reviewedAt in UTC>';
COMMIT;
```

Stat rows filled for `unchanged` mappings keep their `playerId`, because their link stays. If season
totals were filled after the apply, fill each affected season again (below).

The ETL id is the slugged player name, so two AFL players with the same name share one id. The
proposal reads every club each id was seen at in the season and reports an id seen at more than one
club as `AMBIGUOUS`, with the candidates from each club. Do not link it until the ETL carries a
distinguishing id. Two namesakes at the same club cannot be told apart this way; they show as
`AMBIGUOUS` only when Statly has both players.

## AFL live stats identity

Live stats carry the AFL's own player ids (`CD_I298437`), which need a reviewed link with provider `afl`.
`npm run player-identity:afl` finds them from finished games instead of names: the AFL and Footywire publish
the same numbers, so a player is linked when one Footywire row in the same game and club has the same 11
stats and surname. That row's own `footywire` link says which Statly player it is, so link Footywire
players first. A Footywire id seen at two clubs in the season is two namesakes, and neither is linked.

1. Print the links one season proves. This writes nothing to the database, and reads each game it needs
   from the AFL once, a second apart. Later runs only read games with a player still to link:

   ```sh
   npm run player-identity:afl -- --production --season 2026 > afl-identity.json
   ```

2. Read the file. `create` lists each link with both sites' spelling of the name. `conflicts` lists players
   two of the games it read disagree about, `sharedFootywireIds` the namesakes and `unpaired` the players no game could
   prove; none of them is linked. `unread` lists games that could not be read, with the reason. Delete any
   link that looks wrong.

3. Write the links in the file, all of them or none. It refuses if one was linked in the meantime:

   ```sh
   npm run player-identity:afl -- --production --apply afl-identity.json
   ```

Run it again after each round, so players who had their first game get live stats from the next one.
Unlike the Footywire command, a production apply needs no backup file: it only adds rows, and can be undone
as below. Without `--production`, the command needs the disposable `statly_verify_player_*` database described above.
To undo an apply, delete the `afl` rows of `PlayerExternalIdentity` that carry its `verifiedAt`. Only live
stats read them.

## Player season stat totals

Each player's season totals live in Prisma `PlayerSeasonStat`, keyed on the canonical `Player.id`.
A fill builds them from one season's `player_match_stats` through the reviewed `footywire` links
above. A stat row without a link is listed under `unlinked` and left out. An ETL id seen at more
than one club in the season is two namesakes sharing an id: it is listed under `ambiguous` and left
out, linked or not. Nothing is matched by name.

Fill only after the round's games are final: the ETL also stores live games, and a run with row
errors still stores the rows it could read.

1. Check what the fill would write. It reads the database and writes nothing. It prints how many
   linked players it would write and how many stored rows they would replace, and lists every
   unlinked or ambiguous ETL player:

   ```sh
   npm run player-season-stats:fill -- --production --season 2026
   ```

2. Link any `unlinked` player with the Footywire identity steps above, then fill:

   ```sh
   npm run player-season-stats:fill -- --production --season 2026 --apply
   ```

   One transaction deletes the season's rows and writes the new ones, so a fill can be repeated
   after every round. Other seasons are untouched. A fill with no linked player is refused rather
   than emptying the season. To undo, fill the season again; the table holds nothing the ETL does
   not.

Without `--production`, the command needs the disposable `statly_verify_player_*` database
described above.

## Canonical player catalogue import

Before linking Footywire stats or filling season totals for a new AFL season (or after list
changes), import and reconcile the canonical `Player` table from the 18 AFL club lists fetched by
`etl/fetch_fw_positions.R`. Like identity consolidation, this is a reviewed two-step operation:
it never deletes `Player` rows and never silently merges two players.

1. Generate an unreviewed proposal from the live Footywire club lists (or pass `--input <ndjson>`
   to read a captured NDJSON snapshot). It reads the database and writes nothing:

   ```sh
   npm run players:sync-catalogue -- --production --propose > player-catalogue-manifest.json
   ```

   The proposal refuses partial feeds with fewer than 18 AFL clubs unless `--allow-partial-feed`
   is passed. It outputs `creates` (new rookies), `updates` (club transfers, position changes, and
   returning players), `deactivations` (active players absent from all 18 club lists), `ambiguous`
   namesakes, and `skippedWithoutPosition`, along with a SHA-256 `sourceFingerprint` of the
   `Player` table.

2. Review every entry in `creates`, `updates`, `deactivations`, and `ambiguous`. Resolve any
   namesake manually, then set `reviewed` to `true` and fill in `reviewedBy` and `reviewedAt`
   (ISO timestamp) without changing `sourceFingerprint`.

3. Check the plan without writing. It exits non-zero if anything is blocked (fingerprint drift,
   duplicate or colliding creates, missing player IDs, conflicting update/deactivation targets, or
   deactivating more than 30% of active players without `"allowMassDeactivation": true`):

   ```sh
   npm run players:sync-catalogue -- --production --manifest player-catalogue-manifest.json
   ```

4. Apply in one serializable transaction with `STATLY_PLAYER_IDENTITY_BACKUP` pointing to a fresh
   `pg_dump` backup (non-empty and less than 24 hours old):

   ```sh
   npm run players:sync-catalogue -- --production --manifest player-catalogue-manifest.json --apply
   ```

Without `--production`, the command targets the disposable `statly_verify_player_*` database
described above. When an update changes a player's fantasy lineup eligibility (for example `MID` to
`DEF/MID`), both `players:sync-catalogue` and `players:sync-positions` record the prior position in
`Player.previousPosition` so pre-draft player research can surface and filter position changes. If
`Player.position` was already updated before `Player.previousPosition` was recorded, backfill prior
positions from a captured prior-season Footywire NDJSON snapshot without modifying `Player.position`
via `npm run players:sync-positions -- --baseline <prior-season.ndjson> [--apply]`. After applying
the catalogue, run `player-identity:footywire` to link any newly created players to their Footywire
IDs, then run `player-season-stats:fill`.
