import {
  samplePoints as at,
  sealAflTradeStorySample,
  type AflTradeStorySampleLeg,
  type AflTradeStorySampleTrade,
} from '@/server/aflTradeIntelligence/development/tradeStorySampleLines';
import type { AflTradeStoryNames } from '@/server/aflTradeIntelligence/valuation/realizedTradeStoryContracts';
import type {
  AflTradeValueLineAsset,
  AflTradeValueLinePoint,
} from '@/server/aflTradeIntelligence/valuation/valueLineContracts';

/**
 * Eight seasons of made-up trades between 18 clubs, the same on every run, for the club trades page:
 * three-club trades, long pick chains, unused, future and unvalued picks, bid shares, and 2026 trades
 * with no season played since. The names and values are invented. Never publication evidence.
 */

const CLUBS =
  'Adelaide,Brisbane Lions,Carlton,Collingwood,Essendon,Fremantle,Geelong,Gold Coast,GWS,Hawthorn,Melbourne,North Melbourne,Port Adelaide,Richmond,St Kilda,Sydney,West Coast,Western Bulldogs'.split(
    ','
  );
const FIRST = 'Jo,Max,Will,Connor,Callum,Bartholomew,Lachlan,Tom,Alexander,Xavier,Zac,Ty,Jy'.split(
  ','
);
const LAST =
  "Ng,Smith,O'Sullivan,Harrison-Wright,Coleman-Jones,Lee,Butters,van Rooyen,De Koning,Day,Hill".split(
    ','
  );
/** A club's id in this world. */
export const clubTradeWorldId = (club: string) => `club:${club.toLowerCase().replace(/ /gu, '-')}`;

const THROUGH = 2026;
const NOW = at.seasonEnd(THROUGH);
const BASE = { pickId: null, playerId: null, clubId: null, draftYear: null, share: null };
const round = (value: number) => Math.round(value * 10) / 10;

/** A pick a club holds and may still trade on. */
interface Held {
  readonly assetKey: string;
  readonly draftYear: number;
  readonly value: number;
  readonly tradeId: string;
  readonly owner: string;
  readonly leg: { -readonly [Key in keyof AflTradeStorySampleLeg]: AflTradeStorySampleLeg[Key] };
}

