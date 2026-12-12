import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

import { describe, expect, it } from 'vitest';

// Apple's "Entering data" and "Virtual keyboards" guidance, applied to the web: show the keyboard
// that matches the data (a digit pad for counts) and label the Return key for what it does (Search
// on a search field). docs/product/style-guide.md, Components, "Fields".

const SRC = join(__dirname, '../../src');

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.tsx$/.test(entry.name) && !/\.test\.tsx$/.test(entry.name) ? [path] : [];
  });
}

/** Every `<input ...>` opening tag in a file, braces balanced so `{a > b}` stays inside the tag. */
function inputTags(source: string): string[] {
  const tags: string[] = [];
  for (const match of source.matchAll(/<input\b/g)) {
    let depth = 0;
    let end = match.index + match[0].length;
    for (; end < source.length; end += 1) {
      const char = source[end];
      if (char === '{') depth += 1;
      else if (char === '}') depth -= 1;
      else if (char === '>' && depth === 0) break;
    }
    tags.push(source.slice(match.index, end + 1));
  }
  return tags;
}

function keyboardProblems(source: string): string[] {
  return inputTags(source).flatMap((tag) => {
    const flat = tag.replace(/\s+/g, ' ');
    if (/type="search"/.test(flat) && !/enterKeyHint="search"/.test(flat)) {
      return [`search field without enterKeyHint="search": ${flat.slice(0, 80)}`];
    }
    if (/type="number"/.test(flat) && !/inputMode="(numeric|decimal)"/.test(flat)) {
      return [`number field without inputMode: ${flat.slice(0, 80)}`];
    }
    return [];
  });
}

describe('data entry keyboards', () => {
  it('flags search fields without a Search key and number fields without a digit pad', () => {
    expect(
      keyboardProblems(`
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} />
        <input type="search" enterKeyHint="search" value={q} />
        <input type="number" min={0} value={n > 1 ? n : 1} />
        <input type="number" inputMode="numeric" min={0} />
        <input type="number" inputMode="decimal" step="0.5" />
        <input type="text" value={name} />
      `)
    ).toHaveLength(2);
  });

  it('every search and number field in src shows the matching keyboard', () => {
    const problems = sourceFiles(SRC).flatMap((path) =>
      keyboardProblems(readFileSync(path, 'utf8')).map(
        (problem) => `${relative(SRC, path)}: ${problem}`
      )
    );

    expect(problems).toEqual([]);
  });
});
