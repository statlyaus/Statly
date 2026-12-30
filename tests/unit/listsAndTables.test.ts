import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Style guide, "Tables" (Apple HIG, Lists and tables, 2026-12-13): the sorted column alone carries
// aria-sort, names in a row wrap, wide tables pin the row's identity, text lists are lists, and a
// row that opens another page ends with RowChevron.
const read = (path: string) => readFileSync(join(process.cwd(), path), 'utf8');

function sourceFiles(dir: string): string[] {
  return readdirSync(join(process.cwd(), dir)).flatMap((name) => {
    const path = `${dir}/${name}`;
    if (statSync(join(process.cwd(), path)).isDirectory()) return sourceFiles(path);
    return /\.tsx?$/u.test(name) && !/\.test\.tsx?$/u.test(name) ? [path] : [];
  });
}

describe('lists and tables', () => {
  it('puts aria-sort on the sorted column only', () => {
    // The basketball section is paused (hidden) and keeps its own table.
    const offenders = sourceFiles('src')
      .filter((path) => !path.includes('/basketball/'))
      .filter((path) => {
        const source = read(path);
        return (
          source.includes('aria-sort') &&
          /aria-sort=\{[^}]*'none'|'(?:a|de)scending'[^;]*'none'|'none'[^;]*'(?:a|de)scending'/u.test(
            source
          )
        );
      });
    expect(offenders).toEqual([]);
  });

  it.each([
    ['src/components/draft/DraftQueue.tsx', 'truncate text-sm font-semibold text-foreground'],
    ['src/components/draft/WatchlistPlayerRow.tsx', '<h3 className="truncate'],
    ['src/components/draft/PickFeed.tsx', '<h4 className="truncate'],
    ['src/components/draft/PlayerGridRow.tsx', 'truncate text-base font-semibold'],
    ['src/components/draft/DraftPickTrain.tsx', 'truncate text-base font-semibold'],
    ['src/components/draft/DraftClubsDirectory.tsx', 'truncate group-hover:text-primary'],
    ['src/components/waivers/WaiverPlayerTable.tsx', 'truncate text-base font-semibold'],
    ['src/components/waivers/WaiverPanels.tsx', 'truncate text-sm font-semibold'],
    ['src/components/league/LeagueTeamsPanel.tsx', 'truncate text-sm font-semibold'],
    [
      'src/components/league/overview/LeagueOverviewPanel.tsx',
      'truncate text-sm font-semibold text-foreground">\n                      {member.teamName',
    ],
    ['src/components/league/draftManager/DraftOrderSection.tsx', 'truncate text-sm font-medium'],
    ['src/components/league/standings/StandingsTeamDetail.tsx', 'min-w-0 truncate'],
    ['src/components/dashboard/ModularDashboard.tsx', 'min-w-0 truncate'],
    ['src/components/players/PlayerSearch.tsx', 'text-foreground truncate'],
  ])('%s lets names wrap instead of cutting them', (path, cut) => {
    expect(read(path)).not.toContain(cut);
  });

  it.each([
    'src/components/matchLogs/MatchLogGrid.tsx',
    'src/components/rankings/NineCategoryRankingsTable.tsx',
    'src/components/rankings/RankingsTableRow.tsx',
    'src/app/(app)/drafts/history/[id]/DraftHistoryDetailViews.tsx',
    'src/components/waivers/WaiverPlayerTable.tsx',
    'src/components/league/matchups/MatchupDetailCards.tsx',
    'src/components/league/matchups/TeamBoxScores.tsx',
    'src/components/draft/DraftClubsDirectory.tsx',
    'src/components/advanced/RealTimeMatchCenter.tsx',
    'src/components/league/LeagueTeamsPanel.tsx',
  ])('%s pins the row identity on sideways scroll', (path) => {
    expect(read(path)).toContain('sticky left-0');
  });

  it.each([
    'src/components/aflClubTrades/ClubRivals.tsx',
    'src/components/aflTradeStory/TradesSearchableList.tsx',
    'src/components/league/NotLeagueMember.tsx',
    'src/components/league/standings/StandingsTeamDetail.tsx',
    'src/app/(app)/drafts/page.tsx',
  ])('%s ends a row that opens a page with RowChevron', (path) => {
    expect(read(path)).toContain('<RowChevron');
  });

  it('keeps text people read in turn in lists and tables, not card grids', () => {
    expect(read('src/components/draft/PickFeed.tsx')).toContain('<ol aria-label="Picks');
    expect(read('src/components/draft/AflDraftTradeOutcomesExplorer.tsx')).toContain(
      '<dl className="mt-5 divide-y'
    );
    expect(read('src/components/players/PlayerDecisionDashboard.tsx')).not.toContain(
      'grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4'
    );
    expect(read('src/components/advanced/RealTimeMatchCenter.tsx')).toContain(
      '<table className={tableStyles.table}>'
    );
  });

  it('shows a league member manager name instead of raw user IDs', () => {
    const source = read('src/components/league/LeagueTeamsPanel.tsx');
    expect(source).toContain('member.managerName');
    expect(source).not.toContain('title={member.userId}');
  });
});
