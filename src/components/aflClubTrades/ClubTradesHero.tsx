'use client';

import Link from 'next/link';
import { useState, type CSSProperties } from 'react';

import { formatSigned } from '@/components/aflTradeStory/tradePageModel';
import { chipStyles, focusOutline } from '@/components/ui/controlStyles';
import { JumperImage } from '@/components/ui/PremadeImage';

import { jumperSrc } from './ClubJumper';
import type { ClubPoster } from './clubPoster';

type Pole = 'best' | 'worst';

const POLE_LABEL = { best: 'Best', worst: 'Worst' } as const;

/**
 * The top of a club's page: its biggest win told as a poster, with a switch to its biggest loss. The
 * club ahead in the trade hangs in front. A club with only one of the two gets no switch.
 */
export function ClubTradesHero({
  club,
  best,
  worst,
}: {
  club: string;
  best: ClubPoster | null;
  worst: ClubPoster | null;
}) {
  const posters = { best, worst };
  const poles = (['best', 'worst'] as const).filter((pole) => posters[pole] !== null);
  const [picked, setPicked] = useState<Pole>(poles[0] ?? 'best');
  const shown = posters[picked];
  const jumpers = [...new Set([club, best?.rival, worst?.rival])].flatMap((name) => {
    const src = name === undefined ? null : jumperSrc(name);
    return name === undefined || src === null ? [] : [{ name, src }];
  });
  const spot = (name: string) => {
    if (shown === null) return name === club ? 'front' : 'off';
    if (name === club) return picked === 'best' ? 'front' : 'back';
    if (name !== shown.rival) return 'off';
    return picked === 'best' ? 'back' : 'front';
  };
  return (
    <div className="grid lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] lg:gap-x-6">
      <div className="pt-6 lg:min-h-[640px] lg:pt-10 lg:pb-16">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 sm:justify-start">
          <h1 className="heading-page">{club} trades</h1>
          {poles.length > 1 ? (
            <div role="group" aria-label="Trade shown" className="flex gap-2">
              {poles.map((pole) => (
                <button
                  key={pole}
                  type="button"
                  aria-pressed={pole === picked}
                  onClick={() => setPicked(pole)}
                  className={chipStyles({ picked: pole === picked, onGround: true })}
                >
                  {POLE_LABEL[pole]}
                </button>
              ))}
            </div>
          ) : null}
        </div>
        {poles.length === 0 ? (
          <p className="mt-8 max-w-[44ch] text-lg/[1.45]">
            None of these trades has a result yet, so there is no best or worst one to show.
          </p>
        ) : null}
        <div className="mt-8 grid lg:mt-12" aria-live="polite">
          {poles.map((pole) => (
            <Poster key={pole} club={club} poster={posters[pole]!} shown={pole === picked} />
          ))}
        </div>
      </div>
      <div aria-hidden="true" data-illustration="" className="ct-jumpers">
        {jumpers.map(({ name, src }) => (
          <JumperImage
            key={name}
            src={src}
            sizes="(min-width: 1024px) 370px, (min-width: 640px) 300px, 212px"
            preload={spot(name) !== 'off'}
            loading={spot(name) === 'off' ? 'lazy' : 'eager'}
            data-spot={spot(name)}
          />
        ))}
      </div>
    </div>
  );
}

function Poster({ club, poster, shown }: { club: string; poster: ClubPoster; shown: boolean }) {
  const longest = Math.max(...poster.lines.map(({ length }) => length));
  return (
    <div
      inert={!shown}
      className={`[grid-area:1/1] motion-safe:transition-[opacity,transform] motion-safe:duration-500 ${
        shown ? '' : 'invisible translate-y-4 opacity-0'
      }`}
    >
      <h2
        className="ct-lines font-display leading-[0.9] font-black tracking-[-0.04em]"
        style={{ '--len': longest } as CSSProperties}
      >
        {poster.lines.map((line) => (
          <span key={line} className="block whitespace-nowrap">
            {line}{' '}
          </span>
        ))}
      </h2>
      <p className="mt-8 flex flex-wrap items-baseline gap-x-3">
        <b className="font-display text-4xl font-black tracking-[-0.04em] tabular-nums">
          {formatSigned(poster.trade.net)}
        </b>
        <span className="font-display font-bold">
          PAV to {club}, {poster.among}
        </span>
      </p>
      <p className="mt-2 max-w-[44ch] text-lg/[1.45] text-pretty">{poster.text}</p>
      <Link
        href={poster.trade.href}
        className={`mt-2 inline-flex min-h-11 items-center font-semibold underline underline-offset-4 ${focusOutline}`}
      >
        Open the trade
      </Link>
    </div>
  );
}
