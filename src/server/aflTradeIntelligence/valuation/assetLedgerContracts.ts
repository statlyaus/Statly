/**
 * The asset ledger read model's types (issue 789): every player's club stints and every pick's custody
 * and outcome, from the same governed inputs the realized grader loads. The ledger is private and
 * publication-prohibited, like realized grades. Matched-bid shares and the private trade pages read
 * from it; public pages never do.
 */

export const AFL_TRADE_ASSET_LEDGER_SCHEMA_VERSION = 'afl-trade-asset-ledger/v3' as const;

export const AFL_TRADE_ASSET_LEDGER_LIMITATION: string =
  'Private, non-production asset ledger. Stints follow the realized grader: a stint ends in the first ' +
  'covered season the player appears for another club (that season still counts) or before a later ' +
  'reviewed arrival at the same club, and runs on through seasons with no spells, so a season at two ' +
  'clubs ends the stint at each. A stint starts at its first season in evidence; without a reviewed ' +
  'arrival it may have begun earlier. PAV is HPN PAV from the current calculation per season and is ' +
  'signed. Picks are keyed by the draft-pick id the candidate records; ids are never merged. A ' +
  'not-used pick of a club that took a nominee may have been spent matching a bid: it takes its share ' +
  "of the nominee's first stint by the points it covered of the year's AFL price when a Footyinfo " +
  'board lists it as spent and joins it to its custody slot, and stays pending otherwise. A not-used ' +
  'pick whose holder traded the same number on under another pick id in the same draft is relayed ' +
  "to that pick; one that lapsed at the draft's end is 0; one mid-draft whose fate the evidence " +
  'does not show is unknown, never 0. Not for publication.';

/** One season of a stint: the player's HPN PAV at the club, 0 when he has no row there. */
export interface AflTradeAssetLedgerStintSeason {
  readonly season: number;
  readonly pav: number;
  /** False when the season's pinned calculation is not official. */
  readonly official: boolean;
}

/** A player's stint at one club, by the grader's first-stint rules. */
export interface AflTradeAssetLedgerStint {
  readonly clubId: string;
  readonly startSeason: number;
  /** The last season counted, or null while the stint is open (or counts no season). */
  readonly endSeason: number | null;
  readonly status: 'open' | 'closed';
  /** A reviewed (v4) arrival at the club in the season before the start or the start season. */
  readonly arrivalReviewed: boolean;
  /** Starts in the first covered season with no reviewed arrival, so it may have begun earlier. */
  readonly beganBeforeCoverage: boolean;
  readonly seasons: readonly AflTradeAssetLedgerStintSeason[];
  /** Seasons of the stint with no pinned PAV calculation. */
  readonly seasonsMissingPav: readonly number[];
  /** The signed HPN PAV sum of `seasons`. */
  readonly total: number;
  /** `total` floored at 0: what a grade leg realizes for this stint (rule v4). */
  readonly value: number;
}

export interface AflTradeAssetLedgerPlayer {
  readonly playerId: string;
  /** The approved canonical display name, or null when the player has no approved row. */
  readonly name: string | null;
  readonly stints: readonly AflTradeAssetLedgerStint[];
}

/** One trade a pick moved in: the club that gave it and the club that held it after. */
export interface AflTradeAssetLedgerPickHop {
  readonly transactionId: string;
  readonly transferId: string;
  readonly seasonYear: number;
  /** Null when the candidate could not resolve the club; such a hop never joins a trail. */
  readonly fromClubId: string | null;
  readonly toClubId: string | null;
}

/** The order slot a pick not yet drafted is projected to (rule v6's live-order lookup). */
export interface AflTradeAssetLedgerProjectedSlot {
  readonly selectionNumber: number;
  readonly custodyId: string;
  readonly orderDraftYear: number;
  /** True when the latest earlier draft's order stands in because the pick's own draft has none. */
  readonly proxy: boolean;
}

