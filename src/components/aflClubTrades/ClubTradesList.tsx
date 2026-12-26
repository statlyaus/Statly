import Link from 'next/link';

import { ClubSquare } from '@/components/aflTradeStory/ClubBadge';
import { focusInset } from '@/components/ui/controlStyles';
import { disclosureSummary } from '@/components/ui/Disclosure';

import { netText, type ClubTrade } from './clubTradesModel';
import { AssetWords } from './MovedAssets';

/** Every trade with everything that moved, newest first, folded away under the chart. */
export function ClubTradesList({ trades }: { trades: readonly ClubTrade[] }) {
  const rows = [...trades].sort((left, right) => right.year - left.year || right.net - left.net);
  return (
    <details className="border-y-4 border-foreground">
      <summary className={`${disclosureSummary} heading-section py-4`}>
        <h2 className="inline">Every trade in full</h2>
      </summary>
      <ol className="border-t border-border">
        {rows.map((trade) => (
          <li key={trade.id} className="border-b border-border last:border-b-0">
            <Link
              href={trade.href}
              prefetch={false}
              className={`grid grid-cols-[minmax(0,1fr)_auto] gap-x-6 gap-y-1 py-3 text-sm hover:bg-muted lg:grid-cols-[13rem_minmax(0,1fr)_minmax(0,1fr)_5.5rem] ${focusInset}`}
            >
              <span className="grid content-start gap-1 font-display font-bold">
                {trade.clubs.map(({ name }, at) => (
                  <span key={name} className="flex items-center gap-2">
                    <ClubSquare clubName={name} />
                    {name}
                    {at === 0 ? (
                      <span className="font-medium text-muted-foreground tabular-nums">
                        {trade.year}
                      </span>
                    ) : null}
                  </span>
                ))}
              </span>
              <span className="max-lg:order-1 max-lg:col-span-2">
                <span className="text-muted-foreground">Got </span>
                <AssetWords assets={trade.got} />
              </span>
              <span className="max-lg:order-1 max-lg:col-span-2">
                <span className="text-muted-foreground">Gave </span>
                <AssetWords assets={trade.gave} />
              </span>
              <span className="text-right">
                <b className="font-display text-base font-extrabold tabular-nums">
                  {netText(trade)}
                </b>
                {trade.projected || trade.early ? (
                  <span className="block text-xs text-muted-foreground">
                    {trade.projected ? 'projected' : 'too early to call'}
                  </span>
                ) : null}
              </span>
            </Link>
          </li>
        ))}
      </ol>
    </details>
  );
}
