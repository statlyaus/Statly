'use client';

import dynamic from 'next/dynamic';
import { logger } from '@/lib/logger';
import { buttonStyles } from '@/components/ui/controlStyles';
import { createIntentPreloader } from './leagueTabPreloader';
import type { TabType } from './leagueTabModel';

function LeaguePanelLoading({ label }: { label: string }) {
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

export const LeaguePlayersResearchPanel = dynamic(
  () =>
    import('./players/LeaguePlayersResearchPanel').then(
      (module) => module.LeaguePlayersResearchPanel
    ),
  {
    loading: () => <LeaguePanelLoading label="player research" />,
  }
);
export const LeagueMatchupsPanel = dynamic(
  () => import('./matchups/LeagueMatchupsPanel').then((module) => module.LeagueMatchupsPanel),
  {
    loading: () => <LeaguePanelLoading label="matchups" />,
  }
);
export const LeagueMyTeamPanel = dynamic(
  () => import('./myteam/LeagueMyTeamPanel').then((module) => module.LeagueMyTeamPanel),
  {
    loading: () => <LeaguePanelLoading label="your lineup" />,
  }
);
export const LeagueStandingsPanel = dynamic(
  () => import('./matchups/LeagueStandingsPanel').then((module) => module.LeagueStandingsPanel),
  {
    loading: () => <LeaguePanelLoading label="standings" />,
  }
);
export const LeagueTradeCentrePanel = dynamic(
  () => import('./trades/LeagueTradeCentrePanel').then((module) => module.LeagueTradeCentrePanel),
  {
    loading: () => <LeaguePanelLoading label="trades" />,
  }
);
export const LeagueWaiversContainer = dynamic(
  () => import('@/components/waivers/LeagueWaiversContainer'),
  {
    loading: () => <LeaguePanelLoading label="waivers" />,
  }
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
  players: loadPlayersPanel,
  roster: loadLineupPanel,
  matchups: loadMatchupsPanel,
  lineup: loadLineupPanel,
  standings: loadStandingsPanel,
  trades: loadTradeCentrePanel,
  waivers: loadWaiversPanel,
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
