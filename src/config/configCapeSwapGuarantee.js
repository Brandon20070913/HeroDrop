// The CapeSwap Guarantee: the numbers of a claim, in one place.
//
// The site reads them here: the "CapeSwap Guarantee" panel by the Buy button, the Help page
// answers about claims, and the rules the Ask CapeSwap assistant follows. The "Returns and
// refunds" page is written in Console (Build > Content > Pages), so it says the same numbers in
// its own words: when a number changes here, change that page too, in Dev and in Test.
//
// After changing a value, save the file. The online site needs a new deploy.
//
// (The file ends with "module.exports" on purpose: the server reads it too. Keep it a plain
// list of settings.)
const configCapeSwapGuarantee = {
  // The buyer reports a problem within this many days of delivery, with photos
  reportDays: 3,

  // Then the seller has this many days to answer with their side and their photos
  sellerAnswerDays: 2,

  // Then CapeSwap decides within this many days
  decideDays: 2,

  // An approved claim: the buyer sends the item back within this many days of the decision
  sendBackDays: 5,
};

module.exports = configCapeSwapGuarantee;
