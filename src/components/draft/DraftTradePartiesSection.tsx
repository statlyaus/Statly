import { DraftTeamLogo } from '@/components/draft/DraftHubState';
import type { AflTradeStatlyClubGrade } from '@/server/aflTradeIntelligence/valuation/statlyGradePolicy';
import { tableStyles } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';

import type { DraftTradePartyView } from './draftTradeDetailHelpers';
import { StatlyGradeValue, TradeModuleAccent, TradeModuleHeader } from './DraftTradeDetailParts';

export type DraftTradePartyGrade = {
  party: DraftTradePartyView;
  atTradeGrade: AflTradeStatlyClubGrade | null;
  currentGrade: AflTradeStatlyClubGrade | null;
};

export function DraftTradePartiesSection({
  partyGrades,
  isInline,
  sectionHeaderPad,
  eyebrowClass,
}: {
  partyGrades: DraftTradePartyGrade[];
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
          description="Each row is one club side. Statly grades compare the assets received using the selected model view."
          pad={sectionHeaderPad}
          eyebrowClass={eyebrowClass}
          isInline={isInline}
        />
        <div className="bg-background px-2 pb-2 pt-2 sm:px-3 sm:pb-3">
          <div className="relative overflow-hidden bg-background ring-1 ring-border/50">
            <TradeModuleAccent tone="parties" />
            <p className="px-4 pb-3 pt-4 text-sm leading-6 text-muted-foreground sm:px-5">
              At trade uses information available at the time. Current combines observed
              contribution with remaining uncertainty. Provisional grades are shown while careers or
              pick outcomes remain open.
            </p>
            <div
              role="list"
              aria-label="Trade parties and grades"
              className={`grid gap-3 px-3 pb-3 ${isInline ? '' : 'sm:hidden'}`}
            >
              {partyGrades.map(({ party, atTradeGrade, currentGrade }) => (
                <article
                  key={party.id}
                  role="listitem"
                  aria-label={party.clubName}
                  className="border border-border bg-background p-3"
                >
                  <div className="flex items-center gap-2.5">
                    <DraftTeamLogo team={party.clubName} size={24} withCircle decorative />
                    <h4 className="min-w-0 text-base font-semibold leading-snug text-foreground">
                      {party.clubName}
                    </h4>
                  </div>
                  <div className="mt-3 border-t border-border pt-3">
                    <p className="text-xs font-semibold text-muted-foreground">Assets received</p>
                    <p className="mt-1 wrap-break-word whitespace-pre-wrap text-sm leading-relaxed text-foreground/90">
                      {party.assetsRaw}
                    </p>
                  </div>
                  <dl className="mt-3 grid grid-cols-2 gap-3 border-t border-border pt-3">
                    <div>
                      <dt className="text-xs font-semibold text-muted-foreground">
                        At-trade grade
                      </dt>
                      <dd className="mt-1 text-base tabular-nums">
                        <StatlyGradeValue grade={atTradeGrade} />
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs font-semibold text-muted-foreground">Current grade</dt>
                      <dd className="mt-1 text-base tabular-nums">
                        <StatlyGradeValue grade={currentGrade} />
                      </dd>
                    </div>
                  </dl>
                </article>
              ))}
            </div>
            {!isInline ? (
              <div className="hidden overflow-x-auto pb-1 sm:block">
                <table className={cn(tableStyles.table, 'table-fixed')}>
                  <caption className="sr-only">Trade parties grade comparison</caption>
                  <colgroup>
                    <col className="w-46" />
                    <col />
                    <col className="w-24 sm:w-28" />
                    <col className="w-24 sm:w-28" />
                  </colgroup>
                  <thead>
                    <tr className={tableStyles.headRow}>
                      <th scope="col" className={cn(tableStyles.th, 'whitespace-nowrap')}>
                        Club
                      </th>
                      <th scope="col" className={cn(tableStyles.th, 'min-w-0')}>
                        Assets (raw)
                      </th>
                      <th scope="col" className={cn(tableStyles.th, tableStyles.number)}>
                        At-trade grade
                      </th>
                      <th scope="col" className={cn(tableStyles.th, tableStyles.number)}>
                        Current grade
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {partyGrades.map(({ party, atTradeGrade, currentGrade }) => (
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
                        <td className={cn(tableStyles.td, tableStyles.number, 'align-top')}>
                          <StatlyGradeValue grade={atTradeGrade} />
                        </td>
                        <td className={cn(tableStyles.td, tableStyles.number, 'align-top')}>
                          <StatlyGradeValue grade={currentGrade} />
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
