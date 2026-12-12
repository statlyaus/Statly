import type {
  AflTradeStory,
  AflTradeStoryEvent,
  AflTradeStoryLineageTrade,
  AflTradeStoryPlayer,
} from '@/server/aflTradeIntelligence/valuation/realizedTradeStory';

import { formatPav, inSentence, knownPav, nameList, tradeShortName } from './tradePageModel';
import { clubList } from './tradeTitle';

/**
 * The scarf timeline's content, from the story alone: the biggest values, each trade and
 * draft along the way, and any sourced events. Pure, so the page renders it on the server.
 */

export interface ScarfPlayer {
  readonly key: string;
  readonly name: string;
  readonly clubName: string;
  readonly value: number;
  readonly gotAway: boolean;
  readonly arrivalYear: number;
}

export type ScarfStepKind = 'trade' | 'this_trade' | 'draft' | 'major' | 'milestone';

export interface ScarfStep {
  readonly key: string;
  readonly kind: ScarfStepKind;
  readonly year: number;
  readonly label: string;
  readonly title: string;
  /** The title in words: clubs by name, not abbreviation. */
  readonly named: string;
  /** The callout's text: a long list is shortened to its first items "and N more". */
  readonly text: string;
  /** The text with every item listed, when `text` shortens a list; else null. */
  readonly full: string | null;
  /**
   * The step as the timeline's text alternative reads it: clubs by name, as a screen reader spells
   * the picture's abbreviations ("ADL ⇄ SYD") letter by letter.
   */
  readonly spoken: string;
}

const ORDER: Record<ScarfStepKind, number> = {
  this_trade: 0,
  trade: 1,
  draft: 2,
  major: 3,
  milestone: 3,
};

/**
 * A player's surname: every word after his first name, so "Jacob van Rooyen" is "van Rooyen" and
 * "Callum Ah Chee" is "Ah Chee", not "Rooyen" or "Chee".
 */
export function surname(name: string): string {
  const words = name.trim().split(/\s+/u);
  return words.length > 1 ? words.slice(1).join(' ') : name.trim();
}

const spokenStep = (label: string, named: string, full: string) => `${label}. ${named}. ${full}`;

/** The highest-value players along the chain, in the order they arrived. */
export function scarfPlayers(story: AflTradeStory, limit = 3): ScarfPlayer[] {
  const tradeYears = new Map(story.lineage.trades.map(({ tradeId, year }) => [tradeId, year]));
  const arrival = (player: AflTradeStoryPlayer) =>
    player.outcome.kind === 'player' && player.outcome.selection
      ? player.outcome.selection.draftYear
      : (tradeYears.get(player.acquired.tradeId) ?? story.trade.year);
  return story.players
    .flatMap((player) => {
      const value = knownPav(player.value);
      if (value === null || player.outcome.kind !== 'player') return [];
      return [
        {
          key: `${player.group}:${player.assetId}:${player.clubId}`,
          name: player.outcome.playerName,
          clubName: player.outcome.clubName,
          value,
          gotAway: player.group === 'got_away',
          arrivalYear: arrival(player),
        },
      ];
    })
    .sort((left, right) => right.value - left.value)
    .slice(0, limit)
    .sort((left, right) => left.arrivalYear - right.arrivalYear);
}

function listText(items: readonly string[], limit: number): string {
  const shown = items.slice(0, limit).join(', ');
  return items.length > limit ? `${shown} and ${items.length - limit} more` : shown;
}

const abbreviations = (trade: AflTradeStoryLineageTrade) => tradeShortName(trade.clubs);
/** "the Hawthorn and Sydney trade". */
const named = (trade: AflTradeStoryLineageTrade) => `the ${clubList(trade.clubs)} trade`;

/** A trade a club of the story is a party to: what each club got. */
function tradeStep(story: AflTradeStory, trade: AflTradeStoryLineageTrade): ScarfStep {
  const isThis = trade.tradeId === story.trade.id;
  const got = trade.clubs.map((club) => ({
    clubName: club.clubName,
    received: trade.assets
      .filter((asset) => asset.toClubId === club.clubId)
      .map((asset) => inSentence(asset.label)),
  }));
  const text = got
    .map(({ clubName, received }) => `${clubName} get ${listText(received, 1)}.`)
    .join(' ');
  const full = got.some(({ received }) => received.length > 1)
    ? got.map(({ clubName, received }) => `${clubName} get ${nameList(received)}.`).join(' ')
    : null;
  const named = isThis ? 'This trade' : `${clubList(trade.clubs)} trade`;
  return {
    key: `trade:${trade.tradeId}`,
    kind: isThis ? 'this_trade' : 'trade',
    year: trade.year,
    label: String(trade.year),
    title: isThis ? 'This trade' : abbreviations(trade),
    named,
    text,
    full,
    spoken: spokenStep(String(trade.year), named, full ?? text),
  };
}

