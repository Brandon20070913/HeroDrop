/**
 * CapeSwap deals (22 features, Batch 3): the rules and the math for
 * - Bundle and save (7): a seller's bundle discount and extra-item shipping fee,
 * - Shop sales and codes (14): a sale on a listing and a seller's own codes,
 * - Creator codes (28): money off a first order with a creator's code,
 * - Seller invite reward (29): a lower seller fee for a while.
 *
 * This file is read by the website and by the server, so both always get the same answers.
 * The numbers are in config/configFeatures22.js and config/configMoney.js.
 *
 * The one rule that ties them together: an order gets ONE discount, the one that saves the
 * buyer the most. A seller's own offer (sale, code, bundle) is paid by the seller: it lowers
 * the price, and CapeSwap's fee is worked out on the lower price. Gold, the grand opening
 * and a creator code are paid by CapeSwap, out of its fee, so they are never more than that
 * fee and the seller's money does not change.
 *
 * Every amount is in whole cents. It is written as a plain "module.exports" file with simple
 * syntax on purpose: that is the form the server can read without a build step.
 */
var money = require('./capeswapMoneyCore');
var promoCore = require('./heroDropPromoCore');

// The kinds of discount an order can get
var KIND_SALE = 'sale';
var KIND_SHOP_CODE = 'shopCode';
var KIND_BUNDLE = 'bundle';
var KIND_GRAND_OPENING = 'grandOpening';
var KIND_CREATOR_CODE = 'creatorCode';
var KIND_GOLD = 'gold';
// Paid by the seller. Every other kind is paid by CapeSwap.
var SELLER_PAID_KINDS = [KIND_SALE, KIND_SHOP_CODE, KIND_BUNDLE];

// Where each piece is saved
// A listing's public data: { percent, startsAt: 'YYYY-MM-DD', endsAt: 'YYYY-MM-DD' }
var SALE_KEY = 'capeswapSale';
// A seller's public profile data: { percent, extraShippingCents }
var BUNDLE_KEY = 'capeswapBundle';
// A seller's private profile data: [{ code, percent, endsAt, limit }]
var SHOP_CODES_KEY = 'capeswapShopCodes';
// A seller's metadata (only the server writes it): { CODE: paid orders so far }
var SHOP_CODE_USES_KEY = 'capeswapShopCodeUses';
// A seller's metadata (only the server writes it): { until: ISO time }
var FEE_BREAK_KEY = 'capeswapFeeBreak';
// The invited seller's metadata: { by: the inviter's user ID, at, rewardedAt? }
var INVITE_KEY = 'capeswapInvite';
// The inviter's metadata: { [invited user's ID]: { at, sales, rewardedAt? } }
var INVITED_KEY = 'capeswapInvited';
// An order's protected data, for reading: { kind, code?, percent?, amountCents }
var DEAL_KEY = 'capeswapDeal';
// An order's protected data, for reading: { items: [{ id, title, priceCents }] }
var BUNDLE_ITEMS_KEY = 'capeswapBundleItems';

// A sale's days are days in this time zone, like the grand opening's last day
var TIME_ZONE = 'America/Los_Angeles';
var DAY_FORMAT = /^\d{4}-\d{2}-\d{2}$/;
var CODE_FORMAT = /^[A-Z0-9]+$/;

function isWholeCents(value) {
  return typeof value === 'number' && Math.floor(value) === value && value >= 0;
}

function isWholePercent(value, min, max) {
  return typeof value === 'number' && Math.floor(value) === value && value >= min && value <= max;
}

