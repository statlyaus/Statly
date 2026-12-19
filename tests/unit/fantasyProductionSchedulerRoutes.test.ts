import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

// Every Cloud Scheduler job in scheduler.tf that calls the app must land on a route that exists,
// exports the HTTP method the job sends, and accepts the scheduler's Google OIDC ID token.
// prune-lobby exported only GET until #1904, so its daily POST got 405 in production.

const repoRoot = process.cwd();
const infraDir = join(repoRoot, 'infrastructure/fantasy-production');
const SHARED_AUTH = 'isCronOrSchedulerAuthorized';

interface SchedulerJob {
  name: string;
  body: string;
}

interface ScheduledAppRoute {
  job: string;
  path: string;
  method: string;
}

// The body between the `{` at `open` and its matching `}`. Interpolations like ${var.x} balance.
function blockBody(text: string, open: number): string {
  let depth = 0;
  for (let i = open; i < text.length; i += 1) {
    if (text[i] === '{') depth += 1;
    if (text[i] === '}') {
      depth -= 1;
      if (depth === 0) return text.slice(open + 1, i);
    }
  }
  throw new Error(`Unbalanced braces after offset ${open}`);
}

function schedulerJobs(tf: string): SchedulerJob[] {
  return [...tf.matchAll(/resource\s+"google_cloud_scheduler_job"\s+"(\w+)"\s*\{/g)].map(
    (match) => ({
      name: match[1],
      body: blockBody(tf, match.index + match[0].length - 1),
    })
  );
}

function cronJobPaths(tf: string): Map<string, string> {
  const start = /cron_jobs\s*=\s*\{/.exec(tf);
  if (!start) throw new Error('scheduler.tf has no local.cron_jobs map');
  const body = blockBody(tf, start.index + start[0].length - 1);
  return new Map(
    [...body.matchAll(/(\w+)\s*=\s*\{[^{}]*?path\s*=\s*"([^"]+)"/g)].map((m) => [m[1], m[2]])
  );
}

function scheduledAppRoutes(tf: string): ScheduledAppRoute[] {
  const routes: ScheduledAppRoute[] = [];
  for (const job of schedulerJobs(tf)) {
    const method = /http_method\s*=\s*"([A-Z]+)"/.exec(job.body)?.[1];
    const uri = /uri\s*=\s*"([^"]+)"/.exec(job.body)?.[1];
    if (!method || !uri) throw new Error(`Scheduler job ${job.name} has no http_method or uri`);

    if (uri.startsWith('https://run.googleapis.com/')) continue; // Cloud Run Jobs API, not an app route.

    if (uri === '${var.app_origin}${each.value.path}') {
      if (!/for_each\s*=\s*local\.cron_jobs\b/.test(job.body)) {
        throw new Error(`Scheduler job ${job.name} must iterate local.cron_jobs`);
      }
      for (const [key, path] of cronJobPaths(tf)) {
        routes.push({ job: `${job.name}["${key}"]`, path, method });
      }
    } else if (uri.startsWith('${var.app_origin}/')) {
      routes.push({ job: job.name, path: uri.slice('${var.app_origin}'.length), method });
    } else {
      throw new Error(`Scheduler job ${job.name} targets an unrecognised uri: ${uri}`);
    }
  }
  return routes;
}

// Top-level function declarations, each with its text up to the next declaration.
function functionBodies(source: string): Map<string, string> {
  const declarations = [...source.matchAll(/^(?:export\s+)?(?:async\s+)?function\s+(\w+)\s*\(/gm)];
  return new Map(
    declarations.map((match, i) => [
      match[1],
      source.slice(match.index, declarations[i + 1]?.index ?? source.length),
    ])
  );
}

// Whether the handler calls the shared helper itself or returns another function in the file that
// does (POST delegating to GET is the usual shape).
function reachesSharedAuth(
  name: string,
  bodies: Map<string, string>,
  seen = new Set<string>()
): boolean {
  const body = bodies.get(name);
  if (!body || seen.has(name)) return false;
  seen.add(name);
  if (body.includes(`${SHARED_AUTH}(`)) return true;
  return [...body.matchAll(/return\s+(?:await\s+)?(\w+)\(/g)].some((m) =>
    reachesSharedAuth(m[1], bodies, seen)
  );
}

function routeContractViolations(path: string, method: string, source: string | null): string[] {
  const file = `src/app${path}/route.ts`;
  if (source === null) return [`${file} does not exist`];

  const violations: string[] = [];
  const bodies = functionBodies(source);
  if (!new RegExp(`^export\\s+(?:async\\s+)?function\\s+${method}\\s*\\(`, 'm').test(source)) {
    violations.push(`${file} does not export ${method}`);
  }
  if (
    !new RegExp(`import\\s*\\{[^}]*\\b${SHARED_AUTH}\\b[^}]*\\}\\s*from\\s*'@/lib/cronAuth'`).test(
      source
    )
  ) {
    violations.push(`${file} does not import ${SHARED_AUTH} from @/lib/cronAuth`);
  } else if (!reachesSharedAuth(method, bodies)) {
    violations.push(`${file} ${method} handler never calls ${SHARED_AUTH}`);
  }
  return violations;
}

function readRoute(path: string): string | null {
  const file = join(repoRoot, `src/app${path}/route.ts`);
  return existsSync(file) ? readFileSync(file, 'utf8') : null;
}

describe('Cloud Scheduler → app route contract', () => {
  const scheduler = readFileSync(join(infraDir, 'scheduler.tf'), 'utf8');
  const compute = readFileSync(join(infraDir, 'compute.tf'), 'utf8');
  const routes = scheduledAppRoutes(scheduler);

  it('finds every app-targeted scheduler job', () => {
    const cronPaths = [...cronJobPaths(scheduler).values()];
    expect(cronPaths.length).toBeGreaterThan(0);
    expect(routes.map((route) => route.path)).toEqual(expect.arrayContaining(cronPaths));
  });

  it.each(routes)('$job: $method $path exists, exports the method and accepts OIDC', (route) => {
    expect(routeContractViolations(route.path, route.method, readRoute(route.path))).toEqual([]);
  });

  it('signs app-targeted jobs with the scheduler OIDC identity the web service verifies', () => {
    for (const job of schedulerJobs(scheduler)) {
      if (!/uri\s*=\s*"\$\{var\.app_origin\}/.test(job.body)) continue;
      expect(job.body, job.name).toMatch(
        /oidc_token\s*\{\s*service_account_email\s*=\s*google_service_account\.workload\["scheduler"\]\.email\s*audience\s*=\s*var\.app_origin\s*\}/
      );
    }
    expect(compute).toMatch(
      /name\s*=\s*"CRON_SCHEDULER_SERVICE_ACCOUNT"\s*value\s*=\s*google_service_account\.workload\["scheduler"\]\.email/
    );
    expect(compute).toMatch(/name\s*=\s*"CRON_OIDC_AUDIENCE"\s*value\s*=\s*var\.app_origin\b/);
  });

  describe('routeContractViolations', () => {
    const getOnly = `import { isCronOrSchedulerAuthorized } from '@/lib/cronAuth';
export async function GET(req: NextRequest) {
  if (!(await isCronOrSchedulerAuthorized(req))) return unauthorized();
  return ok();
}
`;

    it('flags a GET-only route the scheduler POSTs to (the failure #1904 fixed)', () => {
      expect(routeContractViolations('/api/cron/x', 'POST', getOnly)).toEqual([
        'src/app/api/cron/x/route.ts does not export POST',
        'src/app/api/cron/x/route.ts POST handler never calls isCronOrSchedulerAuthorized',
      ]);
    });

    it('accepts POST delegating to a GET that checks the shared helper', () => {
      const delegating = `${getOnly}
export async function POST(req: NextRequest) {
  return GET(req);
}
`;
      expect(routeContractViolations('/api/cron/x', 'POST', delegating)).toEqual([]);
    });

    it('flags a route that checks only CRON_SECRET, which rejects the OIDC token', () => {
      const secretOnly = `import { isCronRequestAuthorized } from '@/lib/cronAuth';
export async function POST(req: NextRequest) {
  if (!isCronRequestAuthorized(req)) return unauthorized();
  return ok();
}
`;
      expect(routeContractViolations('/api/cron/x', 'POST', secretOnly)).toEqual([
        'src/app/api/cron/x/route.ts does not import isCronOrSchedulerAuthorized from @/lib/cronAuth',
      ]);
    });

    it('flags a POST handler that never runs the auth check', () => {
      const unchecked = `import { isCronOrSchedulerAuthorized } from '@/lib/cronAuth';
export async function GET(req: NextRequest) {
  if (!(await isCronOrSchedulerAuthorized(req))) return unauthorized();
  return ok();
}
export async function POST() {
  return run();
}
`;
      expect(routeContractViolations('/api/cron/x', 'POST', unchecked)).toEqual([
        'src/app/api/cron/x/route.ts POST handler never calls isCronOrSchedulerAuthorized',
      ]);
    });

    it('flags a missing route file', () => {
      expect(routeContractViolations('/api/cron/gone', 'POST', null)).toEqual([
        'src/app/api/cron/gone/route.ts does not exist',
      ]);
    });
  });
});
