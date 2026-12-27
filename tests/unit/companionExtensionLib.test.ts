// cspell:words Bazza Bontempelli Brien Daicos Lachie Reilly Tommo Wheelo zerohanger keeperfantasy
// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

import { decodeMigrationImportHash } from '@/lib/leagues/migrationImportHash';

import manifest from '../../extension/manifest.json';
import {
  buildStatlyImportUrl,
  extractLeagueFromDocument,
} from '../../extension/lib/leagueTableExtractor.mjs';
import {
  annotatePlayerBadgesInRoot,
  removePlayerBadgesFromRoot,
} from '../../extension/lib/playerBadgeScanner.mjs';
import { initCompanionPopup } from '../../extension/popup.mjs';

describe('companion extension manifest host coverage', () => {
  it('injects 9-cat player badges across FootyWire, AFL.com.au, DFS Australia, FanFooty, Wheelo Ratings, Zero Hanger, and Keeper Fantasy', () => {
    const badgeScript = manifest.content_scripts.find((entry) =>
      entry.js.includes('content-afl-badges.js')
    );
    const scannerResource = manifest.web_accessible_resources.find((entry) =>
      entry.resources.includes('lib/playerBadgeScanner.mjs')
    );
    const expectedPatterns = [
      'https://*.footywire.com/*',
      'https://*.afl.com.au/*',
      'https://*.dfsaustralia.com/*',
      'https://*.fanfooty.com.au/*',
      'https://*.wheeloratings.com/*',
      'https://*.zerohanger.com/*',
      'https://*.keeperfantasy.com/*',
    ];

    expect(badgeScript?.matches).toEqual(expect.arrayContaining(expectedPatterns));
    expect(scannerResource?.matches).toEqual(expect.arrayContaining(expectedPatterns));
  });
});

