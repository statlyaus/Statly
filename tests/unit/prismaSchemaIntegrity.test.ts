import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('prisma schema referential integrity', () => {
  it('declares an explicit onDelete policy on every foreign-key relation', () => {
    const schema = readFileSync(join(process.cwd(), 'prisma/schema.prisma'), 'utf8');
    const missing = schema
      .split('\n')
      .map((line, index) => ({ line: line.trim(), lineNumber: index + 1 }))
      .filter(({ line }) => line.includes('@relation(') && line.includes('fields:'))
      .filter(({ line }) => !line.includes('onDelete:'));

    expect(missing).toEqual([]);
  });
});
