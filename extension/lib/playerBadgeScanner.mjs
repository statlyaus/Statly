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
const SCANNED_PARENT_ATTR = 'data-statly-companion-annotated';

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
  badge.title = `Statly 9-Cat${player.club ? ` · ${player.club}` : ''}${player.position ? ` (${player.position})` : ''}`;

  // Statly brand primitives: Sun (#ffc247) = Yours (ink text), Cobalt (#1a2cff) = Free Agent (white text), Stone (#e8e6e1) = Owned / Standard
  const isFreeAgent = player.availability === 'free-agent';
  const isYours = player.availability === 'your-team';
  const bg = isYours ? '#ffc247' : isFreeAgent ? '#1a2cff' : '#e8e6e1';
  const fg = isFreeAgent ? '#ffffff' : '#111111';
  const border = isFreeAgent ? '#1a2cff' : '#111111';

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

  return badge;
}

function isInsideForbiddenAncestor(node, stopRoot) {
  let current = node.parentElement;
  while (current && current !== stopRoot.parentElement) {
    if (FORBIDDEN_ANCESTOR_TAGS.has(current.tagName)) return true;
    if (current.hasAttribute(BADGE_ATTR) || current.hasAttribute(SCANNED_PARENT_ATTR)) return true;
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
 * false positives) and appends idempotent, XSS-safe 9-Cat + league availability pills.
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
  const matcher = new RegExp(`\\b(${patternEntries.map((p) => p.source).join('|')})\\b`, 'i');

  const maxBadges = options.maxBadges ?? 250;
  const walker = doc.createTreeWalker(root, 4 /* NodeFilter.SHOW_TEXT */);
  const candidates = [];

  let current = walker.nextNode();
  while (current) {
    const text = current.nodeValue || '';
    if (text.trim().length >= 5 && !isInsideForbiddenAncestor(current, root)) {
      const match = matcher.exec(text);
      if (match) {
        const matchedPlayer = playerByLowerName.get(normalizeFullName(match[1]).toLowerCase());
        if (matchedPlayer) {
          candidates.push({
            textNode: current,
            matchIndex: match.index,
            matchText: match[1],
            player: matchedPlayer,
          });
        }
      }
    }
    current = walker.nextNode();
  }

  let injected = 0;
  for (const item of candidates) {
    if (injected >= maxBadges) break;
    const parent = item.textNode.parentElement;
    if (!parent || parent.hasAttribute(SCANNED_PARENT_ATTR)) continue;

    const badge = createBadgeElement(doc, item.player, options);

    const enclosingLink = parent.closest('a');
    if (enclosingLink && root.contains(enclosingLink)) {
      if (
        enclosingLink.nextElementSibling &&
        enclosingLink.nextElementSibling.hasAttribute(BADGE_ATTR)
      ) {
        continue;
      }
      enclosingLink.setAttribute(SCANNED_PARENT_ATTR, '1');
      enclosingLink.insertAdjacentElement('afterend', badge);
      injected += 1;
      continue;
    }

    const fullText = item.textNode.nodeValue || '';
    const splitAt = item.matchIndex + item.matchText.length;
    const afterText = fullText.slice(splitAt);
    item.textNode.nodeValue = fullText.slice(0, splitAt);
    parent.setAttribute(SCANNED_PARENT_ATTR, '1');

    const afterNode = afterText ? doc.createTextNode(afterText) : null;
    if (item.textNode.nextSibling) {
      parent.insertBefore(badge, item.textNode.nextSibling);
      if (afterNode) parent.insertBefore(afterNode, badge.nextSibling);
    } else {
      parent.appendChild(badge);
      if (afterNode) parent.appendChild(afterNode);
    }
    injected += 1;
  }

  return injected;
}

export function removePlayerBadgesFromRoot(root) {
  if (!root || !root.querySelectorAll) return;
  for (const badge of Array.from(root.querySelectorAll(`[${BADGE_ATTR}]`))) {
    badge.remove();
  }
  for (const annotated of Array.from(root.querySelectorAll(`[${SCANNED_PARENT_ATTR}]`))) {
    annotated.removeAttribute(SCANNED_PARENT_ATTR);
  }
}
