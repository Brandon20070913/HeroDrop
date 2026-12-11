/**
 * CapeSwap: count every user's seller numbers again, once. Use it the first time the Integration
 * API keys are set, or after the server was off for longer than Sharetribe keeps events
 * (7 days in Dev and Test, 90 days in Live).
 *
 *   yarn capeswap-recount-sellers
 *
 * It reads the same .env file as the site and needs SHARETRIBE_INTEGRATION_CLIENT_ID and
 * SHARETRIBE_INTEGRATION_CLIENT_SECRET (the on/off switch is not needed for this). It prints
 * counts only: never a name, an email or a key. Sharetribe allows about one read a second, so
 * it takes a few seconds per user.
 *
 * With the trust switch "sellerBadges" on, it also saves the seller badges ("sellerTrust"), as
 * the daily pass does. With CAPESWAP_STRIPE_READ_KEY set, it asks Stripe for "ID verified".
 */
process.env.NODE_ENV = process.env.NODE_ENV || 'development';
require('../env').configureEnv();

const settings = require('../api-util/capeswapSellerStats/settings');
const { createIntegrationClient } = require('../api-util/capeswapSellerStats/integrationClient');
const { recountSeller, idOf } = require('../api-util/capeswapSellerStats/recountSeller');
const { createStripeIdentity } = require('../api-util/capeswapSellerStats/stripeIdentity');

const run = async () => {
  if (!settings.hasKeys()) {
    // eslint-disable-next-line no-console
    console.log(
      'The Integration API keys are not set. See server/api-util/capeswapSellerStats/settings.js.'
    );
    process.exit(1);
  }
  const client = createIntegrationClient(settings.credentials());
  const stripeKey = settings.stripeKey();
  const stripeIdentity = stripeKey ? createStripeIdentity({ key: stripeKey }) : null;
  let users = 0;
  let updated = 0;
  let failed = 0;
  for (let page = 1; page <= 1000; page += 1) {
    const res = await client.get('users/query', { perPage: 100, page });
    const ids = (res?.data || []).map(u => idOf(u.id)).filter(Boolean);
    for (const id of ids) {
      users += 1;
      try {
        const result = await recountSeller(client, id, { stripeIdentity });
        updated += result.changed.length > 0 ? 1 : 0;
      } catch (e) {
        failed += 1;
      }
    }
    if (page >= (res?.meta?.totalPages || 1)) {
      break;
    }
  }
  console.log(`Done. Users read: ${users}. Updated: ${updated}. Failed: ${failed}.`); // eslint-disable-line no-console
};

run().catch(e => {
  console.log(`Stopped: ${e.message}`); // eslint-disable-line no-console
  process.exit(1);
});
