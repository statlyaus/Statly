const FORBIDDEN_ANCESTOR_TAGS = new Set([
  'SCRIPT',
  'STYLE',
  'NOSCRIPT',
  'TEXTAREA',
  'INPUT',
  'SELECT',
  'OPTION',
  'BUTTON',
  'CODE',
  'PRE',
]);

const BADGE_ATTR = 'data-statly-companion-badge';
const CARD_ATTR = 'data-statly-companion-card';
const CARD_ID = 'statly-companion-hover-card';

function normalizeFullName(name) {
  if (typeof name !== 'string') return '';
  return name
    .replace(/\p{Cc}/gu, ' ')
    .replace(/['’`]/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function buildNameRegexSource(normalizedFullName) {
  return normalizedFullName
    .split(' ')
    .filter(Boolean)
    .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/'/g, "['’`]"))
    .join('\\s+');
}

function formatAvailabilityTag(player) {
  if (player.availability === 'your-team') return 'Your team';
  if (player.availability === 'owned') {
    return player.ownerTeamName ? `Owned (${player.ownerTeamName})` : 'Owned';
  }
  if (player.availability === 'waivers') return 'Waivers';
  if (player.availability === 'free-agent') return 'FA';
  return null;
}

function formatSignedZ(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  const rounded = Number(value.toFixed(2));
  return `${rounded >= 0 ? '+' : ''}${rounded} Z`;
}

function formatPerGameValue(stat) {
  if (typeof stat?.perGame !== 'number' || !Number.isFinite(stat.perGame)) return null;
  const isPct =
    String(stat.shortLabel || '').endsWith('%') || String(stat.key || '').endsWith('Pct');
  const numText =
    Number.isInteger(stat.perGame) && !isPct
      ? String(stat.perGame)
      : String(Number(stat.perGame.toFixed(1)));
  return `${numText}${isPct ? '%' : ''}`;
}

function computeMatchupFitLine(player, matchup) {
  if (!matchup || matchup.status === 'SCHEDULED' || !Array.isArray(player?.categoryStats)) {
    return null;
  }
  const swingKeys = new Set(
    Array.isArray(matchup.swingCategories) ? matchup.swingCategories.map((c) => c.key) : []
  );
  const needByKey = new Map();
  for (const cat of Array.isArray(matchup.categories) ? matchup.categories : []) {
    if (cat.state === 'losing' || cat.state === 'tied') {
      needByKey.set(cat.key, cat.state);
    } else if (swingKeys.has(cat.key)) {
      needByKey.set(cat.key, 'swing');
    }
  }
  if (needByKey.size === 0) return null;

  const fits = player.categoryStats
    .filter((s) => typeof s.zScore === 'number' && s.zScore >= 0.35 && needByKey.has(s.key))
    .sort((a, b) => b.zScore - a.zScore)
    .slice(0, 3)
    .map((s) => `${s.shortLabel} (${needByKey.get(s.key)})`);

  return fits.length > 0 ? `R${matchup.round} matchup fit: ${fits.join(', ')}` : null;
}

function formatBadgeTitle(player, options) {
  const parts = ['Statly 9-Cat'];
  const summaryBits = [];
  if (typeof player.rank === 'number' && player.rank > 0) summaryBits.push(`#${player.rank}`);
  const overallZ = formatSignedZ(player.overallZ);
  if (overallZ) summaryBits.push(overallZ);
  if (typeof player.games === 'number' && player.games > 0) summaryBits.push(`${player.games} GP`);
  if (summaryBits.length > 0) parts.push(summaryBits.join(' · '));

  const clubPos = `${player.club || ''}${player.position ? ` (${player.position})` : ''}`.trim();
  if (clubPos) parts.push(clubPos);

  if (Array.isArray(player.categoryStats) && player.categoryStats.length > 0) {
    const statLine = player.categoryStats
      .slice(0, 4)
      .map((stat) => {
        const pg = formatPerGameValue(stat);
        const z = formatSignedZ(stat.zScore);
        return `${stat.shortLabel}${pg ? ` ${pg}` : ''}${z ? ` (${z})` : ''}`;
      })
      .join(', ');
    if (statLine) parts.push(statLine);
  }

  const fitLine = computeMatchupFitLine(player, options?.matchup);
  if (fitLine) parts.push(fitLine);
  return parts.join(' · ');
}

function formatBadgeText(player) {
  const parts = [];
  if (typeof player.rank === 'number' && player.rank > 0) {
    parts.push(`#${player.rank}`);
  } else {
    parts.push('9-Cat');
  }
  if (Array.isArray(player.topCategories) && player.topCategories.length > 0) {
    parts.push(player.topCategories.slice(0, 2).join(', '));
  }
  const avail = formatAvailabilityTag(player);
  if (avail) {
    parts.push(avail);
  }
  return parts.join(' · ');
}

function buildBadgeHref(origin, player, options) {
  const encodedPlayer = encodeURIComponent(player.id);
  if (options?.leagueId && ['free-agent', 'waivers'].includes(player.availability)) {
    return `${origin}/leagues/${encodeURIComponent(options.leagueId)}?tab=waivers&playerId=${encodedPlayer}`;
  }
  return `${origin}/players/${encodedPlayer}`;
}

function ensureHoverCard(doc) {
  let card = doc.getElementById(CARD_ID);
  if (card) return card;
  card = doc.createElement('div');
  card.id = CARD_ID;
  card.setAttribute(CARD_ATTR, '1');
  card.setAttribute('role', 'tooltip');
  card.hidden = true;
  card.style.cssText = [
    'position:fixed',
    'z-index:2147483646',
    'max-width:288px',
    'min-width:212px',
    'padding:10px 12px',
    'border-radius:8px',
    'border:1px solid #111111',
    'background:#ffffff',
    'color:#111111',
    'box-shadow:0 6px 20px rgba(17,17,17,0.16)',
    'font-family:system-ui,-apple-system,sans-serif',
    'font-size:12px',
    'line-height:1.4',
    'font-variant-numeric:tabular-nums',
    'pointer-events:none',
  ].join(';');
  if (doc.body) doc.body.appendChild(card);
  return card;
}

function showHoverCard(doc, badge, player, options) {
  const card = ensureHoverCard(doc);
  card.textContent = '';

  const head = doc.createElement('div');
  head.style.cssText = 'display:flex;justify-content:space-between;align-items:baseline;gap:8px';
  const nameEl = doc.createElement('strong');
  nameEl.style.fontSize = '13px';
  nameEl.textContent = player.name;
  head.appendChild(nameEl);

  const avail = formatAvailabilityTag(player);
  if (avail) {
    const availEl = doc.createElement('span');
    availEl.style.cssText = 'font-size:11px;font-weight:700;color:#55534e';
    availEl.textContent = avail;
    head.appendChild(availEl);
  }
  card.appendChild(head);

  const metaBits = [];
  if (player.position) metaBits.push(player.position);
  if (player.club) metaBits.push(player.club);
  if (typeof player.rank === 'number' && player.rank > 0) metaBits.push(`#${player.rank}`);
  const overallZ = formatSignedZ(player.overallZ);
  if (overallZ) metaBits.push(overallZ);
  if (typeof player.games === 'number' && player.games > 0) metaBits.push(`${player.games} GP`);
  if (metaBits.length > 0) {
    const meta = doc.createElement('div');
    meta.style.cssText = 'margin-top:2px;font-size:11px;font-weight:600;color:#55534e';
    meta.textContent = metaBits.join(' · ');
    card.appendChild(meta);
  }

  if (Array.isArray(player.categoryStats) && player.categoryStats.length > 0) {
    const grid = doc.createElement('div');
    grid.style.cssText = [
      'display:grid',
      'grid-template-columns:repeat(2,minmax(0,1fr))',
      'gap:3px 10px',
      'margin-top:6px',
      'padding-top:6px',
      'border-top:1px solid #c9c5bc',
      'font-size:11px',
    ].join(';');

    for (const stat of player.categoryStats) {
      const cell = doc.createElement('div');
      cell.style.cssText = 'display:flex;justify-content:space-between;gap:4px';
      const labelEl = doc.createElement('strong');
      labelEl.textContent = stat.shortLabel;
      const valEl = doc.createElement('span');
      const pg = formatPerGameValue(stat);
      const z = formatSignedZ(stat.zScore);
      valEl.textContent = [pg, z ? `(${z})` : null].filter(Boolean).join(' ');
      cell.append(labelEl, valEl);
      grid.appendChild(cell);
    }
    card.appendChild(grid);
  }

  const fitLine = computeMatchupFitLine(player, options?.matchup);
  if (fitLine) {
    const fitEl = doc.createElement('div');
    fitEl.style.cssText =
      'margin-top:6px;padding:4px 6px;border-radius:4px;background:#d9ddff;color:#111111;font-size:11px;font-weight:700';
    fitEl.textContent = fitLine;
    card.appendChild(fitEl);
  }

  const rect = badge.getBoundingClientRect();
  const win = doc.defaultView;
  const vw = win?.innerWidth || 1024;
  const vh = win?.innerHeight || 768;
  const left = Math.max(8, Math.min(rect.left, vw - 296));
  const top = rect.bottom + 6 + 180 > vh && rect.top > 190 ? rect.top - 176 : rect.bottom + 6;
  card.style.left = `${Math.round(left)}px`;
  card.style.top = `${Math.round(Math.max(8, top))}px`;
  card.hidden = false;
  badge.setAttribute('aria-describedby', CARD_ID);
}

function hideHoverCard(doc, badge) {
  const card = doc.getElementById(CARD_ID);
  if (card) card.hidden = true;
  badge?.removeAttribute('aria-describedby');
}

function createBadgeElement(doc, player, options) {
  const origin = String(options?.statlyOrigin || 'https://fantasy.statly.com.au').replace(
    /\/$/,
    ''
  );
  const badge = doc.createElement('a');
  badge.setAttribute(BADGE_ATTR, player.id);
  badge.href = buildBadgeHref(origin, player, options);
  badge.target = '_blank';
  badge.rel = 'noopener noreferrer';
  badge.textContent = formatBadgeText(player);
  badge.title = formatBadgeTitle(player, options);

  // Statly brand primitives: Sun (#ffc247) = Yours, Cobalt (#1a2cff) = Free Agent, Tint (#d9ddff) = Waivers, Stone (#e8e6e1) = Owned / Standard
  const isFreeAgent = player.availability === 'free-agent';
  const isYours = player.availability === 'your-team';
  const isWaivers = player.availability === 'waivers';
  const bg = isYours ? '#ffc247' : isFreeAgent ? '#1a2cff' : isWaivers ? '#d9ddff' : '#e8e6e1';
  const fg = isFreeAgent ? '#ffffff' : '#111111';
  const border = isFreeAgent ? '#1a2cff' : isWaivers ? '#1220c9' : '#111111';

  badge.style.cssText = [
    'display:inline-flex',
    'align-items:center',
    'margin-left:6px',
    'padding:1px 6px',
    'border-radius:4px',
    `border:1px solid ${border}`,
    `background:${bg}`,
    `color:${fg}`,
    'font-family:system-ui,-apple-system,sans-serif',
    'font-size:11px',
    'font-weight:700',
    'line-height:16px',
    'text-decoration:none',
    'vertical-align:middle',
    'white-space:nowrap',
  ].join(';');

  const onOpen = () => showHoverCard(doc, badge, player, options);
  const onClose = () => hideHoverCard(doc, badge);
  badge.addEventListener('mouseenter', onOpen);
  badge.addEventListener('mouseleave', onClose);
  badge.addEventListener('focus', onOpen);
  badge.addEventListener('blur', onClose);
  badge.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') onClose();
  });

  return badge;
}

