// cspell:words Daicos
// @vitest-environment jsdom
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type Changes = Record<string, { newValue: unknown }>;
type Reply = Record<string, unknown> & {
  ok: boolean;
  problem?: string | null;
  connected?: boolean;
  players?: { id: string }[];
  leagueId?: string | null;
  context?: { players: { id: string }[]; activeLeagueId: string | null };
};
type OnMessage = (
  message: unknown,
  sender: unknown,
  sendResponse: (reply: Reply) => void
) => boolean;

/** An in-memory `chrome` that both the real background worker and the content script run against. */
function fakeChrome() {
  const onMessage: OnMessage[] = [];
  const onChanged: ((changes: Changes, area: string) => void)[] = [];
  const area = (name: string) => {
    let data: Record<string, unknown> = {};
    return {
      get: async (defaults: Record<string, unknown>) => {
        const found = { ...defaults };
        for (const key of Object.keys(defaults)) if (key in data) found[key] = data[key];
        return found;
      },
      set: async (values: Record<string, unknown>) => {
        const changes: Changes = {};
        for (const [key, newValue] of Object.entries(values)) {
          if (data[key] !== newValue) changes[key] = { newValue };
        }
        data = { ...data, ...values };
        if (Object.keys(changes).length > 0) onChanged.forEach((listen) => listen(changes, name));
      },
      remove: async (keys: string[]) => keys.forEach((key) => delete data[key]),
      clear: async () => {
        data = {};
      },
    };
  };
  const send = (message: unknown, sender: Record<string, unknown> = {}) =>
    new Promise<Reply>((settle) => {
      onMessage.forEach((listen) => listen(message, { id: 'statly', ...sender }, settle));
    });
  const chrome = {
    runtime: {
      id: 'statly',
      lastError: null,
      getURL: (path: string) => resolve(__dirname, '../../extension', path),
      onMessage: { addListener: (listen: OnMessage) => onMessage.push(listen) },
      sendMessage: (message: unknown, reply: (value: Reply) => void) =>
        void send(message).then(reply),
    },
    storage: {
      local: area('local'),
      session: area('session'),
      onChanged: { addListener: (listen: (typeof onChanged)[number]) => onChanged.push(listen) },
    },
  };
  return { chrome, send, onChanged };
}

const PUBLIC_ID = 'public-player';
const league = (id: string) => ({ id, name: id, categories: ['goals'], presetName: null });
const contextFor = (leagueId: string | null, playerId = `player-of-${leagueId}`) => ({
  leagues: leagueId ? [league(leagueId)] : [],
  activeLeagueId: leagueId,
  players: leagueId ? [{ id: playerId, name: 'Nick Daicos' }] : [],
  matchup: null,
});

let env: ReturnType<typeof fakeChrome>;
/** Answers a context request by its league and token. Tests replace it. */
let answerContext: (
  leagueId: string | null,
  auth: string,
  signal?: AbortSignal
) => Promise<Response> | Response;
let answerRankings: (signal?: AbortSignal) => Promise<Response> | Response;
let observers: MutationObserver[];
let contextRequests: string[];
let rankingsRequests: number;

const ok = (data: unknown) => Response.json({ success: true, data });
const pair = (token: string) =>
  env.send(
    { type: 'PAIR_STATLY_SESSION', authHeader: `Bearer ${token}` },
    { tab: { id: 1 }, url: 'https://fantasy.statly.com.au/companion/connect' }
  );
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
const settle = () => wait(30);
/** A request Statly never answers. It ends only when the extension gives up on it. */
const stall = (signal?: AbortSignal) =>
  new Promise<never>((_done, fail) => {
    signal?.addEventListener('abort', () => fail(signal.reason));
  });

/** Other open tabs: each asks for players again whenever its content script would. */
function openTabs(count: number) {
  const tabs = Array.from({ length: count }, () => ({
    refreshes: 0,
    players: [] as string[],
  }));
  for (const tab of tabs) {
    env.onChanged.push((changes, areaName) => {
      if (areaName !== 'local') return;
      if (!changes.badgesEnabled && !changes.activeLeagueId && !changes.contextRevision) return;
      tab.refreshes += 1;
      void env.send({ type: 'GET_BADGE_PLAYERS' }).then((reply) => {
        tab.players = (reply.players ?? []).map(({ id }) => id);
      });
    });
  }
  return tabs;
}

