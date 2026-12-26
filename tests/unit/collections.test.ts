import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { focusInset } from '@/components/ui/controlStyles';

// Apple's "Collections" guidance, applied to the web. Text goes in a list, not a grid of cards; a
// grid or row of items leaves room around each one, so its hover and focus marks stay whole and
// never cover a neighbour; a collection keeps its layout while people use it; and items that move
// are drawn in, not swapped in place. docs/product/style-guide.md, "Collections".

const SRC = join(__dirname, '../../src');
const read = (path: string) => readFileSync(join(SRC, path), 'utf8');

/** The class lists of every `<ul>` and `<ol>` in a file. */
function listClasses(source: string): string[] {
  return [...source.matchAll(/<(?:ul|ol)\b[^>]*?className=(?:"([^"]*)"|\{`([^`]*)`\})/g)].map(
    ([, plain, template]) => plain ?? template ?? ''
  );
}

/** Lists of text items: names, results, awards and fixtures. */
const TEXT_LISTS = [
  'components/aflTradeStory/TradePlayerCards.tsx',
  'components/draft/OutcomeAcquisitionCard.tsx',
  'components/RoundMatches.tsx',
  'components/league/standings/StandingsTeamDetail.tsx',
];

describe('collections', () => {
  it('finds a card grid on a list', () => {
    expect(
      listClasses('<ul className="grid gap-3 sm:grid-cols-2"><ol className={`mt-2 ${x}`}>')
    ).toEqual(['grid gap-3 sm:grid-cols-2', 'mt-2 ${x}']);
  });

  it.each(TEXT_LISTS)('%s lists its text in rows, not a grid of cards', (path) => {
    const lists = listClasses(read(path));
    expect(lists.length).toBeGreaterThan(0);
    for (const classes of lists)
      expect(classes).not.toMatch(/(?:^|\s)(?:sm|md|lg|xl):grid-cols-\d/);
  });

  it('club badges keep 8px apart and only go 18 in a row where that fits', () => {
    const row = read('components/aflTradesHome/ClubLogoRow.tsx');
    expect(row).toContain('sm:gap-x-2');
    expect(row).toContain('xl:grid-cols-[repeat(18,auto)]');
    expect(row).not.toMatch(/(?:^|\s)(?:sm|md|lg):grid-cols-\[repeat\(18/);
  });

  it('packed tiles and edge-to-edge rows draw their focus ring inside, as an outline', () => {
    expect(focusInset).toContain('focus-visible:outline-offset-[-2px]');
    expect(focusInset).not.toMatch(/ring-/);
    const picker = read('components/league/social/GiphyPicker.tsx');
    const tile = picker.match(
      /aria-label=\{`Choose \$\{label\}`\}[\s\S]*?className=\{?`?"?([^"`]+)/
    )?.[1];
    expect(tile).toContain('${focusInset}');
    expect(picker).not.toMatch(/(?<!motion-safe:)group-hover:scale-/);
    expect(read('components/dashboard/DashboardCards.tsx')).toContain(
      'export const focusRing = focusInset;'
    );
  });

  it('the draft pick train stays one sideways row and never wraps mid-draft', () => {
    expect(read('components/draft/DraftPickTrain.tsx')).not.toMatch(/xl:grid-(?:flow-row|cols)/);
  });

  it('a player moved into a lineup spot is drawn in, and only with motion allowed', () => {
    const token = read('components/league/myteam/FieldToken.tsx');
    expect(token).toContain('key={view.player.playerId}');
    expect(token).toContain('motion-safe:animate-in');
    expect(token).not.toMatch(/(?<!motion-safe:)group-hover:scale-/);
  });
});
