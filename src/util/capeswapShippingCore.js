/**
 * CapeSwap shipping: the math of the Shipping price helper (AI feature 10).
 *
 * This file is read by the website and by the server, so both always get the same estimate.
 * The numbers are in config/configCapeSwapShipping.js.
 *
 * It is written as a plain "module.exports" file with simple syntax on purpose: that is the
 * form the server can read without a build step. Keep it free of imports and of React.
 */

/**
 * The box with this id, or null.
 */
function boxById(settings, id) {
  var boxes = (settings && settings.boxes) || [];
  for (var i = 0; i < boxes.length; i += 1) {
    if (boxes[i].id === id) {
      return boxes[i];
    }
  }
  return null;
}

/**
 * Does an item at this price need signature confirmation and insurance?
 *
 * @param {Object} settings the shipping settings
 * @param {number|null} itemPriceUSD the item price in dollars
 */
function needsSignatureAndInsurance(settings, itemPriceUSD) {
  var limit = settings && settings.signatureAndInsuranceOverUSD;
  return typeof itemPriceUSD === 'number' && typeof limit === 'number' && itemPriceUSD > limit;
}

/**
 * The estimated shipping price in cents, rounded up to a whole dollar.
 *
 * @param {Object} settings the shipping settings
 * @param {Object} params
 * @param {string} params.box a box id
 * @param {number} params.weightPounds
 * @param {number|null} params.itemPriceUSD the item price, for signature and insurance
 * @returns {{ cents: number, base: number, addOns: number, signatureAndInsurance: boolean }|null}
 */
function estimateShipping(settings, params) {
  var rate = settings && settings.rates ? settings.rates[params.box] : null;
  var weight = Number(params.weightPounds);
  var max = (settings && settings.maxWeightPounds) || 70;
  if (!rate || !boxById(settings, params.box) || !(weight > 0) || weight > max) {
    return null;
  }
  var extraPounds = Math.max(0, Math.ceil(weight) - 1);
  var base = rate.firstPound + extraPounds * rate.eachExtraPound;
  var signatureAndInsurance = needsSignatureAndInsurance(settings, params.itemPriceUSD);
  var addOns = 0;
  if (signatureAndInsurance) {
    addOns =
      (settings.signatureFeeUSD || 0) +
      Math.ceil(params.itemPriceUSD / 100) * (settings.insurancePer100USD || 0);
  }
  var dollars = Math.ceil(base + addOns);
  return {
    cents: dollars * 100,
    base: base,
    addOns: addOns,
    signatureAndInsurance: signatureAndInsurance,
  };
}

/**
 * The smallest box in the list that a box of these sides fits in (any way round), or null.
 * The rate table prices a seller's own box size as that box.
 *
 * @param {Object} settings configCapeSwapShipping
 * @param {Array<number>} sides [length, width, height] in inches
 * @returns {string|null} the box id
 */
function smallestBoxFitting(settings, sides) {
  var want = (Array.isArray(sides) ? sides : []).map(Number);
  if (
    want.length !== 3 ||
    want.some(function(n) {
      return !(n > 0);
    })
  ) {
    return null;
  }
  want.sort(function(a, b) {
    return a - b;
  });
  var best = null;
  var bestVolume = Infinity;
  var boxes = (settings && settings.boxes) || [];
  for (var i = 0; i < boxes.length; i += 1) {
    var has = ('' + (boxes[i].inches || '')).split('x').map(Number);
    if (
      has.length === 3 &&
      has.every(function(n) {
        return n > 0;
      })
    ) {
      has.sort(function(a, b) {
        return a - b;
      });
      var fits = want[0] <= has[0] && want[1] <= has[1] && want[2] <= has[2];
      var volume = has[0] * has[1] * has[2];
      if (fits && volume < bestVolume) {
        best = boxes[i].id;
        bestVolume = volume;
      }
    }
  }
  return best;
}

module.exports = {
  smallestBoxFitting: smallestBoxFitting,
  boxById: boxById,
  needsSignatureAndInsurance: needsSignatureAndInsurance,
  estimateShipping: estimateShipping,
};
