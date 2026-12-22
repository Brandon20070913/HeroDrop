/**
 * CapeSwap search filters (RR-12): give the listings made before the filters their "maker" and
 * "gradeTimes10", once.
 *
 *   yarn capeswap-search-fields           counts only: changes nothing
 *   yarn capeswap-search-fields --apply   makes the change
 *
 * Run it without --apply first and read the counts. Run it with --apply only when Brandon has
 * said yes to those counts. It works on the marketplace that the .env file points to (Dev on
 * your own computer).
 *
 * It reads the same .env file as the site and needs SHARETRIBE_INTEGRATION_CLIENT_ID and
 * SHARETRIBE_INTEGRATION_CLIENT_SECRET. It prints counts only: never a title, a name or a key.
 */
process.env.NODE_ENV = process.env.NODE_ENV || 'development';
require('../env').configureEnv();

const settings = require('../api-util/capeswapSellerStats/settings');
const { createIntegrationClient } = require('../api-util/capeswapSellerStats/integrationClient');
const { scanListings } = require('../api-util/capeswapReview/listingScan');
const {
  STATES,
  planSearchFields,
  applySearchFields,
} = require('../api-util/capeswapSearchFields/backfill');

const say = text => console.log(text); // eslint-disable-line no-console

const run = async () => {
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
  const { changes, counts } = planSearchFields(data);

  say(`Listings read: ${counts.read}`);
  say(`  Collection items (left alone): ${counts.collectionItems}`);
  say(`  Already right: ${counts.alreadyRight}`);
  Object.entries(counts.makers).forEach(([maker, count]) => say(`  Maker "${maker}": ${count}`));
  say(`  Grades: ${counts.grades}`);
  say(`  Values that no longer fit, emptied: ${counts.emptied}`);
  say(`Would change: ${changes.length}`);

  if (!process.argv.includes('--apply')) {
    say('Nothing was changed. Run again with --apply to make the change.');
    return;
  }
  const { updated, failed } = await applySearchFields(client, changes);
  say(`Done. Changed: ${updated}. Failed: ${failed}.`);
};

run().catch(e => {
  say(`Stopped: ${e.message}`);
  process.exit(1);
});