/** A year's trades between other clubs, one step: where the story's picks moved on. */
function laterDealsStep(year: number, trades: readonly AflTradeStoryLineageTrade[]): ScarfStep {
  const one = trades.length === 1 ? trades[0]! : null;
  const title = one ? `${clubList(one.clubs)} trade` : 'Other deals';
  return {
    key: `later:${year}`,
    kind: 'trade',
    year,
    label: String(year),
    title: one ? abbreviations(one) : 'Other deals',
    named: title,
    text: `Picks moved on${one ? '' : `: ${trades.map(abbreviations).join(', ')}`}.`,
    full: null,
    spoken: spokenStep(
      String(year),
      title,
      one ? 'Picks moved on.' : `Picks moved on in ${nameList(trades.map(named))}.`
    ),
  };
}

function tradeSteps(story: AflTradeStory): ScarfStep[] {
  const parties = new Set(story.trade.clubs.map(({ clubId }) => clubId));
  const others = new Map<number, AflTradeStoryLineageTrade[]>();
  const steps: ScarfStep[] = [];
  for (const trade of story.lineage.trades) {
    if (trade.clubs.some(({ clubId }) => parties.has(clubId))) steps.push(tradeStep(story, trade));
    else others.set(trade.year, [...(others.get(trade.year) ?? []), trade]);
  }
  return [...steps, ...[...others].map(([year, trades]) => laterDealsStep(year, trades))];
}

/**
 * Each draft a pick in the chain was used in: who was taken, the trade's own picks first, then by
 * value.
 */
function draftSteps(story: AflTradeStory): ScarfStep[] {
  const byYear = new Map<
    number,
    Map<string, { name: string; selection: number; value: number; own: boolean }>
  >();
  const own = new Set(story.lineage.assets.map(({ assetId }) => assetId));
  for (const asset of story.lineage.trades.flatMap(({ assets }) => assets)) {
    const outcome = asset.outcome;
    if (outcome.kind !== 'player' || outcome.selection === null) continue;
    const year = byYear.get(outcome.selection.draftYear) ?? new Map();
    year.set(outcome.playerId, {
      name: surname(outcome.playerName),
      selection: outcome.selection.selectionNumber,
      value: knownPav(asset.value) ?? -Infinity,
      own: own.has(asset.assetId) || (year.get(outcome.playerId)?.own ?? false),
    });
    byYear.set(outcome.selection.draftYear, year);
  }
  return [...byYear].map(([year, taken]) => {
    const names = [...taken.values()]
      .sort(
        (left, right) =>
          Number(right.own) - Number(left.own) ||
          right.value - left.value ||
          left.selection - right.selection
      )
      .map(({ name, selection }) => `${name} (pick ${selection})`);
    const text = `${listText(names, 3)}.`;
    const full = names.length > 3 ? `${nameList(names)}.` : null;
    return {
      key: `draft:${year}`,
      kind: 'draft' as const,
      year,
      label: String(year),
      title: 'Draft',
      named: 'Draft',
      text,
      full,
      spoken: spokenStep(String(year), 'Draft', full ?? text),
    };
  });
}

function eventStep(event: AflTradeStoryEvent): ScarfStep {
  return {
    key: `event:${event.sourceId}`,
    kind: event.kind,
    year: Number(event.date.slice(0, 4)),
    label: event.date,
    title: event.title,
    named: event.title,
    text: event.detail ?? '',
    full: null,
    spoken: spokenStep(event.date, event.title, event.detail ?? ''),
  };
}

/** Every step on the timeline, oldest first: a year's trades, then its draft, then its events. */
export function scarfSteps(story: AflTradeStory): ScarfStep[] {
  return [...tradeSteps(story), ...draftSteps(story), ...story.events.map(eventStep)]
    .map((step, index) => ({ step, index }))
    .sort(
      (left, right) =>
        left.step.year - right.step.year ||
        ORDER[left.step.kind] - ORDER[right.step.kind] ||
        left.index - right.index
    )
    .map(({ step }) => step);
}

/** Words to lines of at most `width` characters. */
export function wrapText(text: string, width: number): string[] {
  const lines: string[] = [];
  for (const word of text.split(/\s+/u).filter(Boolean)) {
    const last = lines.at(-1);
    if (last !== undefined && `${last} ${word}`.length <= width)
      lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  return lines;
}

/** A callout shows at most this many lines of its step's text. */
export const CALLOUT_LINES = 4;

/**
 * A callout's lines at `wrap` characters, and whether it leaves part of its step out: a shortened
 * list, or lines past CALLOUT_LINES. A cut step is listed in full under the scarf.
 */
export function calloutText(step: ScarfStep, wrap: number): { lines: string[]; cut: boolean } {
  const lines = wrapText(step.text, wrap);
  return {
    lines: clampLines(lines, CALLOUT_LINES),
    cut: step.full !== null || lines.length > CALLOUT_LINES,
  };
}

/** At most `count` lines, the last ending in an ellipsis when text was cut. */
export function clampLines(lines: readonly string[], count: number): string[] {
  if (lines.length <= count) return [...lines];
  const kept = lines.slice(0, count);
  kept[count - 1] = `${kept[count - 1]!.replace(/[\s,.;:]+$/u, '')}\u2026`;
  return kept;
}

export const scarfPanelLabel = (player: ScarfPlayer) =>
  `${formatPav(player.value)} · ${player.clubName}`;

export const scarfPanelTitle = (player: ScarfPlayer) => surname(player.name).toUpperCase();
