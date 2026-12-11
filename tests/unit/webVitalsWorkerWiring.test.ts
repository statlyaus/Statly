import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

// The web-vitals worker sat unused because nothing started it: metrics were queued and never stored.
// Every place that starts the draft worker must start the web-vitals worker too.

const WORKER_ENTRY = 'src/server/workers/webVitalsWorker.ts';

function read(path: string): string {
  return readFileSync(join(process.cwd(), path), 'utf8');
}

const scripts = (JSON.parse(read('package.json')) as { scripts: Record<string, string> }).scripts;

describe('web-vitals worker is started wherever the draft worker is', () => {
  it('has start and watch scripts', () => {
    expect(scripts['web-vitals-worker:start']).toBe(`tsx ./${WORKER_ENTRY}`);
    expect(scripts['web-vitals-worker:dev']).toContain(
      `tsx --watch -r dotenv/config ./${WORKER_ENTRY}`
    );
  });

  it('runs in dev:up and the full local stack', () => {
    expect(scripts['dev:up']).toContain('"npm:web-vitals-worker:dev"');
    expect(read('Scripts/dev/full-local-stack.sh')).toContain('"npm:web-vitals-worker:dev"');
  });

  it('has its own container target whose command starts it', () => {
    const dockerfile = read('Dockerfile');
    const stage = dockerfile
      .split(/^FROM /m)
      .find((s) => s.startsWith('server-runtime AS web-vitals-worker'));
    expect(stage).toBeDefined();
    expect(stage).toContain(`CMD ["node", "--import", "tsx", "${WORKER_ENTRY}"]`);
  });

  it('is started, not just imported, by the CI container smoke test', () => {
    const ci = read('.github/workflows/ci.yml');
    expect(ci).toContain('docker build --target web-vitals-worker');
    expect(ci).toContain("grep --quiet 'WebVitals worker started'");
  });
});