describe('companion extension leagueTableExtractor', () => {
  it('extracts league name, ranks, team names, and coach names from HTML ladder tables and round-trips #import hash URLs', () => {
    const doc = document.implementation.createHTMLDocument('Bayside Keeper League - Ladder');
    doc.body.innerHTML = `
      <h1>Bayside Keeper League - Ladder</h1>
      <table>
        <thead>
          <tr><th>Pos</th><th>Team</th><th>Coach</th><th>W</th><th>Pts</th></tr>
        </thead>
        <tbody>
          <tr><td>1</td><td>Daicos &amp; Chill</td><td>Lachie</td><td>18</td><td>72</td></tr>
          <tr><td>2</td><td>Bontempelli FC</td><td>Bazza</td><td>15</td><td>60</td></tr>
          <tr><td>3</td><td>Spoon Collectors</td><td>Tommo</td><td>4</td><td>16</td></tr>
        </tbody>
      </table>
    `;

    const extracted = extractLeagueFromDocument(doc);
    expect(extracted).toEqual({
      leagueName: 'Bayside Keeper League',
      teams: [
        { rank: 1, teamName: 'Daicos & Chill', coachName: 'Lachie' },
        { rank: 2, teamName: 'Bontempelli FC', coachName: 'Bazza' },
        { rank: 3, teamName: 'Spoon Collectors', coachName: 'Tommo' },
      ],
    });

    const url = new URL(buildStatlyImportUrl('https://fantasy.statly.com.au', extracted));
    expect(url.origin + url.pathname).toBe('https://fantasy.statly.com.au/leagues/new');
    const decoded = decodeMigrationImportHash(url.hash);
    expect(decoded?.leagueName).toBe('Bayside Keeper League');
    expect(decoded?.slots[0]).toMatchObject({
      teamName: 'Daicos & Chill',
      placeholderCoach: 'Lachie',
      prevFinishRank: 1,
      legacyBadge: 'REIGNING_PREMIER',
    });
    expect(decoded?.slots[2]).toMatchObject({
      teamName: 'Spoon Collectors',
      legacyBadge: 'WOODEN_SPOON',
    });
  });

  it('extracts div/card-based ladder rows from modern SPA fantasy platforms', () => {
    const doc = document.implementation.createHTMLDocument('SuperCoach Draft');
    doc.body.innerHTML = `
      <h2>Friday Night Footy Draft | SuperCoach</h2>
      <div class="ladder-list">
        <div class="ladder-row">
          <span class="rank">1</span>
          <div class="team-name">Daicos &amp; Chill</div>
          <div class="coach-name">Lachie</div>
          <span class="pts">1950</span>
        </div>
        <div class="ladder-row">
          <span class="rank">2</span>
          <div class="team-name">Bontempelli FC</div>
          <div class="coach-name">Bazza</div>
          <span class="pts">1820</span>
        </div>
      </div>
    `;

    const extracted = extractLeagueFromDocument(doc);
    expect(extracted).toEqual({
      leagueName: 'Friday Night Footy Draft',
      teams: [
        { rank: 1, teamName: 'Daicos & Chill', coachName: 'Lachie' },
        { rank: 2, teamName: 'Bontempelli FC', coachName: 'Bazza' },
      ],
    });
  });

  it('handles colspan headers and stacked team/coach elements inside a single table cell', () => {
    const doc = document.implementation.createHTMLDocument('Ultimate Footy Ladder');
    doc.body.innerHTML = `
      <h1>Peninsula Ultimate Footy - Standings</h1>
      <table>
        <thead>
          <tr><th>Pos</th><th colspan="2">Team</th><th>W</th><th>Pts</th></tr>
        </thead>
        <tbody>
          <tr>
            <td>1</td>
            <td><img alt="" /></td>
            <td><a class="team-name">Daicos &amp; Chill</a><div class="coach">Lachie</div></td>
            <td>16</td>
            <td>64</td>
          </tr>
          <tr>
            <td>2</td>
            <td><img alt="" /></td>
            <td><a class="team-name">Bontempelli FC</a><div class="coach">Bazza</div></td>
            <td>14</td>
            <td>56</td>
          </tr>
        </tbody>
      </table>
    `;

    expect(extractLeagueFromDocument(doc)).toEqual({
      leagueName: 'Peninsula Ultimate Footy',
      teams: [
        { rank: 1, teamName: 'Daicos & Chill', coachName: 'Lachie' },
        { rank: 2, teamName: 'Bontempelli FC', coachName: 'Bazza' },
      ],
    });
  });

  it('strips Keeper Fantasy page suffixes and extracts ARIA role="row" and data-testid SPA grids while skipping header rows', () => {
    const roleDoc = document.implementation.createHTMLDocument('Bayside Dynasty - Keeper Fantasy');
    roleDoc.body.innerHTML = `
      <h1>Bayside Dynasty - Keeper Fantasy</h1>
      <div role="grid" data-testid="ladder-container">
        <div role="row">
          <span role="columnheader">Pos</span>
          <span role="columnheader">Team</span>
          <span role="columnheader">Coach</span>
        </div>
        <div role="row" data-testid="ladder-item-1">
          <div role="gridcell">1</div>
          <div role="gridcell"><a>Daicos &amp; Chill</a></div>
          <div role="gridcell">Lachie</div>
          <div role="gridcell">68</div>
        </div>
        <div role="row" data-testid="ladder-item-2">
          <div role="gridcell">2</div>
          <div role="gridcell"><a>Bontempelli FC</a></div>
          <div role="gridcell">Bazza</div>
          <div role="gridcell">60</div>
        </div>
      </div>
    `;

    expect(extractLeagueFromDocument(roleDoc)).toEqual({
      leagueName: 'Bayside Dynasty',
      teams: [
        { rank: 1, teamName: 'Daicos & Chill', coachName: 'Lachie' },
        { rank: 2, teamName: 'Bontempelli FC', coachName: 'Bazza' },
      ],
    });

    const testIdDoc = document.implementation.createHTMLDocument('Keeper Fantasy');
    testIdDoc.body.innerHTML = `
      <h2>Yarra Valley Keeper | Keeper</h2>
      <section data-testid="standings-wrapper">
        <div data-testid="standings-entry">
          <span class="pos">1</span>
          <strong>Daicos &amp; Chill</strong>
          <small>Lachie</small>
        </div>
        <div data-testid="standings-entry">
          <span class="pos">2</span>
          <strong>Spoon Collectors</strong>
          <small>Tommo</small>
        </div>
      </section>
    `;

    expect(extractLeagueFromDocument(testIdDoc)).toEqual({
      leagueName: 'Yarra Valley Keeper',
      teams: [
        { rank: 1, teamName: 'Daicos & Chill', coachName: 'Lachie' },
        { rank: 2, teamName: 'Spoon Collectors', coachName: 'Tommo' },
      ],
    });
  });
});

