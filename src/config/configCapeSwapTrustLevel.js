/**
 * CapeSwap Quick list and Boost trust (fix #28 of the "50 fixes" job).
 *
 * A new listing asks only what it needs to go live: photos, title, item type, universe,
 * condition, price, shipping, "In hand" and "Mature". The trust parts below can be added later,
 * from the seller's own listing ("Boost trust"), and the listing shows "Trust level 3 of 6".
 *
 * Some parts stay required before publishing, because their own rules say so:
 * - Box condition, for an item with a box (Box Condition Map, 1)
 * - The sticker or seal close-up, for a brand on the sticker list (Sticker & Seal Check, 5)
 * - The return fingerprint, from $100 (Return Fingerprint, 16)
 *
 * (The file ends with "module.exports" so the server could read it too.)
 */
const configCapeSwapTrustLevel = {
  // The trust parts, in the order the seller sees them. Each one counts only while its own
  // feature is switched on (configFirsts.js) and it fits the item.
  parts: ['care', 'boxMap', 'sticker', 'edition', 'retail', 'receipt', 'protector', 'fingerprint'],

  // Item types (the "Category" field) a part doesn't fit. A part that isn't listed fits every
  // item type. Box condition and the sticker have their own rules (a box to map, a brand on the
  // sticker list). The return fingerprint fits every item, because it's required from $100.
  skipForItemTypes: {
    edition: ['comics', 'lego-sets', 'apparel', 'bundles-lots'],
    retail: ['bundles-lots'],
    receipt: ['bundles-lots'],
    protector: ['apparel', 'cosplay-props', 'bundles-lots'],
  },
};

module.exports = configCapeSwapTrustLevel;
