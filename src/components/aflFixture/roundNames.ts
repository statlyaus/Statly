import { roundLabel, shortRoundLabel } from '@/components/tipping/tippingFormat';

interface NamedRound {
  readonly round: number;
  readonly finalsWeek?: number | null;
}

const FINALS = [
  { week: 'Finals week 1', match: 'Finals week 1', short: 'FW1' },
  { week: 'Semi-finals', match: 'Semi-final', short: 'SF' },
  { week: 'Preliminary finals', match: 'Preliminary final', short: 'PF' },
  { week: 'Grand final', match: 'Grand final', short: 'GF' },
] as const;

const final = ({ finalsWeek }: NamedRound) => (finalsWeek ? FINALS[finalsWeek - 1] : undefined);

/** A round with its finals week worked out from the season's last home and away round. */
export const roundIn = (round: number, lastHomeAwayRound?: number | null): NamedRound => ({
  round,
  finalsWeek:
    lastHomeAwayRound != null && round > lastHomeAwayRound ? round - lastHomeAwayRound : null,
});

/** "Round 3", "Semi-finals". */
export const roundName = (round: NamedRound) => final(round)?.week ?? roundLabel(round.round);
/** The round one match is in: "Round 3", "Semi-final". */
export const matchRoundName = (round: NamedRound) => final(round)?.match ?? roundLabel(round.round);
/** "R3", "SF". */
export const shortRoundName = (round: NamedRound) =>
  final(round)?.short ?? shortRoundLabel(round.round);
/** The same beside a year, where a final has room for its name: "R3", "Semi-final". */
export const pastRoundName = (round: NamedRound) =>
  final(round)?.match ?? shortRoundLabel(round.round);
