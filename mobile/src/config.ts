/** Public settings baked in at build time. See `.env.example`. */
export const apiOrigin = process.env.EXPO_PUBLIC_API_ORIGIN || 'https://fantasy.statly.com.au';
export const socketUrl = process.env.EXPO_PUBLIC_SOCKET_URL || 'https://socket.statly.com.au';
export const sentryDsn = process.env.EXPO_PUBLIC_SENTRY_DSN || null;

export const firebaseConfig = {
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY ?? '',
  authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN ?? '',
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID ?? '',
  appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID ?? '',
};

export const googleWebClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID || null;
export const googleIosClientId = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID || null;

const publicOrigin = 'https://statly.com.au';
export const links = {
  privacy: `${publicOrigin}/privacy`,
  terms: `${publicOrigin}/terms`,
  dataDeletion: `${publicOrigin}/data-deletion`,
  help: `${apiOrigin}/help`,
  /** Two-step sign-in and linked sign-in methods are managed on the website. */
  account: `${apiOrigin}/account`,
  createLeague: `${apiOrigin}/leagues/new`,
  league: (leagueId: string) => `${apiOrigin}/leagues/${encodeURIComponent(leagueId)}`,
} as const;
