import { DraftTeamLogo } from '@/components/draft/DraftHubState';
import { badgeStyles } from '@/components/ui/controlStyles';

import {
  assetTypeBadgeTone,
  assetTypeLabel,
  splitAssetsByType,
  type groupAssetsByClub,
} from './draftTradeDetailHelpers';
import { TradeModuleAccent, TradeModuleHeader } from './DraftTradeDetailParts';

export function DraftTradeReceivesSection({
  tradeId,
  groupedAssets,
  isInline,
  sectionHeaderPad,
  eyebrowClass,
}: {
  tradeId: string;
  groupedAssets: ReturnType<typeof groupAssetsByClub>;
  isInline: boolean;
  sectionHeaderPad: string;
  eyebrowClass: string;
}) {
  return (
    <section id="trade-detail-receives" aria-labelledby="trade-receives-heading">
      <div className="overflow-hidden border border-border bg-background">
        <TradeModuleHeader
          step={3}
          eyebrow="Club receives"
          titleId="trade-receives-heading"
          title="What each club gained"
          description="Structured view: assets grouped by club, then by players, picks, and future picks."
          pad={sectionHeaderPad}
          eyebrowClass={eyebrowClass}
          isInline={isInline}
        />
        <div className={`relative bg-background ${isInline ? 'p-3' : 'p-4'}`}>
          <TradeModuleAccent tone="receives" />
          <div className={`grid pt-2 lg:grid-cols-2 ${isInline ? 'gap-4' : 'gap-5'}`}>
            {groupedAssets.map((group) => (
              <article
                key={`${tradeId}-${group.displayClubName}`}
                className={`border border-border bg-background ${isInline ? 'p-3' : 'p-4'}`}
              >
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
                  <h4 className="flex min-w-0 items-center gap-2.5 text-base font-semibold text-foreground sm:text-lg">
                    <DraftTeamLogo
                      team={group.displayClubName}
                      size={isInline ? 28 : 32}
                      withCircle
                      decorative
                    />
                    <span className="min-w-0 leading-snug">
                      <span className="text-foreground">{group.displayClubName}</span>
                      <span className="font-normal text-muted-foreground"> receives</span>
                    </span>
                  </h4>
                  <span className="text-sm tabular-nums text-muted-foreground">
                    {group.assets.length} assets
                  </span>
                </div>

                {(() => {
                  const split = splitAssetsByType(group.assets);
                  const blocks = [
                    { key: 'players', label: 'Players', assets: split.players },
                    { key: 'picks', label: 'Picks', assets: split.picks },
                    { key: 'future-picks', label: 'Future picks', assets: split.futurePicks },
                    { key: 'other', label: 'Other', assets: split.other },
                  ].filter((block) => block.assets.length > 0);

                  return (
                    <div className={isInline ? 'space-y-3' : 'space-y-4'}>
                      {blocks.map((block) => (
                        <div key={block.key}>
                          <h5 className="text-xs font-semibold text-muted-foreground sm:text-sm">
                            {block.label}{' '}
                            <span className="font-normal text-muted-foreground">
                              ({block.assets.length})
                            </span>
                          </h5>
                          <ul className="mt-2 divide-y divide-border border border-border bg-muted/25">
                            {block.assets.map((asset) => (
                              <li
                                key={asset.id}
                                className="flex flex-col gap-1 px-3 py-2.5 sm:px-4 sm:py-3"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <span className="text-sm font-medium text-foreground sm:text-base">
                                    {asset.assetText}
                                  </span>
                                  <span
                                    className={badgeStyles({
                                      tone: assetTypeBadgeTone(asset.assetType),
                                      size: 'sm',
                                    })}
                                  >
                                    {assetTypeLabel(asset.assetType)}
                                  </span>
                                </div>
                                <p className="text-sm leading-snug text-muted-foreground">
                                  {asset.playerName ?? asset.draftedPlayer ?? 'No player recorded'}
                                  {asset.games != null ? ` · ${asset.games} games` : ''}
                                </p>
                              </li>
                            ))}
                          </ul>
                        </div>
                      ))}
                    </div>
                  );
                })()}
              </article>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