function isDay(value) {
  if (typeof value !== 'string' || !DAY_FORMAT.test(value)) {
    return false;
  }
  var date = new Date(value + 'T00:00:00Z');
  return !isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/**
 * Today's date for sales and codes, as 'YYYY-MM-DD'.
 *
 * @param {Date?} now defaults to this moment
 * @returns {string}
 */
function today(now) {
  return promoCore.dayInTimeZone(now || new Date(), TIME_ZONE);
}

/**
 * How many days a sale runs, counting its first and last day.
 */
function daysBetween(startsAt, endsAt) {
  var start = new Date(startsAt + 'T00:00:00Z').getTime();
  var end = new Date(endsAt + 'T00:00:00Z').getTime();
  return Math.round((end - start) / 86400000) + 1;
}

// ================ Shop sale (14) ================ //

/**
 * A sale a seller may save: { percent, startsAt, endsAt }, or null when it breaks a rule
 * (percent out of range, a day that is no date, an end before the start, too long).
 *
 * @param {*} sale what is saved or typed
 * @param {Object} settings config/configFeatures22.js
 * @returns {Object|null}
 */
function readSale(sale, settings) {
  if (!sale || typeof sale !== 'object' || !settings) {
    return null;
  }
  var okPercent = isWholePercent(sale.percent, settings.saleMinPercent, settings.saleMaxPercent);
  var okDays = isDay(sale.startsAt) && isDay(sale.endsAt) && sale.startsAt <= sale.endsAt;
  if (!okPercent || !okDays || daysBetween(sale.startsAt, sale.endsAt) > settings.saleMaxDays) {
    return null;
  }
  return { percent: sale.percent, startsAt: sale.startsAt, endsAt: sale.endsAt };
}

/**
 * Where a sale stands on a day: 'none', 'upcoming', 'on' or 'ended'.
 */
function saleState(sale, settings, now) {
  var valid = readSale(sale, settings);
  if (!valid) {
    return 'none';
  }
  var day = today(now);
  return day < valid.startsAt ? 'upcoming' : day > valid.endsAt ? 'ended' : 'on';
}

/**
 * The percent off a listing has right now. 0 when it has no running sale.
 *
 * @param {Object?} publicData the listing's public data
 * @param {Object} settings config/configFeatures22.js
 * @param {Date?} now
 * @returns {number}
 */
function activeSalePercent(publicData, settings, now) {
  var sale = publicData ? publicData[SALE_KEY] : null;
  return saleState(sale, settings, now) === 'on' ? sale.percent : 0;
}

/**
 * A percent off a price, in cents (rounded to the nearest cent, never more than the price).
 */
function percentOff(priceInCents, percent) {
  var off = money.percentOfCents(priceInCents, percent);
  return off > priceInCents ? priceInCents : off;
}

/**
 * The price after a percent off, in cents.
 */
function priceAfterPercent(priceInCents, percent) {
  return isWholeCents(priceInCents) ? priceInCents - percentOff(priceInCents, percent) : 0;
}

// ================ Shop codes (14) ================ //

/**
 * A code as it is saved and compared: capital letters and digits, no spaces.
 */
function normalizeCode(input) {
  return promoCore.normalizeCode(input).replace(/\s+/g, '');
}

/**
 * Why a code's own text can't be used: 'short', 'long' or 'letters'. null when it is fine.
 */
function codeTextProblem(code, settings) {
  var text = normalizeCode(code);
  if (text.length < settings.shopCodeMinLength) {
    return 'short';
  }
  if (text.length > settings.shopCodeMaxLength) {
    return 'long';
  }
  return CODE_FORMAT.test(text) ? null : 'letters';
}

/**
 * One of a seller's codes, checked: { code, percent, endsAt, limit }, or null when it breaks
 * a rule. endsAt is a day or null (no end); limit is a whole number of orders or null.
 */
function readShopCode(entry, settings) {
  if (!entry || typeof entry !== 'object' || !settings) {
    return null;
  }
  var code = normalizeCode(entry.code);
  var okPercent = isWholePercent(entry.percent, settings.saleMinPercent, settings.saleMaxPercent);
  var endsAt = entry.endsAt == null || entry.endsAt === '' ? null : entry.endsAt;
  var limit = entry.limit == null || entry.limit === '' ? null : entry.limit;
  var okLimit = limit === null || isWholePercent(limit, 1, 100000);
  if (codeTextProblem(code, settings) || !okPercent || (endsAt !== null && !isDay(endsAt))) {
    return null;
  }
  return okLimit ? { code: code, percent: entry.percent, endsAt: endsAt, limit: limit } : null;
}

/**
 * A seller's saved codes, checked, without doubles, at most as many as the settings allow.
 */
function readShopCodes(list, settings) {
  var seen = {};
  var codes = [];
  (Array.isArray(list) ? list : []).forEach(function(entry) {
    var code = readShopCode(entry, settings);
    if (code && !seen[code.code] && codes.length < settings.shopMaxCodes) {
      seen[code.code] = true;
      codes.push(code);
    }
  });
  return codes;
}

/**
 * Look a typed code up in a seller's codes.
 *
 * @param {Array} list the seller's saved codes
 * @param {Object?} uses the server's count of paid orders per code
 * @param {string} typed what the buyer typed
 * @param {Object} settings config/configFeatures22.js
 * @param {Date?} now
 * @returns {{ code: Object|null, problem: string|null }} problem is 'invalid' (no such
 *   code), 'ended' (its last day has passed) or 'usedUp' (its order limit is reached)
 */
function findShopCode(list, uses, typed, settings, now) {
  var wanted = normalizeCode(typed);
  var code = readShopCodes(list, settings).filter(function(c) {
    return c.code === wanted;
  })[0];
  if (!wanted || !code) {
    return { code: null, problem: 'invalid' };
  }
  if (code.endsAt !== null && today(now) > code.endsAt) {
    return { code: null, problem: 'ended' };
  }
  var used = uses && isWholeCents(uses[code.code]) ? uses[code.code] : 0;
  if (code.limit !== null && used >= code.limit) {
    return { code: null, problem: 'usedUp' };
  }
  return { code: code, problem: null };
}

// ================ Bundle and save (7) ================ //

/**
 * A seller's bundle settings, checked: { percent, extraShippingCents }, or null when the
 * seller has not set up bundles. percent may be 0 (no discount, only combined shipping).
 *
 * @param {Object?} profilePublicData the seller's public profile data
 * @param {Object} settings config/configFeatures22.js
 * @returns {Object|null}
 */
function readBundle(profilePublicData, settings) {
  var saved = profilePublicData ? profilePublicData[BUNDLE_KEY] : null;
  if (!saved || typeof saved !== 'object' || !settings) {
    return null;
  }
  var okPercent = isWholePercent(saved.percent, 0, settings.bundleMaxPercent);
  var okExtra =
    isWholeCents(saved.extraShippingCents) &&
    saved.extraShippingCents <= settings.bundleMaxExtraShippingCents;
  return okPercent && okExtra
    ? { percent: saved.percent, extraShippingCents: saved.extraShippingCents }
    : null;
}

/**
 * Shipping for a bundle, in cents: one shipping fee (the highest of the items') plus the
 * seller's extra-item fee for every other item.
 *
 * @param {Array<number>} shippingFees each item's own shipping fee in cents
 * @param {number} extraShippingCents the seller's fee for every extra item
 * @returns {number|null} null when it can't be worked out
 */
function bundleShippingCents(shippingFees, extraShippingCents) {
  var fees = Array.isArray(shippingFees) ? shippingFees : [];
  if (fees.length === 0 || !fees.every(isWholeCents) || !isWholeCents(extraShippingCents)) {
    return null;
  }
  var highest = fees.reduce(function(max, fee) {
    return fee > max ? fee : max;
  }, 0);
  return highest + extraShippingCents * (fees.length - 1);
}

// ================ Seller invite reward (29) ================ //

/**
 * The seller fee percent an invite reward gives a seller right now, or null when the seller
 * has no running reward.
 *
 * @param {Object?} profileMetadata the seller's metadata (only the server can write it)
 * @param {Object} settings config/configFeatures22.js
 * @param {Date?} now
 * @returns {number|null}
 */
function feeBreakPercent(profileMetadata, settings, now) {
  var saved = profileMetadata ? profileMetadata[FEE_BREAK_KEY] : null;
  var until = saved && typeof saved.until === 'string' ? new Date(saved.until).getTime() : NaN;
  var moment = (now || new Date()).getTime();
  var percent = settings ? money.readPercent(settings.inviteFeePercent) : null;
  return !isNaN(until) && until > moment && percent !== null ? percent : null;
}

/**
 * The seller fee percent to charge: the usual one, or the reward's when that is lower.
 */
function feePercentToUse(usualPercent, rewardPercent) {
  return typeof rewardPercent === 'number' && rewardPercent < usualPercent
    ? rewardPercent
    : usualPercent;
}

/**
 * The new end of a seller's reward: the days are added after a reward that is still
 * running, or counted from now.
 *
 * @param {Object?} profileMetadata the seller's metadata
 * @param {Object} settings config/configFeatures22.js
 * @param {Date?} now
 * @returns {string} ISO time
 */
function extendedFeeBreakUntil(profileMetadata, settings, now) {
  var saved = profileMetadata ? profileMetadata[FEE_BREAK_KEY] : null;
  var until = saved && typeof saved.until === 'string' ? new Date(saved.until).getTime() : NaN;
  var moment = (now || new Date()).getTime();
  var from = !isNaN(until) && until > moment ? until : moment;
  return new Date(from + settings.inviteRewardDays * 86400000).toISOString();
}

// ================ The one discount ================ //

/**
 * The one discount an order gets: the candidate that saves the buyer the most.
 *
 * - A seller's own offers are used as they are. CapeSwap's offers (grand opening, creator
 *   code, Gold) are never more than CapeSwap's fee on the order.
 * - When two save the same, the first of this list wins: sale, shop code, bundle, grand
 *   opening, creator code, Gold. So on a tie the seller's own offer is the one used.
 *
 * @param {Object} moneySettings config/configMoney.js
 * @param {Object} order
 * @param {number} order.itemTotalInCents every item's price added up
 * @param {number} order.feeInCents CapeSwap's fee on the order before any discount
 * @param {number?} order.saleInCents what the items' running sales take off
 * @param {number?} order.shopCodeInCents what the seller's code takes off
 * @param {number?} order.bundleInCents what the seller's bundle discount takes off
 * @param {boolean?} order.grandOpening the server accepted the grand opening for this buyer
 * @param {number?} order.creatorCodeInCents what the creator code takes off
 * @param {boolean?} order.isGold the server found the buyer to be a Gold member
 * @returns {{ kind: string|null, amountInCents: number, paidBy: 'seller'|'capeswap'|null }}
 */
function chooseDeal(moneySettings, order) {
  var item = order && isWholeCents(order.itemTotalInCents) ? order.itemTotalInCents : 0;
  var fee = order && isWholeCents(order.feeInCents) ? order.feeInCents : 0;
  var amount = function(value, most) {
    var cents = isWholeCents(value) ? value : 0;
    return cents > most ? most : cents;
  };
  var safe = order || {};
  var candidates = [
    { kind: KIND_SALE, amountInCents: amount(safe.saleInCents, item) },
    { kind: KIND_SHOP_CODE, amountInCents: amount(safe.shopCodeInCents, item) },
    { kind: KIND_BUNDLE, amountInCents: amount(safe.bundleInCents, item) },
    {
      kind: KIND_GRAND_OPENING,
      amountInCents:
        safe.grandOpening === true
          ? amount(money.grandOpeningDiscountInCents(moneySettings, item), fee)
          : 0,
    },
    { kind: KIND_CREATOR_CODE, amountInCents: amount(safe.creatorCodeInCents, fee) },
    {
      kind: KIND_GOLD,
      amountInCents:
        safe.isGold === true ? amount(money.goldDiscountInCents(moneySettings, item), fee) : 0,
    },
  ];
  var best = candidates.reduce(function(winner, candidate) {
    return candidate.amountInCents > winner.amountInCents ? candidate : winner;
  }, candidates[0]);
  if (item <= 0 || best.amountInCents <= 0) {
    return { kind: null, amountInCents: 0, paidBy: null };
  }
  return {
    kind: best.kind,
    amountInCents: best.amountInCents,
    paidBy: SELLER_PAID_KINDS.indexOf(best.kind) >= 0 ? 'seller' : 'capeswap',
  };
}

/**
 * What a creator code takes off an order, before the cap at CapeSwap's fee: the set amount,
 * but only when the items cost at least the smallest order the code needs.
 *
 * @param {Object} settings config/configFeatures22.js
 * @param {number} itemTotalInCents
 * @returns {number} whole cents
 */
function creatorCodeOffInCents(settings, itemTotalInCents) {
  if (!settings || !isWholeCents(itemTotalInCents)) {
    return 0;
  }
  var off = settings.creatorCodeOffCents;
  var min = settings.creatorCodeMinOrderCents;
  return isWholeCents(off) && isWholeCents(min) && itemTotalInCents >= min ? off : 0;
}

module.exports = {
  KIND_SALE: KIND_SALE,
  KIND_SHOP_CODE: KIND_SHOP_CODE,
  KIND_BUNDLE: KIND_BUNDLE,
  KIND_GRAND_OPENING: KIND_GRAND_OPENING,
  KIND_CREATOR_CODE: KIND_CREATOR_CODE,
  KIND_GOLD: KIND_GOLD,
  SELLER_PAID_KINDS: SELLER_PAID_KINDS,
  SALE_KEY: SALE_KEY,
  BUNDLE_KEY: BUNDLE_KEY,
  SHOP_CODES_KEY: SHOP_CODES_KEY,
  SHOP_CODE_USES_KEY: SHOP_CODE_USES_KEY,
  FEE_BREAK_KEY: FEE_BREAK_KEY,
  INVITE_KEY: INVITE_KEY,
  INVITED_KEY: INVITED_KEY,
  DEAL_KEY: DEAL_KEY,
  BUNDLE_ITEMS_KEY: BUNDLE_ITEMS_KEY,
  TIME_ZONE: TIME_ZONE,
  isDay: isDay,
  today: today,
  daysBetween: daysBetween,
  readSale: readSale,
  saleState: saleState,
  activeSalePercent: activeSalePercent,
  percentOff: percentOff,
  priceAfterPercent: priceAfterPercent,
  normalizeCode: normalizeCode,
  codeTextProblem: codeTextProblem,
  readShopCode: readShopCode,
  readShopCodes: readShopCodes,
  findShopCode: findShopCode,
  readBundle: readBundle,
  bundleShippingCents: bundleShippingCents,
  feeBreakPercent: feeBreakPercent,
  feePercentToUse: feePercentToUse,
  extendedFeeBreakUntil: extendedFeeBreakUntil,
  chooseDeal: chooseDeal,
  creatorCodeOffInCents: creatorCodeOffInCents,
};
