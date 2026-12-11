import { triggerCronEndpoint } from '../../src/server/cron/triggerCronEndpoint';

// Netlify scheduled function: hourly in UTC. The route posts each due draft reminder (a day before
// and under 2 hours before the draft) to the league's Activity feed once.
export default async () => {
  await triggerCronEndpoint('/api/cron/reminders', {
    baseUrl: process.env.URL,
    secret: process.env.CRON_SECRET,
  });
};

export const config = { schedule: '0 * * * *' };
