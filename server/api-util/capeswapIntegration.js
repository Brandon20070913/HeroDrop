/**
 * CapeSwap: one shared client for Sharetribe's Integration API, for the AI features' server
 * jobs (the review page, the listing checks). It uses the same two keys as the seller numbers
 * job (capeswapSellerStats/settings.js):
 *
 *   SHARETRIBE_INTEGRATION_CLIENT_ID=...
 *   SHARETRIBE_INTEGRATION_CLIENT_SECRET=...
 *
 * Without them, getIntegrationClient() answers null and the features that need it stay quiet.
 */
const { createIntegrationClient } = require('./capeswapSellerStats/integrationClient');
const statsSettings = require('./capeswapSellerStats/settings');

let shared = null;

const hasIntegrationKeys = (env = process.env) => statsSettings.hasKeys(env);

/**
 * @returns {Object|null} { get, post } or null when the keys are not set
 */
const getIntegrationClient = () => {
  if (shared) {
    return shared;
  }
  if (!hasIntegrationKeys()) {
    return null;
  }
  shared = createIntegrationClient(statsSettings.credentials());
  return shared;
};

// Tests only: use a fake client (or null to go back)
const setIntegrationClientForTests = client => {
  shared = client;
};

module.exports = { getIntegrationClient, hasIntegrationKeys, setIntegrationClientForTests };