describe('companion extension playerBadgeScanner', () => {
  const SAMPLE_PLAYERS = [
    {
      id: 'p-daicos',
      name: 'Nick Daicos',
      club: 'Collingwood',
      position: 'DEF/MID',
      games: 18,
      rank: 1,
      overallZ: 11.4,
      topCategories: ['MG', 'DE%'],
      categoryStats: [
        { key: 'metresGained', shortLabel: 'MG', perGame: 560, zScore: 2.1 },
        { key: 'disposalEffPct', shortLabel: 'DE%', perGame: 81.4, zScore: 1.5 },
      ],
      availability: 'your-team',
      ownerTeamName: 'Daicos & Chill',
    },
    {
      id: 'p-taylor',
      name: 'Sam Taylor',
      club: 'GWS',
      position: 'DEF',
      games: 15,
      rank: 14,
      overallZ: 6.2,
      topCategories: ['ITC', 'CM'],
      categoryStats: [
        { key: 'intercepts', shortLabel: 'ITC', perGame: 9.2, zScore: 2.4 },
        { key: 'contestedMarks', shortLabel: 'CM', perGame: 2.7, zScore: 1.8 },
      ],
      availability: 'free-agent',
      ownerTeamName: null,
    },
    {
      id: 'p-king',
      name: 'Max King',
      club: 'St Kilda',
      position: 'FWD',
      games: 12,
      rank: 45,
      overallZ: 2.1,
      topCategories: ['G', 'CM'],
      categoryStats: [
        { key: 'goals', shortLabel: 'G', perGame: 2.4, zScore: 1.4 },
        { key: 'contestedMarks', shortLabel: 'CM', perGame: 2.1, zScore: 1.1 },
      ],
      availability: 'owned',
      ownerTeamName: 'Bontempelli FC',
    },
    {
      id: 'p-obrien',
      name: "Reilly O'Brien",
      club: 'Adelaide',
      position: 'RUC',
      games: 18,
      rank: 19,
      overallZ: 5.4,
      topCategories: ['HO', 'CM'],
      categoryStats: [
        { key: 'hitouts', shortLabel: 'HO', perGame: 36.2, zScore: 2.3 },
        { key: 'contestedMarks', shortLabel: 'CM', perGame: 1.9, zScore: 0.9 },
      ],
      availability: 'free-agent',
      ownerTeamName: null,
    },
  ];

  it('badges a player on waivers with Statly Tint, and nobody whose name two players share', () => {
    const doc = document.implementation.createHTMLDocument('Players');
    doc.body.innerHTML = '<p>Sam Taylor</p><p>Max King</p>';
    const [, taylor, king] = SAMPLE_PLAYERS;
    annotatePlayerBadgesInRoot(doc.body, [
      { ...taylor, availability: 'waivers' },
      king,
      { ...king, id: 'p-king-2', club: 'Gold Coast', availability: 'free-agent' },
    ]);

    const badges = doc.body.querySelectorAll<HTMLAnchorElement>('[data-statly-companion-badge]');
    expect(badges).toHaveLength(1);
    expect(badges[0]?.textContent).toContain('Waivers');
    expect(badges[0]?.style.background).toBe('rgb(217, 221, 255)');
  });

  it('renders an accessible XSS-safe hover and focus card with overall Z, games played, per-game category stats, and live H2H matchup fit', () => {
    const doc = document.implementation.createHTMLDocument('Wheelo Stats');
    doc.body.innerHTML = '<p><a href="/player/sam-taylor">Sam Taylor</a></p>';

    annotatePlayerBadgesInRoot(doc.body, SAMPLE_PLAYERS, {
      statlyOrigin: 'https://fantasy.statly.com.au',
      leagueId: 'league-1',
      matchup: {
        round: 5,
        status: 'LIVE',
        categories: [
          { key: 'intercepts', shortLabel: 'ITC', state: 'losing' },
          { key: 'contestedMarks', shortLabel: 'CM', state: 'tied' },
        ],
        swingCategories: [{ key: 'contestedMarks', shortLabel: 'CM', state: 'tied' }],
      },
    });

    const badge = doc.body.querySelector<HTMLAnchorElement>('[data-statly-companion-badge]');
    expect(badge).not.toBeNull();
    expect(badge?.title).toContain('+6.2 Z');
    expect(badge?.title).toContain('15 GP');

    // Keyboard focus opens the tooltip card and links aria-describedby
    badge!.dispatchEvent(new FocusEvent('focus'));
    const card = doc.body.querySelector<HTMLElement>('[data-statly-companion-card]');
    expect(card).not.toBeNull();
    expect(card?.hidden).toBe(false);
    expect(badge?.getAttribute('aria-describedby')).toBe(card?.id);
    expect(card?.textContent).toContain('Sam Taylor');
    expect(card?.textContent).toContain('#14');
    expect(card?.textContent).toContain('+6.2 Z');
    expect(card?.textContent).toContain('15 GP');
    expect(card?.textContent).toContain('ITC');
    expect(card?.textContent).toContain('9.2');
    expect(card?.textContent).toContain('+2.4 Z');
    expect(card?.textContent).toContain('R5 matchup fit: ITC (losing), CM (tied)');

    // Escape closes the card cleanly, and removePlayerBadgesFromRoot deletes the card element
    badge!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(card?.hidden).toBe(true);

    removePlayerBadgesFromRoot(doc.body);
    expect(doc.body.querySelector('[data-statly-companion-card]')).toBeNull();
  });

  it('injects idempotent 9-cat and availability badges next to full AFL player names (including curly apostrophes and line wraps) while skipping controls, scripts, and bare surnames', () => {
    const doc = document.implementation.createHTMLDocument('FootyWire Stats');
    doc.body.innerHTML = `
      <table>
        <tr><td><a href="/pp-collingwood--nick-daicos">Nick Daicos</a></td><td>34 disposals</td></tr>
        <tr><td>Sam
          Taylor</td><td>11 intercepts</td></tr>
        <tr><td>Reilly O’Brien</td><td>41 hitouts</td></tr>
      </table>
      <p>King kicked three goals, while <button type="button">Nick Daicos</button> is inside a button.</p>
      <script>const player = "Nick Daicos";</script>
    `;

    const firstCount = annotatePlayerBadgesInRoot(doc.body, SAMPLE_PLAYERS, {
      statlyOrigin: 'https://fantasy.statly.com.au',
      leagueId: 'league-1',
    });
    expect(firstCount).toBe(3);

    const badges = doc.body.querySelectorAll<HTMLAnchorElement>('[data-statly-companion-badge]');
    expect(badges).toHaveLength(3);
    expect(badges[0]?.textContent).toContain('#1');
    expect(badges[0]?.textContent).toContain('MG, DE%');
    expect(badges[0]?.textContent).toContain('Your team');
    expect(badges[0]?.href).toBe('https://fantasy.statly.com.au/players/p-daicos');
    expect(badges[1]?.textContent).toContain('#14');
    expect(badges[1]?.textContent).toContain('ITC, CM');
    expect(badges[1]?.textContent).toContain('FA');
    expect(badges[1]?.href).toBe(
      'https://fantasy.statly.com.au/leagues/league-1?tab=waivers&playerId=p-taylor'
    );
    expect(badges[2]?.textContent).toContain('#19');
    expect(badges[2]?.textContent).toContain('HO, CM');

    // Re-running on dynamic DOM mutations must be idempotent (0 duplicate badges added)
    const secondCount = annotatePlayerBadgesInRoot(doc.body, SAMPLE_PLAYERS, {
      statlyOrigin: 'https://fantasy.statly.com.au',
      leagueId: 'league-1',
    });
    expect(secondCount).toBe(0);
    expect(doc.body.querySelectorAll('[data-statly-companion-badge]')).toHaveLength(3);

    // Toggling badges off removes all injected badges cleanly
    removePlayerBadgesFromRoot(doc.body);
    expect(doc.body.querySelectorAll('[data-statly-companion-badge]')).toHaveLength(0);
  });
});

