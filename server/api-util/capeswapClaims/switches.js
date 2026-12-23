/**
 * CapeSwap sealed item protection: the switch (SEALED_PROTECTION) and the process version number
 * (CLAIMS_FROM_PROCESS_VERSION). See src/config/configSealedProtection.js.
 *
 * "On" means new orders start on the claims process and the new rules show. Orders already on
 * the claims process keep working when the switch goes off: their steps are server-only on that
 * version, so the server always runs them while it knows the version number.
 */
const settings = require('../../../src/config/configSealedProtection');
const antiSwapSettings = require('../../../src/config/configAntiSwap');
const claimsCore = require('../../../src/util/capeswapClaimsCore');

const fromVersion = (env = process.env) =>
  claimsCore.fromVersionOf(env[settings.fromVersionSetting]);

const isSealedProtectionOn = (env = process.env) =>
  `${env[settings.setting] || ''}`.trim() === 'true' && fromVersion(env) != null;

/**
 * Anti-swap round 2 (ANTI_SWAP_PLUS=true): on only while the sealed item protection is on too,
 * because its rules run on that protection's order steps. See src/config/configAntiSwap.js.
 */
const isAntiSwapOn = (env = process.env) =>
  isSealedProtectionOn(env) && `${env[antiSwapSettings.setting] || ''}`.trim() === 'true';

/**
 * The promise in place of "Claims need proof" by the Guarantee button on the item page
 * (GUARANTEE_PROMISE_LINE=true). Only while the sealed item protection is on: that line is its.
 */
const isGuaranteePromiseOn = (env = process.env) =>
  isSealedProtectionOn(env) && `${env[settings.promiseSetting] || ''}`.trim() === 'true';

/**
 * The alias new orders start on. Staging can name the test copy (minutes instead of days);
 * any other value is ignored.
 */
const claimsAlias = (env = process.env) =>
  `${env[settings.aliasSetting] || ''}`.trim() === settings.testAlias
    ? settings.testAlias
    : settings.processAlias;

/**
 * The alias a new order starts on (the claims alias while the switch is on).
 *
 * @param {string?} alias
 * @returns {string?}
 */
const startAliasFor = (alias, env = process.env) =>
  claimsCore.startAliasFor(alias, { on: isSealedProtectionOn(env), claimsAlias: claimsAlias(env) });

/**
 * What the browser needs: { on, fromVersion, alias, antiSwap }. fromVersion is sent even while off, so the
 * order page still runs the steps of claims orders through the server. alias: a question to
 * the seller ("inquiry") starts an order from the browser, on this alias while on.
 */
const browserSealedSettings = (env = process.env) => ({
  on: isSealedProtectionOn(env),
  fromVersion: fromVersion(env),
  alias: claimsAlias(env),
  // Anti-swap round 2: the $150 rules, the /sell page and the new words
  antiSwap: isAntiSwapOn(env),
  // Rival Radar, finding 11: waits for the lawyer's approval before production
  ...(isGuaranteePromiseOn(env) ? { guaranteePromise: true } : {}),
});

module.exports = {
  fromVersion,
  isSealedProtectionOn,
  isAntiSwapOn,
  isGuaranteePromiseOn,
  claimsAlias,
  startAliasFor,
  browserSealedSettings,
};
