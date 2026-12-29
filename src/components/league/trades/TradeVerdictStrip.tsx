import { ArrowRight } from 'lucide-react';
import { useId, type ReactNode } from 'react';

import { resultStyle, type CategoryResult } from '@/components/scores/MatchupScore';
import { buttonStyles, chipStyles } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';
import {
  FANTASY_CATEGORIES,
  formatStatValue,
  type FantasyCategoryKey,
} from '@/types/fantasyCategories';
import type { LeagueCategoryColumnDto } from '@/types/leaguePlayerStats';

import {
  formatOrdinalRank,
  type TeamCategoryRank,
  type TradeCategoryComparison,
} from './tradeComparison';
import type { SquadPositionChange, TradeVerdict, TradeVerdictTone } from './tradeVerdict';

// Ink for both directions: the W, L or D mark and the words carry the verdict, never good and bad
// colours (style guide "Two sides").
export const VERDICT_TONE_CLASS: Record<TradeVerdictTone, string> = {
  good: 'text-foreground',
  bad: 'text-foreground',
  even: 'text-foreground',
  unknown: 'text-muted-foreground',
};

const TONE_RESULT: Record<TradeVerdictTone, CategoryResult | null> = {
  good: 'won',
  bad: 'lost',
  even: 'drawn',
  unknown: null,
};

/** The verdict line with a W, L or D mark, so the result never depends on colour alone. */
export function TradeVerdictHeadline({
  verdict,
  className = '',
}: {
  verdict: TradeVerdict;
  className?: string;
}): React.JSX.Element {
  const result = TONE_RESULT[verdict.tone];
  const style = result ? resultStyle[result] : null;
  return (
    <p
      className={`flex items-center gap-2 text-sm font-bold ${VERDICT_TONE_CLASS[verdict.tone]} ${className}`}
    >
      {style ? (
        <span
          aria-hidden="true"
          className={`inline-flex size-5 shrink-0 items-center justify-center text-xs ${style.className}`}
        >
          {style.letter}
        </span>
      ) : null}
      <span>{verdict.headline}</span>
    </p>
  );
}

/**
 * Ink-toned category punt toggles (max 1 sun area per view). Always keeps at least one active
 * category so a punt build cannot blank the whole verdict.
 */
