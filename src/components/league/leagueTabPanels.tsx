'use client';

import dynamic from 'next/dynamic';
import { useState, type ComponentType } from 'react';
import { logger } from '@/lib/logger';
import { buttonStyles } from '@/components/ui/controlStyles';
import { createIntentPreloader } from './leagueTabPreloader';
import type { TabType } from './leagueTabModel';
import { usableOnceLoaded } from './usableOnceLoaded';

export function LeaguePanelLoading({ label }: { label: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      className="min-h-48 rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground"
    >
      Loading {label}…
    </div>
  );
}

const CHUNK_LOAD_ERROR_PATTERN =
  /ChunkLoadError|Loading chunk .* failed|Failed to fetch dynamically imported module|Importing a module script failed|module factory is not available/i;

function isChunkLoadError(error: Error | undefined): boolean {
  return Boolean(error && CHUNK_LOAD_ERROR_PATTERN.test(`${error.name}: ${error.message}`));
}

export function LeaguePanelError({
  error,
  resetError,
  retryCount,
  maxRetries,
  onReturnToOverview,
}: {
  error?: Error;
  resetError: () => void;
  retryCount: number;
  maxRetries: number;
  onReturnToOverview: () => void;
}) {
  const requiresReload = isChunkLoadError(error) || retryCount >= maxRetries;

  return (
    <section
      role="alert"
      aria-labelledby="league-panel-error-heading"
      className="flex min-h-48 flex-col justify-center rounded-xl border border-destructive-text/30 bg-destructive-soft p-6"
    >
      <h2 id="league-panel-error-heading" className="heading-card text-foreground">
        This league section could not be loaded
      </h2>
      <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
        Your league navigation is still available. Retry this section or return to the overview.
      </p>
      <div className="mt-5 flex flex-wrap gap-3">
        <button
          type="button"
          onClick={requiresReload ? () => window.location.reload() : resetError}
          className={buttonStyles({ variant: 'primary' })}
        >
          {requiresReload ? 'Reload page' : 'Try section again'}
        </button>
        <button type="button" onClick={onReturnToOverview} className={buttonStyles()}>
          Return to overview
        </button>
      </div>
    </section>
  );
}

/**
 * A panel that renders at once when its code is already here. `dynamic` always suspends first, and
 * React keeps the loading box it then shows for 300 ms, so a ready tab would still open late. A panel
 * opened by address, or before its code arrives, goes through `dynamic`.
 */
function openWhenReady<Props extends object>(
  load: () => Promise<ComponentType<Props>>,
  Lazy: ComponentType<Props>
) {
  let ready: ComponentType<Props> | null = null;
  function Panel(props: Props) {
    // Chosen once: changing it later would remount the panel and lose its state.
    const [Ready] = useState(() => ready);
    return Ready ? <Ready {...props} /> : <Lazy {...props} />;
  }
  const preload = async () => {
    ready = await load();
  };
  return [Panel, preload] as const;
}

const loadPlayersPanel = () =>
  import('./players/LeaguePlayersResearchPanel').then(
    (module) => module.LeaguePlayersResearchPanel
  );
const loadMatchupsPanel = () =>
  import('./matchups/LeagueMatchupsPanel').then((module) => module.LeagueMatchupsPanel);
const loadLineupPanel = () =>
  import('./myteam/LeagueMyTeamPanel').then((module) => module.LeagueMyTeamPanel);
const loadStandingsPanel = () =>
  import('./matchups/LeagueStandingsPanel').then((module) => module.LeagueStandingsPanel);
const loadTradeCentrePanel = () =>
  import('./trades/LeagueTradeCentrePanel').then((module) => module.LeagueTradeCentrePanel);
const loadWaiversPanel = () => import('@/components/waivers/LeagueWaiversContainer');
const loadDraftPanel = () => import('./DraftManager');
const loadTeamSettingsPanel = () =>
  import('./LeagueSettingsPanels').then((module) => module.TeamSettingsPanel);
