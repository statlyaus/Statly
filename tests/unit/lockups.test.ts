import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { buttonStyles, noTilt } from '@/components/ui/controlStyles';
import { cn } from '@/lib/utils';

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
      'src/components/navigation/MainNavigation.tsx',
    ]) {
      expect(read(path)).toContain('<TabText');
    }
  });

  it('the main nav links draw their ring inside the unpadded scroll strip', () => {
    const source = read('src/components/navigation/MainNavigation.tsx');
    expect(source).toMatch(/border-b-\[3px\] px-3 py-2 text-sm transition \$\{focusInset\}/);
    expect(source).not.toContain('focus-visible:ring-2');
  });

  it('noTilt cancels the hover tilt and grow, and keeps the press', () => {
    for (const variant of ['primary', 'outline', 'danger'] as const) {
      const merged = cn(buttonStyles({ variant }), noTilt);
      expect(merged).not.toContain('-rotate-[1.5deg]');
      expect(merged).not.toContain('scale-[1.03]');
      expect(merged).toContain('active:scale-[0.98]');
    }
  });

  it.each([
    ['src/components/navigation/MainNavigation.tsx', 2],
    ['src/components/navigation/MobileAccountCard.tsx', 2],
    ['src/components/auth/AuthSocialButtons.tsx', 3],
    ['src/components/auth/AuthForm.tsx', 1],
    ['src/app/(auth)/forgot-password/ForgotPasswordForm.tsx', 1],
    ['src/components/draft/DraftTradesExplorerFilters.tsx', 1],
    ['src/components/waivers/WaiverPlayerTable.tsx', 1],
  ])('%s full-width buttons do not tilt onto their neighbour', (path, count) => {
    const source = read(path);
    expect(source.match(/buttonStyles\([^)]*\),\s*noTilt/g)?.length).toBe(count);
    expect(source).not.toContain('className={buttonStyles()}');
  });

  it('chat message options sit 8px apart and notification rows draw their ring inside the list', () => {
    expect(read('src/components/league/social/ChatMessageRow.tsx')).toContain(
      'mt-1 flex flex-wrap gap-2 '
    );
    const bell = read('src/components/league/social/LeagueNotificationBell.tsx');
    expect(bell).toContain('hover:bg-secondary ${focusInset}');
    expect(bell).not.toContain('focus-visible:ring-2');
  });

  it('the match centre tab strip leaves 8px around and between its chips', () => {
    const source = read('src/components/advanced/RealTimeMatchCenter.tsx');
    expect(source).toContain(
      'flex max-w-full gap-2 overflow-x-auto overscroll-x-contain rounded-lg bg-muted p-2'
    );
    expect(source).not.toContain('space-x-1');
  });

  it('the draft order move buttons and grip sit 8px apart', () => {
    const source = read('src/components/league/draftManager/DraftOrderSection.tsx');
    const controls = source.slice(
      source.indexOf('<MoveButtons') - 80,
      source.indexOf('<MoveButtons')
    );
    expect(controls).toContain('gap-2');
  });

  it('ladder sort headers draw their ring inside the header cell', () => {
    const source = read('src/components/league/standings/StandingsLadderParts.tsx');
    expect(source).toContain('${focusInset}');
    expect(source).not.toContain('focus-visible:ring-2');
  });

  it('League > Teams gives Actions a fixed width, so Removing never runs into Joined', () => {
    expect(read('src/components/league/LeagueTeamsPanel.tsx')).toContain(
      '<col className="w-40" />'
    );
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
    expect(read('src/components/dashboard/ModularDashboard.tsx')).not.toContain(
      'grid items-start gap-5 xl:grid-cols-2'
    );
    const source = read('src/components/dashboard/DashboardCards.tsx');
    expect(source).toContain('flex h-full flex-col overflow-hidden');
    expect(source).toContain('mt-auto grid auto-cols-fr');
  });

  it('the trade roster Next button and the league switcher are 44px at every width', () => {
    expect(read('src/components/league/trades/TradeRosterWorkspace.tsx')).not.toContain(
      'max-sm:min-h-11'
    );
    expect(read('src/components/navigation/LeagueSwitcher.tsx')).toMatch(
      /<PopoverTrigger\s+className=\{cn\(\s*buttonStyles\([^)]*\),\s*'min-h-11/
    );
  });

  it('the header player search is 44px, like the league switcher and account button beside it', () => {
    // PlayerSearch has one size; searchWave3.test.tsx checks the rendered field is h-11.
    expect(read('src/components/navigation/MainNavigation.tsx')).toMatch(
      /<PlayerSearch\s+placeholder="Search players"\s+className="w-40/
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
  it('League > Teams shows each team symbol, falling back to initials only without one', () => {
    const source = read('src/components/league/LeagueTeamsPanel.tsx');
    expect(source).not.toContain('getTeamInitials');
    expect(source).toContain('logoUrl={member.teamLogoUrl ?? null}');
  });

  it('draft history shows team symbols and the app club square, never made-up initials', () => {
    const source = read('src/app/(app)/drafts/history/[id]/DraftHistoryDetailViews.tsx');
    expect(source).not.toContain('getInitials');
    expect(source).toContain('logoUrl={participant.teamLogoUrl}');
    expect(source).toContain('<ClubSquare club={pick.player.club} />');
  });

  it('a trade offer shows the other team symbol, not initials', () => {
    const source = read('src/components/league/trades/TradeOfferCard.tsx');
    expect(source).not.toContain('logoUrl={null}');
    expect(source).toContain('logoUrl={opponentParty.teamLogoUrl}');
  });

  it('the account button and phone account card show the sign-in picture before the initial', () => {
    for (const name of ['AccountMenu', 'MobileAccountCard']) {
      expect(read(`src/components/navigation/${name}.tsx`)).toMatch(
        /<AccountAvatar\s+photoURL=\{user\.photoURL \?\? null\}/
      );
    }
    const mainNav = read('src/components/navigation/MainNavigation.tsx');
    expect(mainNav).toContain('<AccountMenu');
    expect(mainNav).toContain('<MobileAccountCard');
  });

  it('a scheduled result shows the opponent symbol, falling back to initials only without one', () => {
    const source = read('src/components/league/standings/StandingsResults.tsx');
    expect(source).not.toContain('getTeamInitials');
    expect(source).toContain('logoUrl={opponent.teamLogoUrl}');
  });
});
