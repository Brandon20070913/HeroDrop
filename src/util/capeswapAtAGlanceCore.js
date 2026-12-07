/**
 * CapeSwap Shipping and returns at a glance (AI feature 14): the facts, from the listing's real
 * settings, the seller's "Set up your shop" answers and CapeSwap's shipping rules.
 *
 *   ship      { days, defaulted, priceCents, currency } or null when the item doesn't ship
 *   pickup    true when local pickup is offered
 *   signature true when the item is over $500 and ships (signature and insurance required)
 *   international  true, false, or null when the listing doesn't say
 *   returns   true, false, or null when the seller hasn't said
 *
 * Only these facts are ever shown. The AI may reword the lines (the server checks every
 * number and that each "no" is kept), never add to them.
 *
 * This file is read by the website and by the server. It is a plain CommonJS file with
 * simple syntax on purpose: keep it free of imports and of React.
 */

var MAX_SHIP_DAYS = 3;
var SIGNATURE_OVER_CENTS = 50000;

function yesNo(value) {
  if (value === true || value === 'yes' || value === 'true') {
    return true;
  }
  if (value === false || value === 'no' || value === 'false') {
    return false;
  }
  return null;
}

/**
 * @param {Object} params
 * @param {Object} params.publicData the listing's public data
 * @param {Object} params.price { amount, currency } or null
 * @param {Object} params.authorPublicData the seller's profile public data
 * @param {number} params.signatureOverCents defaults to $500
 */
function glanceFacts(params) {
  var data = params.publicData || {};
  var shop = (params.authorPublicData || {}).capeswapShop || {};
  var price = params.price || null;
  var limit = params.signatureOverCents || SIGNATURE_OVER_CENTS;
  var promised = Number(shop.shipDays);
  var hasPromise = promised >= 1 && promised <= MAX_SHIP_DAYS;
  var ship = null;
  if (data.shippingEnabled) {
    ship = {
      days: hasPromise ? promised : MAX_SHIP_DAYS,
      defaulted: !hasPromise,
      priceCents:
        typeof data.shippingPriceInSubunitsOneItem === 'number'
          ? data.shippingPriceInSubunitsOneItem
          : null,
      currency: price && price.currency ? price.currency : 'USD',
    };
  }
  return {
    ship: ship,
    pickup: !!data.pickupEnabled,
    signature: !!ship && !!price && price.currency === 'USD' && price.amount > limit,
    international: ship ? yesNo(data.shipsInternationally) : null,
    returns: typeof shop.returns === 'boolean' ? shop.returns : null,
  };
}

/**
 * The line ids to show, in order. The guarantee line always comes last.
 */
function glanceLineIds(facts) {
  var ids = [];
  if (facts.ship) {
    ids.push('ship');
  }
  if (facts.pickup) {
    ids.push('pickup');
  }
  if (facts.signature) {
    ids.push('signature');
  }
  if (facts.international !== null && facts.international !== undefined) {
    ids.push('international');
  }
  if (facts.returns !== null && facts.returns !== undefined) {
    ids.push('returns');
  }
  ids.push('guarantee');
  return ids;
}

/**
 * What the AI may see to smooth the wording: yes, no and a few small numbers, never the
 * listing's text and never a price (the page puts the price in the line itself).
 */
function wordingFacts(facts) {
  var ship = facts.ship;
  var price = 'unknown';
  if (ship && ship.priceCents === 0) {
    price = 'free';
  } else if (ship && ship.priceCents > 0) {
    price = 'paid';
  }
  return {
    days: ship ? ship.days : null,
    price: ship ? price : null,
    pickup: !!facts.pickup,
    signature: !!facts.signature,
    international: ship ? facts.international : null,
    returns: facts.returns,
  };
}

module.exports = {
  glanceFacts: glanceFacts,
  glanceLineIds: glanceLineIds,
  wordingFacts: wordingFacts,
  MAX_SHIP_DAYS: MAX_SHIP_DAYS,
};
