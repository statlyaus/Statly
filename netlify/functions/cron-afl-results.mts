import { triggerCronEndpoint } from '../../src/server/cron/triggerCronEndpoint';

// Netlify scheduled function: hourly at :35 UTC. The route raises a Sentry error for every AFL game
// whose result is still missing 6 hours after its scheduled end. It also stores the result of a
// Gauntlet that has been decided, and writes nothing else.
export default async () => {
  await triggerCronEndpoint('/api/cron/afl-results', {
    baseUrl: process.env.URL,
    secret: process.env.CRON_SECRET,
  });
};

export const config = { schedule: '35 * * * *' };
