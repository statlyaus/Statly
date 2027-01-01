import { useId, type ReactNode } from 'react';

import { SketchJumper, SketchTeamJumper } from '@/components/fantasyHome/SketchJumper';
import { cn } from '@/lib/utils';

const HATCH = Array.from({ length: 60 }, (_, stroke) => {
  const y = stroke * 5.2 + ((stroke * 7) % 5) * 0.4;
  return `M-4 ${y.toFixed(1)}L244 ${(y - 140).toFixed(1)}`;
}).join('');

/** The page's drawings share the jumpers' hand: coloured pencil laid down first, then a loose pen line. */
function Sketch({
  viewBox,
  pencil,
  pen,
  penWidth,
  wobble,
  className,
  children,
}: {
  readonly viewBox: string;
  readonly pencil?: ReactNode;
  readonly pen: string;
  readonly penWidth: number;
  /** How far the line wanders, in the drawing's own units. */
  readonly wobble: number;
  readonly className: string;
  readonly children?: ReactNode;
}) {
  const id = useId();
  const [x, , width, height] = viewBox.split(' ');
  return (
    <svg
      viewBox={viewBox}
      aria-hidden="true"
      data-illustration=""
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn('h-auto flex-none', className)}
    >
      <filter id={`${id}-hand`} x="-5%" y="-5%" width="110%" height="110%">
        <feTurbulence type="fractalNoise" baseFrequency={0.09 / wobble} numOctaves="2" seed="7" />
        <feDisplacementMap in="SourceGraphic" scale={wobble} />
      </filter>
      <mask
        id={`${id}-pencil`}
        maskUnits="userSpaceOnUse"
        x={x}
        y="0"
        width={width}
        height={height}
      >
        <rect x={x} width={width} height={height} fill="white" opacity="0.62" />
        <path d={HATCH} stroke="white" strokeWidth="3.4" />
      </mask>
      <g filter={`url(#${id}-hand)`}>
        <g mask={`url(#${id}-pencil)`}>{pencil}</g>
        <path d={pen} stroke="currentColor" strokeWidth={penWidth} />
      </g>
      {children}
    </svg>
  );
}

/** Beside the team that won the flag. */
export function PremiershipCup({ className }: { readonly className: string }) {
  return (
    <Sketch
      viewBox="0 0 40 44"
      penWidth={1.5}
      wobble={1.2}
      className={className}
      pencil={
        <>
          <path d="M10 5H30C30 16 27 23 20 25C13 23 10 16 10 5Z" fill="var(--brand-sun)" />
          <path d="M12 34H28V41H12Z" fill="currentColor" />
        </>
      }
      pen="M9 5H31M10 5C10 16 13 23 20 25C27 23 30 16 30 5M10 8C2 7 3 18 12.5 18.5M30 8C38 7 37 18 27.5 18.5M18.5 25L17 34M21.5 25L23 34M11.5 34H28.5V41.5H11.5Z"
    />
  );
}

/** Beside the team that came last. */
export function WoodenSpoon({ className }: { readonly className: string }) {
  return (
    <Sketch
      viewBox="0 0 40 44"
      penWidth={1.5}
      wobble={1.2}
      className={className}
      pencil={
        <path
          d="M23 21C18 16 20 7 27 4C34 1.5 38.5 8 36 14.500C33.5 21 28 24 25 23L8 41L5 38Z"
          fill="var(--brand-sun)"
        />
      }
      pen="M23 21C18 16 20 7 27 4C34 1.5 38.5 8 36 14.500C33.5 21 28 24 25 23L8 41C6 42 4 40 5 38ZM25.5 17C23 13.5 25 8.5 29 7"
    />
  );
}