function build() {
  let seed = 7;
  const random = () => (seed = (seed * 16_807) % 2_147_483_647) / 2_147_483_647;
  const one = <Item>(items: readonly Item[]): Item => items[Math.floor(random() * items.length)]!;

  const clubs = new Map(CLUBS.map((name) => [clubTradeWorldId(name), name]));
  const players = new Map<string, string>();
  const labels = new Map<string, string>();
  const assets = new Map<string, AflTradeValueLineAsset>();
  const trades: AflTradeStorySampleTrade[] = [];
  let held: Held[] = [];
  let transfers = 0;

  const newPlayer = () => {
    const playerId = `player:p${players.size}`;
    players.set(playerId, `${one(FIRST)} ${one(LAST)}`);
    return playerId;
  };
  const otherClub = (taken: readonly string[]) =>
    one(CLUBS.filter((club) => !taken.includes(club)));

  /** One new pick, and what its draft made of it. */
  const newPick = (year: number, from: string, transferId: string) => {
    const draftYear = Math.min(2027, year + (random() < 0.3 ? 1 : 0));
    const number = 1 + Math.floor(random() * 60);
    const pickId = `pick:${draftYear}-${transfers}`;
    const assetKey = `pick|${pickId}`;
    const value = round(70 * 0.96 ** number);
    labels.set(transferId, `${draftYear} pick ${number} (${from})`);
    const slot = { selectionNumber: number, source: 'used_selection' as const };
    const chance = random();
    const drafted = (point: AflTradeValueLinePoint, later: AflTradeValueLinePoint) =>
      draftYear < THROUGH ? [point, later] : [point];
    const line = { ...BASE, assetKey, kind: 'pick' as const, pickId, draftYear };
    if (draftYear > THROUGH) assets.set(assetKey, { ...line, basis: 'pick_future', points: [] });
    else if (chance < 0.03)
      assets.set(assetKey, {
        ...line,
        basis: 'pick_pending',
        points: drafted(
          at.pending(at.draft(draftYear), 'matched_bid'),
          at.pending(NOW, 'matched_bid')
        ),
      });
    else if (chance < 0.2)
      assets.set(assetKey, {
        ...line,
        basis: 'pick_not_used',
        points: drafted(at.notUsed(at.draft(draftYear)), at.notUsed(NOW)),
      });
    else
      assets.set(assetKey, {
        ...line,
        basis: chance < 0.3 ? 'pick_matched_bid_share' : 'pick_selected',
        share: chance < 0.3 ? 0.3 : null,
        playerId: newPlayer(),
        points: drafted(
          at.stint(at.draft(draftYear), value, 'open', slot),
          at.stint(NOW, round(value * random() * 3), 'open', slot)
        ),
      });
    return { assetKey, draftYear, value };
  };

  const move = (tradeId: string, year: number, from: string, to: string) => {
    const transferId = `transfer:${String(transfers++).padStart(4, '0')}`;
    const ends = {
      transferId,
      sendingClubId: clubTradeWorldId(from),
      receivingClubId: clubTradeWorldId(to),
    };
    const ready = held.filter(
      (pick) => pick.owner === from && pick.tradeId !== tradeId && pick.draftYear >= year
    );
    const passedOn = ready.length > 0 && random() < 0.6 ? one(ready) : null;
    if (passedOn === null && random() < 0.4) {
      const playerId = newPlayer();
      const assetKey = `player|${playerId}|${ends.receivingClubId}|${year + 1}`;
      const value = round(random() ** 2 * 150 - 3);
      assets.set(assetKey, {
        ...BASE,
        assetKey,
        kind: 'player',
        basis: 'traded_player',
        playerId,
        clubId: ends.receivingClubId,
        points: year === THROUGH ? [] : [at.stint(NOW, value)],
      });
      const atTrade = at.stint(at.trade(year), Math.max(0, value * 0.7));
      return { ...ends, assetKind: 'player' as const, assetKey, atTrade };
    }
    if (passedOn) {
      held = held.filter((pick) => pick !== passedOn);
      passedOn.leg.onward = { kind: 'pick_trail', transactionId: tradeId, transferId };
      labels.set(transferId, labels.get(passedOn.leg.transferId)!);
    }
    const pick = passedOn ?? newPick(year, from, transferId);
    const slot = { selectionNumber: 20, source: 'stated_at_trade' as const };
    const leg: Held['leg'] = {
      ...ends,
      assetKind: 'pick',
      assetKey: pick.assetKey,
      atTrade: at.pick(at.trade(year), slot, pick.value),
    };
    const { assetKey, draftYear, value } = pick;
    held.push({ assetKey, draftYear, value, tradeId, owner: to, leg });
    return leg;
  };

  for (let year = 2019; year <= THROUGH; year += 1)
    for (let made = 0; made < 30; made += 1) {
      const tradeId = `trade:${year}-${String(made).padStart(2, '0')}`;
      const party = [one(CLUBS)];
      party.push(otherClub(party));
      if (random() < 0.15) party.push(otherClub(party));
      trades.push({
        transactionId: tradeId,
        tradeYear: year,
        legs: party.flatMap((club, turn) =>
          Array.from({ length: 1 + Math.floor(random() * 3.4) }, () =>
            move(tradeId, year, club, party[(turn + 1) % party.length]!)
          )
        ),
      });
    }
  // The club that held a pick last is the one that used it.
  for (const { assetKey, owner } of held) {
    const asset = assets.get(assetKey)!;
    if (asset.playerId) assets.set(assetKey, { ...asset, clubId: clubTradeWorldId(owner) });
  }
  const names: AflTradeStoryNames = { clubs, players, labels };
  return {
    names,
    lines: sealAflTradeStorySample({
      trades,
      assets: [...assets.values()],
      throughSeason: THROUGH,
    }),
  };
}

export const CLUB_TRADE_WORLD_CLUBS: readonly string[] = CLUBS;
export const clubTradeWorld = build();
