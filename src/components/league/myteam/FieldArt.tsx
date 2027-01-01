import { useId } from 'react';

import { GROUND, type FieldPlace } from './fieldLayout';

/** Metres of grass outside the boundary line, and room past it for the goal posts. */
const RUN_OFF = 2.2;
const MARGIN = { x: 3, y: 6 } as const;
const VIEW = { width: GROUND.width + MARGIN.x * 2, height: GROUND.length + MARGIN.y * 2 } as const;
const MOWN_STRIPES = 16;
const MIDDLE = { x: GROUND.width / 2, y: GROUND.length / 2 } as const;

/** Where a place sits on the ground, in percent, for the player laid over it. */
export const placeStyle = ({ x, y }: Pick<FieldPlace, 'x' | 'y'>) => ({
  left: `${((x + MIDDLE.x) / GROUND.width) * 100}%`,
  top: `${(y / GROUND.length) * 100}%`,
});

/** The ground inside its frame. The drawing runs past it for the run-off and the posts. */
export const frameStyle = { aspectRatio: `${VIEW.width} / ${VIEW.height}` } as const;
export const groundStyle = {
  inset: `${(MARGIN.y / VIEW.height) * 100}% ${(MARGIN.x / VIEW.width) * 100}%`,
  // The drawing covers this. It is here so the names' contrast can be measured against the grass.
  backgroundColor: '#2f7d40',
} as const;
const drawingStyle = {
  left: `${(-MARGIN.x / GROUND.width) * 100}%`,
  top: `${(-MARGIN.y / GROUND.length) * 100}%`,
  width: `${(VIEW.width / GROUND.width) * 100}%`,
  height: `${(VIEW.height / GROUND.length) * 100}%`,
} as const;

/**
 * An AFL ground drawn to scale in metres, attacking end at the top: 50m arcs, 50m centre square, 9m
 * goal squares. Decorative only; the players laid over it are real buttons. The white lines stop
 * short of each player's name.
 */
export function FieldOval({ places }: { places: readonly FieldPlace[] }): React.JSX.Element {
  const id = useId();
  const ends = [
    { goalLine: 0, goalSquare: 0, out: -1 },
    { goalLine: GROUND.length, goalSquare: GROUND.length - 9, out: 1 },
  ];
  const oval = { cx: MIDDLE.x, cy: MIDDLE.y };
  const stripe = GROUND.length / MOWN_STRIPES;
  return (
    <svg
      viewBox={`${-MARGIN.x} ${-MARGIN.y} ${VIEW.width} ${VIEW.height}`}
      aria-hidden="true"
      fill="none"
      className="absolute max-w-none"
      style={drawingStyle}
    >
      <defs>
        <clipPath id={`${id}-ground`}>
          <ellipse {...oval} rx={MIDDLE.x} ry={MIDDLE.y} />
        </clipPath>
        <mask id={`${id}-names`} maskUnits="userSpaceOnUse" x="0" y="0" {...GROUND_BOX}>
          <rect {...GROUND_BOX} fill="white" />
          {places.map(({ spot, x, y }) => (
            <rect
              key={spot.id}
              x={x + MIDDLE.x - 8.6}
              y={y + 1.6}
              width="17.2"
              height="6.8"
              rx="1"
              fill="black"
            />
          ))}
        </mask>
      </defs>
      <rect x={-MARGIN.x} y={-MARGIN.y} {...VIEW} className="fill-card" />
      <ellipse {...oval} rx={MIDDLE.x + RUN_OFF} ry={MIDDLE.y + RUN_OFF} fill="#1f5c2d" />
      <g clipPath={`url(#${id}-ground)`}>
        <rect {...GROUND_BOX} fill="#2a753a" />
        {Array.from({ length: MOWN_STRIPES / 2 }, (_, index) => (
          <rect
            key={index}
            y={(index * 2 + 1) * stripe}
            width={GROUND.width}
            height={stripe}
            fill="#2f7d40"
          />
        ))}
        <g stroke="white" strokeOpacity="0.5" strokeWidth="0.4" mask={`url(#${id}-names)`}>
          {ends.map(({ goalLine, goalSquare }) => (
            <g key={goalLine}>
              <circle cx={MIDDLE.x} cy={goalLine} r="50" />
              <rect x={MIDDLE.x - 3.2} y={goalSquare} width="6.4" height="9" />
            </g>
          ))}
          <rect x={MIDDLE.x - 25} y={MIDDLE.y - 25} width="50" height="50" />
          <circle {...oval} r="5" />
          <circle {...oval} r="1.5" />
        </g>
      </g>
      <ellipse {...oval} rx={MIDDLE.x} ry={MIDDLE.y} stroke="white" strokeWidth="0.65" />
      {ends.map(({ goalLine, out }) => (
        <path
          key={goalLine}
          className="stroke-foreground"
          strokeWidth="0.55"
          strokeLinecap="round"
          // Goal posts 6.4m apart with a shorter behind post either side.
          d={[-9.6, -3.2, 3.2, 9.6]
            .map(
              (across) =>
                `M${MIDDLE.x + across} ${goalLine + out * 0.9}v${out * (Math.abs(across) < 4 ? 3.9 : 2.6)}`
            )
            .join('')}
        />
      ))}
    </svg>
  );
}

const GROUND_BOX = { width: GROUND.width, height: GROUND.length } as const;
