/**
 * CapeSwap money: the rules and the math.
 *
 * This file is read by the website (through util/capeswapMoney.js) and by the server (through
 * server/api-util/capeswapMoney.js), so both always get the same answers. The numbers
 * themselves are in config/configMoney.js.
 *
 * Every amount is in whole cents. Percents are worked out in whole numbers and rounded to the
 * nearest cent (a half cent goes up).
 *
 * It is written as a plain "module.exports" file with simple syntax on purpose: that is the
 * form the server can read without a build step. Keep it free of imports and of React.
 */

/**
 * A percent the settings may hold: a number from 0 up to, but not including, 100.
 *
 * @param {*} value what the settings file holds
 * @returns {number|null} the percent, or null when it cannot be used
 */
function readPercent(value) {
  return typeof value === 'number' && value >= 0 && value < 100 ? value : null;
}

/**
 * An amount in whole cents, 0 or more.
 *
 * @param {*} value
 * @returns {boolean}
 */
function isWholeCents(value) {
  return typeof value === 'number' && Math.floor(value) === value && value >= 0;
}

/**
 * A percent of an amount, in whole cents, rounded to the nearest cent (a half goes up).
 *
 * The percent is used in thousandths, so the sum is done in whole numbers: 10% of $9.99 is
 * 99.9 cents, which is 100 cents.
 *
 * @param {number} amountInCents whole cents
 * @param {number} percent for example 10
 * @returns {number} whole cents (0 when it cannot be worked out)
 */
function percentOfCents(amountInCents, percent) {
  if (!isWholeCents(amountInCents) || readPercent(percent) === null) {
    return 0;
  }
  return Math.round((amountInCents * Math.round(percent * 1000)) / 100000);
}

/**
 * CapeSwap's fee on an item price, in cents: the seller fee percent, or the smallest fee
 * when that is more. Never more than the item price. Shipping is not part of it.
 *
 * The server charges the fee Console holds. This is the same fee worked out from the
 * settings file, for what the site shows (the sell form, the Gold price).
 *
 * @param {Object} settings config/configMoney.js
 * @param {number} itemTotalInCents the item price times the quantity
 * @returns {number} whole cents
 */
function sellerFeeInCents(settings, itemTotalInCents) {
  if (!settings || !isWholeCents(itemTotalInCents)) {
    return 0;
  }
  var byPercent = percentOfCents(itemTotalInCents, settings.sellerFeePercent);
  var minimum = isWholeCents(settings.minimumSellerFeeInCents)
    ? settings.minimumSellerFeeInCents
    : 0;
  var fee = minimum > byPercent ? minimum : byPercent;
  return fee > itemTotalInCents ? itemTotalInCents : fee;
}

/**
 * May a buyer be charged a CapeSwap fee at all? Only when the settings say a buyer fee above 0.
 *
 * @param {Object} settings config/configMoney.js
 * @returns {boolean}
 */
function allowsBuyerFee(settings) {
  var percent = settings ? readPercent(settings.buyerFeePercent) : null;
  return percent !== null && percent > 0;
}

/**
 * Gold member savings on an item price, before the cap at CapeSwap's fee.
 *
 * @param {Object} settings config/configMoney.js
 * @param {number} itemTotalInCents
 * @returns {number} whole cents
 */
function goldDiscountInCents(settings, itemTotalInCents) {
  return settings ? percentOfCents(itemTotalInCents, settings.goldDiscountPercent) : 0;
}

/**
 * Grand opening savings on an item price, before the cap at CapeSwap's fee: the percent, but
 * never more than the offer's own most.
 *
 * This does not check the date, the code or the buyer. It only does the math.
 *
 * @param {Object} settings config/configMoney.js
 * @param {number} itemTotalInCents
 * @returns {number} whole cents
 */
function grandOpeningDiscountInCents(settings, itemTotalInCents) {
  if (!settings) {
    return 0;
  }
  var byPercent = percentOfCents(itemTotalInCents, settings.grandOpeningPercentOff);
  var most = settings.grandOpeningMaxDiscountInCents;
  if (!isWholeCents(most)) {
    return 0;
  }
  return byPercent > most ? most : byPercent;
}

/**
 * The one discount an order gets.
 *
 * - One discount per order: when a buyer could have both, the one that saves more is used.
 *   When both save the same, the grand opening is used.
 * - The discount is never more than CapeSwap's fee on the order.
 *
 * @param {Object} settings config/configMoney.js
 * @param {Object} order
 * @param {number} order.itemTotalInCents the item price times the quantity
 * @param {number} order.feeInCents CapeSwap's fee on this order (what the buyer pays minus
 *   what the seller gets, before any discount)
 * @param {boolean} order.isGold the server found the buyer to be a Gold member
 * @param {boolean} order.grandOpening the server accepted the grand opening for this buyer
 * @returns {{ kind: 'gold'|'grandOpening'|null, amountInCents: number }}
 */
