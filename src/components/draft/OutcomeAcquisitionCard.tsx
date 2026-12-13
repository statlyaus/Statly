import type {
  AflDraftTradeOutcomeListResponse,
  AflDraftTradeOutcomeMetric,
} from '@/types/aflDraftTradeOutcomes';

import { OutcomeMetricCheck } from './OutcomeMetricCheck';
import { formatDate } from './outcomesExplorerModel';
import { disclosureSummary } from '@/components/ui/Disclosure';
import { cn } from '@/lib/utils';

/** One checked acquisition: the player, each metric check and any awards. */
export function OutcomeAcquisitionCard({
  item,
  metricUnits,
}: {
  item: AflDraftTradeOutcomeListResponse['items'][number];
  metricUnits: ReadonlyMap<AflDraftTradeOutcomeMetric, string>;
}) {
  return (
    <article className="rounded-2xl border border-border bg-card p-5 text-card-foreground shadow-sm sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-xl font-bold text-foreground">{item.player.displayName}</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            {item.year} {item.acquisitionType} · {item.clubName}
          </p>
        </div>
        <span className="rounded-full border border-border bg-muted px-3 py-1 text-xs font-semibold text-foreground">
          Identity {item.player.identityStatus}
        </span>
      </div>
      <div className="mt-5 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        {item.checks.map((check) => (
          <OutcomeMetricCheck
            key={check.metric}
            check={check}
            unit={metricUnits.get(check.metric) ?? 'units'}
          />
        ))}
      </div>
      {item.achievements.length > 0 ? (
        <section
          aria-label={`${item.player.displayName} achievements`}
          className="mt-5 border-t border-border pt-5"
        >
          <h4 className="text-base font-semibold text-foreground">Awards and achievements</h4>
          {/* One column with rules, not a grid of cards: text scans better in a list (Apple,
              Collections). */}
          <ul className="mt-3 divide-y divide-border border-y border-border">
            {item.achievements.map((achievement, index) => (
              <li
                key={
                  achievement.achievementId ?? `${achievement.label}-${achievement.season}-${index}`
                }
                className="py-4 text-sm"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold text-foreground">{achievement.label}</p>
                    <p className="mt-1 text-muted-foreground">Season {achievement.season}</p>
                  </div>
                  <span className="rounded-full border border-border bg-muted px-2.5 py-1 text-xs font-semibold capitalize text-foreground">
                    {achievement.status.replaceAll('_', ' ')}
                  </span>
                </div>
                <p className="mt-2 text-xs leading-5 text-muted-foreground">
                  <span className="font-semibold text-foreground">Scope:</span>{' '}
                  {achievement.scopeLabel}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Checked through{' '}
                  <time dateTime={achievement.effectiveThrough}>
                    {formatDate(achievement.effectiveThrough)}
                  </time>
                </p>
                <details className="mt-2 border-t border-border pt-2 text-xs text-muted-foreground">
                  <summary className={cn(disclosureSummary, 'font-semibold text-foreground')}>
                    Achievement evidence ({achievement.sources.length})
                  </summary>
                  <ul className="space-y-2 pb-1">
                    {achievement.sources.map((source) => (
                      <li key={`${source.role}-${source.artifactId}`}>
                        <span className="font-semibold capitalize text-foreground">
                          {source.role}:
                        </span>{' '}
                        {source.locator}
                      </li>
                    ))}
                  </ul>
                </details>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </article>
  );
}
