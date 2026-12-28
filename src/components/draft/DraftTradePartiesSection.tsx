import { DraftTeamLogo } from '@/components/draft/DraftHubState';
import { tableStyles } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';

import type { DraftTradePartyView } from './draftTradeDetailHelpers';
import { TradeModuleAccent, TradeModuleHeader } from './DraftTradeDetailParts';

export function DraftTradePartiesSection({
  parties,
  isInline,
  sectionHeaderPad,
  eyebrowClass,
}: {
  parties: DraftTradePartyView[];
  isInline: boolean;
  sectionHeaderPad: string;
  eyebrowClass: string;
}) {
  return (
    <section id="trade-detail-parties" aria-labelledby="trade-parties-heading">
      <div className="overflow-hidden border border-border bg-background">
        <TradeModuleHeader
          step={2}
          eyebrow="Parties"
          titleId="trade-parties-heading"
          title="Who was in the deal"
          description="Each row is one club and the assets it received."
          pad={sectionHeaderPad}
          eyebrowClass={eyebrowClass}
        />
        <div className="bg-background px-2 pb-2 pt-2 sm:px-3 sm:pb-3">
          <div className="relative overflow-hidden bg-background ring-1 ring-border/50">
            <TradeModuleAccent tone="parties" />
            <div
              role="list"
              aria-label="Trade parties"
              className={`grid gap-3 px-3 pb-3 pt-4 ${isInline ? '' : 'sm:hidden'}`}
            >
              {parties.map((party) => (
                <article
                  key={party.id}
                  role="listitem"
                  aria-label={party.clubName}
                  className="border border-border bg-background p-3"
                >
                  <div className="flex items-center gap-2.5">
                    <DraftTeamLogo team={party.clubName} size={24} withCircle decorative />
                    <h4 className="text-sm font-semibold min-w-0 text-foreground">
                      {party.clubName}
                    </h4>
                  </div>
                  <div className="mt-3 border-t border-border pt-3">
                    <p className="text-xs font-semibold text-muted-foreground">Assets received</p>
                    <p className="mt-1 wrap-break-word whitespace-pre-wrap text-sm leading-relaxed text-foreground">
                      {party.assetsRaw}
                    </p>
                  </div>
                </article>
              ))}
            </div>
            {!isInline ? (
              <div className="hidden overflow-x-auto pb-1 sm:block">
                <table className={cn(tableStyles.table, 'table-fixed')}>
                  <caption className="sr-only">Trade parties</caption>
                  <colgroup>
                    <col className="w-46" />
                    <col />
                  </colgroup>
                  <thead>
                    <tr className={tableStyles.headRow}>
                      <th scope="col" className={cn(tableStyles.th, 'whitespace-nowrap')}>
                        Club
                      </th>
                      <th scope="col" className={cn(tableStyles.th, 'min-w-0')}>
                        Assets (raw)
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {parties.map((party) => (
                      <tr key={party.id} className={tableStyles.row}>
                        <td className={cn(tableStyles.td, 'align-top font-medium leading-snug')}>
                          <div className="flex items-start gap-2.5">
                            <DraftTeamLogo
                              team={party.clubName}
                              size={28}
                              withCircle
                              decorative
                              className="mt-0.5"
                            />
                            <span className="min-w-0">{party.clubName}</span>
                          </div>
                        </td>
                        <td
                          className={cn(
                            tableStyles.td,
                            'wrap-break-word min-w-0 align-top whitespace-pre-wrap leading-relaxed'
                          )}
                        >
                          {party.assetsRaw}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </section>
  );
}
