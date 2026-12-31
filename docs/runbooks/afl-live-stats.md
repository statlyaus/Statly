# AFL live player stats

League pages can show player stats while games are played. They come from the API behind afl.com.au and are
off until the owner says so. Footywire still supplies the final numbers, and only those score a round.

The AFL has not agreed to this use, and its website terms restrict public reuse. Keep these numbers on
signed-in league pages. If the AFL starts refusing requests, turn the feature off. Do not work around it.

## Turn it on

1. Apply the `20261230130000_afl_live_stats` migration (see the
   [PostgreSQL runbook](postgresql-cutover.md#live-player-stats)).
2. Link the AFL's player ids to Statly players
   ([AFL live stats identity](player-identity.md#afl-live-stats-identity)). Players without a link are missing
   from live team totals.
3. The stats import has to be on, because live stats run inside it. Apply OpenTofu with
   `-var enable_etl_schedule=true -var enable_afl_live_stats=true` and the variables listed in the
   [infrastructure README](../../infrastructure/fantasy-production/README.md).

## Check it during a game

The first game is also the first real test: until then nobody has seen the feed move during play, or seen
whether the AFL lets the production server in.

- `AflLiveStats` has a row for the game, and its `checkedAt` moves about once a minute.
- A league's matchup page says "Live stats from" with that time, and its players' numbers go up.
- The ETL job's log has no "Live stats of … were not saved" or "Live stats were not read" lines. A line with
  HTTP 401 or 403 means the AFL is refusing the server.
- The web log has no "ETL player stats without a reviewed identity link" line. A player in his first game
  cannot be linked until it is over, so expect one for him; link anyone else.
- After full time the page keeps the last live numbers until Footywire posts its own, then says "Latest
  stats in".

## Turn it off

Apply OpenTofu again with `-var enable_afl_live_stats=false` and every other variable unchanged. A run already
going keeps the old setting until it ends, so cancel it if live stats have to stop now. Numbers already stored
stay on the page until Footywire posts that game. To take them off straight away:

```sql
DELETE FROM "AflLiveStats";
```

Nothing scored depends on them.
