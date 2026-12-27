import Image from 'next/image';
import Link from 'next/link';

import { badgeStyles, focusOutline } from '@/components/ui/controlStyles';

import { DAWSON_TRADE } from './dawsonExample';
import { f1, lastOf } from './explainerFormat';

/*
 * The page's opening picture: the two sides of the Dawson trade on one scale. Solid is PAV already
 * produced, dashed is PAV still expected, and the sun block is the gap, which is the trade's result.
 */

const got = lastOf(DAWSON_TRADE.dawsonLine);
const gave = lastOf(DAWSON_TRADE.pickLine);
const net = DAWSON_TRADE.adelaideNet2026;
const share = (value: number) => `${(value / got.value) * 100}%`;

const SIDES = [
  {
    club: DAWSON_TRADE.to,
    jumper: '/brand/jumpers/adelaide.webp',
    asset: 'Jordan Dawson',
    detail: null,
    ...got,
    solid: 'bg-primary text-primary-foreground',
    dashed: 'border-primary bg-accent',
  },
  {
    club: DAWSON_TRADE.from,
    jumper: '/brand/jumpers/sydney.webp',
    asset: 'A 2022 first-round pick',
    detail: `${DAWSON_TRADE.pickOutcome.club} used it on ${DAWSON_TRADE.pickOutcome.player}`,
    ...gave,
    solid: 'bg-foreground text-background',
    dashed: 'border-foreground bg-muted',
  },
] as const;

export function ResultFigure() {
  return (
    <figure
      aria-labelledby="result-title"
      className="ground-white grid gap-6 border border-border p-4 sm:p-6"
    >
      <figcaption className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <span id="result-title" className="heading-card">
          Adelaide and Sydney, {DAWSON_TRADE.tradeYear}
        </span>
        <span className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          PAV, to the end of 2026
          <span className={badgeStyles({ tone: 'brand' })}>Provisional</span>
        </span>
      </figcaption>

      <ul className="grid gap-6">
        {SIDES.map((side, i) => (
          <li
            key={side.club}
            className="grid grid-cols-[2.75rem_1fr] items-center gap-x-4 gap-y-2 sm:grid-cols-[4rem_13rem_1fr] sm:gap-x-6"
          >
            <Image
              src={side.jumper}
              alt=""
              width={584}
              height={1058}
              sizes="64px"
              data-illustration=""
              className="block h-auto w-full"
            />
            <div>
              <p className="text-sm text-muted-foreground">{side.club} got</p>
              <p className="font-display text-base leading-tight font-bold">{side.asset}</p>
              {side.detail && <p className="mt-1 text-sm">{side.detail}</p>}
            </div>
            <div className="col-span-2 sm:col-span-1">
              <div className="flex h-14 sm:h-16" aria-hidden="true">
                <span
                  className={`flex items-center overflow-hidden px-2 font-display text-sm font-bold whitespace-nowrap sm:px-3 ${side.solid}`}
                  style={{ width: share(side.produced) }}
                >
                  {f1(side.produced)}
                  <span className="hidden font-semibold lg:inline">&nbsp;so far</span>
                </span>
                <span
                  className={`flex items-center overflow-hidden border border-l-0 border-dashed px-2 font-display text-sm font-bold whitespace-nowrap sm:px-3 ${side.dashed}`}
                  style={{ width: share(side.expected) }}
                >
                  {f1(side.expected)}
                  <span className="hidden font-semibold lg:inline">&nbsp;expected</span>
                </span>
                {i === 1 && (
                  <span
                    className="flex items-center justify-center bg-warning font-display text-base font-extrabold text-warning-foreground sm:text-xl"
                    style={{ width: share(net) }}
                  >
                    +{f1(net)}
                  </span>
                )}
              </div>
              <p className="mt-2 flex flex-wrap items-baseline justify-between gap-x-4">
                <span className="font-display text-4xl leading-none font-black tracking-[-0.04em]">
                  {f1(side.value)}
                </span>
                <span className="sr-only">
                  PAV: {f1(side.produced)} so far and {f1(side.expected)} expected.
                </span>
                {i === 1 && (
                  <span className="text-sm font-semibold">Adelaide are ahead by {f1(net)}</span>
                )}
              </p>
            </div>
          </li>
        ))}
      </ul>

      <p className="border-t border-border pt-4 text-sm leading-6">
        Solid is what the player has already given his club. Dashed is what he is expected to add
        before he leaves, so the result is provisional while either player is still there. Only his
        first stint at the club counts.{' '}
        <Link
          href={DAWSON_TRADE.href}
          prefetch={false}
          className={`font-semibold underline underline-offset-4 ${focusOutline}`}
        >
          Open this trade
        </Link>
      </p>
    </figure>
  );
}