export type AflTradeAssetLedgerUnresolvedReason =
  | 'no_outcome_evidence'
  | 'not_used_no_access_evidence'
  /**
   * Draftguru's post-draft order could list the pick in a row it does not tie, so it may have been
   * used, spent or not used (owner approval 4 of the 2026 intake): never read as 0 or as a spend.
   */
  | 'order_row_ambiguous'
  | 'outcome_conflict'
  | 'pick_outcome_unresolved'
  | 'selection_conflict'
  | 'traded_on_unlinked';

/**
 * Why a pick a club may have spent matching a bid has no share. `no_bid_spend`: no board bid match
 * lists it as spent (or its slot does not join). `bid_unpriced`: the year's rule cannot price the bid.
 * `nominee_unresolved`: the bid's nominee is not one candidate selection. `spent_twice`: two bid
 * matches list it.
 */
export type AflTradeAssetLedgerBidPendingReason =
  'no_bid_spend' | 'bid_unpriced' | 'nominee_unresolved' | 'spent_twice';

interface MatchedBidOutcomeBase {
  readonly kind: 'matched_bid';
  /**
   * `board_matched_bid`: a Footyinfo board records the receiving club's matched bid.
   * `nominee_count`: only that the club took a nominee in the draft, so the pick may have been spent
   * matching the bid.
   * `order_bid_spent`: Draftguru's post-draft order states the pick was spent matching a bid (owner
   * approval 4 of the 2026 intake); it takes its share once the order's matched bid is priced (owner,
   * 2026-11-24), and stays pending until then.
   */
  readonly basis: 'board_matched_bid' | 'nominee_count' | 'order_bid_spent';
  readonly matchedBidBoardPickIds: readonly string[];
}

/** A pick spent matching a bid: its share of the nominee, or pending (never 0, never estimated). */
export type AflTradeAssetLedgerMatchedBidOutcome =
  | (MatchedBidOutcomeBase & {
      readonly status: 'pending';
      readonly pendingReason: AflTradeAssetLedgerBidPendingReason;
    })
  | (MatchedBidOutcomeBase & {
      readonly status: 'shared';
      readonly bidMatchId: string;
      readonly nomineePlayerId: string;
      /** The points the pick covered of the price, and that over the price. */
      readonly countedPoints: number;
      readonly share: number;
      readonly use: 'full' | 'partial';
      /** `share` × the nominee's first-stint value at the matching club; null with no stint. */
      readonly value: number | null;
    });

/** How a board's spent pick joins a candidate pick: by its custody slot, else by one trade. */
export type AflTradeAssetLedgerBidSpendLink =
  /** One pick id has a usable custody row with the spent pick's number and original club. */
  | 'custody'
  /**
   * No custody slot, but exactly one pick traded once, from the spent pick's original club to the
   * bidding club, with the trade-stated number equal to the board's (owner, 2026-10-21).
   */
  | 'trade_entitlement'
  /** Joined by owner review (`assetLedgerReviewedBidSpends.ts`). */
  | 'reviewed'
  /** The board gives no number: a leftover-points pick an earlier bid created. */
  | 'unnumbered'
  | 'club_unresolved'
  | 'no_custody'
  | 'ambiguous_custody'
  /**
   * A Draftguru order bid (owner, 2026-11-24): the spent order row's last hop ties the transfer of this
   * pick, so the pick is the row's own, never joined by number.
   */
  | 'order_row'
  /**
   * The spent order row ties no traded pick: the club's own pick, a row whose last hop is untied, or
   * spent rows that are not exactly the numbers the bid row lists.
   */
  | 'order_row_untied';

