import { buildStatlyImportUrl } from './lib/leagueTableExtractor.mjs';

const DEFAULT_STATLY_ORIGIN = 'https://fantasy.statly.com.au';
const ALLOWED_STATLY_ORIGINS = new Set(['https://fantasy.statly.com.au', 'http://localhost:3000']);
const CACHE_TTL_MS = 3 * 60 * 1000;

const CATEGORY_SHORT_LABELS = {
  goals: 'G',
  kicks: 'K',
  handballs: 'HB',
  disposals: 'D',
  marks: 'M',
  tackles: 'T',
  hitouts: 'HO',
  clearances: 'CL',
  inside50s: 'I50',
  rebound50s: 'R50',
  clangers: 'CG',
  contestedPossessions: 'CP',
  uncontestedPossessions: 'UP',
  freesFor: 'FF',
  freesAgainst: 'FA',
  onePercenters: '1%',
  goalAssists: 'GA',
  disposalEffPct: 'DE%',
  turnovers: 'TO',
  intercepts: 'ITC',
  metresGained: 'MG',
  contestedMarks: 'CM',
  effectiveDisposals: 'ED',
  scoreInvolvements: 'SI',
};

async function getPrefs() {
  const local = await chrome.storage.local.get({
    badgesEnabled: true,
    activeLeagueId: null,
    statlyOrigin: DEFAULT_STATLY_ORIGIN,
  });
  const origin = ALLOWED_STATLY_ORIGINS.has(local.statlyOrigin)
    ? local.statlyOrigin
    : DEFAULT_STATLY_ORIGIN;
  return {
    badgesEnabled: Boolean(local.badgesEnabled),
    activeLeagueId: typeof local.activeLeagueId === 'string' ? local.activeLeagueId : null,
    statlyOrigin: origin,
  };
}

async function getSessionAuth() {
  return chrome.storage.session.get({
    authHeader: null,
    signInExpired: false,
    cachedContext: null,
    cachedAt: 0,
    cachedLeagueKey: null,
  });
}