describe('companion extension popup control hub', () => {
  it('renders en-dash live H2H scorelines, Statly Red live badge CSS, active-league quick links, sync timestamp, and manual forceRefresh', async () => {
    const popupHtml = readFileSync(resolve(__dirname, '../../extension/popup.html'), 'utf8');
    const popupCss = readFileSync(resolve(__dirname, '../../extension/popup.css'), 'utf8');

    // Style guide: Live uses Red (#c81e1e / --danger) with white text (--paper), never Sun; zero em dashes in UI copy
    expect(popupCss).toMatch(/\.badge-live\s*\{[^}]*background:\s*var\(--danger\)/);
    expect(popupCss).toMatch(/\.badge-live\s*\{[^}]*color:\s*var\(--paper\)/);
    expect(popupHtml).not.toContain('—');
    expect(popupHtml).toContain('Keeper Fantasy');
    expect(popupHtml).toContain('Wheelo Ratings');
    expect(popupHtml).toContain('Zero Hanger');

    const parsedPopup = new DOMParser().parseFromString(popupHtml, 'text/html');
    document.body.innerHTML = parsedPopup.body.innerHTML;

    const now = 1_750_000_120_000;
    const sendMessage = vi
      .fn()
      .mockImplementationOnce((_msg, cb) => {
        cb({
          ok: true,
          connected: true,
          problem: null,
          cachedAt: now - 2 * 60_000,
          prefs: {
            statlyOrigin: 'https://fantasy.statly.com.au',
            badgesEnabled: true,
            activeLeagueId: 'league-1',
          },
          context: {
            leagues: [
              {
                id: 'league-1',
                name: 'Bayside 9-Cat',
                presetName: 'Statly Standard',
                categories: ['goals', 'tackles'],
              },
            ],
            activeLeagueId: 'league-1',
            matchup: {
              round: 5,
              status: 'LIVE',
              provisional: true,
              myTeamName: 'Daicos & Chill',
              opponentTeamName: 'Bontempelli FC',
              wins: 5,
              losses: 3,
              draws: 1,
              swingCategories: [
                {
                  key: 'clearances',
                  shortLabel: 'CL',
                  state: 'losing',
                  myValue: 40,
                  opponentValue: 42,
                  margin: -2,
                },
              ],
            },
          },
        });
      })
      .mockImplementationOnce((_msg, cb) => {
        cb({
          ok: true,
          connected: true,
          problem: null,
          cachedAt: now,
          prefs: {
            statlyOrigin: 'https://fantasy.statly.com.au',
            badgesEnabled: true,
            activeLeagueId: 'league-1',
          },
          context: {
            leagues: [
              {
                id: 'league-1',
                name: 'Bayside 9-Cat',
                presetName: 'Statly Standard',
                categories: ['goals', 'tackles'],
              },
            ],
            activeLeagueId: 'league-1',
            matchup: {
              round: 5,
              status: 'LIVE',
              provisional: false,
              myTeamName: 'Daicos & Chill',
              opponentTeamName: 'Bontempelli FC',
              wins: 6,
              losses: 2,
              draws: 1,
              swingCategories: [],
            },
          },
        });
      });

    const fakeChrome = {
      runtime: { lastError: null, sendMessage },
      tabs: { create: vi.fn(), query: vi.fn() },
      scripting: { executeScript: vi.fn() },
    };

    await initCompanionPopup(document, fakeChrome, () => now);

    // En-dash scoreline ("5–3–1"), live badge class, and 2m relative sync label
    expect(document.querySelector('.score-numbers')?.textContent).toBe('5–3–1');
    expect(document.getElementById('matchupBadge')?.classList.contains('badge-live')).toBe(true);
    expect(document.getElementById('syncStatus')?.textContent).toBe('Updated 2m ago');

    // Quick links for active league
    const quickLinks = Array.from(
      document.querySelectorAll<HTMLAnchorElement>('#quickLinks a')
    ).map((a) => ({ label: a.textContent?.trim(), href: a.href }));
    expect(quickLinks).toEqual([
      {
        label: 'My Team',
        href: 'https://fantasy.statly.com.au/leagues/league-1?tab=lineup',
      },
      {
        label: 'Waivers',
        href: 'https://fantasy.statly.com.au/leagues/league-1?tab=waivers',
      },
      {
        label: 'Draft',
        href: 'https://fantasy.statly.com.au/leagues/league-1?tab=draft',
      },
      {
        label: 'Rankings',
        href: 'https://fantasy.statly.com.au/rankings',
      },
    ]);

    // Clicking Refresh sends forceRefresh: true and updates scoreline + sync timestamp
    const refreshBtn = document.getElementById('refreshBtn') as HTMLButtonElement;
    expect(refreshBtn).not.toBeNull();
    refreshBtn.click();
    await vi.waitFor(() => {
      expect(sendMessage).toHaveBeenCalledWith(
        { type: 'GET_POPUP_STATE', forceRefresh: true },
        expect.any(Function)
      );
      expect(document.querySelector('.score-numbers')?.textContent).toBe('6–2–1');
      expect(document.getElementById('syncStatus')?.textContent).toBe('Updated just now');
    });
  });
});
