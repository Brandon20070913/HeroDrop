// CapeSwap Gold: the yearly membership that takes a part off the item price of every order.
// The website and the server both read this file, so the savings a Gold member is shown and the
// savings the server gives follow the same numbers. The numbers themselves (the percent off and
// the yearly price) are in config/configMoney.js, with every other money number.
//
// After changing a value, save the file. On your own computer the page updates by itself.
// The online site needs a new deploy.
//
// Joining and paying for Gold happen on Stripe's own pages, through the two links below. The
// links are not secrets. Never put a Stripe key (sk_..., rk_..., whsec_...) in this file.
//
// (The file ends with "module.exports" on purpose: that is the form the server can read.
// Keep it a plain list of settings.)
const money = require('./configMoney');
const { pickPaymentLink } = require('./capeswapPaymentLinks');

// Stripe's TEST link for Gold. It is used only while the site has a TEST Stripe key (pk_test_),
// as staging does, and only when the setting REACT_APP_GOLD_JOIN_URL is not set
// (capeswapPaymentLinks.js). The live site never shows it.
const TEST_JOIN_URL = 'https://buy.stripe.com/test_fZudR8eOF7GFdpl6V03VC02';

const configHeroDropGold = {
  // The main switch. false: Gold does not exist. Nobody sees anything about it, the server
  // asks Sharetribe nothing extra, and every buyer pays the normal price. true: a Gold member
  // gets the Gold savings on every order, and the Gold texts show.
  goldOn: true,

  // Percent taken off the item price of a Gold member's order. Shipping is never discounted,
  // and the seller's money never changes. Read from config/configMoney.js: change it there.
  goldDiscountPercent: money.goldDiscountPercent,

  // The two links, from Stripe. A button whose link is empty is hidden.
  // They are build-time settings on Render (capeswapPaymentLinks.js has the rules):
  //
  //   joinUrl     the payment link of the yearly Gold membership: REACT_APP_GOLD_JOIN_URL
  //               (without it: the test link above, only while the Stripe key is a test key)
  //   manageUrl   the customer portal link, where a member changes or cancels:
  //               REACT_APP_MEMBERSHIP_MANAGE_URL (the same link as Premium's)
  joinUrl: pickPaymentLink({
    setting: process.env.REACT_APP_GOLD_JOIN_URL,
    testFallback: TEST_JOIN_URL,
    publishableKey: process.env.REACT_APP_STRIPE_PUBLISHABLE_KEY,
  }),
  manageUrl: pickPaymentLink({
    setting: process.env.REACT_APP_MEMBERSHIP_MANAGE_URL,
    testFallback: '',
    publishableKey: process.env.REACT_APP_STRIPE_PUBLISHABLE_KEY,
  }),

  // ---------------------------------------------------------------------------------------
  // The rest is what the site SHOWS and how it knows a member. You rarely change these.
  // ---------------------------------------------------------------------------------------

  // The price the site shows, in US dollars for one year. What a member really pays is set
  // in Stripe, on the payment link. Keep the two the same. The site also shows this as a
  // price per month ("$25 a month, billed yearly"): the yearly price divided by 12.
  // Read from config/configMoney.js: change it there.
  yearlyPriceUsd: money.goldYearlyPriceUsd,

  // The item page says "Gold members get 3% off this item and save $X." to people who are not
  // Gold members, on items that cost this much or more, in US dollars.
  itemNoteFromPriceUsd: 1000,

  // The item price of the example on the membership page, in US dollars.
  examplePriceUsd: 5000,

  // How the site knows who is Gold: a value with this name on the user's "metadata", which
  // only the marketplace owner can set, in Sharetribe Console. A user cannot change it from
  // their browser. The steps are in herodrop-kit/GOLD-REPORT.md.
  memberMetadataKey: 'gold',

  // When a signed-in user clicks the join button, the site adds their HeroDrop user ID and
  // their email address to the Stripe link, so you can match the payment to the account.
  // true: the email cannot be changed on Stripe's page. false: the buyer may change it.
  lockEmailAtStripe: true,
};

module.exports = configHeroDropGold;
