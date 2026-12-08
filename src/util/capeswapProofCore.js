/**
 * CapeSwap 20 Firsts, Batch 2 (proof): the rules, with nothing that needs a browser, so the
 * website, the server and the tests share them.
 *
 * - Sticker & Seal Check (5): is the listing's brand one that puts a sticker or seal on its
 *   boxes, and which tip goes with it.
 *
 * It is a plain "module.exports" file with no imports, like capeswapFirstsCore.js, so the
 * server can read it without a build step.
 */

// ================ Names ================ //

/**
 * A name made easy to compare: lower case, letters and digits only. "Good Smile Company",
 * "good-smile-company" and "GoodSmile Company" all become "goodsmilecompany".
 *
 * @param {string} name
 * @returns {string}
 */
const comparableName = name =>
  `${name || ''}`
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');

// ================ Sticker & Seal Check (5) ================ //

/**
 * The entry of the sticker brand list that matches the listing's brand, or null.
 *
 * The brand is a Console field: the listing saves its option ID (like "hot-toys"), and the
 * option has a label (like "Hot Toys"). Either one may match a name on the list.
 *
 * @param {Array<string>} brandNames the listing's brand option ID and its label
 * @param {Array<{ name: string, tip?: string }>} stickerBrands from configFirsts.js
 * @returns {{ name: string, tip: string|null }|null}
 */
const stickerBrandOf = (brandNames, stickerBrands) => {
  const names = (Array.isArray(brandNames) ? brandNames : [brandNames])
    .map(comparableName)
    .filter(Boolean);
  if (names.length === 0) {
    return null;
  }
  const entry = (stickerBrands || []).find(b => names.includes(comparableName(b?.name)));
  if (!entry) {
    return null;
  }
  const tip = typeof entry.tip === 'string' && entry.tip.trim() !== '' ? entry.tip.trim() : null;
  return { name: entry.name, tip };
};

module.exports = {
  comparableName,
  stickerBrandOf,
};
