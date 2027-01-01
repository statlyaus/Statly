import { useId, type SVGProps } from 'react';

import { guernseyFor, type Guernsey } from '@/lib/clubGuernseys';
import { getTeamName } from '@/lib/teamLogos';
import { cn } from '@/lib/utils';

/** One pass of the pencil: a stroke of this width, or a filled shape when it has none. */
type Mark = readonly [colour: 'trim' | 'accent', path: string, width?: number];

// Drawn for 32px on a 40 by 52 sheet, after the ink guernsey in the Jeremy Cameron story.
const BODY =
  'M13 3C11 4.2 9 5 6.8 5.5C7.6 10.4 7.4 14.6 3.9 18.6C5.4 24 6.6 29.5 6.3 35C6 40 5.2 44.4 4.9 48.6C13 50.6 27 50.7 35.2 48.5C34.8 44 34 39.6 33.8 35C33.5 29.5 34.7 24 36.2 18.5C32.7 14.6 32.5 10.3 33.3 5.4C31 4.9 29 4.1 27.1 2.9C26 9.6 14.2 9.7 13 3Z';
/** Each edge is its own stroke, and runs on a little past the corner. */
const PEN =
  'M13.6 2.5C11.3 4.1 9 5 6 5.8M6.7 4.6C7.7 10.4 7.5 14.7 3.5 19M3.6 17.6C5.3 24 6.6 29.5 6.3 35C6 40 5.2 44.4 4.8 49.8M3.9 48.3C13 50.7 27 50.8 36.3 48.2M35.3 49.9C34.9 44 34 39.6 33.8 35C33.5 29.5 34.7 24 36.5 17.4M36.7 19C32.6 14.7 32.5 10.3 33.5 4.5M34.2 5.7C31 5 29 4.1 26.5 2.4M13 2.4C14.2 9.8 26 9.7 27.2 2.2';
const SECOND_PASS =
  'M11 3.9C12.7 12.2 27.6 12 29.2 3.7M7.6 7C8.3 11.6 7.6 15.2 4.9 18.6M4.5 20.3C6.2 26.6 7.1 31 6.8 36.2C6.5 41 5.9 44 5.7 47.4M34.6 47.3C34.2 43.2 33.3 39.3 33.2 34.4C33.1 30 34 25.6 35.4 20.6M6.4 46.9C14 48.7 25.4 48.9 34.2 46.8';
/** The pencil goes back and forth on a slant, and the paper shows between its strokes. */
const PENCIL = Array.from({ length: 34 }, (_, stroke) => {
  const wander = ((stroke * 7) % 5) * 0.14;
  const y = stroke * 2.3 + wander;
  return `M-2 ${(y + 1).toFixed(2)}L42 ${(y - 24 - wander * 3).toFixed(2)}`;
}).join('');

const hoops = (from: number, gap: number, width: number, colours: readonly Mark[0][]): Mark[] =>
  Array.from({ length: Math.ceil((50 - from) / gap) }, (_, hoop) => {
    const y = from + hoop * gap;
    return [
      colours[hoop % colours.length]!,
      `M2 ${y}Q12 ${y + 0.9} 20 ${y + 0.3}T38 ${y - 0.2}`,
      width,
    ];
  });
const stripes = (...across: readonly number[]): Mark[] =>
  across.map((x, stripe) => [
    'trim',
    `M${x} 1Q${x + (stripe % 2 ? 0.8 : -0.7)} 26 ${x + 0.2} 52`,
    3.1,
  ]);
const chevron = (colour: Mark[0], y: number, width: number): Mark => [
  colour,
  `M3 ${y}Q12 ${y + 6.3} 20 ${y + 12}Q28.4 ${y + 6} 37 ${y - 0.3}`,
  width,
];

const SASH: Mark[] = [['trim', 'M32.4 1Q20.6 24 6.6 50', 5.6]];
const DESIGNS: Readonly<Record<string, readonly Mark[]>> = {
  Adelaide: hoops(12.5, 5.2, 2.5, ['accent', 'trim']),
  Brisbane: [
    ['accent', 'M0 0H40V15.6Q20 16.4 0 15.4Z'],
    ['trim', 'M2 16.4Q20 17.2 38 16.2', 2],
  ],
  Carlton: [],
  Collingwood: stripes(10.4, 17, 23.5, 30.1),
  Essendon: SASH,
  Fremantle: [chevron('trim', 5.4, 2), chevron('trim', 9.6, 2), chevron('trim', 13.8, 2)],
  Geelong: hoops(13, 7.6, 3.7, ['trim']),
  'Gold Coast': [['trim', 'M2 44.4Q20 46.2 38 44.2', 3.8]],
  GWS: [['trim', 'M0 0H40V16.4Q20 17.3 0 16.2Z']],
  Hawthorn: stripes(10.4, 17, 23.5, 30.1),
  Melbourne: [['trim', 'M5.5 3L20.2 21.6L34.6 3Z']],
  'North Melbourne': stripes(10.4, 17, 23.5, 30.1),
  'Port Adelaide': [chevron('accent', 7.2, 2), chevron('trim', 9.5, 2.6)],
  Richmond: SASH,
  'St Kilda': [
    ['trim', 'M0 0H14.8Q14.1 26 14.9 52H0Z'],
    ['accent', 'M14.8 0H25.3Q26 26 25.2 52H14.9Q14.1 26 14.8 0Z'],
  ],
  Sydney: [['trim', 'M0 0H40V11.2Q29 13.4 20.1 18.4Q11 13.2 0 11.4Z']],
  'West Coast': [
    ['trim', 'M0 0H12.4Q13.6 17 5 26.4H0Z'],
    ['trim', 'M40 0H27.6Q26.4 17 35 26.4H40Z'],
  ],
  'Western Bulldogs': [
    ['trim', 'M2 19.4Q20 20.5 38 19.2', 4],
    ['accent', 'M2 24Q20 25 38 23.8', 4],
  ],
};

