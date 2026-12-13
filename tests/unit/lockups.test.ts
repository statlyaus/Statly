import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Style guide, "Lockups" (Apple HIG, Lockups, 2026-12-13): a picture, title and caption make one
// target; items in one row are one size; a focus ring always has room.
const read = (path: string) => readFileSync(join(process.cwd(), path), 'utf8');

describe('lockups: room to grow', () => {
  it.each([
    'src/components/draft/DraftHubNav.tsx',
    'src/components/draft/DraftLeftRail.tsx',
    'src/app/(app)/drafts/history/[id]/page.tsx',
    'src/components/league/matchups/LeagueStandingsPanel.tsx',
  ])('%s draws its tab focus ring inside the tab', (path) => {
    expect(read(path)).toContain('focusInset');
  });

  it('menu rows stack with no gap, so their focus ring sits inside the row', () => {
    const source = read('src/components/ui/controlStyles.ts');
    const menuRow = source.slice(source.indexOf('export const menuItemStyles'));
    expect(menuRow.slice(0, menuRow.indexOf('{\n'))).toContain('${focusInset}');
    expect(menuRow.slice(0, menuRow.indexOf('{\n'))).not.toContain('${focusOutline}');
  });

  it('story slips and timeline stops draw their ring inside the torn edge and the scroller', () => {
    const css = read('src/components/aflStories/storyCollage.css');
    expect(css).toMatch(/\.sc-slip:focus-visible \{[^}]*outline-offset: -\d+px/);
    expect(css).toMatch(/a\.sc-line-stop:focus-visible \{[^}]*outline-offset: -\d+px/);
    // The stop's one column stays as wide as the stop, so the year stays centred on the band.
    expect(css).toMatch(/\.sc-line-stop \{[^}]*grid-template-columns: minmax\(0, 1fr\)/);
  });

  it('the "Where next" rows on a trade page draw their ring inside the row', () => {
    expect(read('src/components/aflTradeStory/TradePreview.tsx')).toMatch(
      /const nextRow =\s*'ts-inset-focus /
    );
  });

  it('nav tabs hold their bold width, so the current tab never shifts the row', () => {
    expect(read('src/components/navigation/TabText.tsx')).toContain(
      'after:content-[attr(data-text)]'
    );
    for (const path of [
      'src/components/navigation/PublicNavigation.tsx',
      'src/components/navigation/NavDropdown.tsx',
    ]) {
      expect(read(path)).toContain('<TabText');
    }
  });

  it('the lineup action column fits Bench and Cancel without sliding under the player column', () => {
    expect(read('src/components/league/myteam/MyTeamTableHead.tsx')).toMatch(/'w-44 [^']*'/);
  });
});

describe('lockups: one unit', () => {
  it('each Cameron timeline stop is one link holding its words, year and sketch', () => {
    const source = read('src/components/aflStories/CameronTimeline.tsx');
    const stop = source.slice(source.indexOf('className="sc-line-stop"'));
    const link = stop.slice(0, stop.indexOf('</a>'));
    expect(link).toContain('sc-line-year');
    expect(link).toContain('sc-line-art');
    expect(link).toContain('sc-line-words');
  });

  it('a trade offer header does not light up on hover, since only its chevron opens it', () => {
    expect(read('src/components/league/trades/TradeOfferCard.tsx')).not.toContain(
      "'hover:bg-muted'"
    );
  });

  it('a draft trade card only lights up on hover when the whole card opens something', () => {
    expect(read('src/components/draft/DraftTradesDesktopList.tsx')).not.toContain(
      'hover:bg-muted/60'
    );
  });
});

describe('lockups: same size in a row', () => {
  it('every control in the draft trades filter row is 44px tall', () => {
    const source = read('src/components/draft/DraftTradesExplorerFilters.tsx');
    const row = source.slice(source.indexOf('md:grid-cols-6'));
    expect(row).not.toContain("size: 'sm'");
    expect(row).not.toContain('size="sm"');
  });

  it('team cards side by side stretch to one height, so their shortcut bars line up', () => {
    const source = read('src/components/dashboard/DashboardCards.tsx');
    expect(source).toContain('flex h-full flex-col overflow-hidden');
    expect(source).toContain('mt-auto grid auto-cols-fr');
  });

  it('the trade roster Next button and the league switcher are 44px at every width', () => {
    expect(read('src/components/league/trades/TradeRosterWorkspace.tsx')).not.toContain(
      'max-sm:min-h-11'
    );
    expect(read('src/components/navigation/LeagueSwitcher.tsx')).toMatch(
      /<PopoverTrigger className="[^"]*min-h-11/
    );
  });

  it.each([
    ['src/components/ui/RouteErrorState.tsx', 'flex flex-col items-stretch gap-2'],
    ['src/components/commissioner/CommissionerWorkspace.tsx', 'flex flex-col items-stretch gap-2'],
    ['src/components/commissioner/CommissionerWorkspace.tsx', 'max-sm:items-stretch'],
  ])('%s stacks its actions at one width on a phone', (path, stretch) => {
    expect(read(path)).toContain(stretch);
  });
});

describe('lockups: monograms', () => {
  it('a trade offer shows the other team symbol, not initials', () => {
    const source = read('src/components/league/trades/TradeOfferCard.tsx');
    expect(source).not.toContain('logoUrl={null}');
    expect(source).toContain('logoUrl={opponentParty.teamLogoUrl}');
  });

  it('a scheduled result shows the opponent symbol, falling back to initials only without one', () => {
    const source = read('src/components/league/standings/StandingsResults.tsx');
    expect(source).not.toContain('getTeamInitials');
    expect(source).toContain('logoUrl={opponent.teamLogoUrl}');
  });
});
