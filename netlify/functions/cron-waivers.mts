import { triggerCronEndpoint } from '../../src/server/cron/triggerCronEndpoint';

// Netlify scheduled function: hourly in UTC. The route settles claims due by the latest 6 am Melbourne
// run, so the daily run follows daylight saving and later ticks retry what it left.
export default async () => {
  await triggerCronEndpoint('/api/cron/waivers', {
    baseUrl: process.env.URL,
    secret: process.env.CRON_SECRET,
  });
};

export const config = { schedule: '0 * * * *' };
