// cspell:words Bazza Bontempelli Brien Daicos Lachie Reilly Tommo
// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';

import { decodeMigrationImportHash } from '@/lib/leagues/migrationImportHash';

import {
  buildStatlyImportUrl,
  extractLeagueFromDocument,
} from '../../extension/lib/leagueTableExtractor.mjs';
import {
  annotatePlayerBadgesInRoot,
  removePlayerBadgesFromRoot,
} from '../../extension/lib/playerBadgeScanner.mjs';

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
});

describe('companion extension playerBadgeScanner', () => {
  const SAMPLE_PLAYERS = [
    {
      id: 'p-daicos',
      name: 'Nick Daicos',
      club: 'Collingwood',
      position: 'DEF/MID',
      rank: 1,
      overallZ: 11.4,
      topCategories: ['MG', 'DE%'],
      availability: 'your-team',
      ownerTeamName: 'Daicos & Chill',
    },
    {
      id: 'p-taylor',
      name: 'Sam Taylor',
      club: 'GWS',
      position: 'DEF',
      rank: 14,
      overallZ: 6.2,
      topCategories: ['ITC', 'CM'],
      availability: 'free-agent',
      ownerTeamName: null,
    },
    {
      id: 'p-king',
      name: 'Max King',
      club: 'St Kilda',
      position: 'FWD',
      rank: 45,
      overallZ: 2.1,
      topCategories: ['G', 'CM'],
      availability: 'owned',
      ownerTeamName: 'Bontempelli FC',
    },
    {
      id: 'p-obrien',
      name: "Reilly O'Brien",
      club: 'Adelaide',
      position: 'RUC',
      rank: 19,
      overallZ: 5.4,
      topCategories: ['HO', 'CM'],
      availability: 'free-agent',
      ownerTeamName: null,
    },
  ];

  it('badges a player on waivers, and nobody whose name two players share', () => {
    const doc = document.implementation.createHTMLDocument('Players');
    doc.body.innerHTML = '<p>Sam Taylor</p><p>Max King</p>';
    const [, taylor, king] = SAMPLE_PLAYERS;
    annotatePlayerBadgesInRoot(doc.body, [
      { ...taylor, availability: 'waivers' },
      king,
      { ...king, id: 'p-king-2', club: 'Gold Coast', availability: 'free-agent' },
    ]);

    const badges = doc.body.querySelectorAll('[data-statly-companion-badge]');
    expect(badges).toHaveLength(1);
    expect(badges[0]?.textContent).toContain('Waivers');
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