/** A pencil line through a price the league stops paying. */
export function PencilStrike({ className }: { readonly className: string }) {
  return (
    <svg
      viewBox="0 0 100 30"
      preserveAspectRatio="none"
      aria-hidden="true"
      data-illustration=""
      fill="none"
      className={className}
    >
      <path
        d="M1 23C26 17 64 10 98 7"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

/** Yes or no in the comparison. The words beside it carry the answer. */
export function PencilAnswer({
  yes,
  className,
}: {
  readonly yes: boolean;
  readonly className: string;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      data-illustration=""
      fill="none"
      stroke="currentColor"
      strokeWidth="2.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn('flex-none', className)}
    >
      <path
        d={
          yes
            ? 'M3 13.500C5.5 15.5 7.5 17.8 9 20.500C12 13.5 16 7.5 22 3'
            : 'M4.5 5C9.5 9 14.5 14 19.5 20M19 4C14.5 8.5 9 14.5 5 20.5'
        }
      />
    </svg>
  );
}

const SCENE = { penWidth: 2, wobble: 2.4, className: 'w-full' } as const;

/** A ladder on paper, with the pencil still on it. */
export function LadderScene() {
  return (
    <Sketch
      {...SCENE}
      viewBox="40 0 240 150"
      pencil={
        <>
          <path d="M42 14L168 8L174 140L48 145Z" fill="white" />
          <path d="M42 14L168 8L169 29L43 34Z" fill="var(--brand-cobalt)" />
          <path d="M214 52L222 58L180 116L170 121L172 110Z" fill="var(--brand-sun)" />
        </>
      }
      pen="M42 14L168 8L174 140L48 145ZM43 34L169 29M45 71L171 67M46 108L172 104M88 53C98 50 104 56 114 52S134 54 146 50M90 90C98 86 106 93 118 88S128 90 136 87M92 126C100 123 110 129 120 124S138 127 152 122M214 52L222 58L180 116L170 121L172 110ZM208 60L217 66M172 110L180 116"
    >
      {[0, 1, 2].map((place) => (
        <svg key={place} x={53 + place * 1.5} y={37 + place * 37} width="24" height="31">
          <SketchTeamJumper place={place} className="w-6" />
        </svg>
      ))}
    </Sketch>
  );
}

/** One link in the league's chat, and the teams waiting on it. */
export function InviteScene() {
  return (
    <Sketch
      {...SCENE}
      viewBox="26 0 240 150"
      pencil={
        <>
          <path d="M28 8H100V144H28Z" fill="white" />
          <path d="M38 42H122V74H56L46 84V74H38Z" fill="var(--brand-cobalt)" />
          <path d="M38 24H78V35H38Z" fill="var(--brand-stone)" />
          <path d="M38 94H84V106H38Z" fill="var(--brand-stone)" />
        </>
      }
      pen="M34 8H94C98 8 100 10 100 14V42M100 74V138C100 142 98 144 94 144H34C30 144 28 142 28 138V14C28 10 30 8 34 8M54 14H74M38 42H122V74H56L46 84V74H38ZM38 24H78V35H38ZM38 94H84V106H38ZM50 132H78M130 58C140 54 146 56 152 62M146 65L153 63L151 55"
    >
      <path d="M52 60C62 55 70 63 80 58S98 61 108 57" stroke="white" strokeWidth="3" />
      {[
        [158, 12],
        [194, 44],
        [152, 84],
      ].map(([x, y], place) => (
        <svg key={place} x={x} y={y} width="42" height="55">
          <SketchTeamJumper place={place + 3} className="w-[42px]" />
        </svg>
      ))}
    </Sketch>
  );
}

const SQUAD = [
  ['Collingwood', 78, 18],
  ['Adelaide', 128, 18],
  ['Melbourne', 27, 52],
  ['Fremantle', 178, 52],
  ['Hawthorn', 78, 84],
  ['Sydney', 128, 84],
] as const;

/** Last season's squad, still in its positions on the ground. */
export function SquadScene() {
  return (
    <Sketch
      {...SCENE}
      viewBox="6 0 240 150"
      pencil={<ellipse cx="120" cy="76" rx="112" ry="68" fill="var(--brand-tint)" />}
      pen="M120 8C186 7 232 36 232 76S186 145 120 144S8 116 8 76S54 9 120 8ZM121 70C129 70 129 83 120 83S112 70 121 70M8 66L17 67V87L8 86M232 66L223 67V87L232 86"
    >
      {SQUAD.map(([club, x, y]) => (
        <svg key={club} x={x} y={y} width="36" height="47">
          <SketchJumper club={club} className="w-9" />
        </svg>
      ))}
    </Sketch>
  );
}
