import Link from 'next/link';

import { AflTradeValueDetailPanel } from '@/components/draft/AflTradeValueDetailPanel';
import { DraftTeamLogo } from '@/components/draft/DraftHubState';
import { deriveAflTradeStatlyGrades } from '@/lib/aflTradeIntelligence/statlyGradePolicy';
import { badgeStyles, buttonStyles } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';

import {
  gradeForClub,
  groupAssetsByClub,
  type DraftTradeAssetView,
  type DraftTradeDetailProps,
  type DraftTradeDetailView,
  type DraftTradeHeaderView,
  type DraftTradePartyView,
} from './draftTradeDetailHelpers';
import { TradeModuleAccent, TradeModuleHeader } from './DraftTradeDetailParts';
import { DraftTradePartiesSection } from './DraftTradePartiesSection';
import { DraftTradeReceivesSection } from './DraftTradeReceivesSection';

export type {
  DraftTradeAssetView,
  DraftTradeDetailView,
  DraftTradeHeaderView,
  DraftTradePartyView,
};

export function DraftTradeDetail({
  detail,
  showOpenFullPageLink = false,
  mode = 'full',
  valueAnalysis,
  statlyValues,
}: DraftTradeDetailProps) {
  const groupedAssets = groupAssetsByClub(detail.assets);
  const playerAssetCount = detail.assets.filter((asset) => asset.assetType === 'player').length;
  const pickAssetCount = detail.assets.filter((asset) => asset.assetType === 'pick').length;
  const futurePickAssetCount = detail.assets.filter(
    (asset) => asset.assetType === 'future_pick'
  ).length;
  const isInline = mode === 'inline';
  const summaryTiles = [
    { label: 'Players', value: playerAssetCount, className: 'bg-muted ring-1 ring-border' },
    { label: 'Picks', value: pickAssetCount, className: 'bg-muted ring-1 ring-border' },
    { label: 'Future', value: futurePickAssetCount, className: 'bg-muted ring-1 ring-border' },
  ];

  const sectionHeaderPad = isInline ? 'px-4 py-3' : 'px-5 py-3.5';
  const eyebrowClass = 'text-xs font-semibold text-muted-foreground';
  const atTradeGrades = statlyValues ? deriveAflTradeStatlyGrades(statlyValues.atTrade) : null;
  const currentGrades = statlyValues ? deriveAflTradeStatlyGrades(statlyValues.current) : null;
  const partyGrades = detail.parties
    .slice()
    .sort((a, b) => a.rowOrder - b.rowOrder)
    .map((party) => ({
      party,
      atTradeGrade: gradeForClub(atTradeGrades, party.clubName),
      currentGrade: gradeForClub(currentGrades, party.clubName),
    }));

  return (
    <div className={isInline ? 'space-y-4' : 'space-y-6'}>
      {/* Summary: neutral module — headline identity + counts (ESPN-style “card header + body”) */}
      <section
        id="trade-detail-summary"
        aria-labelledby="trade-detail-heading"
        className="overflow-hidden border border-border bg-background"
      >
        <TradeModuleHeader
          step={1}
          eyebrow="Summary"
          titleAs="lead"
          title="Snapshot"
          description="Official trade title plus a quick count of players, picks, and future picks. Clubs are listed in Parties below."
          pad={sectionHeaderPad}
          eyebrowClass={eyebrowClass}
          isInline={isInline}
        />
        <div
          className={`relative bg-linear-to-b from-muted/35 to-background ${isInline ? 'p-3' : 'p-4'}`}
        >
          <TradeModuleAccent tone="summary" />
          <div className="space-y-4 pt-2">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                  <h2
                    id="trade-detail-heading"
                    className={`${isInline ? 'text-lg' : 'text-xl'} font-semibold leading-snug text-foreground`}
                  >
                    {detail.trade.title}
                  </h2>
                  <span
                    className={cn(
                      badgeStyles({ tone: 'neutral', size: 'sm' }),
                      'shrink-0 sm:px-2.5 sm:py-0.5'
                    )}
                  >
                    #{detail.trade.seqInYear}
                  </span>
                  <span
                    className={cn(
                      badgeStyles({ tone: 'brand', size: 'sm' }),
                      'shrink-0 sm:px-2.5 sm:py-0.5'
                    )}
                  >
                    {detail.trade.year}
                  </span>
                </div>
                {detail.trade.clubNames.length > 0 && (
                  <div
                    className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-1"
                    role="list"
                    aria-label="Clubs in this trade"
                  >
                    {detail.trade.clubNames.map((name, i) => (
                      <div key={`${name}-${i}`} className="flex items-center gap-2" role="listitem">
                        <DraftTeamLogo
                          team={name}
                          size={isInline ? 22 : 26}
                          withCircle
                          decorative
                        />
                        <span className="text-sm font-medium text-foreground">{name}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-2 sm:justify-end">
                <a
                  href={`/api/draft-trades/${detail.trade.tradeId}/export`}
                  download
                  className={buttonStyles({ variant: 'outline', size: isInline ? 'xs' : 'sm' })}
                >
                  Export CSV
                </a>
                {showOpenFullPageLink && (
                  <Link
                    href={`/draft/trades/${detail.trade.tradeId}`}
                    className={buttonStyles({ variant: 'outline', size: isInline ? 'xs' : 'sm' })}
                  >
                    Open full page
                  </Link>
                )}
              </div>
            </div>
            <div
              className="grid min-w-0 grid-cols-3 gap-2"
              role="group"
              aria-label="What moved in this trade"
            >
              {summaryTiles.map((tile) => (
                <div
                  key={tile.label}
                  className={`min-w-0 px-2.5 py-2 sm:px-3 ${tile.className} ${isInline ? '' : 'sm:py-3'}`}
                >
                  <p className="text-xs font-semibold text-muted-foreground sm:text-xs">
                    {tile.label}
                  </p>
                  <p className="mt-0.5 text-lg font-semibold tabular-nums tracking-tight text-foreground sm:mt-1 sm:text-2xl">
                    {tile.value}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {!isInline && valueAnalysis ? <AflTradeValueDetailPanel analysis={valueAnalysis} /> : null}

      <DraftTradePartiesSection
        partyGrades={partyGrades}
        isInline={isInline}
        sectionHeaderPad={sectionHeaderPad}
        eyebrowClass={eyebrowClass}
      />

      <DraftTradeReceivesSection
        tradeId={detail.trade.tradeId}
        groupedAssets={groupedAssets}
        isInline={isInline}
        sectionHeaderPad={sectionHeaderPad}
        eyebrowClass={eyebrowClass}
      />
    </div>
  );
}
