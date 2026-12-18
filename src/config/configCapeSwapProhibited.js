// CapeSwap: the "What you can't sell" page, at /prohibited-items (fix #39 of the "50 fixes" job).
//
// A product rule list (Brandon, Dec 18 2026): one group per kind of item, each with a heading
// and one or two plain sentences with examples. The words are in src/translations/en.json:
//   HeroDrop.prohibitedItems.section.<id>.title   the heading
//   HeroDrop.prohibitedItems.section.<id>.text    the sentences under it (leave it out for none)
//
// HOW TO EDIT
// - Change the order, or take a group out: edit the list below.
// - Add a group: add an id here (small letters, no spaces) and its title and text in en.json.
// - The Seller help answer "What can't I sell?" (configCapeSwapSellerHelp.js) names some of
//   these groups. Change it too when a group is added or taken out.
//
// (The file ends with "module.exports" on purpose: that is the form the server can read.)
const configCapeSwapProhibited = {
  sections: [
    'bootlegs',
    'recasts',
    'unlicensed',
    'digital',
    'stolen',
    'notInHand',
    'weapons',
    'adult',
  ],
};

module.exports = configCapeSwapProhibited;
