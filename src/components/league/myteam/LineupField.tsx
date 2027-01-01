'use client';

import { DisclosureChevron } from '@/components/ui/Disclosure';
import { focusOutline } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';

import type { LineupAssignment, LineupFieldSpot } from '../matchups/lineupBuilderTypes';
import { FieldOval } from './FieldArt';
import { StripRow, Token } from './FieldToken';
import { layoutField, type FieldLine } from './fieldLayout';
import {
  createTokenViews,
  type FieldPlayer,
  type FieldTarget,
  type TokenView,
} from './lineupFieldTokens';

export type { FieldPlayer, FieldTarget } from './lineupFieldTokens';

export interface LineupFieldProps {
  spots: readonly LineupFieldSpot[];
  assignments: readonly LineupAssignment[];
  squadById: ReadonlyMap<string, FieldPlayer>;
  bench: readonly FieldPlayer[];
  editable: boolean;
  /** Another coach's team: nothing can be moved, so nothing says how. */
  viewOnly?: boolean;
  /** The spot or bench player being moved, shared with the table. */
  selectedSpotId: string | null;
  selectedBenchId: string | null;
  isLocked: (playerId: string) => boolean;
  spotTarget: (spot: LineupFieldSpot) => FieldTarget;
  benchTarget: (player: FieldPlayer) => FieldTarget;
  onSpot: (spot: LineupFieldSpot) => void;
  onBench: (player: FieldPlayer) => void;
  /** Phones can shrink the oval to a slim strip to reach the table sooner. */
  collapsed: boolean;
  onToggleCollapsed: () => void;
}

const ZONE_SHORT: Record<FieldLine['zone'], string> = { FWD: 'Fwd', CENTRE: 'Mid', DEF: 'Def' };

/**
 * A lineup on an AFL oval, line by line from full-forward to full-back, beside (or above) the
 * lineup table. Utility, interchange and bench sit on a board under the oval. Selection is shared
 * with the table, so a tap here lights up targets there and the other way round.
 */
export function LineupField(props: LineupFieldProps): React.JSX.Element {
  const { spots, bench, editable, collapsed } = props;
  const layout = layoutField(spots);
  const selecting =
    props.selectedSpotId !== null ||
    props.selectedBenchId !== null ||
    spots.some((spot) => props.spotTarget(spot) !== null);
  const { spotView, benchView } = createTokenViews(props);

  const dim = (view: TokenView) => selecting && !view.target && !view.selected;

  return (
    // The field is an illustration (owner 2026-11-21): guernseys may carry club colours here, but no
    // text ever sits on a club colour. The squad list beside it uses the 13px club square.
    <section
      aria-labelledby="my-team-field-heading"
      data-illustration=""
      // Ends level with the lineup beside it when that is short; a long one scrolls past.
      className="flex flex-col overflow-hidden border border-border bg-card xl:sticky xl:top-20 xl:min-h-[min(100%,60rem)] min-[108rem]:min-h-[min(100%,66rem)]"
    >
      <header className="flex min-h-[3.25rem] items-center justify-between gap-2 border-b border-border px-4 py-1">
        <h3 id="my-team-field-heading" className="heading-card text-foreground">
          On the field
        </h3>
        <button
          type="button"
          aria-expanded={!collapsed}
          aria-controls="my-team-field-oval"
          onClick={props.onToggleCollapsed}
          className={cn(
            'inline-flex min-h-11 items-center gap-1 rounded-cut px-2 text-sm font-semibold text-foreground hover:bg-muted xl:hidden',
            focusOutline
          )}
        >
          <DisclosureChevron open={!collapsed} />
          {collapsed ? 'Expand field' : 'Collapse field'}
        </button>
        <p className="hidden text-xs text-muted-foreground xl:block">Attacking end at the top</p>
      </header>

      {/* Collapsed while the field is stacked above the table: the same lines as one slim strip. */}
      {collapsed ? (
        <div className="overflow-x-auto bg-[#2f7a31] px-3 py-2 xl:hidden">
          <div
            role="group"
            aria-label="Players on the ground"
            className="flex w-max items-end gap-4"
          >
            {(['FWD', 'CENTRE', 'DEF'] as const).map((zone) => {
              const zoneSpots = layout.lines
                .filter((line) => line.zone === zone)
                .flatMap((line) => line.spots);
              if (zoneSpots.length === 0) return null;
              return (
                <div key={zone} className="flex items-end gap-1.5">
                  <span className="pb-1 text-[0.6875rem] font-bold uppercase tracking-wide text-background">
                    {ZONE_SHORT[zone]}
                  </span>
                  <ul className="flex gap-1">
                    {zoneSpots.map((spot) => {
                      const view = spotView(spot);
                      return (
                        <li key={view.key} className="w-16">
                          <Token view={view} surface="grass" dimmed={dim(view)} />
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}

      <div
        id="my-team-field-oval"
        className={`flex grow flex-col px-4 py-4 ${collapsed ? 'max-xl:hidden' : ''}`}
      >
        {/* A gutter on the left carries each line's team-sheet position (FF, HF, C, FOL, HB, FB). */}
        <div className="@container relative mx-auto flex w-full max-w-[36rem] grow flex-col py-[11%] pl-10 sm:pl-12">
          <div className="absolute inset-y-0 left-10 right-0 sm:left-12">
            <FieldOval />
          </div>
          <div
            role="group"
            aria-label={collapsed ? undefined : 'Players on the ground'}
            className="relative flex grow flex-col justify-evenly"
          >
            {layout.lines.map((line, index) => {
              const newZone = index > 0 && layout.lines[index - 1].zone !== line.zone;
              return (
                <ul
                  key={line.key}
                  aria-label={line.label}
                  className={`relative grid ${index > 0 ? (newZone ? 'mt-4 @lg:mt-5' : 'mt-1.5 @lg:mt-3') : ''}`}
                  style={{
                    gridTemplateColumns: `repeat(${line.spots.length}, minmax(0, 1fr))`,
                    paddingInline: `${line.inset + 3}%`,
                  }}
                >
                  <li
                    aria-hidden="true"
                    title={line.label}
                    className="absolute -left-10 bottom-0 flex h-[1.125rem] w-8 items-center sm:-left-12 sm:w-9 justify-center bg-foreground text-[0.6875rem] font-bold tracking-wide text-background"
                  >
                    {line.short}
                  </li>
                  {line.spots.map((spot) => {
                    const view = spotView(spot);
                    return (
                      <li key={view.key} className="flex justify-center px-1 max-md:px-0.5">
                        <div className="w-full max-w-[5.25rem] @lg:max-w-[7rem]">
                          <Token view={view} surface="grass" dimmed={dim(view)} />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              );
            })}
          </div>
        </div>
      </div>

      <div className="divide-y divide-border border-t border-border">
        <StripRow title="Utility" note="Scores" views={layout.utility.map(spotView)} dim={dim} />
        <StripRow
          title="Interchange"
          note="Covers a late out"
          views={layout.interchange.map(spotView)}
          dim={dim}
        />
        <StripRow
          title="Bench"
          note="No score"
          views={bench.map(benchView)}
          dim={dim}
          empty="Every squad player is picked."
        />
        {props.viewOnly ? null : (
          <p className="px-4 py-2 text-xs text-muted-foreground">
            {editable
              ? 'Select a player, then a highlighted spot here or in the table.'
              : 'This lineup is locked for the round.'}
          </p>
        )}
      </div>
    </section>
  );
}