const loadLeagueSettingsPanel = () =>
  import('./LeagueSettingsPanels').then((module) => module.LeagueSettingsPanel);

export const [LeaguePlayersResearchPanel, preloadLeaguePlayersResearchPanel] = openWhenReady(
  loadPlayersPanel,
  dynamic(
    () =>
      import('./players/LeaguePlayersResearchPanel').then((module) =>
        usableOnceLoaded(module.LeaguePlayersResearchPanel)
      ),
    {
      loading: () => <LeaguePanelLoading label="player research" />,
    }
  )
);
export const [LeagueMatchupsPanel, preloadLeagueMatchupsPanel] = openWhenReady(
  loadMatchupsPanel,
  dynamic(
    () =>
      import('./matchups/LeagueMatchupsPanel').then((module) =>
        usableOnceLoaded(module.LeagueMatchupsPanel)
      ),
    {
      loading: () => <LeaguePanelLoading label="matchups" />,
    }
  )
);
export const [LeagueMyTeamPanel, preloadLeagueMyTeamPanel] = openWhenReady(
  loadLineupPanel,
  dynamic(
    () =>
      import('./myteam/LeagueMyTeamPanel').then((module) =>
        usableOnceLoaded(module.LeagueMyTeamPanel)
      ),
    {
      loading: () => <LeaguePanelLoading label="your lineup" />,
    }
  )
);
export const [LeagueStandingsPanel, preloadLeagueStandingsPanel] = openWhenReady(
  loadStandingsPanel,
  dynamic(
    () =>
      import('./matchups/LeagueStandingsPanel').then((module) =>
        usableOnceLoaded(module.LeagueStandingsPanel)
      ),
    {
      loading: () => <LeaguePanelLoading label="standings" />,
    }
  )
);
export const LeagueTradeCentrePanel = dynamic(
  () => import('./trades/LeagueTradeCentrePanel').then((module) => module.LeagueTradeCentrePanel),
  {
    loading: () => <LeaguePanelLoading label="trades" />,
  }
);
export const [LeagueWaiversContainer, preloadLeagueWaiversContainer] = openWhenReady(
  () => loadWaiversPanel().then((module) => module.default),
  dynamic(
    () =>
      import('@/components/waivers/LeagueWaiversContainer').then((module) =>
        usableOnceLoaded(module.default)
      ),
    {
      loading: () => <LeaguePanelLoading label="waivers" />,
    }
  )
);
export const DraftManager = dynamic(() => import('./DraftManager'), {
  loading: () => <LeaguePanelLoading label="draft management" />,
});
export const TeamSettingsPanel = dynamic(
  () => import('./LeagueSettingsPanels').then((module) => module.TeamSettingsPanel),
  {
    loading: () => <LeaguePanelLoading label="team settings" />,
  }
);
export const LeagueSettingsPanel = dynamic(
  () => import('./LeagueSettingsPanels').then((module) => module.LeagueSettingsPanel),
  {
    loading: () => <LeaguePanelLoading label="league settings" />,
  }
);

const TAB_PANEL_PRELOADERS: Partial<Record<TabType, () => Promise<unknown>>> = {
  players: preloadLeaguePlayersResearchPanel,
  roster: preloadLeagueMyTeamPanel,
  matchups: preloadLeagueMatchupsPanel,
  lineup: preloadLeagueMyTeamPanel,
  standings: preloadLeagueStandingsPanel,
  trades: loadTradeCentrePanel,
  waivers: preloadLeagueWaiversContainer,
  draft: loadDraftPanel,
  'team-settings': loadTeamSettingsPanel,
  'league-settings': loadLeagueSettingsPanel,
};

export const preloadLeagueTab = createIntentPreloader(TAB_PANEL_PRELOADERS, (tabId, error) => {
  logger.warn('League tab preload failed', {
    tabId,
    error: error instanceof Error ? error.message : String(error),
  });
});
