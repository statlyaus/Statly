import { buildStatlyImportUrl, extractLeagueFromDocument } from './lib/leagueTableExtractor.mjs';

export function formatSyncTimestamp(cachedAt, nowMs = Date.now()) {
  if (typeof cachedAt !== 'number' || !Number.isFinite(cachedAt) || cachedAt <= 0) {
    return 'Not synced yet';
  }
  const elapsedMinutes = Math.max(0, Math.floor((nowMs - cachedAt) / 60_000));
  if (elapsedMinutes < 1) return 'Updated just now';
  if (elapsedMinutes < 60) return `Updated ${elapsedMinutes}m ago`;
  return `Updated ${Math.floor(elapsedMinutes / 60)}h ago`;
}

export function buildActiveLeagueQuickLinks(statlyOrigin, leagueId) {
  const origin = String(statlyOrigin || 'https://fantasy.statly.com.au').replace(/\/$/, '');
  const encodedId = encodeURIComponent(leagueId);
  return [
    { label: 'My Team', href: `${origin}/leagues/${encodedId}?tab=lineup` },
    { label: 'Waivers', href: `${origin}/leagues/${encodedId}?tab=waivers` },
    { label: 'Draft', href: `${origin}/leagues/${encodedId}?tab=draft` },
    { label: 'Rankings', href: `${origin}/rankings` },
  ];
}

