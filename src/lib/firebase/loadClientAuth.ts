type ClientAuthSdk = typeof import('./clientAuthSdk');

let loaded: ClientAuthSdk | null = null;
let loading: Promise<ClientAuthSdk> | null = null;

/** Firebase Auth, downloaded once after the page works. A failed download is tried again next call. */
export function loadClientAuth(): Promise<ClientAuthSdk> {
  loading ??= import('./clientAuthSdk').then(
    (sdk) => {
      loaded = sdk;
      return sdk;
    },
    (error: unknown) => {
      loading = null;
      throw error;
    }
  );
  return loading;
}

/** Firebase Auth when it has already loaded, for code that cannot wait. */
export function loadedClientAuth(): ClientAuthSdk | null {
  return loaded;
}
