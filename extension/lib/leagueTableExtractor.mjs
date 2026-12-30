const HEADER_WORDS = new Set([
  'pos',
  'position',
  'rank',
  '#',
  'team',
  'team name',
  'club',
  'squad',
  'coach',
  'manager',
  'owner',
  'user',
  'played',
  'p',
  'w',
  'l',
  'd',
  'pts',
  'points',
  '%',
  'pct',
  'pf',
  'pa',
]);

const GENERIC_PAGE_TITLES = new Set([
  'ladder',
  'standings',
  'teams',
  'league',
  'afl fantasy',
  'afl fantasy draft',
  'supercoach',
  'supercoach draft',
  'ultimate footy',
  'keeper',
  'keeper fantasy',
  'keeper league',
]);

function cleanText(value) {
  if (typeof value !== 'string') return '';
  return value
    .replace(/\p{Cc}/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanLeagueTitle(rawTitle) {
  let text = cleanText(rawTitle);
  if (!text) return null;

  text = text
    .replace(
      /\s*[-–—|:]\s*(?:Ladder|Standings|Teams|League Home|AFL Fantasy(?:\s+Draft)?|SuperCoach(?:\s+Draft)?|Ultimate Footy|Keeper(?:\s+(?:Fantasy|League))?).*$/i,
      ''
    )
    .trim();

  if (text.length < 3 || GENERIC_PAGE_TITLES.has(text.toLowerCase())) {
    return null;
  }
  return text.slice(0, 50);
}

function extractDocumentLeagueName(doc) {
  const candidates = [
    ...Array.from(
      doc.querySelectorAll('h1, h2, [class*="league-name"], [class*="leagueTitle"]')
    ).map((el) => el.textContent || ''),
    doc.title || '',
  ];

  for (const raw of candidates) {
    const cleaned = cleanLeagueTitle(raw);
    if (cleaned) return cleaned;
  }
  return null;
}

function looksNumericStat(value) {
  return /^-?\d+(?:\.\d+)?%?$/.test(value) || /^\d+-\d+(?:-\d+)?$/.test(value);
}

function parseRankCell(value) {
  const match = /^#?(\d{1,2})[.)]?$/.exec(cleanText(value));
  if (!match) return null;
  const num = Number.parseInt(match[1], 10);
  return num >= 1 && num <= 20 ? num : null;
}

function extractStructuredTeamCell(cellEl) {
  if (!cellEl) return { teamName: '', coachName: null };
  const teamSub = cellEl.querySelector(
    '[class*="team-name"], [class*="teamName"], [class*="club-name"], a, strong'
  );
  const coachSub = cellEl.querySelector(
    '[class*="coach"], [class*="manager"], [class*="owner"], [class*="user"], small'
  );
  if (teamSub && coachSub && teamSub !== coachSub && !teamSub.contains(coachSub)) {
    return {
      teamName: cleanText(teamSub.textContent || ''),
      coachName: cleanText(coachSub.textContent || '') || null,
    };
  }

  // If a cell stacks two child blocks (`<div>Team</div><div>Coach</div>`) with no whitespace between tags
  const elementChildren = Array.from(cellEl.children || []).filter(
    (child) => cleanText(child.textContent || '').length > 0
  );
  if (elementChildren.length === 2) {
    const first = cleanText(elementChildren[0].textContent || '');
    const second = cleanText(elementChildren[1].textContent || '');
    if (first && second && !looksNumericStat(first) && !looksNumericStat(second)) {
      return { teamName: first, coachName: second };
    }
  }

  return { teamName: cleanText(cellEl.textContent || ''), coachName: null };
}

function extractFromTables(doc) {
  const tables = Array.from(doc.querySelectorAll('table'));
  let bestTeams = [];
  let bestScore = -Infinity;

  for (const table of tables) {
    const rows = Array.from(table.querySelectorAll('tr'));
    if (rows.length < 2) continue;

    let rankCol = -1;
    let teamCol = -1;
    let teamColSpan = 1;
    let coachCol = -1;

    const firstHeaderEls = Array.from(rows[0].querySelectorAll('th, td'));
    const firstCells = firstHeaderEls.map((c) => cleanText(c.textContent || '').toLowerCase());
    const headerHits = firstCells.filter((c) => HEADER_WORDS.has(c)).length;

    if (headerHits >= 2) {
      let colCursor = 0;
      for (const headerEl of firstHeaderEls) {
        const label = cleanText(headerEl.textContent || '').toLowerCase();
        const span = Math.max(1, Number(headerEl.colSpan) || 1);
        if (
          rankCol < 0 &&
          (label === 'pos' || label === 'rank' || label === '#' || label === 'position')
        ) {
          rankCol = colCursor;
        } else if (
          teamCol < 0 &&
          (label === 'team' || label === 'team name' || label === 'club' || label === 'squad')
        ) {
          teamCol = colCursor;
          teamColSpan = span;
        } else if (
          coachCol < 0 &&
          (label === 'coach' || label === 'manager' || label === 'owner' || label === 'user')
        ) {
          coachCol = colCursor;
        }
        colCursor += span;
      }
    }

    const startRow = headerHits >= 2 ? 1 : 0;
    const extracted = [];
    const seen = new Set();

    for (let r = startRow; r < rows.length && extracted.length < 20; r += 1) {
      const cellEls = Array.from(rows[r].querySelectorAll('td, th'));
      if (cellEls.length === 0) continue;
      const cells = cellEls.map((c) => cleanText(c.textContent || ''));

      let rank = rankCol >= 0 ? parseRankCell(cells[rankCol] || '') : parseRankCell(cells[0] || '');
      let teamName = '';
      let coachName = null;

      if (teamCol >= 0) {
        let targetCellEl = cellEls[teamCol];
        if (teamColSpan > 1 && (!cells[teamCol] || parseRankCell(cells[teamCol]) !== null)) {
          targetCellEl = cellEls[teamCol + 1] || targetCellEl;
        }
        const structured = extractStructuredTeamCell(targetCellEl);
        teamName = structured.teamName;
        coachName = structured.coachName;

        if (!coachName && coachCol >= 0) {
          const candidateCoach = cells[coachCol] || '';
          coachName = candidateCoach && !looksNumericStat(candidateCoach) ? candidateCoach : null;
        }
      } else {
        const nonNumericEls = cellEls.filter((el, idx) => {
          const text = cells[idx] || '';
          return (
            text &&
            !looksNumericStat(text) &&
            !(idx === 0 && rank !== null) &&
            !HEADER_WORDS.has(text.toLowerCase())
          );
        });
        const firstStructured = extractStructuredTeamCell(nonNumericEls[0]);
        teamName = firstStructured.teamName;
        coachName =
          firstStructured.coachName ||
          (nonNumericEls[1] ? cleanText(nonNumericEls[1].textContent || '') : null);
      }

      const strippedRank = /^#?(\d{1,2})\s*[.):-]\s+(.+)$/.exec(teamName);
      if (strippedRank) {
        const parsedR = Number.parseInt(strippedRank[1], 10);
        if (rank === null && parsedR >= 1 && parsedR <= 20) rank = parsedR;
        teamName = strippedRank[2].trim();
      }

      if (teamName.length < 3 || looksNumericStat(teamName)) continue;
      const lower = teamName.toLowerCase();
      if (seen.has(lower)) continue;
      seen.add(lower);

      if (coachName && (coachName.toLowerCase() === lower || looksNumericStat(coachName))) {
        coachName = null;
      }

      extracted.push({
        rank,
        teamName: teamName.slice(0, 30),
        coachName: coachName ? coachName.slice(0, 40) : null,
      });
    }

    // A ladder names a team column, and usually a rank or coach. Under 4 rows its headings count for
    // nothing, because a matchup table has them too. Row count settles a tie.
    let score = 0;
    if (extracted.length >= 4) {
      score = (teamCol >= 0 ? 2 : 0) + (rankCol >= 0 || coachCol >= 0 ? 1 : 0);
    }
    // A player list comes last. A ladder can name a player too, but after the team, and it then beats
    // only a table with no headings, because some player lists put the team first.
    const playerAt = firstCells.findIndex((label) => /^players?(?: name)?$/.test(label));
    const teamAt = firstCells.findIndex((label) => /^(?:team(?: name)?|squad)$/.test(label));
    if (playerAt >= 0) score = teamAt < 0 || playerAt < teamAt ? -1 : Math.min(score, 0.5);
    if (extracted.length < 2) score = -2;

    if (score > bestScore || (score === bestScore && extracted.length > bestTeams.length)) {
      bestTeams = extracted;
      bestScore = score;
    }
  }

  return bestTeams;
}

function extractFromCardRows(doc) {
  const rowSelectors = [
    '[class*="ladder-row"]',
    '[class*="ladderRow"]',
    '[class*="standing-row"]',
    '[class*="standingRow"]',
    '[class*="team-row"]',
    '[class*="teamRow"]',
    '[role="row"]',
    '[data-testid*="ladder"]',
    '[data-testid*="standings"]',
  ];

  for (const selector of rowSelectors) {
    const rawNodes = Array.from(doc.querySelectorAll(selector));
    const nodes = rawNodes.filter(
      (node) => !rawNodes.some((other) => other !== node && node.contains(other))
    );
    if (nodes.length < 2) continue;

    const extracted = [];
    const seen = new Set();

    for (const node of nodes) {
      if (extracted.length >= 20) break;
      if (node.querySelector('[role="columnheader"], th')) continue;

      const roleCells = Array.from(node.querySelectorAll('[role="gridcell"], [role="cell"]'));
      const rankEl = node.querySelector('[class*="rank"], [class*="pos"], [class*="position"]');
      const rank = rankEl
        ? parseRankCell(rankEl.textContent || '')
        : roleCells[0]
          ? parseRankCell(roleCells[0].textContent || '')
          : null;

      const teamEl = node.querySelector(
        '[class*="team-name"], [class*="teamName"], [class*="club-name"], a, strong'
      );
      const coachEl = node.querySelector(
        '[class*="coach"], [class*="manager"], [class*="owner"], [class*="user"], small'
      );

      let teamName = cleanText(teamEl ? teamEl.textContent || '' : '');
      let coachName =
        coachEl && coachEl !== teamEl && (!teamEl || !teamEl.contains(coachEl))
          ? cleanText(coachEl.textContent || '') || null
          : null;

      if ((!teamName || !coachName) && roleCells.length > 0) {
        const nonNumericCells = roleCells.filter((el, idx) => {
          const text = cleanText(el.textContent || '');
          return (
            text &&
            !looksNumericStat(text) &&
            !(idx === 0 && rank !== null) &&
            !HEADER_WORDS.has(text.toLowerCase())
          );
        });
        if (!teamName && nonNumericCells[0]) {
          const structured = extractStructuredTeamCell(nonNumericCells[0]);
          teamName = structured.teamName;
          coachName = coachName || structured.coachName;
        }
        if (!coachName && nonNumericCells[1]) {
          coachName = cleanText(nonNumericCells[1].textContent || '') || null;
        }
      }

      if (teamName.length < 3 || looksNumericStat(teamName)) continue;
      const lower = teamName.toLowerCase();
      if (HEADER_WORDS.has(lower) || seen.has(lower)) continue;
      seen.add(lower);

      if (coachName && (coachName.toLowerCase() === lower || looksNumericStat(coachName))) {
        coachName = null;
      }

      extracted.push({
        rank,
        teamName: teamName.slice(0, 30),
        coachName: coachName ? coachName.slice(0, 40) : null,
      });
    }

    if (extracted.length >= 2) {
      return extracted;
    }
  }

  return [];
}

export function extractLeagueFromDocument(doc) {
  if (!doc || !doc.querySelectorAll) {
    return { leagueName: null, teams: [] };
  }
  const leagueName = extractDocumentLeagueName(doc);
  const tableTeams = extractFromTables(doc);
  const teams = tableTeams.length >= 2 ? tableTeams : extractFromCardRows(doc);

  return {
    leagueName,
    teams,
  };
}

function encodeBase64UrlUtf8(text) {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function buildStatlyImportUrl(statlyOrigin, payload) {
  const origin = String(statlyOrigin || 'https://fantasy.statly.com.au').replace(/\/$/, '');
  const json = JSON.stringify({
    leagueName: payload?.leagueName ?? null,
    teams: Array.isArray(payload?.teams) ? payload.teams : [],
  });
  return `${origin}/leagues/new#import=${encodeBase64UrlUtf8(json)}`;
}
