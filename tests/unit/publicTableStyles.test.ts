import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

// The public draft hub's tables use the shared table recipe (style guide, "Tables"; ticket 14a), so
// their rows, rules and number columns cannot drift apart again.
const publicTables = [
  'src/components/draft/AflDraftHistoryExplorer.tsx',
  'src/components/draft/DraftClubTradeHistory.tsx',
  'src/components/draft/DraftClubsDirectory.tsx',
  'src/components/draft/DraftTradePartiesSection.tsx',
  // The trades site's compact tables (ticket 14a, chart slice) use the compact recipe.
  'src/components/aflGeneralManagers/GeneralManagersTable.tsx',
  'src/components/aflTradeMethod/ExplainerVisuals.tsx',
  'src/components/aflTradeStory/BidMatchShareCard.tsx',
  'src/components/aflTradeStory/TradeValueLine.tsx',
];

describe('public tables', () => {
  it.each(publicTables)('%s builds every table from tableStyles', (path) => {
    const source = readFileSync(join(process.cwd(), path), 'utf8');
    const tables = source.match(/<table\b[^>]*>/gu) ?? [];

    expect(tables.length).toBeGreaterThan(0);
    for (const table of tables) expect(table).toMatch(/tableStyles\.(?:compactT|t)able/u);
    expect(source).not.toMatch(/\[&_t[hd]\]/u);
    // Every header and cell takes its classes from the recipe; nothing centred, no stripes.
    for (const cell of source.match(/<t[hd]\b[^>]*>/gu) ?? [])
      expect(cell).toContain('tableStyles.');
    expect(source).not.toMatch(/\b(?:odd|even):|text-center[^\n]*<\/t[hd]>/u);
  });
});

// The fantasy tables share the same recipe (ticket 14a, fantasy slice). Matrix grids and sticky
// columns keep their own overrides through `cn`, so only the table itself and the no-stripes rule
// are pinned here.
const fantasyTables = [
  'src/app/(app)/drafts/history/[id]/DraftHistoryDetailViews.tsx',
  'src/app/(app)/leagues/[id]/teams/[memberId]/page.tsx',
  'src/app/(app)/players/PlayersPageClient.tsx',
  'src/components/matchLogs/MatchLogGrid.tsx',
  'src/components/dashboard/ModularDashboard.tsx',
  'src/components/commissioner/CommissionerWorkspace.tsx',
  'src/components/draft/PlayerGridTable.tsx',
  'src/components/league/LeagueTeamsPanel.tsx',
  'src/components/league/matchups/LeagueMatchupsPanel.tsx',
  'src/components/league/overview/LeagueOverviewPanel.tsx',
  'src/components/league/standings/StandingsLadder.tsx',
  'src/components/league/standings/StandingsLadderCompact.tsx',
  'src/components/league/standings/StandingsResults.tsx',
  'src/components/league/tools/TeamCategoryProfileTable.tsx',
  'src/components/league/trades/TradeComparisonTable.tsx',
  'src/components/league/trades/TradeRosterTable.tsx',
  'src/components/rankings/NineCategoryRankingsTable.tsx',
  'src/components/scores/MatchupScore.tsx',
  'src/components/waivers/WaiverPlayerTable.tsx',
];

describe('fantasy tables', () => {
  it.each(fantasyTables)('%s builds every table from tableStyles', (path) => {
    const source = readFileSync(join(process.cwd(), path), 'utf8');
    const tables = source.match(/<table\b[\s\S]*?>/gu) ?? [];

    expect(tables.length).toBeGreaterThan(0);
    for (const table of tables) expect(table).toContain('tableStyles.table');
    expect(source).toContain('tableStyles.th');
    expect(source).not.toMatch(/\b(?:odd|even):bg-/u);
  });
});

// These tables take their <thead> from one shared head component, so the header check reads it.
const sharedHeadTables = [
  'src/components/league/myteam/MyTeamLineupTable.tsx',
  'src/components/league/myteam/MyTeamBenchTable.tsx',
];
const sharedTableHead = 'src/components/league/myteam/MyTeamTableHead.tsx';

describe('fantasy tables with a shared head', () => {
  it.each(sharedHeadTables)('%s builds every table from tableStyles', (path) => {
    const source = readFileSync(join(process.cwd(), path), 'utf8');
    const head = readFileSync(join(process.cwd(), sharedTableHead), 'utf8');
    const tables = source.match(/<table\b[\s\S]*?>/gu) ?? [];

    expect(tables.length).toBeGreaterThan(0);
    for (const table of tables) expect(table).toContain('tableStyles.table');
    expect(source).toContain('<TableHead');
    expect(head).toContain('tableStyles.th');
    expect(source + head).not.toMatch(/\b(?:odd|even):bg-/u);
  });
});
