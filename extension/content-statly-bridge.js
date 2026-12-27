// Isolated content script running only on Statly origins to complete explicit user pairing on /companion/connect.
window.addEventListener('message', (event) => {
  if (event.source !== window || event.origin !== window.location.origin) return;
  const data = event.data;
  if (!data || typeof data !== 'object' || data.type !== 'STATLY_COMPANION_PAIR') return;
  if (typeof data.authHeader !== 'string' || !data.authHeader.startsWith('Bearer ')) return;

  chrome.runtime.sendMessage(
    {
      type: 'PAIR_STATLY_SESSION',
      authHeader: data.authHeader,
    },
    (response) => {
      const runtimeErr = chrome.runtime.lastError?.message;
      if (runtimeErr || !response?.ok) {
        window.postMessage(
          {
            type: 'STATLY_COMPANION_ERROR',
            error: runtimeErr || response?.error || 'Could not pair with Statly Companion.',
          },
          window.location.origin
        );
        return;
      }
      window.postMessage({ type: 'STATLY_COMPANION_CONNECTED' }, window.location.origin);
    }
  );
});
