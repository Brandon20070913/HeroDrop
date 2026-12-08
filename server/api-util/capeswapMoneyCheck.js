/**
 * CapeSwap money: compare the fees in Sharetribe Console with src/config/configMoney.js.
 *
 * Console decides what is really charged: the server reads the seller fee (provider commission)
 * from Console on every order. The site's sentences and the sell form's breakdown use
 * configMoney.js. When the two differ, the server writes one clear warning in its log when it
 * starts, naming the Console screen and the values to type there.
 *
 * It only reads. It never changes Console, and a failed check never stops the server.
 */
const sharetribeSdk = require('sharetribe-flex-sdk');
const moneySettings = require('../../src/config/configMoney');

const LOG_PREFIX = '[capeswap-money]';
const CONSOLE_SCREEN = 'Console > Monetization > Commission';

const numberOrZero = value => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};

/**
 * The differences between Console's commission and the settings file.
 *
 * @param {Object?} commission Console's "transactions/commission.json":
 *   { providerCommission: { percentage, minimum_amount }, customerCommission: { ... } }
 * @param {Object?} settings defaults to src/config/configMoney.js
 * @returns {Array<string>} one plain sentence per difference; empty when they match
 */
const consoleFeeProblems = (commission, settings = moneySettings) => {
  const provider = commission?.providerCommission || {};
  const customer = commission?.customerCommission || {};
  const problems = [];

  const sellerPercent = numberOrZero(provider.percentage);
  if (sellerPercent !== settings.sellerFeePercent) {
    problems.push(
      `Provider commission is ${sellerPercent}% in Console, but the seller fee in configMoney.js is ${settings.sellerFeePercent}%.`
    );
  }
  const sellerMinimum = numberOrZero(provider.minimum_amount);
  if (sellerMinimum !== numberOrZero(settings.minimumSellerFeeInCents)) {
    problems.push(
      `Provider commission minimum is ${sellerMinimum} cents in Console, but configMoney.js says ${settings.minimumSellerFeeInCents}.`
    );
  }
  const buyerPercent = numberOrZero(customer.percentage);
  if (buyerPercent !== numberOrZero(settings.buyerFeePercent)) {
    problems.push(
      `Customer commission is ${buyerPercent}% in Console, but the buyer fee in configMoney.js is ${settings.buyerFeePercent}%.` +
        (numberOrZero(settings.buyerFeePercent) === 0
          ? ' (No buyer fee is charged either way: the server leaves it out.)'
          : '')
    );
  }
  const buyerMinimum = numberOrZero(customer.minimum_amount);
  if (numberOrZero(settings.buyerFeePercent) === 0 && buyerMinimum !== 0) {
    problems.push(
      `Customer commission minimum is ${buyerMinimum} cents in Console; it should be empty.`
    );
  }
  return problems;
};

/**
 * The warning to log, or null when Console and the settings file agree.
 *
 * @param {Array<string>} problems from consoleFeeProblems()
 * @param {Object?} settings defaults to src/config/configMoney.js
 * @returns {string|null}
 */
const warningText = (problems, settings = moneySettings) => {
  if (!problems || problems.length === 0) {
    return null;
  }
  const sellerMinimum = numberOrZero(settings.minimumSellerFeeInCents);
  return [
    `${LOG_PREFIX} WARNING: the fees in Sharetribe Console do not match src/config/configMoney.js.`,
    ...problems.map(p => `  - ${p}`),
    `  Console decides what is charged. To match, open ${CONSOLE_SCREEN} and set:`,
    `    provider commission ${settings.sellerFeePercent}%, minimum ${
      sellerMinimum > 0 ? `${sellerMinimum} (cents)` : 'empty'
    }; customer commission ${numberOrZero(settings.buyerFeePercent)}%, minimum empty.`,
  ].join('\n');
};

/**
 * Read Console's commission with a plain, signed-out SDK and log a warning if it differs.
 * Runs once when the server starts. Never throws.
 *
 * @param {Object?} options
 * @param {Object?} options.sdk an SDK to use (tests pass their own)
 * @param {Function?} options.log where to write (defaults to console)
 * @returns {Promise<Array<string>|null>} the problems found, or null when Console could not be read
 */
const checkConsoleFees = async (options = {}) => {
  const log = options.log || console;
  try {
    const sdk =
      options.sdk ||
      sharetribeSdk.createInstance({
        clientId: process.env.REACT_APP_SHARETRIBE_SDK_CLIENT_ID,
        tokenStore: sharetribeSdk.tokenStore.memoryStore(),
        ...(process.env.REACT_APP_SHARETRIBE_SDK_BASE_URL
          ? { baseUrl: process.env.REACT_APP_SHARETRIBE_SDK_BASE_URL }
          : {}),
        ...(process.env.REACT_APP_SHARETRIBE_SDK_ASSET_CDN_BASE_URL
          ? { assetCdnBaseUrl: process.env.REACT_APP_SHARETRIBE_SDK_ASSET_CDN_BASE_URL }
          : {}),
      });
    const response = await sdk.assetsByAlias({
      paths: ['transactions/commission.json'],
      alias: 'latest',
    });
    const asset = response?.data?.data?.[0];
    const commission = asset?.type === 'jsonAsset' ? asset.attributes.data : null;
    const problems = consoleFeeProblems(commission);
    const warning = warningText(problems);
    if (warning) {
      log.warn(warning);
    } else {
      log.log(`${LOG_PREFIX} {"event":"console-fees-match"}`);
    }
    return problems;
  } catch (e) {
    log.warn(
      `${LOG_PREFIX} could not read the fees from Console to compare (${e?.status || e?.message}).`
    );
    return null;
  }
};

module.exports = { consoleFeeProblems, warningText, checkConsoleFees };
