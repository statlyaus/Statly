import { leaderOf } from './marginMotion';
import { formatPav, formatSigned } from './tradePageModel';
import type { BidBasis, TreeLane, TreeMargin, TreeMarginPoint } from './tradeTreeModel';

/**
 * The trade tree's words: what happened to a lane, its value, and how much room a label takes in the
 * chart (Geist is about 0.58em a letter bold and 0.52em regular). Shared by the desktop chart, the
 * phone tree and the screen-reader list.
 */

export const textWidth = (text: string, bold = false, size = 14) =>
  text.length * size * (bold ? 0.58 : 0.52);

/** The text, cut short with an ellipsis where it would run past `room`. */
export function clip(text: string, room: number, bold = false, size = 14): string {
  if (textWidth(text, bold, size) <= room) return text;
  return `${text.slice(0, Math.max(1, Math.floor(room / (size * (bold ? 0.58 : 0.52))) - 1))}…`;
}

/**
 * A name in at most two lines no wider than `room`, so a long name is read in full rather than cut
 * short (Apple's column views: names too long for a column must still be readable). It breaks at the
 * last space that lets both lines fit, else after the last such hyphen (kept on the first line); a
 * name no break can fit is cut short on one line, as `clip` does.
 */
export function nameLines(text: string, room: number, bold = false, size = 14): string[] {
  const fits = (line: string) => textWidth(line, bold, size) <= room;
  if (fits(text)) return [text];
  for (const mark of [' ', '-']) {
    for (let at = text.lastIndexOf(mark); at > 0; at = text.lastIndexOf(mark, at - 1)) {
      const first = text.slice(0, mark === '-' ? at + 1 : at);
      const second = text.slice(at + 1);
      if (second && fits(first) && fits(second)) return [first, second];
    }
  }
  return [clip(text, room, bold, size)];
}

/** The text in lines no wider than `room`; a "·" stays at the end of the line before the break. */
export function wrap(text: string, room: number, size: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.replaceAll(' · ', ' · ').split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (line && textWidth(next, false, size) > room) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  return line ? [...lines, line] : lines;
}

/**
 * Where a lane was traded on to, and when: "Carlton in 2021, then Sydney in 2023", or the year once
 * when every onward trade was in the same year ("Carlton, then Sydney in 2021").
 */
function onwardText({ clubNames, years }: NonNullable<TreeLane['onward']>): string {
  if (years.every((year) => year === years[0]))
    return `${clubNames.join(', then ')} in ${years[0]}`;
  return clubNames.map((clubName, at) => `${clubName} in ${years[at]}`).join(', then ');
}

/**
 * Why a club could match a bid: the letters in the lane's ring and the words for the pick (owner,
 * 2026-12-21: a symbol for academy, father-son and the rest).
 */
export const BID_BASIS: Record<BidBasis, { readonly mark: string; readonly name: string }> = {
  academy: { mark: 'A', name: 'academy' },
  father_son: { mark: 'FS', name: 'father-son' },
  next_generation_academy: { mark: 'NG', name: 'Next Gen' },
};

/** "66% of Reef McInnes" for a pick that paid part of a bid; otherwise the player's name. */
export function playerText(lane: TreeLane): string | null {
  if (!lane.player) return null;
  // A pick that paid the whole bid is the player himself, as a drafted pick is.
  if (!lane.bid || lane.bid.share >= 0.995) return lane.player.name;
  return `${Math.round(lane.bid.share * 100)}% of ${lane.player.name}`;
}

/** "academy pick" under a bid lane's player; null when the lane is no bid or its basis is unknown. */
export function bidPickText(lane: TreeLane): string | null {
  return lane.bid?.basis ? `${BID_BASIS[lane.bid.basis].name} pick` : null;
}

/** What happened to a lane, in words, for the list and the phone tree's notes. */
export function pathText(lane: TreeLane): string {
  const steps: string[] = [];
  if (lane.via) steps.push(`came ${lane.via}`);
  if (lane.onward) steps.push(`traded to ${onwardText(lane.onward)}`);
  if (lane.drafted?.selection) steps.push(`drafted at ${lane.drafted.selection}`);
  if (lane.bid) {
    const basis = lane.bid.basis ? `${BID_BASIS[lane.bid.basis].name} ` : '';
    steps.push(`matched ${basis}bid${lane.bid.selection ? ` at ${lane.bid.selection}` : ''}`);
  }
  if (lane.endReason === 'not_used') steps.push('not used');
  if (lane.endReason === 'closed') steps.push('stint ended');
  return steps.join(' · ');
}

/** A lane's PAV, or "not in yet" as the rest of the trade page says it. */
export function valueText(lane: TreeLane): string {
  return lane.value === null ? 'not in yet' : formatPav(lane.value);
}

/**
 * One checkpoint of the margin rail in words, for the screen-reader list: "End of 2026: Carlton
 * ahead by 55.0 PAV". The rail's "*" becomes words, and a point too early to call gives the upper
 * club's net without saying who is ahead.
 */
export function marginPointText(
  { label, value, pendingCount, tooEarly }: TreeMarginPoint,
  { upper, lower }: Pick<TreeMargin, 'upper' | 'lower'>
): string {
  const missing = pendingCount > 0 ? ', leaving out values not in yet' : '';
  if (tooEarly)
    return `${label}: too early to call, ${upper} net ${formatSigned(value)} PAV${missing}`;
  const leader = leaderOf(value, upper, lower);
  const standing = leader ? `${leader} ahead by ${formatPav(Math.abs(value))} PAV` : 'level';
  return `${label}: ${standing}${missing}`;
}
