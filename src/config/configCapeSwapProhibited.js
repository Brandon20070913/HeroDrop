// CapeSwap: the "What you can't sell" page, at /prohibited-items (fix #39 of the "50 fixes" job).
//
// The words are placeholders until the lawyer's final wording comes in. The headings (and a
// short text under each, when there is one) are in src/translations/en.json:
//   HeroDrop.prohibitedItems.section.<id>.title   the heading
//   HeroDrop.prohibitedItems.section.<id>.text    the text under it (leave it out for none)
//
// HOW TO EDIT
// - Change the order, or take a section out: edit the list below.
// - Add a section: add an id here (small letters, no spaces) and its title in en.json.
// - Once the final wording is in, set draftNote to false to take away the line
//   "Final wording coming from our lawyer."
//
// (The file ends with "module.exports" on purpose: that is the form the server can read.)
const configCapeSwapProhibited = {
  draftNote: true,
  sections: ['bootlegs', 'recasts', 'weapons', 'adult', 'stolen', 'notInHand'],
};

module.exports = configCapeSwapProhibited;
