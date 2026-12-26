import type { ReactNode } from 'react';

import { formatSigned, nameList } from '@/components/aflTradeStory/tradePageModel';

import { netText, type ClubChain, type ClubTrade } from './clubTradesModel';
import { AssetList } from './MovedAssets';

/** A long chain's ends are counted past this many, so one chain does not stretch the section. */
const ENDS_SHOWN = 8;

/** What moved at each step, stacked in one place so the page does not jump between them. */
export function ChainSteps({
  club,
  chain,
  steps,
  step,
}: {
  club: string;
  chain: ClubChain;
  steps: readonly ClubTrade[];
  step: number;
}) {
  const withClubs = (id: string) =>
    nameList(steps.find((trade) => trade.id === id)!.clubs.map(({ name }) => name));
  const kept = (assets: ClubChain['got']) => {
    const used = assets.filter(({ unused }) => !unused);
    return used.length > 0 ? used : assets;
  };
  return (
    <div className="grid min-w-0">
      {steps.map((trade, at) => (
        <Step key={trade.id} shown={at === step}>
          <h3 className="heading-card flex items-baseline justify-between gap-4">
            <span>
              {trade.year} with {withClubs(trade.id)}
            </span>
            <span className="font-black tabular-nums">{netText(trade)}</span>
          </h3>
          <div className="mt-4 grid gap-x-10 gap-y-6 sm:grid-cols-2">
            <AssetList
              title={`${club} got`}
              assets={trade.got}
              note={({ id }) => {
                const link = chain.links.find(
                  (each) => each.from === trade.id && each.got.includes(id)
                );
                return link ? `traded on to ${withClubs(link.to)}` : undefined;
              }}
            />
            <AssetList
              title={`${club} gave`}
              assets={trade.gave}
              note={({ id }) => {
                const link = chain.links.find(
                  (each) => each.to === trade.id && each.gave.includes(id)
                );
                return link ? `came from the ${withClubs(link.from)} trade` : undefined;
              }}
            />
          </div>
        </Step>
      ))}
      <Step shown={step === steps.length}>
        <h3 className="heading-card">The whole chain</h3>
        <p className="mt-1 text-sm text-muted-foreground">
          Picks {club} got and then passed on are left out.
        </p>
        <div className="mt-4 grid gap-x-10 gap-y-6 sm:grid-cols-2">
          <AssetList
            title={`${club} ended up with`}
            assets={kept(chain.got)}
            most={ENDS_SHOWN}
            note={({ player }) =>
              player !== null && chain.gave.some((asset) => asset.player === player)
                ? 'later traded away'
                : undefined
            }
          />
          <AssetList title={`${club} gave up`} assets={kept(chain.gave)} most={ENDS_SHOWN} />
        </div>
        {chain.redated === 0 ? null : (
          <p className="mt-4 text-sm text-muted-foreground">
            The other {formatSigned(chain.redated)} comes from picks valued at one date in the trade
            that got them and another in the trade that passed them on.
          </p>
        )}
      </Step>
    </div>
  );
}

function Step({ shown, children }: { shown: boolean; children: ReactNode }) {
  return (
    <div
      inert={!shown}
      className={`[grid-area:1/1] min-w-0 motion-safe:transition-[opacity,transform] motion-safe:duration-400 ${
        shown ? '' : 'invisible translate-x-6 opacity-0 max-lg:hidden'
      }`}
    >
      {children}
    </div>
  );
}
