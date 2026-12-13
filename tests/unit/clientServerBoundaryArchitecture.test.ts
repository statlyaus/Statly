import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC_ROOT = join(process.cwd(), 'src');

function collectSourceFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir)) {
    const fullPath = join(dir, entry);
    const stats = statSync(fullPath);
    if (stats.isDirectory()) {
      if (entry === '__tests__') continue;
      results.push(...collectSourceFiles(fullPath));
    } else if (
      (entry.endsWith('.ts') || entry.endsWith('.tsx')) &&
      !entry.includes('.test.') &&
      !entry.includes('.spec.')
    ) {
      results.push(fullPath);
    }
  }
  return results;
}

function findRuntimeServerImports(source: string): string[] {
  const violations: string[] = [];
  const importRegex = /^import\s+([^;]*?)\s+from\s+['"](@\/server\/[^'"]+)['"]\s*;/gm;
  for (const match of source.matchAll(importRegex)) {
    const clause = match[1]?.trim() ?? '';
    const specifier = match[2] ?? '';
    // `import type { ... }` is erased at compile time and safe in client modules.
    if (clause.startsWith('type ')) continue;
    // `import { type Foo, type Bar }` is also erased when every specifier is marked `type`.
    const namedMatch = clause.match(/^\{([\s\S]*)\}$/);
    if (namedMatch) {
      const items = namedMatch[1]
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean);
      if (items.length > 0 && items.every((item) => item.startsWith('type '))) {
        continue;
      }
    }
    violations.push(`${specifier} (${clause.replace(/\s+/g, ' ')})`);
  }
  return violations;
}

describe('client-to-server runtime import boundary', () => {
  it('forbids non-type runtime @/server/ imports in use-client modules', () => {
    const violations: Array<{ file: string; imports: string[] }> = [];

    for (const file of collectSourceFiles(SRC_ROOT)) {
      const source = readFileSync(file, 'utf8');
      const trimmed = source.trimStart();
      if (!trimmed.startsWith("'use client'") && !trimmed.startsWith('"use client"')) {
        continue;
      }
      const runtimeImports = findRuntimeServerImports(source);
      if (runtimeImports.length > 0) {
        violations.push({ file: relative(process.cwd(), file), imports: runtimeImports });
      }
    }

    expect(violations).toEqual([]);
  });
});
