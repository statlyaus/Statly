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

  async function ensureScanner() {
    if (!scannerModule) {
      scannerModule = await import(chrome.runtime.getURL('lib/playerBadgeScanner.mjs'));
    }
    return scannerModule;
  }

  async function refreshAndScan() {
    const scanner = await ensureScanner();
    chrome.runtime.sendMessage({ type: 'GET_BADGE_PLAYERS' }, (response) => {
      if (chrome.runtime.lastError || !response?.ok) return;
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
      if (document.body && cachedPlayers.length > 0) {
        scanner.annotatePlayerBadgesInRoot(document.body, cachedPlayers, badgeOptions);
      }
    });
  }

  await refreshAndScan();

  const observer = new MutationObserver(() => {
    if (!badgesEnabled || cachedPlayers.length === 0 || !scannerModule) return;
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      if (document.body && badgesEnabled) {
        scannerModule.annotatePlayerBadgesInRoot(document.body, cachedPlayers, badgeOptions);
      }
    }, 450);
  });

  if (document.body) {
    observer.observe(document.body, { childList: true, subtree: true });
  }

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (
      areaName === 'local' &&
      (changes.badgesEnabled || changes.activeLeagueId || changes.contextRevision)
    ) {
      if (scannerModule && document.body) {
        scannerModule.removePlayerBadgesFromRoot(document.body);
      }
      void refreshAndScan();
    }
  });
})();
