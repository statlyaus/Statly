import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Style guide, "Cards" (Apple HIG, Boxes, 2026-12-13): a card never holds another card, a page is
// never one card, and a titled card is a section named by its title.
const read = (path: string) => readFileSync(join(process.cwd(), path), 'utf8');

describe('boxes', () => {
  it.each([
    ['src/components/players/PlayerDecisionDashboard.tsx', 'rounded-md border border-border bg-'],
    [
      'src/components/waivers/WaiverPanels.tsx',
      'rounded-md border border-border bg-background p-3',
    ],
    [
      'src/components/waivers/WaiverWireHeader.tsx',
      'rounded-md border border-border bg-background',
    ],
    ['src/components/league/draftManager/DraftAutoPickSection.tsx', 'border border-border bg-card'],
    [
      'src/components/league/draftManager/DraftRosterShapeSection.tsx',
      'border border-border bg-card',
    ],
    ['src/components/league/draftManager/DraftSetupChecklist.tsx', 'border border-border bg-'],
    ['src/components/draft/DraftScheduleField.tsx', 'rounded-xl border border-border bg-muted p-4'],
    [
      'src/components/league/settings/LeagueBasicsSection.tsx',
      'rounded-md border border-border bg-muted p-3',
    ],
  ])('%s has no box inside its box', (path, nestedBox) => {
    expect(read(path)).not.toContain(nestedBox);
  });

  it.each(['src/app/(app)/leagues/new/page.tsx', 'src/app/(app)/leagues/join/page.tsx'])(
    '%s does not put the whole form in one card',
    (path) => {
      expect(read(path)).not.toMatch(/rounded-\[2[48]px\]/);
    }
  );

  it.each([
    'src/components/league/settings/LeagueBasicsSection.tsx',
    'src/components/league/settings/LeagueAutoPickWaiverSection.tsx',
    'src/components/league/settings/LeagueDraftSettingsSection.tsx',
    'src/components/league/settings/LeagueRosterSettingsSection.tsx',
    'src/components/league/settings/ScoringSettingsPanel.tsx',
    'src/components/league/settings/TeamDetailsSection.tsx',
    'src/components/league/settings/TeamIdentitySection.tsx',
    'src/components/league/draftManager/DraftOrderSection.tsx',
    'src/components/league/draftManager/DraftPositionLimitsSection.tsx',
    'src/components/league/draftManager/DraftRosterShapeSection.tsx',
    'src/components/league/draftManager/DraftAutoPickSection.tsx',
    'src/components/players/PlayerDecisionDashboard.tsx',
    'src/components/players/PlayerLeagueAvailabilityPanel.tsx',
    'src/components/players/PlayerChart.tsx',
  ])('%s names its box by its title', (path) => {
    const source = read(path);
    expect(source).toContain('aria-labelledby={titleId}');
    expect(source).toContain('id={titleId}');
  });
});
