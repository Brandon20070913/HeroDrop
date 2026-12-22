/**
 * CapeSwap offers (Build 6, OFFERS): the words for a refused offer. The server answers with a
 * short code (server/api/capeswapOffers.js); a code without its own words gets the general
 * "could not be sent" line.
 */
const KNOWN = [
  'login',
  'email',
  'own',
  'paused',
  'blocked',
  'not-allowed',
  'already-open',
  'limit-listing',
  'limit-open',
  'limit-new-day',
  'offers-off',
  'on-hold',
  'sold-out',
  'closed',
  'not-for-offers',
  'not-found',
  'amount',
  'too-low',
  'not-below-price',
  'not-above-offer',
  'not-above-own',
  'not-below-counter',
  'price-changed',
  'moved-on',
  'limit-minute',
  'limit-day',
  'too-high',
  'too-soon',
  'no-hearts',
  'setup-needed',
  // Build 6B (OFFERS_AUTOPAY)
  'autopay-off',
  'autopay-card',
  'autopay-address',
  // A saved US address with no state or no 5-digit ZIP code
  'autopay-address-fix',
  'autopay-ships-to',
  'autopay-total-changed',
  // Sealed item protection (SEALED_PROTECTION)
  'autopay-sealed',
  'trusted-only',
  // New sellers' limits (PROTECT_SELLER_CAPS): to the seller, and to the buyer
  'seller-limit',
  'seller-busy',
];

// 'already-open' -> 'alreadyOpen' (the keys in the translation file have no dashes)
const keyOf = code => code.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());

/**
 * @param {Object} intl
 * @param {string} code
 * @param {Object?} values e.g. { min, price } as formatted money
 * @returns {string}
 */
export const problemText = (intl, code, values = {}) =>
  intl.formatMessage(
    { id: `HeroDrop.offers.problem.${KNOWN.includes(code) ? keyOf(code) : 'failed'}` },
    { min: '', price: '', max: '', date: '', ...values }
  );