/** Made-up strips, kept clear of the real clubs', for teams that are not AFL clubs. */
const TEAM_DESIGNS: readonly (readonly Mark[])[] = [
  [
    ['trim', 'M20 0H40V26Q30 26.6 20 26Z'],
    ['trim', 'M0 26.4Q10 25.6 20 26V52H0Z'],
  ],
  [6, 15, 24, 33].flatMap((x, column) =>
    [14, 24, 34, 44].map((y): Mark => [
      'trim',
      `M${x + (y % 20 ? 2 : 0)} ${y + column * 0.3}h0.1`,
      4.4,
    ])
  ),
  [['trim', 'M0 21Q20 22.2 40 20.8V35.2Q20 36.6 0 35.4Z']],
  [['trim', 'M20 0H40V52H20.4Q19.6 26 20 0Z']],
  [['trim', 'M20.2 15L32.4 29.8L20 45L7.8 30.2Z']],
  [['trim', 'M3 34Q12 27.6 20 22Q28.4 28 37 34.2', 4.6]],
];
const TEAM_COLOURS = [
  ['var(--brand-cobalt)', 'var(--brand-sun)'],
  ['var(--brand-sun)', 'var(--brand-ink)'],
  ['var(--brand-ink)', 'var(--brand-tint)'],
  ['var(--brand-tint)', 'var(--brand-cobalt)'],
] as const;

/**
 * A club's jumper in pen and coloured pencil: the one way Statly draws a club's jumper (owner,
 * 2027-01-01). It always sits beside the club's written name, so a screen reader skips it. Give it a
 * width, and `--jumper-pen` below 1 for a finer line where it is drawn poster size. A name that is no
 * AFL club gets a plain grey one.
 */
export function SketchJumper({
  club,
  ...props
}: SVGProps<SVGSVGElement> & { readonly club: string | null | undefined }) {
  return (
    <PencilJumper
      {...props}
      colours={guernseyFor(club)}
      marks={DESIGNS[getTeamName(club ?? '')] ?? []}
    />
  );
}

/** A fantasy team's jumper. No two places in a league of up to 18 share one. */
export function SketchTeamJumper({
  place,
  className,
}: {
  readonly place: number;
  readonly className: string;
}) {
  const [base, trim] = TEAM_COLOURS[place % TEAM_COLOURS.length]!;
  // The designs run out of step with the colours, so neighbours differ in both.
  const design = (place + Math.floor(place / 12)) % TEAM_DESIGNS.length;
  return (
    <PencilJumper colours={{ base, trim }} marks={TEAM_DESIGNS[design]!} className={className} />
  );
}

function PencilJumper({
  colours,
  marks,
  className,
  ...props
}: SVGProps<SVGSVGElement> & {
  readonly colours: Pick<Guernsey, 'base' | 'trim' | 'accent'>;
  readonly marks: readonly Mark[];
}) {
  const id = useId();
  return (
    <svg
      {...props}
      viewBox="0 0 40 52"
      aria-hidden="true"
      data-illustration=""
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn('h-auto flex-none', className)}
    >
      <clipPath id={`${id}-body`}>
        <path d={BODY} />
      </clipPath>
      <mask id={`${id}-pencil`} maskUnits="userSpaceOnUse" x="0" y="0" width="40" height="52">
        <rect width="40" height="52" fill="white" opacity="0.62" />
        <path d={PENCIL} stroke="white" strokeWidth="1.5" />
      </mask>
      {/* The colour sits a touch off the line, as it does when it is put down by hand. */}
      <g transform="translate(0.5 0.4)">
        <g clipPath={`url(#${id}-body)`}>
          {/* Its own paper, so it is the same jumper on cobalt, grass and white. */}
          <rect width="40" height="52" fill="var(--brand-stone)" />
          <g mask={`url(#${id}-pencil)`}>
            <rect width="40" height="52" fill={colours.base} />
            {marks.map(([colour, path, width]) => {
              const paint = colours[colour] ?? colours.trim;
              return width ? (
                <path key={path} d={path} stroke={paint} strokeWidth={width} />
              ) : (
                <path key={path} d={path} fill={paint} />
              );
            })}
          </g>
        </g>
      </g>
      <path
        d={PEN}
        stroke="var(--brand-ink)"
        strokeLinecap="butt"
        style={{ strokeWidth: 'calc(1.1px * var(--jumper-pen, 1))' }}
      />
      <path
        d={SECOND_PASS}
        stroke="var(--brand-ink)"
        opacity="0.6"
        style={{ strokeWidth: 'calc(0.7px * var(--jumper-pen, 1))' }}
      />
    </svg>
  );
}
