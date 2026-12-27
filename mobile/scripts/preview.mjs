/**
 * Shows the app in a browser against a local Statly server, for quick looks and screenshots while
 * developing. Start the site first (`npm run dev:full:local` in the repository root), then:
 *   npm run preview        http://localhost:8099
 * Pages and `/api` share one origin here, because the site rightly sends no CORS headers.
 */
import { spawn } from 'node:child_process';
import http from 'node:http';

const PORT = 8099;
const METRO_PORT = 8081;
const API_PORT = 3000;
const project = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? 'statly-4cbed';

const metro = spawn('npx', ['expo', 'start', '--web', '--port', String(METRO_PORT)], {
  stdio: 'inherit',
  env: {
    ...process.env,
    BROWSER: 'none',
    EXPO_OFFLINE: '1',
    EXPO_PUBLIC_API_ORIGIN: `http://localhost:${PORT}`,
    EXPO_PUBLIC_SOCKET_URL: 'http://localhost:3002',
    EXPO_PUBLIC_AUTH_EMULATOR_URL: 'http://127.0.0.1:9099',
    EXPO_PUBLIC_FIREBASE_API_KEY: 'local-preview',
    EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN: `${project}.firebaseapp.com`,
    EXPO_PUBLIC_FIREBASE_PROJECT_ID: project,
    EXPO_PUBLIC_FIREBASE_APP_ID: '1:000000000000:web:local',
  },
});

const server = http.createServer((request, response) => {
  const port = request.url?.startsWith('/api/') ? API_PORT : METRO_PORT;
  const { origin: _origin, referer: _referer, ...headers } = request.headers;
  const upstream = http.request(
    { host: 'localhost', port, path: request.url, method: request.method, headers },
    (answer) => {
      response.writeHead(answer.statusCode ?? 502, answer.headers);
      answer.pipe(response);
    }
  );
  upstream.on('error', () => response.writeHead(502).end('Not running yet'));
  request.pipe(upstream);
});
server.listen(PORT, () => console.log(`App preview on http://localhost:${PORT}`));

const stop = () => {
  metro.kill();
  server.close();
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
metro.on('exit', () => process.exit());
