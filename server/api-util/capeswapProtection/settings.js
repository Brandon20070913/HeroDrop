/**
 * CapeSwap protection suite: its switches and numbers on the server. The settings file is
 * src/config/configProtectionSuite.js; this reads the server settings that override it.
 *
 * Only the word "true" turns a part on, and a part runs only when it also has what it needs:
 *
 *   proofCode     PROTECT_PROOF_CODE      the Photo proof card and its review queue
 *   editionLock   PROTECT_EDITION_LOCK    the Integration API keys
 *   flatLay       PROTECT_FLAT_LAY        the Integration API keys
 *   certPhoto     PROTECT_CERT_PHOTO      the Integration API keys
 *   orderVault    PROTECT_ORDER_VAULT     private storage, and the Integration API keys
 *   lotCode       PROTECT_LOT_CODE        sealed item protection and private storage
 *   chargebacks   PROTECT_CHARGEBACKS     Stripe's signing secret for the dispute notices, and the
 *                                         private storage
 *   labelsOnly    PROTECT_LABELS_ONLY     CapeSwap labels, and returns on them
 *                                         (ANTI_SCAM_LABEL_RETURNS): both ways or neither
 *   deliveryLock  PROTECT_DELIVERY_LOCK   CapeSwap labels
 *   weightAudit   PROTECT_WEIGHT_AUDIT    the saved weights (ANTI_SCAM_WEIGHT_MATCH)
 *   banGraph      PROTECT_BAN_GRAPH       a hash secret and private storage
 *   sellerCaps    PROTECT_SELLER_CAPS     the Integration API keys
 *   draftWording  PROTECT_DRAFT_WORDING   nothing: draft words on the policy pages
 */
const config = require('../../../src/config/configProtectionSuite');
const { hasIntegrationKeys } = require('../capeswapIntegration');
const { hasPrivateStorage } = require('../capeswapFirsts/switches');
const { isSealedProtectionOn } = require('../capeswapClaims/switches');
const { isLabelsReady } = require('../capeswapLabels/settings');
const { hashSecretOf, isLayerOn } = require('../capeswapAntiScam/switches');

const isTrue = raw => `${raw == null ? '' : raw}`.trim().toLowerCase() === 'true';
const textOf = (name, env) => `${(name && env[name]) || ''}`.trim();

// Whole dollars, or dollars and cents: "150", "149.99". "$1,500" is read too.
const centsFrom = text => {
  const clean = text.replace(/[$,\s]/g, '');
  return /^\d{1,7}(\.\d{1,2})?$/.test(clean) ? Math.round(Number(clean) * 100) : null;
};
const wholeFrom = text => (/^\d{1,6}$/.test(text) ? Number(text) : null);
const decimalFrom = text => {
  const n = /^\d{1,4}(\.\d{1,2})?$/.test(text) ? Number(text) : null;
  return n !== null && n > 0 ? n : null;
};

const READERS = { usd: centsFrom, count: wholeFrom, percent: decimalFrom, oz: decimalFrom };

/**
 * One number of the settings file, or the server setting that replaces it. A setting that is
 * empty or makes no sense is ignored.
 *
 * @param {string} name a key of configProtectionSuite.numbers
 * @returns {number} cents for dollar amounts
 */
const numberOf = (name, env = process.env) => {
  const entry = config.numbers[name];
  if (!entry) {
    throw new Error(`Unknown protection number: ${name}`);
  }
  const text = textOf(entry.setting, env);
  const read = text ? READERS[entry.unit](text) : null;
  return read === null ? entry.value : read;
};

const webhookSecretOf = (env = process.env) => {
  const secret = textOf(config.chargeback.webhookSecretSetting, env);
  return secret.startsWith('whsec_') ? secret : null;
};

const NEEDS = {
  proofCode: env => hasIntegrationKeys(env),
  editionLock: env => hasIntegrationKeys(env),
  flatLay: env => hasIntegrationKeys(env),
  certPhoto: env => hasIntegrationKeys(env),
  orderVault: env => hasIntegrationKeys(env) && hasPrivateStorage(env),
  lotCode: env => isSealedProtectionOn(env) && hasPrivateStorage(env),
  chargebacks: env => hasIntegrationKeys(env) && !!webhookSecretOf(env) && hasPrivateStorage(env),
  labelsOnly: env => isLabelsReady(env) && isLayerOn('labelReturns', env),
  deliveryLock: env => isLabelsReady(env),
  weightAudit: env => isLayerOn('weightMatch', env),
  banGraph: env => !!hashSecretOf(env) && hasPrivateStorage(env),
  sellerCaps: env => hasIntegrationKeys(env),
  draftWording: () => true,
};

const isSet = (name, env) => isTrue(env[config.switches[name]]);

/**
 * Is one part on: its switch says "true" and it has what it needs?
 */
const isProtectionOn = (name, env = process.env) =>
  !!NEEDS[name] && isSet(name, env) && NEEDS[name](env);

/**
 * For the admin page and the report: each part's switch, and whether it runs.
 */
const protectionStatus = (env = process.env) =>
  Object.keys(config.switches).reduce(
    (all, name) => ({
      ...all,
      [name]: {
        setting: config.switches[name],
        set: isSet(name, env),
        on: isProtectionOn(name, env),
      },
    }),
    {}
  );

const numbersNow = (env = process.env) =>
  Object.keys(config.numbers).reduce((all, name) => ({ ...all, [name]: numberOf(name, env) }), {});

const LISTING_PARTS = config.listingParts;

/**
 * The rules for listings, as src/util/capeswapProtectionCore.js reads them.
 */
const listingRules = (env = process.env) => ({
  on: LISTING_PARTS.reduce((all, name) => ({ ...all, [name]: isProtectionOn(name, env) }), {}),
  numbers: {
    proofCodeMinCents: numberOf('proofCodeMinCents', env),
    proofCodeSalesBelow: numberOf('proofCodeSalesBelow', env),
  },
});

/**
 * The names of the listing checks that are on.
 */
const listingRulesOn = (env = process.env) =>
  LISTING_PARTS.filter(name => isProtectionOn(name, env));

const anyListingRuleOn = (env = process.env) => listingRulesOn(env).length > 0;

/**
 * What the browser needs (server/dataLoader.js, src/ducks/capeswapProtection.duck.js): which
 * parts are on, and the numbers. No secret, and no name of one.
 */
const browserProtectionSettings = (env = process.env) => ({
  on: Object.keys(config.switches).reduce(
    (all, name) => ({ ...all, [name]: isProtectionOn(name, env) }),
    {}
  ),
  numbers: numbersNow(env),
});

module.exports = {
  numberOf,
  numbersNow,
  isProtectionOn,
  protectionStatus,
  listingRules,
  listingRulesOn,
  anyListingRuleOn,
  browserProtectionSettings,
  webhookSecretOf,
  isTrue,
  centsFrom,
};
