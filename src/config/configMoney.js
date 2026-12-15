// CapeSwap money: every number about fees, memberships and the grand opening is in this file,
// and only here. The website and the server both read it. Every sum the server charges and
// every sentence that names one of these numbers takes it from here.
//
// After changing a value, save the file. On your own computer the page updates by itself.
// The online site needs a new deploy.
//
// The rules these numbers follow:
// - Buyers pay no CapeSwap fee. The price on a listing is the full price. Only shipping is added.
// - Sellers pay CapeSwap a part of the item price when it sells. Never on shipping or tax.
// - An order gets one discount at most: the one that saves the buyer the most, out of a seller's
//   sale, code or bundle, the grand opening, a creator code and Gold (user friction Q6; the
//   rule is in src/util/capeswapDealsCore.js, chooseDeal).
// - The discounts on an order are never more than CapeSwap's fee on that order.
// - The server works out every sum itself, in whole cents, rounded to the nearest cent.
//
// (The file ends with "module.exports" on purpose: that is the form the server can read.
// Keep it a plain list of settings.)
const configMoney = {
  // What a seller pays CapeSwap when an item sells, in percent of the item price.
  // Shipping is never part of it. Listing is free.
  //
  // Sharetribe Console holds the fee that is really charged: Console > Monetization >
  // Commission, "Provider commission". Keep the two the same. When they differ, the server
  // writes a warning in its log when it starts.
  sellerFeePercent: 10,

  // The smallest seller fee, in cents. 0 means there is no smallest fee.
  // In Console this is the provider commission's "minimum" (leave it empty for 0).
  minimumSellerFeeInCents: 0,

  // What a buyer pays CapeSwap on top of the price, in percent of the item price.
  // 0 means nothing: the server never adds a buyer fee line, whatever Console says.
  // In Console the customer commission should be 0 with no minimum, so the two agree.
  buyerFeePercent: 0,

  // CapeSwap Gold: percent taken off the item price of every order a Gold member places.
  // Shipping is never discounted.
  goldDiscountPercent: 3,

  // CapeSwap Gold: the yearly price the site shows, in US dollars. What a member really pays
  // is set in Stripe, on the Gold payment link. Keep the two the same.
  goldYearlyPriceUsd: 300,

  // CapeSwap Premium: percent of the item price a Premium member earns back in rewards on
  // every order. (Rewards are shown only while the Rewards switch in
  // configHeroDropPremium.js is on.)
  premiumRewardsPercent: 2,

  // Rewards for an account without Premium, in percent. 0 means none.
  freeAccountRewardsPercent: 0,

  // Grand opening offer: percent taken off the item price of a buyer's first purchase.
  // Shipping is never discounted. The code, the on/off switch and the time zone are in
  // heroDropPromo.js.
  grandOpeningPercentOff: 10,

  // Grand opening offer: the most one order can save, in cents. 4000 is $40.00.
  grandOpeningMaxDiscountInCents: 4000,

  // Grand opening offer: the last day, as 'YYYY-MM-DD'. The offer works all through this day
  // (US Pacific time) and stops when the day is over.
  grandOpeningEndDate: '2027-07-31',
};

module.exports = configMoney;
