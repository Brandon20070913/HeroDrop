/**
 * CapeSwap anti-scam layers: their switches, and what each needs besides its switch. See
 * src/config/configAntiScam.js. Only the word "true" turns a switch on.
 *
 *   weightMatch    ANTI_SCAM_WEIGHT_MATCH, and sealed item protection (the return steps)
 *   lockedNumbers  ANTI_SCAM_LOCKED_NUMBERS
 *   burnerBlock    ANTI_SCAM_BURNER_BLOCK, a hash secret (ANTI_SCAM_HASH_SECRET, 16 characters
 *                  or more) and private storage (the list is kept there)
 *   labelReturns   ANTI_SCAM_LABEL_RETURNS, sealed item protection and CapeSwap labels
 *   buyerIdCheck   ANTI_SCAM_BUYER_ID_CHECK and a Stripe key for ID checks
 *                  (ANTI_SCAM_IDENTITY_KEY)
 *   noPartialPerk  ANTI_SCAM_NO_PARTIAL_PERK
 */
const config = require('../../../src/config/configAntiScam');
const { isSealedProtectionOn } = require('../capeswapClaims/switches');
const { isLabelsReady } = require('../capeswapLabels/settings');
const { hasPrivateStorage } = require('../capeswapFirsts/switches');

const isTrue = raw => `${raw == null ? '' : raw}`.trim().toLowerCase() === 'true';
const isSet = (name, env) => isTrue(env[config.switches[name]]);

/**
 * The secret the identifier hashes are made with, or null (too short or missing).
 */
const hashSecretOf = (env = process.env) => {
  const secret = `${env[config.burner.secretSetting] || ''}`.trim();
  return secret.length >= 16 ? secret : null;
};

const STRIPE_KEY_PATTERN = /^(rk|sk)_(test|live)_[A-Za-z0-9]{10,}$/;

/**
 * A Stripe key from one setting, or null. Restricted keys (rk_) are expected.
 */
const stripeKeyOf = (setting, env = process.env) => {
  const key = `${env[setting] || ''}`.trim();
  return STRIPE_KEY_PATTERN.test(key) ? key : null;
};

const paymentsKeyOf = (env = process.env) => stripeKeyOf(config.burner.stripeKeySetting, env);
const identityKeyOf = (env = process.env) => stripeKeyOf(config.buyerId.stripeKeySetting, env);

const NEEDS = {
  weightMatch: env => isSealedProtectionOn(env),
  lockedNumbers: () => true,
  burnerBlock: env => !!hashSecretOf(env) && hasPrivateStorage(env),
  labelReturns: env => isSealedProtectionOn(env) && isLabelsReady(env),
  buyerIdCheck: env => !!identityKeyOf(env),
  noPartialPerk: () => true,
};

/**
 * Is one layer on: its switch says "true" and it has what it needs?
 *
 * @param {'weightMatch'|'lockedNumbers'|'burnerBlock'|'labelReturns'|'buyerIdCheck'|'noPartialPerk'} name
 */
const isLayerOn = (name, env = process.env) =>
  !!NEEDS[name] && isSet(name, env) && NEEDS[name](env);

/**
 * For the report and the logs: each layer's switch, and whether it runs.
 */
const layersStatus = (env = process.env) =>
  Object.keys(config.switches).reduce(
    (all, name) => ({ ...all, [name]: { set: isSet(name, env), on: isLayerOn(name, env) } }),
    {}
  );

/**
 * The ID check's amount in cents (ANTI_SCAM_BUYER_ID_MIN_CENTS, default $250; $1 or more).
 */
const buyerIdMinCents = (env = process.env) => {
  const n = Number(`${env[config.buyerId.minCentsSetting] || ''}`.trim());
  return Number.isInteger(n) && n >= 100 ? n : config.buyerId.minCents;
};

/**
 * What the browser needs (server/dataLoader.js puts it in the sealed settings as antiScam).
 */
const browserAntiScamSettings = (env = process.env) => ({
  weightMatch: isLayerOn('weightMatch', env),
  lockedNumbers: isLayerOn('lockedNumbers', env),
  burnerBlock: isLayerOn('burnerBlock', env),
  labelReturns: isLayerOn('labelReturns', env),
  buyerIdCheck: isLayerOn('buyerIdCheck', env),
  noPartialPerk: isLayerOn('noPartialPerk', env),
  buyerIdMinCents: buyerIdMinCents(env),
});

module.exports = {
  isLayerOn,
  layersStatus,
  hashSecretOf,
  paymentsKeyOf,
  identityKeyOf,
  buyerIdMinCents,
  browserAntiScamSettings,
};
