'use client';

import type { FieldLayout } from './fieldLayout';
import { FieldOval, frameStyle, groundStyle, placeStyle } from './FieldArt';
import { Token } from './FieldToken';
import type { TokenView } from './lineupFieldTokens';
import type { LineupFieldSpot } from '../matchups/lineupBuilderTypes';

/** The players on the ground, each where a team sheet puts them, attacking end at the top. */
export function LineupField({
  layout,
  spotView,
  moving,
  headingRef,
}: {
  layout: FieldLayout;
  spotView: (spot: LineupFieldSpot) => TokenView;
  /** A player is being moved, so everyone they cannot swap with steps back. */
  moving: boolean;
  headingRef?: React.Ref<HTMLHeadingElement>;
}): React.JSX.Element {
  return (
    // The field is an illustration (owner 2026-11-21): jumpers may carry club colours here, but no
    // text ever sits on a club colour. The lists beside it use the 13px club square.
    <section
      aria-labelledby="my-team-field-heading"
      data-illustration=""
      className="flex items-start justify-center border border-border bg-card px-1 py-2 sm:px-4 sm:py-3"
    >
      <h3
        id="my-team-field-heading"
        ref={headingRef}
        tabIndex={-1}
        className="sr-only outline-none"
      >
        On the field
      </h3>
      <div className="@container w-full max-w-[56.25rem]">
        <div className="relative" style={frameStyle}>
          <div
            role="group"
            aria-label="Players on the ground"
            className="absolute"
            style={groundStyle}
          >
            <FieldOval places={layout.zones.flatMap((zone) => zone.places)} />
            {layout.zones.map((zone) => (
              <ul key={zone.key} aria-label={zone.label}>
                {zone.places.map((place) => {
                  const view = spotView(place.spot);
                  return (
                    <li
                      key={view.key}
                      className="absolute -translate-x-1/2 -translate-y-1/2 has-aria-pressed:z-10"
                      style={placeStyle(place)}
                    >
                      <Token view={view} dimmed={moving && !view.target && !view.selected} />
                    </li>
                  );
                })}
              </ul>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
