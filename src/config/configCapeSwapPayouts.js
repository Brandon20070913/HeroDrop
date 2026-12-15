// CapeSwap payouts (fix #29 of the "50 fixes" job): the numbers behind "Your payout is sent
// about [date]" on a seller's sale page.
//
// These numbers only change the date sellers see. They don't change when money moves: that is
// set by the order process in Console (Build > Transactions) and by Stripe. Keep them the same
// as those.
//
// After changing a value, save the file. The online site needs a new deploy.
//
// (The file ends with "module.exports" on purpose: the server can read it too.)
const configCapeSwapPayouts = {
  // The order process marks an order received this many days after the seller marks it
  // shipped, unless the buyer does it first (transition/auto-mark-received, "P14D"). The payout
  // is sent at that moment.
  autoReceivedDays: 14,

  // Then the money travels to the seller's bank. The site never promises that day: it says the
  // money "usually reaches your bank within a few business days, and can take up to" this many
  // business days (Brandon's answer to Q7, December 15). Stripe says payouts like ours typically
  // take 1-4 business days; Sharetribe's help says 5 to 10.
  bankBusinessDaysUpTo: 10,
};

module.exports = configCapeSwapPayouts;