beforeEach(async () => {
  env = fakeChrome();
  contextRequests = [];
  rankingsRequests = 0;
  answerContext = (leagueId) => ok(contextFor(leagueId ?? 'league-1'));
  answerRankings = () =>
    ok({ players: [{ playerId: PUBLIC_ID, playerName: 'Nick Daicos', rank: 1 }] });
  observers = [];
  vi.stubGlobal(
    'MutationObserver',
    class extends MutationObserver {
      constructor(callback: MutationCallback) {
        super(callback);
        observers.push(this);
      }
    }
  );
  vi.stubGlobal('chrome', env.chrome);
  vi.stubGlobal(
    'fetch',
    vi.fn(
      async (input: string, init: { headers: Record<string, string>; signal?: AbortSignal }) => {
        const url = new URL(input);
        if (url.pathname === '/api/rankings') {
          rankingsRequests += 1;
          return answerRankings(init.signal);
        }
        const leagueId = url.searchParams.get('leagueId');
        contextRequests.push(leagueId ?? '');
        return answerContext(leagueId, init.headers.Authorization!, init.signal);
      }
    )
  );
  vi.resetModules();
  await import('../../extension/background.mjs');
});

afterEach(async () => {
  // A content script has no way to stop, and the next test shares its page.
  await env.send({ type: 'SET_BADGES_ENABLED', badgesEnabled: false });
  await settle();
  observers.forEach((observer) => observer.disconnect());
  document.body.innerHTML = '';
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('companion extension background', () => {
  it('keeps the public badges for a connected manager who has no league', async () => {
    answerContext = () => ok(contextFor(null));
    await pair('a');
    await settle();

    const reply = await env.send({ type: 'GET_BADGE_PLAYERS' });
    expect(reply.players).toMatchObject([{ id: PUBLIC_ID, availability: null }]);
    expect(reply.leagueId).toBeNull();
    const popup = await env.send({ type: 'GET_POPUP_STATE' });
    expect(popup).toMatchObject({ connected: true, problem: null, context: { leagues: [] } });
    expect(contextRequests).toHaveLength(1);
  });

  it('asks Statly once when the league is switched with five tabs open', async () => {
    await pair('a');
    await settle();
    const tabs = openTabs(5);
    contextRequests = [];
    answerContext = async (leagueId) => {
      await new Promise((done) => setTimeout(done, 10));
      return ok(contextFor(leagueId));
    };

    const reply = await env.send({ type: 'SET_ACTIVE_LEAGUE', leagueId: 'league-2' });
    await settle();
    expect(reply.context?.activeLeagueId).toBe('league-2');
    expect(contextRequests).toEqual(['league-2']);
    // Once to drop the old league's badges, once for the new data.
    expect(tabs.map((tab) => tab.refreshes)).toEqual([2, 2, 2, 2, 2]);
    expect(tabs.every((tab) => tab.players[0] === 'player-of-league-2')).toBe(true);
  });

  it('asks Statly once when a new pairing learns its league with tabs open', async () => {
    const tabs = openTabs(3);
    answerContext = async () => {
      await wait(10);
      return ok(contextFor('league-1'));
    };
    await pair('a');
    await settle();
    expect(contextRequests).toEqual(['']);
    expect(tabs.map((tab) => tab.refreshes)).toEqual([2, 2, 2]);
    expect(tabs.every((tab) => tab.players[0] === 'player-of-league-1')).toBe(true);
  });

  it.each([
    ['a switch', () => env.send({ type: 'SET_ACTIVE_LEAGUE', leagueId: 'league-2' })],
    ['a pairing', () => pair('b')],
  ])('releases other tabs from the old badges when %s gets no answer', async (_name, act) => {
    await pair('a');
    await settle();
    const tabs = openTabs(2);
    tabs.forEach((tab) => (tab.players = ['player-of-league-1']));
    contextRequests = [];
    answerContext = () => new Response(null, { status: 503 });

    await act();
    await settle();
    expect(tabs.every((tab) => tab.players[0] === PUBLIC_ID)).toBe(true);
    // An outage is not kept, so tabs that answered each other's failures would never stop asking.
    expect(contextRequests.length).toBeLessThanOrEqual(2);
  });

  it('releases other tabs when the connection runs out', async () => {
    await pair('a');
    await settle();
    const tabs = openTabs(2);
    answerContext = () => new Response(null, { status: 401 });

    const popup = await env.send({ type: 'GET_POPUP_STATE', forceRefresh: true });
    await settle();
    expect(popup).toMatchObject({ connected: false, problem: 'expired' });
    expect(tabs.every((tab) => tab.players[0] === PUBLIC_ID)).toBe(true);
    expect(rankingsRequests).toBe(1);
  });

  it.each([
    ['Statly never answers', () => stall],
    [
      'the answer stops part way',
      () => (signal?: AbortSignal) =>
        ({ ok: true, status: 200, json: () => stall(signal) }) as unknown as Response,
    ],
  ])('gives up after 20 seconds when %s', async (_name, makeAnswer) => {
    await pair('a');
    await settle();
    const limits: { ms: number; controller: AbortController }[] = [];
    vi.spyOn(AbortSignal, 'timeout').mockImplementation((ms) => {
      const controller = new AbortController();
      limits.push({ ms, controller });
      return controller.signal;
    });
    const answer = makeAnswer();
    answerContext = (_leagueId, _auth, signal) => answer(signal);
    answerRankings = (signal) => answer(signal);

    const popup = env.send({ type: 'GET_POPUP_STATE', forceRefresh: true });
    await settle();
    limits[0]?.controller.abort(new DOMException('Timed out', 'TimeoutError'));
    await settle();
    limits[1]?.controller.abort(new DOMException('Timed out', 'TimeoutError'));
    const reply = await Promise.race([popup, wait(200).then(() => 'still waiting')]);
    expect(reply).toMatchObject({ connected: true, problem: 'unavailable' });
    expect(limits.map(({ ms }) => ms)).toEqual([20_000, 20_000]);

    // The next look is a new request, not the one that stalled.
    answerContext = () => ok(contextFor('league-1'));
    const next = await env.send({ type: 'GET_POPUP_STATE', forceRefresh: true });
    expect(next.problem).toBeNull();
  });

  it('keeps a pairing that lands while the old connection is being signed out', async () => {
    await pair('old');
    await settle();
    answerContext = (_leagueId, auth) =>
      auth === 'Bearer old' ? new Response(null, { status: 401 }) : ok(contextFor('league-1'));
    const { session } = env.chrome.storage;
    const write = session.set;
    session.set = async (values) => {
      await write(values);
      if (values.signInExpired !== true) return;
      session.set = write;
      await pair('new');
    };

    await env.send({ type: 'GET_POPUP_STATE', forceRefresh: true });
    await settle();
    expect(await env.send({ type: 'GET_POPUP_STATE' })).toMatchObject({
      connected: true,
      problem: null,
    });
  });

  it.each([
    ['an error', () => new Response(null, { status: 503 })],
    ['an unreadable answer', () => new Response('<html>')],
    ['no network', () => Promise.reject(new TypeError('Failed to fetch'))],
  ])('does not keep %s from the public rankings as an empty list', async (_name, fail) => {
    const tabs = openTabs(2);
    const working = answerRankings;
    answerRankings = fail;
    expect((await env.send({ type: 'GET_BADGE_PLAYERS' })).players).toEqual([]);
    await settle();
    expect(rankingsRequests).toBe(1);
    expect(tabs.map((tab) => tab.refreshes)).toEqual([0, 0]);

    answerRankings = working;
    expect((await env.send({ type: 'GET_BADGE_PLAYERS' })).players).toMatchObject([
      { id: PUBLIC_ID },
    ]);
  });

  it('releases other tabs when the connection runs out and the public rankings fail', async () => {
    await pair('a');
    await settle();
    const tabs = openTabs(2);
    tabs.forEach((tab) => (tab.players = ['player-of-league-1']));
    answerContext = () => new Response(null, { status: 401 });
    answerRankings = () => new Response(null, { status: 503 });

    await env.send({ type: 'GET_POPUP_STATE', forceRefresh: true });
    await settle();
    expect(tabs.map((tab) => tab.players)).toEqual([[], []]);
  });

  it('leaves badges off when they are turned off during a load', async () => {
    answerRankings = async () => {
      await wait(20);
      return ok({ players: [{ playerId: PUBLIC_ID, playerName: 'Nick Daicos', rank: 1 }] });
    };
    const asked = env.send({ type: 'GET_BADGE_PLAYERS' });
    await wait(5);
    await env.send({ type: 'SET_BADGES_ENABLED', badgesEnabled: false });
    expect(await asked).toMatchObject({ enabled: false, players: [] });
  });

  it('drops a league the manager has left and loads the next one', async () => {
    await pair('a');
    await settle();
    answerContext = (leagueId) =>
      leagueId ? new Response(null, { status: 403 }) : ok(contextFor('league-9'));
    const popup = await env.send({ type: 'GET_POPUP_STATE', forceRefresh: true });
    expect(popup).toMatchObject({ connected: true, context: { activeLeagueId: 'league-9' } });
  });

  it('answers after a league is switched away and back before Statly replies', async () => {
    await pair('a');
    await settle();
    answerContext = async (leagueId) => {
      await new Promise((done) => setTimeout(done, leagueId === 'league-2' ? 5 : 15));
      return ok(contextFor(leagueId));
    };
    const pick = (leagueId: string) => env.send({ type: 'SET_ACTIVE_LEAGUE', leagueId });

    const first = env.send({ type: 'GET_POPUP_STATE', forceRefresh: true });
    await new Promise((done) => setTimeout(done, 2));
    const away = pick('league-2');
    await new Promise((done) => setTimeout(done, 14));
    const back = pick('league-1');
    const replies = await Promise.all([first, away, back]);
    expect(replies[2]!.context?.activeLeagueId).toBe('league-1');
    const now = await env.send({ type: 'GET_BADGE_PLAYERS' });
    expect(now.players?.[0]?.id).toBe('player-of-league-1');
  });

  it.each([
    ['disconnecting', 200],
    ['disconnecting', 401],
    ['another account pairing', 200],
    ['another account pairing', 401],
    ['the same token pairing again', 200],
  ])('does not use a request that began before %s (%i)', async (action, oldStatus) => {
    let releaseOld = () => {};
    const oldAnswered = new Promise<void>((done) => (releaseOld = done));
    let requests = 0;
    answerContext = async (_leagueId, auth) => {
      requests += 1;
      if (requests > 1) return ok(contextFor('league-new', `new-${auth}`));
      await oldAnswered;
      return oldStatus === 200
        ? ok(contextFor('league-old', 'old-player'))
        : new Response(null, { status: oldStatus });
    };
    await pair('old');
    await settle();

    if (action === 'disconnecting') {
      await env.send({ type: 'DISCONNECT_SESSION' });
    } else {
      await pair(action === 'another account pairing' ? 'new' : 'old');
    }
    await settle();
    const expected =
      action === 'disconnecting'
        ? PUBLIC_ID
        : `new-Bearer ${action === 'another account pairing' ? 'new' : 'old'}`;
    const before = await env.send({ type: 'GET_BADGE_PLAYERS' });
    expect(before.players?.[0]?.id).toBe(expected);

    releaseOld();
    await settle();
    const popup = await env.send({ type: 'GET_POPUP_STATE' });
    expect(popup.connected).toBe(action !== 'disconnecting');
    expect(popup.context?.players[0]?.id).toBe(expected);
  });
});

describe('companion extension content script', () => {
  const badges = () => Array.from(document.querySelectorAll('[data-statly-companion-badge]'));
  const badgeTexts = () => badges().map((badge) => badge.textContent);
  // By path: the script is not a module, so TypeScript has no types for it.
  const openPage = async (html: string) => {
    document.body.innerHTML = html;
    await import(/* @vite-ignore */ resolve(__dirname, '../../extension/content-afl-badges.js'));
    await vi.waitFor(() => expect(badges()).not.toHaveLength(0));
  };
  /** The same player whichever way he is loaded, so only the tag tells the leagues apart. */
  const ownedIn = (leagueId: string) =>
    ok({
      ...contextFor(leagueId),
      players: [
        {
          id: PUBLIC_ID,
          name: 'Nick Daicos',
          rank: 1,
          availability: 'owned',
          ownerTeamName: leagueId,
        },
      ],
    });

  it.each([
    ['answers', 200, ['#1 · Owned (league-2)']],
    ['is down', 503, ['#1']],
  ])('keeps the old badges off after a switch until Statly %s', async (_name, status, expected) => {
    answerContext = () => ownedIn('league-1');
    await pair('a');
    await settle();
    await openPage('<p>Nick Daicos</p>');
    expect(badgeTexts()).toEqual(['#1 · Owned (league-1)']);

    answerContext = async () => {
      await wait(800);
      return status === 200 ? ownedIn('league-2') : new Response(null, { status });
    };
    const switched = env.send({ type: 'SET_ACTIVE_LEAGUE', leagueId: 'league-2' });
    await wait(650);
    expect(badgeTexts()).toEqual([]);
    await switched;
    await wait(600);
    expect(badgeTexts()).toEqual(expected);
  });

  it('ignores an answer for the old league that reaches the tab after a switch', async () => {
    answerContext = () => ownedIn('league-1');
    await pair('a');
    await settle();
    await openPage('<p>Nick Daicos</p>');

    const { runtime, storage } = env.chrome;
    const sendMessage = runtime.sendMessage;
    let deliverLate = () => {};
    runtime.sendMessage = (message, reply) =>
      sendMessage(message, (value) => (deliverLate = () => reply(value)));
    await storage.local.set({ contextRevision: 1 });
    await settle();
    runtime.sendMessage = sendMessage;

    answerContext = () => new Response(null, { status: 503 });
    await env.send({ type: 'SET_ACTIVE_LEAGUE', leagueId: 'league-2' });
    await settle();
    deliverLate();
    expect(badgeTexts()).toEqual(['#1']);
    // The next scan uses the players the tab kept, so it shows them too.
    document.body.insertAdjacentHTML('beforeend', '<p>Nick Daicos</p>');
    await vi.waitFor(() => expect(badgeTexts()).toEqual(['#1', '#1']));
  });

  it('takes the last account’s badges off while a new pairing waits for Statly', async () => {
    answerContext = () => ownedIn('league-1');
    await pair('a');
    await settle();
    await openPage('<p>Nick Daicos</p>');

    contextRequests = [];
    answerContext = (_leagueId, _auth, signal) => stall(signal);
    await pair('b');
    await wait(600);
    expect(badgeTexts()).toEqual([]);
    expect(contextRequests).toHaveLength(1);
  });

  it('still badges a new name on a page that never stops changing', async () => {
    await openPage('<p>Nick Daicos</p><i>0</i>');
    const clock = document.querySelector('i')!;
    const ticking = setInterval(() => (clock.textContent = String(Date.now())), 100);
    document.body.insertAdjacentHTML('beforeend', '<p>Nick Daicos</p>');
    try {
      await vi.waitFor(() => expect(badges()).toHaveLength(2), { timeout: 1500 });
    } finally {
      clearInterval(ticking);
    }
  });

  it('re-badges text changed in place, and stops once the page is still', async () => {
    await pair('a');
    answerContext = () =>
      ok({
        ...contextFor('league-1'),
        players: [
          { id: 'p-daicos', name: 'Nick Daicos', rank: 1 },
          { id: 'p-king', name: 'Max King', rank: 2 },
        ],
      });
    await settle();
    await env.send({ type: 'GET_POPUP_STATE', forceRefresh: true });
    const badgeIds = () =>
      badges().map((badge) => badge.getAttribute('data-statly-companion-badge'));
    const walks = vi.spyOn(document, 'createTreeWalker');

    await openPage('<p>Nick Daicos</p>');
    await vi.waitFor(() => expect(badgeIds()).toEqual(['p-daicos']));
    walks.mockClear();
    // The extension's own badge is no reason to scan the page again.
    await new Promise((done) => setTimeout(done, 600));
    expect(walks).not.toHaveBeenCalled();

    document.querySelector('p')!.firstChild!.nodeValue = 'Max King';
    await vi.waitFor(() => expect(badgeIds()).toEqual(['p-king']), { timeout: 2000 });
    walks.mockClear();
    await new Promise((done) => setTimeout(done, 600));
    expect(walks).not.toHaveBeenCalled();
  });
});
