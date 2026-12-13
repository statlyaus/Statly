import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

import { describe, expect, it } from 'vitest';

// Apple's "Labels" guidance, applied to the web (docs/product/style-guide.md, "Labels"): text people
// cannot change is text, not a read-only field; quieter words use the text colour levels, not a faded
// colour; useful text stays selectable; and a field's label introduces it in sentence case.

const SRC = join(__dirname, '../../src');

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.tsx$/.test(entry.name) && !/\.test\.tsx$/.test(entry.name) ? [path] : [];
  });
}

/** The fantasy basketball section is paused and hidden (2026-11-15), so it is left as it was. */
const PAUSED = /^(?:components\/basketball|app\/\(app\)\/basketball)\//;

const files = sourceFiles(SRC)
  .map((path) => ({ path: relative(SRC, path), source: readFileSync(path, 'utf8') }))
  .filter(({ path }) => !PAUSED.test(path) && !path.startsWith('app/dev/'));

/** A text colour faded with an opacity step, such as text-foreground/80, outside hover and other states. */
const FADED_TEXT =
  /(?<![:\w-])text-(?:foreground|muted-foreground|card-foreground|primary|primary-foreground|secondary-foreground|brand-bar-foreground|warning-foreground|white|black)\/\d+/g;

/** Read-only is fine only while a form is sending, when the text goes back to being editable. */
const READ_ONLY_WHILE_SENDING = new Set(['components/league/social/SocialComposer.tsx']);

/** The calendar's day grid, and the finished draft board kept inert behind its completion panel. */
const UNSELECTABLE = new Set([
  'components/ui/calendar.tsx',
  'components/draft/UnifiedDraftRoom.tsx',
]);

/** Two or more capitalised words in a row, as in "Email Address". Acronyms such as AFL pass. */
const TITLE_CASE = /^[A-Z][A-Za-z]* (?:[A-Z][a-z]+\b)/;
/** Names that keep their capitals: the AFL's own fantasy game. */
const PROPER_NOUNS = /^Dream Team\b/;

/** Drops JSX expressions, nested braces included, so an arrow's `=>` cannot end a tag early. */
function withoutExpressions(source: string): string {
  let depth = 0;
  let out = '';
  for (const char of source) {
    if (char === '{') depth += 1;
    if (depth === 0) out += char;
    else out += char === '\n' ? '\n' : ' ';
    if (char === '}' && depth > 0) depth -= 1;
  }
  return out;
}

function titleCaseLabels(source: string): string[] {
  const visible = [...withoutExpressions(source).matchAll(/<label\b[^>]*>([\s\S]*?)<\/label>/g)]
    .flatMap(([, inner]) => inner.split(/<[^>]*>/))
    .map((text) => text.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  const props = [...source.matchAll(/(?<![-\w])label="([^"]+)"/g)].map(([, text]) => text);
  return [...visible, ...props].filter((text) => TITLE_CASE.test(text) && !PROPER_NOUNS.test(text));
}

describe('labels', () => {
  it('flags a title-case field label', () => {
    expect(titleCaseLabels('<label htmlFor="e">\n  Email Address\n</label>')).toEqual([
      'Email Address',
    ]);
    expect(titleCaseLabels('<WholeNumberField label="Max Teams" />')).toEqual(['Max Teams']);
    expect(
      titleCaseLabels(
        '<label><input onChange={(e) => go({ on: e.target.checked })} />Enable Auto-Pick</label>'
      )
    ).toEqual(['Enable Auto-Pick']);
    expect(titleCaseLabels('<label>Email address</label><Field label="AFL club" />')).toEqual([]);
    expect(titleCaseLabels('<nav aria-label="Draft Hub Sections" />')).toEqual([]);
  });

  it('writes every field label in sentence case', () => {
    const problems = files.flatMap(({ path, source }) =>
      titleCaseLabels(source).map((text) => `${path}: ${text}`)
    );
    expect(problems).toEqual([]);
  });

  it('shows text people cannot change as text, not a read-only field', () => {
    const problems = files
      .filter(({ source }) => /\breadOnly\b/.test(source))
      .map(({ path }) => path)
      .filter((path) => !READ_ONLY_WHILE_SENDING.has(path));
    expect(problems).toEqual([]);
  });

  it('uses the text colour levels instead of fading a text colour', () => {
    expect(
      'text-foreground/80 hover:text-primary/80 text-muted-foreground'.match(FADED_TEXT)
    ).toEqual(['text-foreground/80']);
    const problems = files.flatMap(({ path, source }) =>
      (source.match(FADED_TEXT) ?? []).map((match) => `${path}: ${match}`)
    );
    expect(problems).toEqual([]);
  });

  it('keeps useful text selectable', () => {
    const problems = files
      .filter(({ source }) => /\bselect-none\b|user-select:\s*none|userSelect/.test(source))
      .map(({ path }) => path)
      .filter((path) => !UNSELECTABLE.has(path));
    expect(problems).toEqual([]);
  });
});
