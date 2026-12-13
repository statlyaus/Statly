import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

// Disclosure controls (style guide, Components, "Disclosure"; Apple's Disclosure controls guidance,
// 2026-12-13). A native <summary> takes `disclosureSummary` from src/components/ui/Disclosure.tsx and
// keeps the browser's own triangle. A button that opens something in place shows the same right-then-
// down triangle (`DisclosureChevron`), not an arrow that flips from down to up.

// Out of scope: the paused basketball track and dev-only pages.
const SKIPPED = [join('src', 'components', 'basketball'), join('src', 'app', 'dev')];

// Files allowed to pair aria-expanded with an up arrow or a half turn, each with its reason.
const UP_ARROW_ALLOWED = new Map<string, string>([
  [
    join('src', 'components', 'matchLogs', 'MatchLogToolbar.tsx'),
    'the one disclosure button: extra filter options beside the match log',
  ],
  [
    join('src', 'components', 'league', 'trades', 'TradeBuildPanel.tsx'),
    'bottom sheet header that slides the sheet up and down, not a disclosure',
  ],
  [join('src', 'components', 'navigation', 'NavDropdown.tsx'), 'a menu, not a disclosure'],
  [join('src', 'components', 'navigation', 'LeagueSwitcher.tsx'), 'a menu, not a disclosure'],
  [
    join('src', 'components', 'aflTradesHome', 'WinsDeck.tsx'),
    'rotate-180 turns vertical label text, not an arrow',
  ],
]);

function sourceFiles(): string[] {
  return readdirSync(join(process.cwd(), 'src'), { recursive: true, encoding: 'utf8' })
    .filter((path) => /\.(tsx?|jsx?)$/.test(path) && !/\.(test|spec)\./.test(path))
    .map((path) => join('src', path))
    .filter((path) => !SKIPPED.some((dir) => path.startsWith(`${dir}/`)));
}

/** Drops comments so a `<summary>` mentioned in a doc comment is not read as an element. */
function withoutComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
}

/** Every `<summary ...>` opening tag, however many lines it spans, braces and quotes respected. */
function summaryTags(source: string): string[] {
  const tags: string[] = [];
  const pattern = /<summary(?=[\s>])/g;
  for (let match = pattern.exec(source); match; match = pattern.exec(source)) {
    let depth = 0;
    let quote: string | null = null;
    let end = match.index + match[0].length;
    for (; end < source.length; end += 1) {
      const char = source[end];
      if (quote) {
        if (char === quote) quote = null;
      } else if (char === '"' || char === "'" || char === '`') {
        quote = char;
      } else if (char === '{') {
        depth += 1;
      } else if (char === '}') {
        depth -= 1;
      } else if (char === '>' && depth === 0) {
        break;
      }
    }
    tags.push(source.slice(match.index, end + 1));
  }
  return tags;
}

function classTokens(tag: string): string[] {
  return [...tag.matchAll(/(["'`])([^"'`]*)\1/g)].flatMap((literal) => literal[2].split(/\s+/));
}

describe('disclosure controls', () => {
  it('every native summary uses disclosureSummary and keeps its triangle', () => {
    const offenders = sourceFiles().flatMap((path) =>
      summaryTags(withoutComments(readFileSync(path, 'utf8')))
        .filter(
          (tag) =>
            !tag.includes('disclosureSummary') ||
            classTokens(tag).some((token) => token === 'flex' || token === 'list-none')
        )
        .map((tag) => `${path}: ${tag.replace(/\s+/g, ' ')}`)
    );

    expect(offenders).toEqual([]);
  });

  it('a control that opens in place never uses an arrow that flips from down to up', () => {
    const upArrowImport =
      /import\s*\{[^}]*\bChevronUp(Icon)?\b[^}]*\}\s*from\s*['"]lucide-react['"]/;
    const offenders = sourceFiles()
      .filter((path) => !UP_ARROW_ALLOWED.has(path))
      .filter((path) => {
        const source = readFileSync(path, 'utf8');
        return (
          source.includes('aria-expanded') &&
          (upArrowImport.test(source) || source.includes('rotate-180'))
        );
      });

    expect(offenders).toEqual([]);
  });
});
