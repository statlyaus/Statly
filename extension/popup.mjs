import { buildStatlyImportUrl, extractLeagueFromDocument } from './lib/leagueTableExtractor.mjs';

const connectBtn = document.getElementById('connectBtn');
const connectionSubtitle = document.getElementById('connectionSubtitle');
const leagueSection = document.getElementById('leagueSection');
const leagueSelect = document.getElementById('leagueSelect');
const matchupBadge = document.getElementById('matchupBadge');
const matchupBody = document.getElementById('matchupBody');
const importDomBtn = document.getElementById('importDomBtn');
const importScreenshotBtn = document.getElementById('importScreenshotBtn');
const importStatus = document.getElementById('importStatus');
const badgesToggle = document.getElementById('badgesToggle');

let currentState = {
  connected: false,
  problem: null,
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
    chrome.runtime.sendMessage(payload, (response) => {
      if (chrome.runtime.lastError) {
        resolve({ ok: false, error: chrome.runtime.lastError.message });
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

function renderMatchup(matchup, leagueId, statlyOrigin) {
  matchupBody.textContent = '';
  matchupBadge.classList.remove('badge-live');

  if (currentState.problem === 'unavailable') {
    matchupBadge.textContent = 'No answer';
    matchupBody.textContent =
      'Statly did not answer, so your league is missing here. You are still connected. Open this again in a minute.';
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

  if (!matchup) {
    matchupBadge.textContent = 'Pre-season';
    matchupBody.textContent =
      'No active H2H round yet. Player badges on FootyWire and AFL.com.au are using your league’s categories.';
    return;
  }

  const statusText = matchup.provisional
    ? `R${matchup.round} · ${matchup.status} · Provisional`
    : `R${matchup.round} · ${matchup.status}`;
  matchupBadge.textContent = statusText;
  if (matchup.status === 'LIVE') {
    matchupBadge.classList.add('badge-live');
  }

  const scoreline = document.createElement('div');
  scoreline.className = 'scoreline';

  const teamsSpan = document.createElement('div');
  teamsSpan.className = 'score-teams';
  teamsSpan.textContent = `${matchup.myTeamName} vs ${matchup.opponentTeamName}`;

  const numsSpan = document.createElement('div');
  numsSpan.className = 'score-numbers';
  numsSpan.textContent = `${matchup.wins}-${matchup.losses}-${matchup.draws}`;

  scoreline.append(teamsSpan, numsSpan);
  matchupBody.appendChild(scoreline);

  if (Array.isArray(matchup.swingCategories) && matchup.swingCategories.length > 0) {
    const ul = document.createElement('ul');
    ul.className = 'swing-list';
    for (const cat of matchup.swingCategories) {
      const li = document.createElement('li');
      li.className = 'swing-item';

      const left = document.createElement('strong');
      left.textContent = `${cat.shortLabel} (${cat.state})`;

      const right = document.createElement('span');
      const marginPrefix = typeof cat.margin === 'number' && cat.margin > 0 ? '+' : '';
      right.textContent =
        typeof cat.margin === 'number'
          ? `${cat.myValue} vs ${cat.opponentValue} (${marginPrefix}${cat.margin})`
          : `${cat.myValue ?? '-'} vs ${cat.opponentValue ?? '-'}`;

      li.append(left, right);
      ul.appendChild(li);
    }
    matchupBody.appendChild(ul);
  }

  if (leagueId) {
    const link = document.createElement('a');
    link.className = 'matchup-link';
    link.href = `${statlyOrigin}/leagues/${encodeURIComponent(leagueId)}?tab=matchups`;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = 'Open full matchup on Statly';
    matchupBody.appendChild(link);
  }
}

function renderPopup() {
  const { connected, prefs, context } = currentState;
  badgesToggle.checked = Boolean(prefs.badgesEnabled);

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
      const opt = document.createElement('option');
      opt.value = league.id;
      opt.textContent = `${league.name} (${league.presetName || `${league.categories.length}-Cat`})`;
      if (league.id === context.activeLeagueId) opt.selected = true;
      leagueSelect.appendChild(opt);
    }
  } else {
    leagueSection.hidden = true;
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
  await chrome.tabs.create({ url: `${currentState.prefs.statlyOrigin}/companion/connect` });
  window.close();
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
    const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!activeTab?.id) {
      setImportNotice('Open your fantasy league tab first, then try again.', true);
      return;
    }

    const results = await chrome.scripting.executeScript({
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
    await chrome.tabs.create({ url: targetUrl });
    window.close();
  } catch {
    setImportNotice(
      'Chrome cannot read this browser tab. Open your AFL Fantasy, SuperCoach, or Ultimate Footy league page and try again.',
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
  window.close();
});

(async () => {
  const initial = await sendMessage({ type: 'GET_POPUP_STATE' });
  if (initial?.ok) {
    currentState = initial;
  }
  renderPopup();
})();
