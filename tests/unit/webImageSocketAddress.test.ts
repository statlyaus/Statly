import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(path, 'utf8');

// Next.js compiles NEXT_PUBLIC_ values into the browser bundle, so an address set only on the running
// container never reaches a browser. The live draft room was unreachable for that reason.
describe('draft room address in the web image', () => {
  it('is required before the Next.js build runs', () => {
    const dockerfile = read('Dockerfile');
    const refusal = dockerfile.indexOf('RUN : "${NEXT_PUBLIC_SOCKET_URL:?');

    expect(refusal).toBeGreaterThan(dockerfile.indexOf('ARG NEXT_PUBLIC_SOCKET_URL'));
    expect(refusal).toBeLessThan(dockerfile.indexOf('RUN npm run build'));
  });

  it('is read from the live web service and passed to the production build', () => {
    const workflow = read('.github/workflows/deploy-fantasy-gcp.yml');
    const lookup = workflow.indexOf('gcloud run services describe statly-fantasy-web');

    expect(lookup).toBeGreaterThan(-1);
    expect(lookup).toBeLessThan(workflow.indexOf('gcloud builds submit'));
    expect(workflow).toContain('                  "NEXT_PUBLIC_SOCKET_URL",\n');
  });
});

describe('GIPHY key in the web image', () => {
  it('reaches the production build, so league chat can show its GIF button', () => {
    const dockerfile = read('Dockerfile');
    const argument = dockerfile.indexOf('ARG NEXT_PUBLIC_GIPHY_WEB_SDK_KEY');
    expect(argument).toBeGreaterThan(-1);
    expect(argument).toBeLessThan(dockerfile.indexOf('RUN npm run build'));

    const workflow = read('.github/workflows/deploy-fantasy-gcp.yml');
    expect(workflow).toContain(
      'NEXT_PUBLIC_GIPHY_WEB_SDK_KEY: ${{ vars.NEXT_PUBLIC_GIPHY_WEB_SDK_KEY }}'
    );
    expect(workflow).toContain('                  "NEXT_PUBLIC_GIPHY_WEB_SDK_KEY",\n');
  });
});
