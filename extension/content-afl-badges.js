// Content script for FootyWire, AFL.com.au, DFS Australia, FanFooty, Wheelo Ratings, Zero Hanger, and Keeper Fantasy.
(async () => {
  let scannerModule = null;
  let cachedPlayers = [];
  let badgeOptions = {
    statlyOrigin: 'https://fantasy.statly.com.au',
    leagueId: null,
    matchup: null,
  };
  let badgesEnabled = true;
  let debounceTimer = null;
  let latestAsk = 0;

  async function ensureScanner() {
    if (!scannerModule) {
      scannerModule = await import(chrome.runtime.getURL('lib/playerBadgeScanner.mjs'));
    }
    return scannerModule;
  }

  const observer = new MutationObserver(() => {
    if (!badgesEnabled || cachedPlayers.length === 0 || !scannerModule) return;
    // A pending scan is left to run: a page that never stops changing would put it off for ever.
    debounceTimer ??= setTimeout(() => {
      debounceTimer = null;
      scan();
    }, 450);
  });

  function scan() {
    if (!document.body || !badgesEnabled || cachedPlayers.length === 0) return;
    scannerModule.annotatePlayerBadgesInRoot(document.body, cachedPlayers, badgeOptions);
    // Drops the changes this scan just made, so badges never set off another scan.
    observer.takeRecords();
  }

  async function refreshAndScan() {
    const ask = ++latestAsk;
    const scanner = await ensureScanner();
    chrome.runtime.sendMessage({ type: 'GET_BADGE_PLAYERS' }, (response) => {
      if (chrome.runtime.lastError || !response?.ok) return;
      // A slow answer can be for a league or account the user has since left.
      if (ask !== latestAsk) return;
      badgesEnabled = Boolean(response.enabled);
      if (!badgesEnabled) {
        scanner.removePlayerBadgesFromRoot(document.body);
        return;
      }
      cachedPlayers = Array.isArray(response.players) ? response.players : [];
      badgeOptions = {
        statlyOrigin: response.statlyOrigin || 'https://fantasy.statly.com.au',
        leagueId: response.leagueId || null,
        matchup: response.matchup || null,
      };
      scan();
    });
  }

  await refreshAndScan();

  if (document.body) {
    observer.observe(document.body, {
      childList: true,
      characterData: true,
      subtree: true,
    });
  }

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (
      areaName === 'local' &&
      (changes.badgesEnabled || changes.activeLeagueId || changes.contextRevision)
    ) {
      // Taking badges off changes the page, which sets off a scan. It must not find the old players.
      cachedPlayers = [];
      if (scannerModule && document.body) {
        scannerModule.removePlayerBadgesFromRoot(document.body);
      }
      void refreshAndScan();
    }
  });
})();