export interface AflTradeAssetLedgerBidSpentPick {
  readonly nativePickId: string;
  readonly label: string;
  readonly originalNumber: number | null;
  readonly originalClubId: string | null;
  readonly pointsUsed: number;
  readonly pickId: string | null;
  readonly link: AflTradeAssetLedgerBidSpendLink;
  /** Null when the bid is unpriced. */
  readonly countedPoints: number | null;
  readonly share: number | null;
  readonly use: 'full' | 'partial' | null;
  /** `share` × the nominee's first-stint value; null when either is missing. */
  readonly value: number | null;
  /**
   * A Draftguru order bid's spent pick only: the live slot it was spent as (its points are the year's
   * DVI there), the clubs it passed through between its original club and the holder, and its origin.
   */
  readonly asPick?: number;
  readonly viaClubIds?: readonly (string | null)[];
  readonly originKind?: 'entitlement' | 'compensation' | 'leftover_points' | null;
  /** A compensation pick's origin as its order row states it ("Band 3 Free Agency Comp for X"). */
  readonly compensationLabel?: string;
}

/**
 * Why a matched bid's leftover pick is not tied to what it became, so the last spent pick keeps only
 * its share (owner, 2026-11-26). `no_leftover_pick`: the evidence lists none for the remainder (the
 * 2019 boards track none). `leftover_pick_unclear`: more than one listed pick could carry it.
 * `leftover_traded`: another club held or used it, so what the matching club got for it is not in
 * evidence. `leftover_not_in_evidence`: no row says what it became. `leftover_selection_unresolved`:
 * it was used, but not on one candidate selection of a resolved player at the matching club.
 * `leftover_already_valued`: its selection or spend is already another ledger pick's, so adding it
 * would count it twice. `leftover_bid_unpriced`: it was spent on a bid that has no price or nominee.
 */
export type AflTradeAssetLedgerBidLeftoverUntiedReason =
  | 'no_leftover_pick'
  | 'leftover_pick_unclear'
  | 'leftover_traded'
  | 'leftover_not_in_evidence'
  | 'leftover_selection_unresolved'
  | 'leftover_already_valued'
  | 'leftover_bid_unpriced';

/**
 * What a matched bid's leftover pick became (owner, 2026-11-26; value-line spec #964: the last spent
 * pick's remainder is its own pick). `selected`: used on a player, whose whole first stint at the
 * matching club the last spent pick also carries. `spent`: spent on a later bid of the same club, so
 * the last spent pick also carries that pick's share of the later nominee (and its own leftover).
 * `not_used`: passed or removed, worth 0. `untied`: the evidence does not say, so the last spent pick
 * keeps only its share, as before.
 */
export type AflTradeAssetLedgerBidLeftoverUse =
  | {
      readonly status: 'selected';
      /** The board's or order's id of the leftover pick. */
      readonly leftoverPickId: string;
      readonly selectionId: string;
      readonly selectionNumber: number;
      readonly playerId: string;
      /** The player's first stint at the matching club, from the season after the draft. */
      readonly firstStint: AflTradeAssetLedgerStint;
    }
  | {
      readonly status: 'spent';
      readonly leftoverPickId: string;
      /** The later bid the leftover pick was spent on; its spent pick of that id holds the share. */
      readonly bidMatchId: string;
    }
  | { readonly status: 'not_used'; readonly leftoverPickId: string }
  | { readonly status: 'untied'; readonly reason: AflTradeAssetLedgerBidLeftoverUntiedReason };

/** One matched bid: its price by the year's AFL rule and each spent pick's share. */
export interface AflTradeAssetLedgerBidMatch {
  readonly bidMatchId: string;
  /**
   * `draftguru_order`: stated by a Draftguru post-draft order (2026 on, owner 2026-11-24). Absent for
   * a Footyinfo board's bid, so those records are unchanged.
   */
  readonly source?: 'draftguru_order';
  /** An order bid only: the matching club's position on the owner's recorded ladder, or null. */
  readonly ladderPosition?: number | null;
  /** An order bid only: the leftover-points rows the match created, with their number and player. */
  readonly orderLeftovers?: readonly {
    readonly orderPickId: string;
    readonly pickNumber: number | null;
    readonly playerId: string | null;
  }[];
  readonly draftYear: number;
  readonly draftType: string;
  readonly selectionNumber: number;
  /** The matching club. */
  readonly clubId: string | null;
  readonly bidClubId: string | null;
  readonly basis: 'father_son' | 'academy' | 'next_generation_academy';
  /** The candidate selection of the nominee, and his first stint at the matching club. */
  readonly nominee: {
    readonly selectionId: string;
    readonly playerId: string;
    readonly firstStint: AflTradeAssetLedgerStint | null;
  } | null;
  readonly pricing:
    | {
        readonly status: 'shared';
        readonly ruleId: string;
        /** Null when the club's next selection paid in full. */
        readonly pricePoints: number | null;
        readonly leftover: {
          readonly spentNativePickId: string;
          readonly remainderPoints: number;
          readonly boardLeftoverPickIds: readonly string[];
          /** What the leftover pick became; set by the ledger on every leftover (2026-11-26). */
          readonly use?: AflTradeAssetLedgerBidLeftoverUse;
        } | null;
        readonly deficit: {
          readonly points: number | null;
          readonly against: 'next_draft_first_pick' | 'next_selection';
        } | null;
      }
    | { readonly status: 'refused'; readonly reason: string; readonly detail: string };
  readonly spentPicks: readonly AflTradeAssetLedgerBidSpentPick[];
}

