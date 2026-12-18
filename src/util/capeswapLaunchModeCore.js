/**
 * CapeSwap launch switch: the rules, shared by the server and the browser.
 * Settings and their meaning: src/config/configCapeSwapLaunchMode.js.
 *
 * A plain CommonJS file, so the server can read it without a build step.
 */
const settings = require('../config/configCapeSwapLaunchMode');

const MODE_SELLERS_ONLY = 'sellers_only';
const MODE_OPEN = 'open';

/**
 * The launch mode from the raw setting. Only the exact word "open" opens buying; anything
 * else (missing, empty, a typo) keeps the site in sellers_only.
 *
 * @param {string?} raw LAUNCH_MODE
 * @returns {'sellers_only'|'open'}
 */
const readLaunchMode = raw =>
  `${raw == null ? '' : raw}`.trim().toLowerCase() === MODE_OPEN ? MODE_OPEN : MODE_SELLERS_ONLY;

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * The day buying opens, as YYYY-MM-DD. A missing or impossible date gives the default.
 *
 * @param {string?} raw LAUNCH_BUYING_OPENS
 * @returns {string}
 */
const readBuyingOpens = raw => {
  const text = `${raw == null ? '' : raw}`.trim();
  const match = DATE_PATTERN.exec(text);
  if (!match) {
    return settings.defaultBuyingOpens;
  }
  const [, y, m, d] = match.map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  const isRealDay =
    date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
  return isRealDay ? text : settings.defaultBuyingOpens;
};

/**
 * Both settings, read from the server's environment.
 *
 * @param {Object} env process.env (or a test's settings)
 * @returns {{ mode: string, buyingOpens: string }}
 */
const launchModeOf = (env = {}) => ({
  mode: readLaunchMode(env[settings.modeSetting]),
  buyingOpens: readBuyingOpens(env[settings.buyingOpensSetting]),
});

/**
 * Is buying closed in this mode? Anything but "open" counts as closed.
 *
 * @param {string?} mode
 * @returns {boolean}
 */
const isBuyingClosedMode = mode => mode !== MODE_OPEN;

// Order steps that start a purchase, pay for one, or make, answer or pay an offer. While buying
// is closed the server refuses them. Steps that finish a payment a buyer already made
// (confirm-payment and the like), and every step after payment (shipping, receiving, disputes,
// refunds, reviews), stay allowed, as do declining, withdrawing and expiring an offer.
const CLOSED_STEP_PATTERN = new RegExp(
  '^transition/(' +
    [
      'request-payment',
      'request-klarna-payment',
      'autopay-offer',
      'make-offer',
      'accept-offer',
      'counter-offer',
      'accept-counter',
      'update-offer',
      'provider-make-counter-offer',
      'customer-make-counter-offer',
      'provider-accept-counter-offer',
      'request-quote',
    ].join('|') +
    ')(-|$)'
);

/**
 * Is this order step refused while buying is closed?
 *
 * @param {string?} transition e.g. 'transition/request-payment'
 * @returns {boolean}
 */
const isClosedStep = transition => CLOSED_STEP_PATTERN.test(`${transition || ''}`);

/**
 * The note a browser keeps after the visitor closes the top bar. While buying is closed the bar
 * says "Buying opens ...", so it has its own note: a visitor who closed that message still sees
 * the bar again on the day buying opens (with the grand opening offer).
 *
 * @param {string} promoKey the grand opening offer's key (heroDropPromoCore.promoKey)
 * @param {boolean} buyingClosed
 * @returns {string}
 */
const promoBarKeyOf = (promoKey, buyingClosed) =>
  buyingClosed ? `${promoKey}|buying-closed` : `${promoKey}`;

module.exports = {
  MODE_OPEN,
  MODE_SELLERS_ONLY,
  isBuyingClosedMode,
  isClosedStep,
  launchModeOf,
  promoBarKeyOf,
  readBuyingOpens,
  readLaunchMode,
};
