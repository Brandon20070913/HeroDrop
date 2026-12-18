// CapeSwap launch switch (overnight job, December 2026).
//
// LAUNCH_MODE, a server setting on Render, has two values:
//   sellers_only  Sellers can sign up, pass the ID check, set up payouts, list items, and
//                 everyone can heart items and build collections. Buy now, cart checkout and
//                 offers are closed: the buttons say "Buying opens <date>", and the server
//                 refuses every purchase and every offer.
//   open          Everything works.
// Without the setting, or with any other word in it, the site is in sellers_only. Only the
// exact word "open" opens buying. (Safe default: a new service never takes money by mistake.)
//
// LAUNCH_BUYING_OPENS: the day buying opens, written YYYY-MM-DD (for example 2027-01-20). It is
// shown in the "Buying opens ..." line, the top banner and the home news post. Without it, or
// when it is not a real date, defaultBuyingOpens below is used. It only changes words: buying
// opens when LAUNCH_MODE says "open", not by itself on that day.
//
// (The file ends with "module.exports" on purpose: the server reads it too.)
const configCapeSwapLaunchMode = {
  modeSetting: 'LAUNCH_MODE',
  buyingOpensSetting: 'LAUNCH_BUYING_OPENS',
  defaultBuyingOpens: '2027-01-20',
};

module.exports = configCapeSwapLaunchMode;
