/**
 * CapeSwap launch basics, Build 1: set every existing listing to "Ships to: United States
 * only", once.
 *
 *   yarn capeswap-ships-to-us-only           counts only: changes nothing
 *   yarn capeswap-ships-to-us-only --apply   makes the change
 *
 * Run it without --apply first and read the counts. Run it with --apply only when Brandon has
 * said yes to those counts. It works on the marketplace that the .env file points to (Dev on
 * your own computer).
 *
 * It reads the same .env file as the site and needs SHARETRIBE_INTEGRATION_CLIENT_ID and
 * SHARETRIBE_INTEGRATION_CLIENT_SECRET. It prints counts only: never a title, a name or a key.
 * The site's own listing checks skip changes made this way, so no AI check runs because of it.
 */
process.env.NODE_ENV = process.env.NODE_ENV || 'development';
require('../env').configureEnv();

const settings = require('../api-util/capeswapSellerStats/settings');
const { createIntegrationClient } = require('../api-util/capeswapSellerStats/integrationClient');
const { scanListings } = require('../api-util/capeswapReview/listingScan');
const {
  STATES,
  planUsOnly,
  applyUsOnly,
} = require('../api-util/capeswapLaunchBasics/usOnlyListings');

const say = text => console.log(text); // eslint-disable-line no-console

const run = async () => {
  const apply = process.argv.includes('--apply');
  if (!settings.hasKeys()) {
    say(
      'The Integration API keys are not set. See server/api-util/capeswapSellerStats/settings.js.'
    );
    process.exit(1);
  }
  const client = createIntegrationClient(settings.credentials());
  const { data } = await scanListings(client, {
    states: STATES,
    'fields.listing': 'state,publicData',
  });
  const { ids, counts } = planUsOnly(data);

  say(`Listings read: ${counts.read}`);
  say(`  Collection items (left alone): ${counts.collectionItems}`);
  say(`  Already United States only: ${counts.alreadyUsOnly}`);
  say(`  "United States and Canada" today: ${counts.usCanada}`);
  say(`  "Worldwide" today: ${counts.worldwide}`);
  say(`  Older "Ships internationally: yes": ${counts.olderYes}`);
  say(`Would change: ${ids.length}`);

  if (!apply) {
    say('Nothing was changed. Run again with --apply to make the change.');
    return;
  }
  const { updated, failed } = await applyUsOnly(client, ids);
  say(`Done. Changed: ${updated}. Failed: ${failed}.`);
};

run().catch(e => {
  say(`Stopped: ${e.message}`);
  process.exit(1);
});
