/* eslint-disable jsx-a11y/no-noninteractive-tabindex -- A wide timeline needs a named keyboard-scroll target. */
import type { AflTradeStory } from '@/server/aflTradeIntelligence/valuation/realizedTradeStory';

import { ClubBadge } from './ClubBadge';
import {
  BAND,
  bandPath,
  Callout,
  END_BLOCK,
  EndBlock,
  Fringe,
  FRINGE,
  HEIGHT,
  Panels,
  topEdge,
} from './ScarfParts';
import { calloutText, scarfPlayers, scarfSteps } from './scarfTimeline';
import { clubStyle, formatPav, netText } from './tradePageModel';
import { clubList } from './tradeTitle';
import { disclosureSummary } from '@/components/ui/Disclosure';
import { cn } from '@/lib/utils';

/**
 * The scarf timeline hero: the biggest values, as club-coloured panels in the order they
 * arrived, with every trade, draft and sourced event pinned along it. A static SVG, drawn on the
 * server; the same facts are listed for screen readers.
 */
export function TradeScarf({
  story,
  throughSeason,
}: {
  story: AflTradeStory;
  throughSeason: number;
}) {
  const players = scarfPlayers(story);
  const steps = scarfSteps(story);
  const clubs = new Map(
    story.lineage.trades.flatMap(({ clubs: tradeClubs }) =>
      tradeClubs.map((club) => [club.clubId, club.clubName])
    )
  );
  const pending = story.nets.tradeAlone.some(({ pendingCount }) => pendingCount > 0);

  const width = Math.max(820, 260 + steps.length * 95);
  const bandStart = 30 + FRINGE;
  const bandEnd = width - 30 - FRINGE;
  const endX = bandEnd - END_BLOCK;
  const bandMid = topEdge((bandStart + endX) / 2) + BAND / 2;
  const first = steps.length > 1 ? bandStart + 50 : (bandStart + endX) / 2;
  const spacing = steps.length > 1 ? (endX - 40 - first) / (steps.length - 1) : 0;
  const fringeColours = (clubName: string | undefined) => {
    const style = clubStyle(clubName ?? '');
    return [style.fill, style.trim];
  };
  const callouts = steps.map((step, index) => {
    const x = first + index * spacing;
    const wrap = Math.max(
      18,
      Math.min(34, Math.floor((Math.min(2 * spacing, width - x) - 20) / 7.5))
    );
    return { step, x, above: index % 2 === 0, ...calloutText(step, wrap) };
  });
  const cut = callouts.filter((callout) => callout.cut);

  return (
    <figure
      aria-label={`Timeline of the ${clubList(story.trade.clubs)} trade, ${story.trade.year}`}
      className="overflow-hidden rounded-2xl print:break-inside-avoid print:overflow-visible lg:grid lg:grid-cols-[220px_1fr]"
      // The scarf is a story graphic the owner is redesigning (ticket 06h).
      data-collage
    >
      <div className="ground-ink p-5">
        <p className="ts-small text-muted-foreground">{`This trade now (${throughSeason})`}</p>
        <ul className="mt-1 grid gap-1">
          {story.nets.tradeAlone.map((net) => (
            <li key={net.clubId} className="flex items-center gap-2">
              <ClubBadge clubName={net.clubName} />
              <span className="text-[1.25rem] leading-tight font-bold tabular-nums">
                {netText(net)}
              </span>
            </li>
          ))}
        </ul>
        <div className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-1">
          <p className="flex flex-col">
            <span className="ts-head font-bold tabular-nums">{story.lineage.trades.length}</span>
            <span className="ts-small text-muted-foreground">
              {story.lineage.trades.length === 1 ? 'trade' : 'trades'} in the chain
            </span>
          </p>
          <p className="flex flex-col">
            <span className="ts-head font-bold tabular-nums">{clubs.size}</span>
            <span className="ts-small text-muted-foreground">clubs involved</span>
          </p>
        </div>
        {players.length > 0 ? (
          <>
            <p className="mt-5 ts-body font-semibold">Biggest values</p>
            <ul className="mt-2 space-y-2">
              {[...players]
                .sort((left, right) => right.value - left.value)
                .map((player) => {
                  const style = clubStyle(player.clubName);
                  return (
                    <li key={player.key} className="flex items-center gap-3">
                      <span
                        aria-hidden="true"
                        className="flex size-9 flex-none items-center justify-center rounded-full border-2 ts-small font-bold"
                        style={{
                          background: style.fill,
                          color: style.ink,
                          borderColor: style.trim,
                        }}
                      >
                        {player.name
                          .split(' ')
                          .map((part) => part[0])
                          .join('')
                          .slice(0, 2)}
                      </span>
                      <span className="ts-body leading-tight">
                        <span className="block font-semibold">{player.name}</span>
                        <span className="ts-small text-muted-foreground">
                          {formatPav(player.value)} · {player.clubName}
                        </span>
                      </span>
                    </li>
                  );
                })}
            </ul>
          </>
        ) : null}
        {pending ? (
          <p className="mt-5 ts-small text-muted-foreground">
            * Totals leave out values not in yet.
          </p>
        ) : null}
      </div>

      <div className="bg-muted">
        <p className="max-w-[80ch] px-4 pt-3 ts-small text-muted-foreground">
          {players.length > 0
            ? 'Panels are the biggest values in the order they arrived, all the same width whatever their PAV. '
            : null}
          Pins mark each trade, draft and event, and the end block shows where the trade stands now.
          {steps.some(({ kind }) => kind === 'major')
            ? ' A solid diamond pin marks a major event.'
            : null}
        </p>
        <p className="px-4 pt-1 ts-small text-muted-foreground print:hidden lg:hidden">
          Swipe sideways to follow the timeline.
        </p>
        <div
          className="ts-inset-focus overflow-x-auto print:overflow-visible"
          tabIndex={0}
          role="region"
          aria-label="Timeline picture. It scrolls sideways."
        >
          <svg
            viewBox={`0 0 ${width} ${HEIGHT}`}
            width={width}
            height={HEIGHT}
            className="block h-auto max-w-none print:w-full print:max-w-full lg:w-full lg:max-w-full"
            aria-hidden="true"
            focusable="false"
          >
            <defs>
              <clipPath id="scarf-band">
                <path d={bandPath(bandStart, endX)} />
              </clipPath>
            </defs>
            <path d={bandPath(bandStart, bandEnd, 14)} fill="var(--border)" />
            <Fringe x={bandStart} direction={-1} colours={fringeColours(players[0]?.clubName)} />
            <Fringe
              x={bandEnd}
              direction={1}
              colours={fringeColours(story.trade.clubs[0]?.clubName)}
            />
            <g clipPath="url(#scarf-band)">
              <Panels players={players} start={bandStart} end={endX} bandMid={bandMid} />
            </g>
            <EndBlock story={story} throughSeason={throughSeason} x={endX} />
            {callouts.map(({ step, x, above, lines }) => (
              <Callout key={step.key} step={step} x={x} above={above} lines={lines} />
            ))}
          </svg>
        </div>
        {cut.length > 0 ? (
          <details className="px-4 pb-3">
            <summary className={cn(disclosureSummary, 'ts-small text-muted-foreground')}>
              Show the shortened notes in full
            </summary>
            <ul className="max-w-[80ch] space-y-2 ts-small">
              {cut.map(({ step }) => (
                <li key={step.key}>
                  <span className="block text-muted-foreground">{`${step.label}, ${step.named}`}</span>
                  <span className="block">{step.full ?? step.text}</span>
                </li>
              ))}
            </ul>
          </details>
        ) : null}
      </div>

      <figcaption className="sr-only">
        <p>Timeline, oldest first.</p>
        <ol>
          {steps.map((step) => (
            <li key={step.key}>{step.spoken}</li>
          ))}
          <li>
            {throughSeason}:{' '}
            {story.nets.tradeAlone.map((net) => `${net.clubName} ${netText(net)}`).join(', ')}.
          </li>
        </ol>
      </figcaption>
    </figure>
  );
}