async function fetchPublicRankingsFallback(statlyOrigin) {
  const response = await fetch(`${statlyOrigin}/api/rankings?limit=0`, {
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) return [];
  const payload = await response.json().catch(() => null);
  const rows = Array.isArray(payload?.data?.players)
    ? payload.data.players
    : Array.isArray(payload?.players)
      ? payload.players
      : [];

  return rows.map((row) => {
    const categoriesObj =
      row?.categories && typeof row.categories === 'object' ? row.categories : {};
    const categoryStats = Object.entries(categoriesObj)
      .map(([key, val]) => ({
        key,
        shortLabel: CATEGORY_SHORT_LABELS[key] || key,
        perGame: typeof val?.perGame === 'number' ? Number(val.perGame.toFixed(2)) : null,
        zScore: typeof val?.zScore === 'number' ? Number(val.zScore.toFixed(2)) : null,
      }))
      .filter((item) => item.perGame !== null || item.zScore !== null);

    const topCategories = categoryStats
      .filter((item) => item.zScore !== null && item.zScore >= 0.35)
      .sort((a, b) => b.zScore - a.zScore)
      .slice(0, 2)
      .map((item) => item.shortLabel);

    return {
      id: row.playerId,
      name: row.playerName,
      club: row.team || '',
      position: row.position || '',
      games: typeof row.games === 'number' ? row.games : 0,
      rank: typeof row.rank === 'number' ? row.rank : null,
      overallZ: typeof row.overall === 'number' ? Number(row.overall.toFixed(2)) : null,
      topCategories,
      categoryStats,
      availability: null,
      ownerTeamName: null,
    };
  });
}

async function loadContextData({ forceRefresh = false } = {}) {
  const prefs = await getPrefs();
  const session = await getSessionAuth();
  const leagueKey = session.authHeader ? prefs.activeLeagueId || '' : '';
  const cacheKey = `${prefs.statlyOrigin}::${session.authHeader ? 'auth' : 'anon'}::${leagueKey}`;

  if (
    !forceRefresh &&
    session.cachedContext &&
    session.cachedLeagueKey === cacheKey &&
    Date.now() - Number(session.cachedAt || 0) < CACHE_TTL_MS
  ) {
    return {
      connected: Boolean(session.authHeader),
      problem: session.signInExpired ? 'expired' : null,
      cachedAt: Number(session.cachedAt || 0),
      prefs,
      context: session.cachedContext,
    };
  }

  let problem = session.signInExpired ? 'expired' : null;
  if (session.authHeader) {
    problem = 'unavailable';
    const leagueQuery = prefs.activeLeagueId
      ? `?leagueId=${encodeURIComponent(prefs.activeLeagueId)}`
      : '';
    const response = await fetch(`${prefs.statlyOrigin}/api/companion/context${leagueQuery}`, {
      headers: {
        Accept: 'application/json',
        Authorization: session.authHeader,
      },
    }).catch(() => null);

    if (response && response.status === 401) {
      problem = 'expired';
      await chrome.storage.session.set({ signInExpired: true });
      await chrome.storage.session.remove([
        'authHeader',
        'cachedContext',
        'cachedAt',
        'cachedLeagueKey',
      ]);
      await chrome.storage.local.set({ contextRevision: Date.now() });
    } else if (response && response.status === 403 && prefs.activeLeagueId) {
      await chrome.storage.local.set({ activeLeagueId: null });
      return loadContextData({ forceRefresh: true });
    } else if (response && response.ok) {
      const json = await response.json().catch(() => null);
      if (json?.success && json.data) {
        if (json.data.activeLeagueId && json.data.activeLeagueId !== prefs.activeLeagueId) {
          await chrome.storage.local.set({ activeLeagueId: json.data.activeLeagueId });
          prefs.activeLeagueId = json.data.activeLeagueId;
        }
        const now = Date.now();
        const refreshedKey = `${prefs.statlyOrigin}::auth::${prefs.activeLeagueId || ''}`;
        await chrome.storage.session.set({
          cachedContext: json.data,
          cachedAt: now,
          cachedLeagueKey: refreshedKey,
        });
        await chrome.storage.local.set({ contextRevision: now });
        return {
          connected: true,
          problem: null,
          cachedAt: now,
          prefs,
          context: json.data,
        };
      }
    }
  }

  const publicPlayers = await fetchPublicRankingsFallback(prefs.statlyOrigin).catch(() => []);
  const fallbackContext = {
    leagues: [],
    activeLeagueId: null,
    players: publicPlayers,
    matchup: null,
  };
  const now = problem !== 'unavailable' ? Date.now() : 0;
  // An outage is not kept, so the next look asks Statly again.
  if (problem !== 'unavailable') {
    await chrome.storage.session.set({
      cachedContext: fallbackContext,
      cachedAt: now,
      cachedLeagueKey: `${prefs.statlyOrigin}::anon::`,
    });
  }

  return {
    connected: problem === 'unavailable',
    problem,
    cachedAt: now,
    prefs,
    context: fallbackContext,
  };
}

async function runScreenshotFallbackImport() {
  const prefs = await getPrefs();
  const session = await getSessionAuth();
  if (!session.authHeader) {
    throw new Error('Connect your Statly account first to use AI screenshot import.');
  }

  const imageDataUrl = await chrome.tabs.captureVisibleTab({ format: 'jpeg', quality: 85 });
  const response = await fetch(`${prefs.statlyOrigin}/api/leagues/migration-screenshot`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: session.authHeader,
    },
    body: JSON.stringify({ imageDataUrl }),
  });

  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload?.success || !payload?.data) {
    throw new Error(
      payload?.error || 'Could not extract teams from that screenshot. Try copying the ladder text.'
    );
  }

  const teams = Array.isArray(payload.data.slots)
    ? payload.data.slots.map((slot) => ({
        rank: slot.prevFinishRank ?? null,
        teamName: slot.teamName,
        coachName: slot.placeholderCoach ?? null,
      }))
    : [];

  const targetUrl = buildStatlyImportUrl(prefs.statlyOrigin, {
    leagueName: payload.data.leagueName ?? null,
    teams,
  });
  await chrome.tabs.create({ url: targetUrl });
  return { teamCount: teams.length };
}