/** A stated not-used pick, before the ledger settles whether it relayed, lapsed or is unknown. */
export interface AflTradeAssetLedgerStatedNotUsed {
  readonly kind: 'not_used';
  /**
   * `board_not_spent`: Draftguru says not used and the club took a nominee, but the draft's boards
   * list the club's bid spends and this pick is not among them (owner, 2026-10-21).
   * `order_not_listed`: Draftguru's post-draft order lists every pick its draft used and no row could
   * be this one (owner approval 4 of the 2026 intake).
   */
  readonly evidence?: 'board_not_spent' | 'order_not_listed';
}

/**
 * Rule R2 (statlyaus/Statly#1050; owner, 2026-10-25): what the evidence shows of a not-used pick.
 * `lapsed`: it stood within the late window of the draft's last selection (or states no number), so it
 * lapsed with the draft and is 0. `unknown`: it stood mid-draft, so it was consumed in a bid at a
 * shifted number or moved on draft night outside the trade-period sources; never 0.
 */
export interface AflTradeAssetLedgerNotUsedFate {
  readonly fate: 'lapsed' | 'unknown';
  /** The latest usable Official AFL order number under its pick id, else its last trade's number. */
  readonly slot: {
    readonly selectionNumber: number;
    readonly source: 'order' | 'stated_at_trade';
  } | null;
  /** The draft's last selection number in evidence, whatever the selection's status. */
  readonly lastSelection: number | null;
}

/**
 * Rule R1 (statlyaus/Statly#1050; owner, 2026-10-25): Draftguru says not used, but the holder traded
 * the same stated number on in the same draft under a new pick id (draft-night trades get one). The
 * pick is that pick from the hop named here; the trade structure links it on as a `pick_relay`.
 */
export interface AflTradeAssetLedgerRelayedOutcome {
  readonly kind: 'relayed';
  /** The pick id the holder traded the number on as. */
  readonly pickId: string;
  readonly transactionId: string;
  readonly transferId: string;
  /** The number both trades state; null for an owner-reviewed relay, which no number joins. */
  readonly selectionNumber: number | null;
  readonly reviewed?: true;
}

/** A pick outcome as the evidence states it: the ledger settles a not-used pick's fate or relay. */
export type AflTradeAssetLedgerStatedPickOutcome =
  | {
      readonly kind: 'selected';
      readonly selectionId: string | null;
      readonly playerId: string | null;
      /** The drafting club. */
      readonly clubId: string | null;
      readonly selectionNumber: number | null;
      /** The drafted player's first stint at the drafting club, from the season after the draft. */
      readonly firstStint: AflTradeAssetLedgerStint | null;
    }
  | AflTradeAssetLedgerStatedNotUsed
  | AflTradeAssetLedgerMatchedBidOutcome
  | { readonly kind: 'passed'; readonly boardPickId: string }
  /** Removed at the draft, as Draftguru's post-draft order row states (2026 intake, approval 4). */
  | { readonly kind: 'passed'; readonly orderPickId: string }
  | { readonly kind: 'future'; readonly projectedSlot: AflTradeAssetLedgerProjectedSlot | null }
  | { readonly kind: 'unresolved'; readonly reason: AflTradeAssetLedgerUnresolvedReason };

