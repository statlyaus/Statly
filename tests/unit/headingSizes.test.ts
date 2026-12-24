import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';
import * as ts from 'typescript';

import { draftHubHeaderTitleClass } from '@/components/draft/draftHubChrome';
import { heading as gauntletHeading } from '@/components/tipping/gauntlet/gauntletStyles';

// The four heading sizes (docs/product/style-guide.md, "Type"). A heading never sets its own size at
// 16px or above; it takes one of these. Smaller headings are UI labels.
const SIZES = ['heading-hub', 'heading-page', 'heading-section', 'heading-card'];
const OWN_SIZE =
  /(?:^|[\s'"`:])!?text-(?:base|lg|xl|[2-9]xl|\((?:length:)|\[(?!0?\.\d+rem|var|color))/;
const OWN_WEIGHT =
  /(?:^|[\s'"`:])(?:font-(?:medium|semibold|bold|extrabold|black)|tracking-|leading-)/;

// The story collage and local-only tools. The trade pages' `ts-*` sizes (owner, 2026-10-18) are
// classes of their own, so they pass the size check.
const EXEMPT_FILES = [/^src\/components\/aflStories\//, /^src\/app\/dev\//];

function headings(file: string): { at: string; tag: string; classes: string }[] {
  const source = ts.createSourceFile(
    file,
    readFileSync(file, 'utf8'),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX
  );
  const found: { at: string; tag: string; classes: string }[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isJsxOpeningElement(node) && /^(h[1-6]|Heading)$/.test(node.tagName.getText())) {
      const attribute = node.attributes.properties.find(
        (property): property is ts.JsxAttribute =>
          ts.isJsxAttribute(property) && property.name.getText() === 'className'
      );
      const { line } = source.getLineAndCharacterOfPosition(node.getStart());
      found.push({
        at: `${file}:${line + 1}`,
        tag: node.tagName.getText(),
        classes: attribute?.initializer?.getText() ?? '',
      });
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

const all = execSync("git ls-files --cached --others --exclude-standard 'src/*.tsx'", {
  encoding: 'utf8',
})
  .trim()
  .split('\n')
  .filter((file) => !/\.test\.tsx$/.test(file) && !EXEMPT_FILES.some((rule) => rule.test(file)))
  .flatMap(headings);

describe('heading sizes', () => {
  it('finds the headings', () => {
    expect(all.length).toBeGreaterThan(200);
  });

  it('never sets a size of its own on a heading', () => {
    expect(all.filter(({ classes }) => OWN_SIZE.test(classes)).map(({ at }) => at)).toEqual([]);
  });

  it('never overrides the weight, tracking or line height of a set size', () => {
    const problems = all.filter(
      ({ classes }) =>
        SIZES.some((size) => classes.includes(size)) &&
        !classes.includes('?') &&
        OWN_WEIGHT.test(classes)
    );

    expect(problems.map(({ at }) => at)).toEqual([]);
  });

  it('keeps the shared title classes on a set size', () => {
    for (const classes of [draftHubHeaderTitleClass, gauntletHeading]) {
      expect(SIZES.some((size) => classes.includes(size))).toBe(true);
      expect(OWN_SIZE.test(classes)).toBe(false);
    }
  });

  it('gives every page title a set size', () => {
    const problems = all
      .filter(({ tag }) => tag === 'h1')
      .filter(
        ({ classes }) =>
          !SIZES.some((size) => classes.includes(size)) &&
          !/\bts-(?:net|head)\b|\bsc-|\bmh-|sr-only|draftHubHeaderTitleClass/.test(classes)
      )
      .map(({ at }) => at);

    expect(problems).toEqual([]);
  });

  it('defines the four sizes from largest to smallest', () => {
    const css = readFileSync('src/index.css', 'utf8');
    // The largest font size in each block, in rem: the clamp's cap, or the size from 640px.
    const largest = SIZES.map((size) => {
      const block = css.split(`@utility ${size} {`)[1]?.split('\n}')[0] ?? '';
      const rems = [...block.matchAll(/font-size: ([^;]+);/g)].flatMap(([, value]) =>
        [...value.matchAll(/([\d.]+)rem/g)].map(([, rem]) => Number(rem))
      );
      return Math.max(...rems);
    });

    expect(largest).toEqual([3.5, 2.25, 1.75, 1.125]);
  });

  it('sets every heading in Geist outside the story collage', () => {
    const css = readFileSync('src/index.css', 'utf8');

    expect(css).toMatch(
      /:where\(h1, h2, h3, h4, h5, h6\):where\(:not\(\.sc \*, \.mh \*, \[data-collage\] \*\)\) \{\s*font-family: var\(--font-geist\)/
    );
  });
});
