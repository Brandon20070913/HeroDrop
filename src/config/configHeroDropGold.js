// HeroDrop Gold: the yearly membership with a lower buyer fee. Every setting is in this file.
// The website and the server both read it, so the fee a Gold member is shown and the fee the
// server charges follow the same numbers.
//
// After changing a value, save the file. On your own computer the page updates by itself.
// The online site needs a new deploy.
//
// Joining and paying for Gold happen on Stripe's own pages, through the two links below. The
// links are not secrets. Never put a Stripe key (sk_..., rk_..., whsec_...) in this file.
//
// (The file ends with "module.exports" on purpose: that is the form the server can read.
// Keep it a plain list of settings.)
const configHeroDropGold = {
  // The main switch. false: Gold does not exist. Nobody sees anything about it, the server
  // asks Sharetribe nothing extra, and every buyer pays the normal fee, exactly as before
  // Gold was built. true: a Gold member pays the lower fee below, and the Gold texts show.
  goldOn: true,

  // The buyer fee of a Gold member, in percent of the item price. Shipping is never part of
  // it. The smallest fee you set in Console (today $2) stays the same for Gold members, and
  // so does the seller's fee.
  goldBuyerFeePercent: 2,

  // The two links, pasted from Stripe. A button whose link is empty is hidden.
  // While testing, paste Stripe's TEST links here (they contain "test_").
  //
  //   joinUrl     the payment link of the yearly Gold membership
  //   manageUrl   the customer portal link, where a member changes or cancels
  joinUrl: 'https://buy.stripe.com/test_fZudR8eOF7GFdpl6V03VC02',
  manageUrl: '',

  // ---------------------------------------------------------------------------------------
  // The rest is what the site SHOWS and how it knows a member. You rarely change these.
  // ---------------------------------------------------------------------------------------

  // The price the site shows, in US dollars for one year. What a member really pays is set
  // in Stripe, on the payment link. Keep the two the same. The site also shows this as a
  // price per month ("$25 a month, billed yearly"): the yearly price divided by 12.
  yearlyPriceUsd: 300,

  // The normal buyer fee, as you set it in Sharetribe Console (Build > Transactions >
  // Commission): the percent, and the smallest fee in cents (200 is $2.00). The site uses
  // these two numbers ONLY to write sentences such as "save $150". The server never charges
  // from them: it reads the real fee from Console every time. If you change the buyer fee in
  // Console, change these two numbers as well, or the "save" sentences will be wrong.
  regularBuyerFeePercent: 5,
  minimumBuyerFeeInCents: 200,

  // The item page says "Gold members pay a 2% fee on this item and save $X." on items that
  // cost this much or more, in US dollars.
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