function chooseDiscount(settings, order) {
  var item = order ? order.itemTotalInCents : 0;
  var fee = order && isWholeCents(order.feeInCents) ? order.feeInCents : 0;
  var cap = function(amount) {
    return amount > fee ? fee : amount;
  };
  var gold = order && order.isGold === true ? cap(goldDiscountInCents(settings, item)) : 0;
  var opening =
    order && order.grandOpening === true ? cap(grandOpeningDiscountInCents(settings, item)) : 0;

  if (opening > 0 && opening >= gold) {
    return { kind: 'grandOpening', amountInCents: opening };
  }
  if (gold > 0) {
    return { kind: 'gold', amountInCents: gold };
  }
  return { kind: null, amountInCents: 0 };
}

/**
 * Rewards a buyer earns on an item price, in cents.
 *
 * @param {Object} settings config/configMoney.js
 * @param {number} itemTotalInCents
 * @param {boolean} isPremium true for a Premium member
 * @returns {number} whole cents
 */
function rewardsInCents(settings, itemTotalInCents, isPremium) {
  if (!settings) {
    return 0;
  }
  var percent = isPremium ? settings.premiumRewardsPercent : settings.freeAccountRewardsPercent;
  return percentOfCents(itemTotalInCents, percent);
}

/**
 * What a seller sees for a price: what buyers pay (before shipping), CapeSwap's fee, and what
 * the seller gets (before shipping).
 *
 * @param {Object} settings config/configMoney.js
 * @param {number} priceInCents the listing price
 * @returns {{ buyerPaysInCents: number, feeInCents: number, sellerGetsInCents: number }}
 */
function sellerBreakdown(settings, priceInCents) {
  var price = isWholeCents(priceInCents) ? priceInCents : 0;
  var fee = sellerFeeInCents(settings, price);
  return { buyerPaysInCents: price, feeInCents: fee, sellerGetsInCents: price - fee };
}

/**
 * The price to list at so the seller takes home at least a set amount after CapeSwap's fee:
 * the amount divided by (100% minus the fee), rounded up to the cent. With a 10% fee, $94.50
 * gives $105.00.
 *
 * @param {Object} settings config/configMoney.js
 * @param {number} takeHomeInCents the amount the seller wants, in whole cents
 * @returns {number|null} the price in whole cents, or null when there is none
 */
function listPriceForTakeHome(settings, takeHomeInCents) {
  var percent = settings ? readPercent(settings.sellerFeePercent) : null;
  if (percent === null || !isWholeCents(takeHomeInCents) || takeHomeInCents <= 0) {
    return null;
  }
  var thousandths = Math.round(percent * 1000);
  var price = Math.ceil((takeHomeInCents * 100000) / (100000 - thousandths));
  // The fee is rounded to the nearest cent, and there may be a smallest fee: make sure the
  // seller really gets the amount.
  var guard = 0;
  while (price - sellerFeeInCents(settings, price) < takeHomeInCents && guard < 100000) {
    price += 1;
    guard += 1;
  }
  return price;
}

/**
 * The price a Gold member pays for an item (shipping not included).
 *
 * @param {Object} settings config/configMoney.js
 * @param {number} itemTotalInCents
 * @returns {number} whole cents
 */
function goldPriceInCents(settings, itemTotalInCents) {
  var discount = chooseDiscount(settings, {
    itemTotalInCents: itemTotalInCents,
    feeInCents: sellerFeeInCents(settings, itemTotalInCents),
    isGold: true,
    grandOpening: false,
  }).amountInCents;
  return itemTotalInCents - discount;
}

/**
 * The price a first-time buyer pays for an item with the grand opening (shipping not
 * included). This does not check the date, the code or the buyer.
 *
 * @param {Object} settings config/configMoney.js
 * @param {number} itemTotalInCents
 * @returns {number} whole cents
 */
function grandOpeningPriceInCents(settings, itemTotalInCents) {
  var discount = chooseDiscount(settings, {
    itemTotalInCents: itemTotalInCents,
    feeInCents: sellerFeeInCents(settings, itemTotalInCents),
    isGold: false,
    grandOpening: true,
  }).amountInCents;
  return itemTotalInCents - discount;
}

module.exports = {
  readPercent: readPercent,
  percentOfCents: percentOfCents,
  sellerFeeInCents: sellerFeeInCents,
  allowsBuyerFee: allowsBuyerFee,
  goldDiscountInCents: goldDiscountInCents,
  grandOpeningDiscountInCents: grandOpeningDiscountInCents,
  chooseDiscount: chooseDiscount,
  rewardsInCents: rewardsInCents,
  sellerBreakdown: sellerBreakdown,
  listPriceForTakeHome: listPriceForTakeHome,
  goldPriceInCents: goldPriceInCents,
  grandOpeningPriceInCents: grandOpeningPriceInCents,
};
