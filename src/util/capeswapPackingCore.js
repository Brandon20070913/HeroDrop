/**
 * CapeSwap How to pack this (AI feature 11): the packing steps from CapeSwap's shipping rules.
 *
 * The rules (Shipping rules page): comics in a bag and board between two pieces of cardboard,
 * graded slabs in bubble wrap inside a box, statues double boxed, signature confirmation and
 * insurance for the full price over $500, tracking on every order with the number sent in the
 * order chat the day it ships, and shipping within 3 business days of payment. The AI only adds
 * tips for the item (fragile parts, small accessories); these steps never depend on it.
 *
 * This file is read by the website and by the server. It is a plain "module.exports" file with
 * simple syntax on purpose: keep it free of imports and of React.
 */

var GRADED_WORDS = /\b(CGC|CBCS|PGX|PSA|BGS|SGC|graded|slab(bed)?)\b/i;
var MAX_SHIP_DAYS = 3;

/**
 * What kind of packing the item needs: 'graded', 'comic', 'card', 'statue', 'apparel' or 'boxed'.
 *
 * @param {Object} publicData the listing's public data
 * @param {string} title the listing title
 */
function packingKind(publicData, title) {
  var data = publicData || {};
  var categories = [data.categoryLevel1, data.categoryLevel2, data.categoryLevel3];
  var has = function(id) {
    return categories.indexOf(id) !== -1;
  };
  if (data.grade || data.gradingCompany || data.certNumber || GRADED_WORDS.test(title || '')) {
    return 'graded';
  }
  if (has('comics')) {
    return 'comic';
  }
  if (has('trading-cards')) {
    return 'card';
  }
  if (has('statues')) {
    return 'statue';
  }
  if (has('apparel')) {
    return 'apparel';
  }
  return 'boxed';
}

/**
 * The steps, in order. Each is { id, rule } where id is the text key's last part and rule says
 * it comes from CapeSwap's shipping rules.
 *
 * The last step is the days to ship within. The rule is 3 business days. A seller who told
 * buyers fewer days in "Set up your shop" gets the step 'shipPromise' in its place: their own
 * number, worded as their own promise and never marked as a CapeSwap rule.
 *
 * @param {string} kind from packingKind
 * @param {Object} options
 * @param {boolean} options.signatureAndInsurance the item is over $500
 * @param {number} [options.promisedShipDays] the seller's own answer in "Set up your shop"
 * @returns {Array<{ id: string, rule: boolean }>}
 */
function packingSteps(kind, options) {
  var steps = [];
  switch (kind) {
    case 'graded':
      steps.push({ id: 'graded', rule: true });
      break;
    case 'comic':
      steps.push({ id: 'comic', rule: true });
      break;
    case 'card':
      steps.push({ id: 'card', rule: false });
      break;
    case 'statue':
      steps.push({ id: 'statue', rule: true });
      break;
    case 'apparel':
      steps.push({ id: 'apparel', rule: false });
      break;
    default:
      steps.push({ id: 'boxed', rule: false });
  }
  if (kind !== 'apparel') {
    steps.push({ id: 'noMovement', rule: false });
  }
  if (options && options.signatureAndInsurance) {
    steps.push({ id: 'signature', rule: true });
  }
  steps.push({ id: 'tracking', rule: true });
  steps.push(
    options && shipDaysFor(options.promisedShipDays) < MAX_SHIP_DAYS
      ? { id: 'shipPromise', rule: false }
      : { id: 'shipDays', rule: true }
  );
  return steps;
}

/**
 * The business days to ship within: the seller's own promise from "Set up your shop", never
 * more than the rules allow.
 */
function shipDaysFor(promised) {
  var days = Number(promised);
  return days >= 1 && days <= MAX_SHIP_DAYS ? days : MAX_SHIP_DAYS;
}

module.exports = {
  packingKind: packingKind,
  packingSteps: packingSteps,
  shipDaysFor: shipDaysFor,
  MAX_SHIP_DAYS: MAX_SHIP_DAYS,
};
