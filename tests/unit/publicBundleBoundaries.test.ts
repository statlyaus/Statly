import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const REPO_ROOT = process.cwd();

describe('public client bundle boundaries', () => {
  it('lazy-loads PlayerChart dynamically instead of statically importing chart.js in PlayerDetail', () => {
    const content = fs.readFileSync(
      path.join(REPO_ROOT, 'src/components/players/PlayerDetail.tsx'),
      'utf8'
    );

    expect(content).not.toMatch(/^import\s+PlayerChart\s+from\s+['"]\.\/PlayerChart['"]/m);
    expect(content).toMatch(/dynamic\(\(\)\s*=>\s*import\(['"]\.\/PlayerChart['"]\)/);
  });

  // Each of these was on every signed-in page's first download. A plain import puts it back.
  it.each([
    'navigation/MainNavigation',
    'tipping/TippingAppShell',
    'league/LeagueTabNav',
    'draft/DraftTradesExplorerFilters',
  ])('loads the menus in %s after the page works', (component) => {
    const content = fs.readFileSync(
      path.join(REPO_ROOT, `src/components/${component}.tsx`),
      'utf8'
    );
    expect(content).not.toMatch(
      /from '[^']*(@headlessui\/react|\/AccountMenu|\/NavDropdown|\/LeagueTabOverflowMenu|\/DraftTradesClubFilter)'/
    );
  });

  it.each([
    ['src/contexts/AuthContext.tsx', 'firebase/auth'],
    ['src/contexts/AuthContext.tsx', '@/lib/firebase/clientAuth'],
    ['src/lib/authenticatedFetch.ts', '@/lib/firebase/clientAuth'],
    ['src/providers/SocketProvider.tsx', '@/lib/firebase/clientAuth'],
    ['src/providers/SocketProvider.tsx', 'socket.io-client'],
    ['src/lib/aflTradeIntelligence/statlyGrade.ts', '@/types/aflTradeIntelligence'],
    ['src/lib/aflTradeIntelligence/statlyGrade.ts', 'zod'],
  ])('%s imports only types from %s', (file, library) => {
    const content = fs.readFileSync(path.join(REPO_ROOT, file), 'utf8');
    const imports = content.match(/^import [^;]*;/gm) ?? [];
    const runtime = imports.filter(
      (line) => line.endsWith(`from '${library}';`) && !line.startsWith('import type ')
    );
    expect(runtime).toEqual([]);
  });

  it('downloads Firebase Auth with the sign-in form, so a pop-up opens on the tap', () => {
    const content = fs.readFileSync(
      path.join(REPO_ROOT, 'src/components/auth/useAuthForm.ts'),
      'utf8'
    );
    expect(content).toContain("import '@/lib/firebase/clientAuthSdk';");
  });
});