export async function initCompanionPopup(
  doc = document,
  chromeApi = globalThis.chrome,
  nowFn = Date.now
) {
  const connectBtn = doc.getElementById('connectBtn');
  const refreshBtn = doc.getElementById('refreshBtn');
  const syncStatus = doc.getElementById('syncStatus');
  const connectionSubtitle = doc.getElementById('connectionSubtitle');
  const leagueSection = doc.getElementById('leagueSection');
  const leagueSelect = doc.getElementById('leagueSelect');
  const quickLinksEl = doc.getElementById('quickLinks');
  const matchupBadge = doc.getElementById('matchupBadge');
  const matchupBody = doc.getElementById('matchupBody');
  const importDomBtn = doc.getElementById('importDomBtn');
  const importScreenshotBtn = doc.getElementById('importScreenshotBtn');
  const importStatus = doc.getElementById('importStatus');
  const badgesToggle = doc.getElementById('badgesToggle');

  let currentState = {
    connected: false,
    problem: null,
    cachedAt: 0,
    prefs: {
      statlyOrigin: 'https://fantasy.statly.com.au',
      badgesEnabled: true,
      activeLeagueId: null,
    },
    context: {
      leagues: [],
      activeLeagueId: null,
      matchup: null,
    },
  };

  function sendMessage(payload) {
    return new Promise((resolve) => {
      chromeApi.runtime.sendMessage(payload, (response) => {
        if (chromeApi.runtime.lastError) {
          resolve({ ok: false, error: chromeApi.runtime.lastError.message });
          return;
        }
        resolve(response || { ok: false });
      });
    });
  }

  function setImportNotice(message, isError = false) {
    if (!message) {
      importStatus.hidden = true;
      importStatus.textContent = '';
      importStatus.classList.remove('status-error');
      return;
    }
    importStatus.hidden = false;
    importStatus.textContent = message;
    importStatus.classList.toggle('status-error', isError);
  }

  function renderQuickLinks(leagueId, statlyOrigin) {
    if (!quickLinksEl) return;
    quickLinksEl.textContent = '';
    if (!leagueId) return;
    for (const item of buildActiveLeagueQuickLinks(statlyOrigin, leagueId)) {
      const link = doc.createElement('a');
      link.className = 'quick-link';
      link.href = item.href;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = item.label;
      quickLinksEl.appendChild(link);
    }
  }

  function renderMatchup(matchup, leagueId, statlyOrigin) {
    matchupBody.textContent = '';
    matchupBadge.classList.remove('badge-live');

    if (currentState.problem === 'unavailable') {
      matchupBadge.textContent = 'No answer';
      matchupBody.textContent =
        'Statly did not answer, so your league is missing here. You are still connected. Press Refresh in a minute.';
      return;
    }

    if (currentState.problem === 'expired') {
      matchupBadge.textContent = 'Not linked';
      matchupBody.textContent =
        'Your connection ran out, which it does after about an hour. Press Connect to link your account again.';
      return;
    }

    if (!currentState.connected) {
      matchupBadge.textContent = 'Not linked';
      matchupBody.textContent =
        'Connect your Statly account to see live weekend H2H category scores and your league’s free agents.';
      return;
    }

    if (!currentState.context.leagues?.length) {
      matchupBadge.textContent = 'No league';
      matchupBody.textContent =
        'You are not in a league yet. Create or join one on Statly, then press Refresh. Until then, player badges use the Statly Standard 9-Cat categories.';
      return;
    }

    const { matchupState, matchupRound } = currentState.context;
    if (!matchup && (matchupState === 'bye' || matchupState === 'not-playing')) {
      const isBye = matchupState === 'bye';
      matchupBadge.textContent = `R${matchupRound} · ${isBye ? 'Bye' : 'No matchup'}`;
      matchupBody.textContent = `You have ${isBye ? 'a bye' : 'no opponent'} in round ${matchupRound}. Player badges are still using your league’s categories.`;
      return;
    }

    if (!matchup) {
      matchupBadge.textContent = 'Pre-season';
      matchupBody.textContent =
        'No active H2H round yet. Player badges across FootyWire, Wheelo Ratings, AFL.com.au, and Keeper Fantasy are using your league’s categories.';
      return;
    }

    const statusLabel =
      matchup.status === 'LIVE' ? 'Live' : matchup.status === 'FINAL' ? 'Final' : 'Scheduled';
    const statusText = matchup.provisional
      ? `R${matchup.round} · ${statusLabel} · Provisional`
      : `R${matchup.round} · ${statusLabel}`;
    matchupBadge.textContent = statusText;
    if (matchup.status === 'LIVE') {
      matchupBadge.classList.add('badge-live');
    }

    const scoreline = doc.createElement('div');
    scoreline.className = 'scoreline';

    const teamsSpan = doc.createElement('div');
    teamsSpan.className = 'score-teams';
    teamsSpan.textContent = `${matchup.myTeamName} vs ${matchup.opponentTeamName}`;

    const numsSpan = doc.createElement('div');
    numsSpan.className = 'score-numbers';
    numsSpan.textContent = `${matchup.wins}\u2013${matchup.losses}\u2013${matchup.draws}`;

    scoreline.append(teamsSpan, numsSpan);
    matchupBody.appendChild(scoreline);

    if (Array.isArray(matchup.swingCategories) && matchup.swingCategories.length > 0) {
      const ul = doc.createElement('ul');
      ul.className = 'swing-list';
      for (const cat of matchup.swingCategories) {
        const li = doc.createElement('li');
        li.className = 'swing-item';

        const left = doc.createElement('strong');
        left.textContent = `${cat.shortLabel} (${cat.state})`;

        const right = doc.createElement('span');
        const marginPrefix = typeof cat.margin === 'number' && cat.margin > 0 ? '+' : '';
        right.textContent =
          typeof cat.margin === 'number'
            ? `${cat.myValue} vs ${cat.opponentValue} (${marginPrefix}${cat.margin})`
            : `${cat.myValue ?? '\u2013'} vs ${cat.opponentValue ?? '\u2013'}`;

        li.append(left, right);
        ul.appendChild(li);
      }
      matchupBody.appendChild(ul);
    }

    if (leagueId) {
      const link = doc.createElement('a');
      link.className = 'matchup-link';
      link.href = `${statlyOrigin}/leagues/${encodeURIComponent(leagueId)}?tab=matchups`;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = 'Open full matchup on Statly';
      matchupBody.appendChild(link);
    }
  }

  function renderPopup() {
    const { connected, prefs, context, cachedAt, problem } = currentState;
    badgesToggle.checked = Boolean(prefs.badgesEnabled);
    if (syncStatus) {
      syncStatus.textContent =
        problem === 'unavailable' ? 'Statly unavailable' : formatSyncTimestamp(cachedAt, nowFn());
    }

    if (connected) {
      const count = Array.isArray(context.leagues) ? context.leagues.length : 0;
      connectionSubtitle.textContent =
        count > 0 ? `Connected · ${count} ${count === 1 ? 'league' : 'leagues'}` : 'Connected';
      connectBtn.textContent = 'Disconnect';
    } else {
      connectionSubtitle.textContent = 'Statly Standard 9-Cat';
      connectBtn.textContent = 'Connect';
    }

    const leagues = Array.isArray(context.leagues) ? context.leagues : [];
    if (connected && leagues.length > 0) {
      leagueSection.hidden = false;
      leagueSelect.textContent = '';
      for (const league of leagues) {
        const opt = doc.createElement('option');
        opt.value = league.id;
        opt.textContent = `${league.name} (${league.presetName || `${league.categories.length}-Cat`})`;
        if (league.id === context.activeLeagueId) opt.selected = true;
        leagueSelect.appendChild(opt);
      }
      renderQuickLinks(context.activeLeagueId, prefs.statlyOrigin);
    } else {
      leagueSection.hidden = true;
      renderQuickLinks(null, prefs.statlyOrigin);
    }

    renderMatchup(context.matchup, context.activeLeagueId, prefs.statlyOrigin);
  }

  connectBtn.addEventListener('click', async () => {
    if (currentState.connected) {
      const next = await sendMessage({ type: 'DISCONNECT_SESSION' });
      if (next?.ok) {
        currentState = next;
        renderPopup();
      }
      return;
    }
    await chromeApi.tabs.create({ url: `${currentState.prefs.statlyOrigin}/companion/connect` });
    globalThis.close?.();
  });

  refreshBtn?.addEventListener('click', async () => {
    refreshBtn.disabled = true;
    if (syncStatus) syncStatus.textContent = 'Refreshing…';
    try {
      const next = await sendMessage({ type: 'GET_POPUP_STATE', forceRefresh: true });
      if (next?.ok) {
        currentState = next;
      }
      renderPopup();
    } finally {
      refreshBtn.disabled = false;
    }
  });

  leagueSelect.addEventListener('change', async () => {
    const next = await sendMessage({
      type: 'SET_ACTIVE_LEAGUE',
      leagueId: leagueSelect.value,
    });
    if (next?.ok) {
      currentState = next;
      renderPopup();
    }
  });

  badgesToggle.addEventListener('change', async () => {
    await sendMessage({
      type: 'SET_BADGES_ENABLED',
      badgesEnabled: badgesToggle.checked,
    });
    currentState.prefs.badgesEnabled = badgesToggle.checked;
  });

  importDomBtn.addEventListener('click', async () => {
    setImportNotice('Scanning visible ladder or team list…');
    importDomBtn.disabled = true;
    importScreenshotBtn.hidden = true;

    try {
      const [activeTab] = await chromeApi.tabs.query({ active: true, currentWindow: true });
      if (!activeTab?.id) {
        setImportNotice('Open your fantasy league tab first, then try again.', true);
        return;
      }

      const results = await chromeApi.scripting.executeScript({
        target: { tabId: activeTab.id },
        func: () => ({
          title: document.title || '',
          bodyHtml: document.body ? document.body.innerHTML.slice(0, 800_000) : '',
        }),
      });

      const snapshot = results?.[0]?.result;
      const parsedDoc = new DOMParser().parseFromString(snapshot?.bodyHtml || '', 'text/html');
      if (snapshot?.title) parsedDoc.title = snapshot.title;

      const extracted = extractLeagueFromDocument(parsedDoc);
      if (!extracted.teams || extracted.teams.length < 2) {
        if (currentState.connected) {
          importScreenshotBtn.hidden = false;
          setImportNotice(
            'Could not find a plain HTML ladder table on this page. Click "Use screenshot parser" to read the visible screen with AI.',
            true
          );
        } else {
          setImportNotice(
            'Could not find a ladder table on this page. Open your league standings table, or connect Statly to use screenshot import.',
            true
          );
        }
        return;
      }

      const targetUrl = buildStatlyImportUrl(currentState.prefs.statlyOrigin, extracted);
      await chromeApi.tabs.create({ url: targetUrl });
      globalThis.close?.();
    } catch {
      setImportNotice(
        'Chrome cannot read this browser tab. Open your Keeper Fantasy, AFL Fantasy, SuperCoach, or Ultimate Footy league page and try again.',
        true
      );
    } finally {
      importDomBtn.disabled = false;
    }
  });

  importScreenshotBtn.addEventListener('click', async () => {
    importScreenshotBtn.disabled = true;
    setImportNotice('Capturing visible ladder and parsing teams…');
    const res = await sendMessage({ type: 'SCREENSHOT_FALLBACK_IMPORT' });
    importScreenshotBtn.disabled = false;
    if (!res?.ok) {
      setImportNotice(res?.error || 'Screenshot import failed.', true);
      return;
    }
    globalThis.close?.();
  });

  const initial = await sendMessage({ type: 'GET_POPUP_STATE' });
  if (initial?.ok) {
    currentState = initial;
  }
  renderPopup();
}

if (
  typeof document !== 'undefined' &&
  document.getElementById('connectBtn') &&
  globalThis.chrome?.runtime?.sendMessage
) {
  void initCompanionPopup();
}
