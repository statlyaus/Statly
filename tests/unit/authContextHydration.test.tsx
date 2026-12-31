import { Suspense, use } from 'react';
import { act, screen } from '@testing-library/react';
import { createRoot, hydrateRoot, type Root } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  onAuthStateChanged: vi.fn(),
}));

vi.mock('@/lib/firebase/loadClientAuth', () => ({
  loadedClientAuth: () => null,
  loadClientAuth: () =>
    Promise.resolve({
      auth: {},
      authEmulatorReady: Promise.resolve(),
      onAuthStateChanged: mocks.onAuthStateChanged,
    }),
}));

vi.mock('@/lib/authServiceWorker', () => ({
  ensureAuthServiceWorkerReady: () => Promise.resolve(),
}));

import { AuthProvider, useAuth } from '@/contexts/AuthContext';

const VIEWER = 'viewer-1';

/** Like the league page: until sign-in loads, the viewer is the one the server rendered for. */
function Page({ code }: { code: Promise<void> | null }) {
  if (code) use(code);
  const { user, loading, initialUserId } = useAuth();
  const viewer = user?.uid ?? (loading ? initialUserId : null) ?? 'signed out';
  return (
    <>
      <button type="button">More</button>
      <p>{viewer}</p>
    </>
  );
}

/** Like the app shell: it reads sign-in above the boundary, so a sign-in change reaches the page. */
function Shell({ code }: { code: Promise<void> | null }) {
  useAuth();
  return (
    <Suspense fallback={<p>Loading page</p>}>
      <Page code={code} />
    </Suspense>
  );
}

function App({ code }: { code: Promise<void> | null }) {
  return (
    <AuthProvider initialUserId={VIEWER}>
      <Shell code={code} />
    </AuthProvider>
  );
}

/** Server HTML on screen, its code still downloading, and the keyboard already on its button. */
async function openPageBeforeItsCodeArrives() {
  let authListener: ((user: unknown) => void) | undefined;
  mocks.onAuthStateChanged.mockImplementation((_auth, listener) => {
    authListener = listener;
    return vi.fn();
  });
  const container = document.createElement('div');
  document.body.append(container);
  container.innerHTML = renderToString(<App code={null} />);
  const button = container.querySelector('button')!;
  button.focus();

  let codeArrives!: () => void;
  const code = new Promise<void>((resolve) => {
    codeArrives = resolve;
  });
  let root!: Root;
  await act(async () => {
    root = hydrateRoot(container, <App code={code} />);
  });
  return {
    container,
    button,
    root,
    signIn: (user: unknown) => act(async () => authListener!(user)),
    codeArrives: () => act(async () => codeArrives()),
  };
}

describe('AuthProvider while the page is still hydrating', () => {
  let root: Root | undefined;

  afterEach(() => {
    act(() => root?.unmount());
    document.body.innerHTML = '';
  });

  it('keeps the page and the keyboard focus when sign-in confirms the server viewer', async () => {
    const page = await openPageBeforeItsCodeArrives();
    root = page.root;

    await page.signIn({ uid: VIEWER, emailVerified: true });
    expect(page.container).not.toHaveTextContent('Loading page');
    expect(page.button).toHaveFocus();

    await page.codeArrives();
    expect(page.container.querySelector('button')).toBe(page.button);
    expect(page.button).toHaveFocus();
    expect(page.container).toHaveTextContent(VIEWER);
  });

  it('does not leave the server viewer’s page up when they turn out to be signed out', async () => {
    const page = await openPageBeforeItsCodeArrives();
    root = page.root;

    await page.signIn(null);
    expect(page.button).not.toBeVisible();

    await page.codeArrives();
    expect(page.container).toHaveTextContent('signed out');
  });

  it('takes the page down at once on a later sign-out, even where the server saw no one', async () => {
    let authListener: ((user: unknown) => void) | undefined;
    mocks.onAuthStateChanged.mockImplementation((_auth, listener) => {
      authListener = listener;
      return vi.fn();
    });
    const neverArrives = new Promise<void>(() => {});
    function PrivatePage() {
      const { user } = useAuth();
      if (!user) use(neverArrives);
      return <p>Messages for {user?.uid}</p>;
    }
    const container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
    await act(async () =>
      root!.render(
        <AuthProvider initialUserId={null}>
          <Suspense fallback={<p>Loading page</p>}>
            <PrivatePage />
          </Suspense>
        </AuthProvider>
      )
    );

    await act(async () => authListener!({ uid: VIEWER, emailVerified: true }));
    expect(screen.getByText(`Messages for ${VIEWER}`)).toBeVisible();

    await act(async () => authListener!(null));
    expect(screen.getByText(`Messages for ${VIEWER}`)).not.toBeVisible();
  });
});
