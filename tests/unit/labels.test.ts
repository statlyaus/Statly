import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

import { describe, expect, it } from 'vitest';

// Apple's "Labels" guidance, applied to the web (docs/product/style-guide.md, "Labels"): a field's
// label introduces it in sentence case.

const SRC = join(__dirname, '../../src');

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.tsx$/.test(entry.name) && !/\.test\.tsx$/.test(entry.name) ? [path] : [];
  });
}

const files = sourceFiles(SRC).map((path) => ({
  path: relative(SRC, path),
  source: readFileSync(path, 'utf8'),
}));

/** Two or more capitalised words in a row, as in "Email Address". Acronyms such as AFL pass. */
const TITLE_CASE = /^[A-Z][A-Za-z]* (?:[A-Z][a-z]+\b)/;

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
  return [...visible, ...props].filter((text) => TITLE_CASE.test(text));
}

describe('labels', () => {
  it('flags a title-case field label', () => {
    expect(titleCaseLabels('<label htmlFor="e">\n  Email Address\n</label>')).toEqual([
      'Email Address',
    ]);
    expect(titleCaseLabels('<WholeNumberField label="Max Teams" />')).toEqual(['Max Teams']);
    expect(
      titleCaseLabels('<label><input onChange={(e) => go({ on: e.target.checked })} />Enable Auto-Pick</label>')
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
});
