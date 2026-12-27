import type { AflTradePlayerMove } from './valueLineTradedOn';

/**
 * Players a club delisted after it traded for or drafted them. The outcomes database has no record of
 * a delisting, and the games show one only after three seasons without a game, so until then his old
 * club keeps what he was expected to add. Each one here is read like a trade that moves him on: his
 * stint closes at the end of that season, worth what he produced.
 *
 * Add a player only with the club's announcement as its source, and only if he never went back on that
 * club's list for the next season. `tradeYear` is the season he was delisted after.
 */
export const AFL_TRADE_REVIEWED_DELISTINGS: readonly (AflTradePlayerMove & {
  readonly player: string;
  readonly source: string;
})[] = [
  {
    player: 'Nick Hind',
    playerId: 'player:239d11702c6b88c097876dfe618c89dae2ca7e7e5add7843694351269d8f67b9',
    fromClubId: 'club:03ea6c3840678732a0fee2f11064b9b832e28992663cd9eea90bc984b3b3e4f0',
    tradeYear: 2024,
    source:
      'https://www.afl.com.au/news/1206879/ex-saint-nick-hind-father-son-recruit-tex-wanganeen-among-three-essendon-bombers-axed',
  },
  {
    player: 'Sam Weideman',
    playerId: 'player:b9b581e52b9329dcaa30b0e2b17e90e538f38420011fedc9144a59d59c1bb019',
    fromClubId: 'club:03ea6c3840678732a0fee2f11064b9b832e28992663cd9eea90bc984b3b3e4f0',
    tradeYear: 2024,
    source: 'https://www.afl.com.au/news/1245764/bombers-delist-former-top-10-pick',
  },
];