export function TradePuntToggleStrip({
  columns,
  puntedCategories,
  onTogglePunt,
  onResetPunts,
  className = '',
}: {
  columns: readonly LeagueCategoryColumnDto[];
  puntedCategories: readonly FantasyCategoryKey[];
  onTogglePunt: (category: FantasyCategoryKey) => void;
  onResetPunts: () => void;
  className?: string;
}): React.JSX.Element | null {
  const groupId = useId();
  if (columns.length < 2) return null;

  const puntedSet = new Set(puntedCategories);
  const activeCount = columns.filter((column) => !puntedSet.has(column.key)).length;

  return (
    <div role="group" aria-labelledby={groupId} className={cn('space-y-2', className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span id={groupId} className="text-xs font-semibold text-muted-foreground">
          Ignore punted categories
        </span>
        {puntedSet.size > 0 ? (
          <button
            type="button"
            onClick={onResetPunts}
            className={buttonStyles({ variant: 'ghost', size: 'sm' })}
          >
            Reset punts
          </button>
        ) : null}
      </div>
      <div className="flex flex-wrap gap-2">
        {columns.map((column) => {
          const isPunted = puntedSet.has(column.key);
          const cannotPunt = !isPunted && activeCount <= 1;

          return (
            <button
              key={column.key}
              type="button"
              aria-pressed={isPunted}
              disabled={cannotPunt}
              onClick={() => onTogglePunt(column.key)}
              className={chipStyles({
                picked: isPunted,
                tone: 'ink',
                className:
                  'px-3 disabled:cursor-not-allowed disabled:border-dashed disabled:border-muted-foreground disabled:text-muted-foreground',
              })}
            >
              <abbr title={column.label} className={cn('no-underline', isPunted && 'line-through')}>
                {column.shortLabel}
              </abbr>
              <span className="sr-only"> {column.label}</span>
            </button>
          );
        })}
      </div>
      {activeCount <= 1 ? (
        <p className="text-xs text-muted-foreground">Keep at least one active category.</p>
      ) : null}
    </div>
  );
}

/**
 * The trade category by category, laid out like match stats: the category in the middle with each
 * side's package value beside it, over two bars that meet at the centre line. Both bars in a row
 * share one scale, so their lengths compare with each other and never with another category's.
 */
export function TradeVerdictStrip({
  verdict,
  sendingLabel,
  receivingLabel,
  youLabel = 'you',
  viewerCategoryRanks,
  puntedCategories = [],
  onTogglePunt,
  onResetPunts,
  children,
}: {
  verdict: TradeVerdict;
  /** The left side: "You send", or the team that sends when a commissioner is looking. */
  sendingLabel: string;
  /** The right side: "You receive". */
  receivingLabel: string;
  /** Who the verdict is written for; "you" unless a commissioner is looking at someone's trade. */
  youLabel?: string;
  /** Viewer's pre-trade 1st..Nth roster rank per category, when league rosters are known. */
  viewerCategoryRanks?: Partial<Record<FantasyCategoryKey, TeamCategoryRank>>;
  puntedCategories?: readonly FantasyCategoryKey[];
  onTogglePunt?: (category: FantasyCategoryKey) => void;
  onResetPunts?: () => void;
  /** Shown beside the result, or under it when there is no room. */
  children?: ReactNode;
}): React.JSX.Element {
  const headingId = useId();
  const rows = verdict.comparisons.filter((comparison) => comparison.outcome !== 'unavailable');
  const puntedSet = new Set(puntedCategories);

  return (
    <section aria-labelledby={headingId} className="grid min-w-0 gap-4">
      <div className="flex flex-wrap items-start justify-between gap-x-10 gap-y-4">
        <div className="min-w-0">
          <h4 id={headingId} className="text-sm font-semibold text-foreground">
            Verdict
          </h4>
          <TradeVerdictHeadline verdict={verdict} className="mt-1" />
          {verdict.unevenDealNote ? (
            <p className="mt-1 text-xs text-muted-foreground">{verdict.unevenDealNote}</p>
          ) : null}
        </div>
        {children}
      </div>
      {onTogglePunt && onResetPunts && rows.length > 1 ? (
        <TradePuntToggleStrip
          columns={rows.map((row) => row.column)}
          puntedCategories={puntedCategories}
          onTogglePunt={onTogglePunt}
          onResetPunts={onResetPunts}
        />
      ) : null}
      {rows.length > 0 ? (
        <div className="min-w-0">
          <div
            aria-hidden="true"
            className="flex justify-between gap-4 text-xs font-semibold text-foreground sm:grid sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] sm:gap-x-42"
          >
            <span className="inline-flex min-w-0 items-center gap-1.5 sm:justify-end">
              <span className="size-2 shrink-0 bg-foreground" />
              <span className="truncate max-md:whitespace-normal max-md:break-words">
                {sendingLabel}
              </span>
            </span>
            <span className="inline-flex min-w-0 items-center gap-1.5">
              <span className="truncate max-md:whitespace-normal max-md:break-words">
                {receivingLabel}
              </span>
              <span className="size-2 shrink-0 bg-primary" />
            </span>
          </div>
          <ul className="mt-1 divide-y divide-border">
            {rows.map((comparison) => (
              <CategoryRow
                key={comparison.column.key}
                comparison={comparison}
                sendingLabel={sendingLabel}
                receivingLabel={receivingLabel}
                youLabel={youLabel}
                isPunted={puntedSet.has(comparison.column.key)}
                viewerRank={viewerCategoryRanks?.[comparison.column.key]}
              />
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}

/**
 * Both values as printed. Two that round to the same text but differ get enough decimals to tell
 * them apart, so the numbers never look level beside a bar and a verdict that say otherwise.
 */
function formatPair(
  { column, outcome }: TradeCategoryComparison,
  sending: number,
  receiving: number
): [string, string] {
  const category = FANTASY_CATEGORIES[column.key];
  const print = (value: number) => (category ? formatStatValue(value, category) : value.toFixed(1));
  // Level values can still differ by float error and land either side of a rounding boundary.
  if (outcome === 'even') return [print(sending), print(sending)];
  if (print(sending) !== print(receiving)) {
    return [print(sending), print(receiving)];
  }
  const unit = category?.format === 'percentage' ? '%' : '';
  let decimals = 2;
  while (decimals < 6 && sending.toFixed(decimals) === receiving.toFixed(decimals)) decimals += 1;
  return [`${sending.toFixed(decimals)}${unit}`, `${receiving.toFixed(decimals)}${unit}`];
}

function CategoryRow({
  comparison,
  sendingLabel,
  receivingLabel,
  youLabel,
  isPunted = false,
  viewerRank,
}: {
  comparison: TradeCategoryComparison;
  sendingLabel: string;
  receivingLabel: string;
  youLabel: string;
  isPunted?: boolean;
  viewerRank?: TeamCategoryRank;
}): React.JSX.Element {
  const { column, outcome } = comparison;
  const sending = comparison.sendingAverage ?? 0;
  const receiving = comparison.receivingAverage ?? 0;
  const [sendingText, receivingText] = formatPair(comparison, sending, receiving);
  const longest = Math.max(Math.abs(sending), Math.abs(receiving));
  const width = (value: number) => (longest === 0 ? '0%' : `${(Math.abs(value) / longest) * 100}%`);
  const lowWins = column.direction === 'LOW_WINS';
  const weight = (wins: boolean) =>
    !isPunted && wins ? 'font-bold text-foreground' : 'text-muted-foreground';
  const meaning = isPunted
    ? 'punted'
    : outcome === 'even'
      ? 'level'
      : `${outcome === 'favourable' ? 'better' : 'worse'} for ${youLabel}`;
  const rankText = viewerRank ? formatOrdinalRank(viewerRank.rank, viewerRank.totalTeams) : null;
  const rankAria = rankText ? `, your rank ${rankText}` : '';

  return (
    <li
      aria-label={`${column.label}: ${sendingLabel} ${sendingText}, ${receivingLabel} ${receivingText}, ${meaning}${rankAria}`}
      className="py-2"
    >
      <div className="grid grid-cols-[minmax(0,1fr)_9.5rem_minmax(0,1fr)] items-baseline gap-x-2 text-sm tabular-nums">
        <span className={`text-right ${weight(outcome === 'unfavourable')}`}>{sendingText}</span>
        <span className="text-center text-xs text-foreground">
          <span className={isPunted ? 'line-through text-muted-foreground' : undefined}>
            {column.label}
          </span>
          {isPunted ? <span className="text-muted-foreground"> (punted)</span> : null}
          {!isPunted && lowWins ? (
            <span className="text-muted-foreground"> (lower is better)</span>
          ) : null}
          {rankText ? (
            <span className="block tabular-nums text-muted-foreground">{rankText}</span>
          ) : null}
        </span>
        <span className={weight(outcome === 'favourable')}>{receivingText}</span>
      </div>
      {/* What you send is ink, what you receive cobalt: two sides, not good and bad. */}
      <div aria-hidden="true" className="mt-1 grid grid-cols-2 gap-x-0.5">
        <span className="flex justify-end bg-muted">
          <span className="h-2 bg-foreground" style={{ width: width(sending) }} />
        </span>
        <span className="flex bg-muted">
          <span className="h-2 bg-primary" style={{ width: width(receiving) }} />
        </span>
      </div>
    </li>
  );
}

/** Players able to play each position, before and after the trade. */
export function TradeSquadImpact({
  changes,
  teamLabel = 'Your squad',
  showBasis = true,
}: {
  changes: SquadPositionChange[];
  teamLabel?: string;
  /** Hide the dual-position note when the surrounding panel prints it once at its foot. */
  showBasis?: boolean;
}): React.JSX.Element {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="min-w-0">
      <h4 id={headingId} className="text-sm font-semibold text-foreground">
        {teamLabel} after trade
      </h4>
      {changes.length === 0 ? (
        <p className="mt-1 text-sm text-muted-foreground">No change to position depth.</p>
      ) : (
        <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm tabular-nums text-foreground">
          {changes.map((change) => (
            <li key={change.position} className="inline-flex items-center gap-1">
              <span className="font-semibold">{change.position}</span>
              <span className="text-muted-foreground">{change.before}</span>
              <ArrowRight aria-hidden="true" className="size-3 text-muted-foreground" />
              <span className="sr-only">to</span>
              <span
                className={`font-bold ${change.after < change.before ? VERDICT_TONE_CLASS.bad : VERDICT_TONE_CLASS.good}`}
              >
                {change.after}
              </span>
            </li>
          ))}
        </ul>
      )}
      {showBasis ? (
        <p className="mt-1 text-xs text-muted-foreground">Dual-position players count in both.</p>
      ) : null}
    </section>
  );
}