function isInsideForbiddenAncestor(node, stopRoot) {
  let current = node.parentElement;
  while (current && current !== stopRoot.parentElement) {
    if (FORBIDDEN_ANCESTOR_TAGS.has(current.tagName)) return true;
    if (current.hasAttribute(BADGE_ATTR) || current.hasAttribute(CARD_ATTR)) return true;
    if (current.isContentEditable) return true;
    current = current.parentElement;
  }
  return false;
}

/** Names two or more players have. The page gives only a name, so a badge could be the wrong player's. */
function findSharedNames(players) {
  const idByName = new Map();
  const shared = new Set();
  for (const player of players) {
    const key = normalizeFullName(player?.name).toLowerCase();
    if (idByName.has(key) && idByName.get(key) !== player.id) shared.add(key);
    idByName.set(key, player?.id);
  }
  return shared;
}

/**
 * Scans `root` for full "First Last" AFL player names (requiring >= 2 tokens to avoid bare-surname
 * false positives) and appends idempotent, XSS-safe 9-Cat + league availability pills. A pill whose
 * name the page has since changed is removed first. `maxBadges` counts the pills already there.
 */
export function annotatePlayerBadgesInRoot(root, players, options = {}) {
  if (!root || !Array.isArray(players) || players.length === 0) return 0;
  const doc = root.ownerDocument || document;

  const playerByLowerName = new Map();
  const patternEntries = [];
  const sharedNames = findSharedNames(players);

  for (const player of players) {
    const clean = normalizeFullName(player?.name);
    if (!clean || clean.split(' ').length < 2) continue;
    const key = clean.toLowerCase();
    if (sharedNames.has(key)) continue;
    if (playerByLowerName.has(key)) continue;
    playerByLowerName.set(key, player);
    patternEntries.push({ length: clean.length, source: buildNameRegexSource(clean) });
  }

  if (patternEntries.length === 0) return 0;

  patternEntries.sort((a, b) => b.length - a.length);
  // Not before a hyphen and a letter: "Sam Taylor-Walker" is not Sam Taylor.
  const matcher = new RegExp(
    `\\b(${patternEntries.map((p) => p.source).join('|')})\\b(?![-‐‑]\\p{L})`,
    'giu'
  );

  const maxBadges = options.maxBadges ?? 1000;
  const textNodesIn = (within) => {
    const walker = doc.createTreeWalker(within, 4 /* NodeFilter.SHOW_TEXT */);
    const nodes = [];
    while (walker.nextNode()) {
      const node = walker.currentNode;
      if (node.nodeValue.trim().length >= 5 && !isInsideForbiddenAncestor(node, root)) {
        nodes.push(node);
      }
    }
    return nodes;
  };
  // Not matchAll: it copies this very long pattern for every text node, which made scans 30 times slower.
  const findNames = (text) => {
    const names = [];
    matcher.lastIndex = 0;
    for (let match = matcher.exec(text); match; match = matcher.exec(text)) {
      const player = playerByLowerName.get(normalizeFullName(match[1]).toLowerCase());
      if (player) names.push({ player, end: matcher.lastIndex });
    }
    return names;
  };
  /** The player a badge stands beside: the first in the link before it, or the name the text ends on. */
  const playerBefore = (badge) => {
    const before = badge.previousSibling;
    if (before?.nodeType === 3 /* Node.TEXT_NODE */) {
      const last = findNames(before.nodeValue).at(-1);
      return last?.end === before.nodeValue.length ? last.player : null;
    }
    if (before?.nodeType !== 1 || !before.matches('a')) return null;
    return textNodesIn(before).flatMap((node) => findNames(node.nodeValue))[0]?.player ?? null;
  };

  let badgeCount = 0;
  for (const badge of Array.from(root.querySelectorAll(`[${BADGE_ATTR}]`))) {
    if (String(playerBefore(badge)?.id) === badge.getAttribute(BADGE_ATTR)) {
      badgeCount += 1;
      continue;
    }
    // Its hover card would otherwise stay open: a removed badge gets no mouseleave.
    if (badge.hasAttribute('aria-describedby')) hideHoverCard(doc, badge);
    badge.remove();
  }

  const isBadge = (node) => node?.nodeType === 1 && node.hasAttribute(BADGE_ATTR);
  const seenLinks = new Set();
  const additions = [];
  for (const textNode of textNodesIn(root)) {
    const names = findNames(textNode.nodeValue);
    if (names.length === 0) continue;

    const link = textNode.parentElement.closest('a');
    if (link && root.contains(link)) {
      if (!seenLinks.has(link) && !isBadge(link.nextSibling)) {
        additions.push({ link, player: names[0].player });
      }
      seenLinks.add(link);
      continue;
    }
    for (const { player, end } of names) {
      if (end === textNode.nodeValue.length && isBadge(textNode.nextSibling)) continue;
      additions.push({ textNode, end, player });
    }
  }

  const added = additions.slice(0, Math.max(0, maxBadges - badgeCount));
  // Last first, so splitting a text node leaves the earlier names in it where they were found.
  for (const { link, textNode, end, player } of added.reverse()) {
    const badge = createBadgeElement(doc, player, options);
    if (link) {
      link.after(badge);
      continue;
    }
    if (end < textNode.nodeValue.length) textNode.splitText(end);
    textNode.after(badge);
  }
  return added.length;
}

export function removePlayerBadgesFromRoot(root) {
  if (!root || !root.querySelectorAll) return;
  for (const badge of Array.from(root.querySelectorAll(`[${BADGE_ATTR}]`))) {
    badge.remove();
  }
  for (const card of Array.from(root.querySelectorAll(`[${CARD_ATTR}]`))) {
    card.remove();
  }
  const docCard = root.ownerDocument?.getElementById?.(CARD_ID);
  if (docCard) docCard.remove();
}
