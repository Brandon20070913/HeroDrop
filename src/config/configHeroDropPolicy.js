// HeroDrop policy pages: Fees, Shipping rules, Returns and refunds.
//
// The pages themselves are written in Console (Build > Content > Pages), so their words are
// edited there. This file only holds the links to them from the rest of the site:
// - the footer ("Help" group): Fees, Shipping rules, Returns and refunds
// - the item page: "Covered by the HeroDrop Guarantee" opens Returns and refunds
// - the sell form (price step): "HeroDrop takes 5% when your item sells" opens Fees
// - the price list at checkout: "What is this fee?" beside the buyer's fee opens Fees
const configHeroDropPolicy = {
  // Show those links? false = no link anywhere.
  // Switch to true only when all three pages exist in Console, so that no link ever opens
  // "page not found".
  linksOn: true,

  // The ID of each page in Console. It is the last part of the page's address:
  // the page with the ID "fees" is at /p/fees.
  pages: {
    fees: 'fees',
    shipping: 'shipping',
    returns: 'returns-and-refunds',
  },
};

// (The file ends with "module.exports" on purpose: the server reads it too, for the Ask
// CapeSwap help assistant. Keep it free of imports.)
module.exports = configHeroDropPolicy;