function getVerifiedSenderStatlyOrigin(sender) {
  if (!sender?.tab) return null;
  const rawUrl = sender.url || sender.tab.url || '';
  try {
    const origin = new URL(rawUrl).origin;
    return ALLOWED_STATLY_ORIGINS.has(origin) ? origin : null;
  } catch {
    return null;
  }
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  (async () => {
    if (sender?.id !== chrome.runtime.id) {
      sendResponse({ ok: false, error: 'Untrusted extension sender.' });
      return;
    }

    switch (message?.type) {
      case 'PAIR_STATLY_SESSION': {
        const verifiedOrigin = getVerifiedSenderStatlyOrigin(sender);
        if (!verifiedOrigin) {
          sendResponse({ ok: false, error: 'Pairing must originate from a Statly tab.' });
          return;
        }
        const authHeader = typeof message.authHeader === 'string' ? message.authHeader.trim() : '';
        if (!authHeader.startsWith('Bearer ')) {
          sendResponse({ ok: false, error: 'Invalid credential format.' });
          return;
        }
        await chrome.storage.session.set({
          authHeader,
          signInExpired: false,
          cachedContext: null,
          cachedAt: 0,
          cachedLeagueKey: null,
        });
        await chrome.storage.local.set({
          statlyOrigin: verifiedOrigin,
          contextRevision: Date.now(),
        });
        // Acknowledge immediately so /companion/connect never races a Cloud Run cold start.
        sendResponse({ ok: true });
        void loadContextData({ forceRefresh: true }).catch(() => undefined);
        return;
      }

      case 'GET_POPUP_STATE': {
        if (sender?.tab) {
          sendResponse({ ok: false, error: 'Forbidden sender.' });
          return;
        }
        const state = await loadContextData({ forceRefresh: Boolean(message.forceRefresh) });
        sendResponse({ ok: true, ...state });
        return;
      }

      case 'SET_ACTIVE_LEAGUE': {
        if (sender?.tab) {
          sendResponse({ ok: false, error: 'Forbidden sender.' });
          return;
        }
        const leagueId = typeof message.leagueId === 'string' ? message.leagueId : null;
        await chrome.storage.local.set({
          activeLeagueId: leagueId,
          contextRevision: Date.now(),
        });
        const state = await loadContextData({ forceRefresh: true });
        sendResponse({ ok: true, ...state });
        return;
      }

      case 'SET_BADGES_ENABLED': {
        if (sender?.tab) {
          sendResponse({ ok: false, error: 'Forbidden sender.' });
          return;
        }
        const badgesEnabled = Boolean(message.badgesEnabled);
        await chrome.storage.local.set({ badgesEnabled });
        sendResponse({ ok: true, badgesEnabled });
        return;
      }

      case 'DISCONNECT_SESSION': {
        if (sender?.tab) {
          sendResponse({ ok: false, error: 'Forbidden sender.' });
          return;
        }
        await chrome.storage.session.clear();
        await chrome.storage.local.set({
          activeLeagueId: null,
          contextRevision: Date.now(),
        });
        const state = await loadContextData({ forceRefresh: true });
        sendResponse({ ok: true, ...state });
        return;
      }

      case 'GET_BADGE_PLAYERS': {
        const prefs = await getPrefs();
        if (!prefs.badgesEnabled) {
          sendResponse({ ok: true, enabled: false, players: [] });
          return;
        }
        const state = await loadContextData();
        sendResponse({
          ok: true,
          enabled: true,
          statlyOrigin: state.prefs.statlyOrigin,
          leagueId: state.context.activeLeagueId,
          matchup: state.context.matchup || null,
          players: state.context.players || [],
        });
        return;
      }

      case 'SCREENSHOT_FALLBACK_IMPORT': {
        if (sender?.tab) {
          sendResponse({ ok: false, error: 'Forbidden sender.' });
          return;
        }
        const result = await runScreenshotFallbackImport();
        sendResponse({ ok: true, ...result });
        return;
      }

      default:
        sendResponse({ ok: false, error: 'Unknown action.' });
    }
  })().catch((error) => {
    sendResponse({
      ok: false,
      error: error instanceof Error ? error.message : 'Companion request failed.',
    });
  });

  return true;
});