/** What became of a pick. Nothing is guessed: missing or conflicting evidence is `unresolved`. */
export type AflTradeAssetLedgerPickOutcome =
  | Exclude<AflTradeAssetLedgerStatedPickOutcome, AflTradeAssetLedgerStatedNotUsed>
  | (AflTradeAssetLedgerStatedNotUsed & AflTradeAssetLedgerNotUsedFate)
  | AflTradeAssetLedgerRelayedOutcome;

export type AflTradeAssetLedgerPickIdentityField =
  'draftYear' | 'draftType' | 'round' | 'originalClubId';

export interface AflTradeAssetLedgerPick {
  readonly pickId: string;
  readonly draftYear: number;
  readonly draftType: string;
  readonly round: number | null;
  readonly originalClubId: string | null;
  /** Identity fields on which the custody rows, traded entitlements and selections disagree. */
  readonly identityDisagreements: readonly AflTradeAssetLedgerPickIdentityField[];
  /**
   * `trail` when the trades form one unique trail through the grader's graded trades; otherwise
   * sorted by season, Draftguru pick-trade sequence, date and transfer id.
   */
  readonly hopOrder: 'trail' | 'unordered';
  readonly hops: readonly AflTradeAssetLedgerPickHop[];
  readonly outcome: AflTradeAssetLedgerPickOutcome;
}

export interface AflTradeAssetLedgerClub {
  readonly clubId: string;
  readonly name: string | null;
}

export type AflTradeAssetLedgerOutcomeKind = AflTradeAssetLedgerPickOutcome['kind'];

export interface AflTradeAssetLedgerContent {
  readonly schemaVersion: typeof AFL_TRADE_ASSET_LEDGER_SCHEMA_VERSION;
  readonly environment: 'non_production';
  readonly valueUnit: 'hpn_pav';
  readonly inputs: {
    readonly candidateId: string;
    readonly pavCalculations: readonly {
      readonly season: number;
      readonly calculationId: string;
      readonly official: boolean;
    }[];
    readonly spellSeasons: readonly number[];
    readonly spellCutoffAt: string;
  };
  readonly builtAt: string;
  readonly clubs: readonly AflTradeAssetLedgerClub[];
  readonly players: readonly AflTradeAssetLedgerPlayer[];
  readonly picks: readonly AflTradeAssetLedgerPick[];
  /** Every Footyinfo board matched bid the candidate carries (issue 789). */
  readonly bidMatches: readonly AflTradeAssetLedgerBidMatch[];
  readonly summary: {
    readonly players: number;
    readonly playersWithoutName: number;
    readonly stints: number;
    readonly openStints: number;
    readonly picks: number;
    readonly outcomes: Readonly<Record<AflTradeAssetLedgerOutcomeKind, number>>;
    /** Matched-bid picks that took a share of their nominee. */
    readonly matchedBidPicksShared: number;
    /** Every matched bid's leftover pick by what it became (`untied`: kept at the share alone). */
    readonly matchedBidLeftovers: Readonly<
      Record<AflTradeAssetLedgerBidLeftoverUse['status'], number>
    >;
  };
  readonly publicationEligible: false;
  readonly publicationProhibited: true;
  readonly limitation: typeof AFL_TRADE_ASSET_LEDGER_LIMITATION;
}

/** The sealed ledger: its content and the content address over it. */
export interface AflTradeAssetLedger {
  readonly ledgerId: string;
  readonly content: AflTradeAssetLedgerContent;
}

/** Canonical labels, injected so the builder stays pure. Labels carry no authority. */
export interface AflTradeAssetLedgerLabels {
  readonly players: readonly { readonly playerId: string; readonly name: string }[];
  readonly clubs: readonly { readonly clubId: string; readonly name: string }[];
}
