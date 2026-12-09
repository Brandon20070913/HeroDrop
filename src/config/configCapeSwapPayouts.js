// CapeSwap payouts (fix #29 of the "50 fixes" job): the numbers behind "You'll be paid about
// [date]" on a seller's sale page.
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

  // Then the money takes this many business days to reach the seller's bank. Stripe says payouts
  // like ours "typically take 1-4 business days". Check Stripe Dashboard > Settings > Payouts.
  bankBusinessDays: 2,
};

module.exports = configCapeSwapPayouts;
