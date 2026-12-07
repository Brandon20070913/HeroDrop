/**
 * CapeSwap Photo descriptions (AI feature 18): the short description of each listing photo,
 * used as the photo's alt text (what a screen reader says, and what search engines read).
 *
 * The descriptions live in the listing's public data, by image ID:
 *   publicData.capeswapAltText = { '<image id>': 'Boxed LEGO Millennium Falcon set, front' }
 *
 * The AI writes the ones that are missing; the seller can change any of them. An empty text
 * means the seller cleared it: the AI leaves it alone and the plain "listing photo 1/4" is used.
 *
 * This file is read by the website and by the server. It is a plain CommonJS file with
 * simple syntax on purpose: keep it free of imports and of React.
 */

var ALT_TEXT_KEY = 'capeswapAltText';
var MAX_ALT_TEXT = 125;
var MAX_DESCRIBED_IMAGES = 30;

/**
 * A description tidied: one line, no angle brackets, at most 125 characters.
 */
function tidyAltText(value) {
  if (typeof value !== 'string') {
    return '';
  }
  return value
    .replace(/[\u0000-\u001f<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_ALT_TEXT)
    .trim();
}

/**
 * The saved descriptions of a listing: { imageId: text }, only well-formed ones.
 */
function savedAltTexts(publicData) {
  var saved = publicData && publicData[ALT_TEXT_KEY];
  var result = {};
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) {
    return result;
  }
  Object.keys(saved)
    .slice(0, MAX_DESCRIBED_IMAGES * 2)
    .forEach(function(id) {
      if (typeof saved[id] === 'string') {
        result[id] = tidyAltText(saved[id]);
      }
    });
  return result;
}

/**
 * The description of one photo of a listing, or '' when there is none.
 *
 * @param {Object} listing with attributes.publicData
 * @param {Object|string} image the image entity or its ID
 */
function altTextFor(listing, image) {
  var id = typeof image === 'string' ? image : image && image.id && image.id.uuid;
  if (!id) {
    return '';
  }
  var publicData = listing && listing.attributes && listing.attributes.publicData;
  return savedAltTexts(publicData)[id] || '';
}

module.exports = {
  ALT_TEXT_KEY: ALT_TEXT_KEY,
  MAX_ALT_TEXT: MAX_ALT_TEXT,
  MAX_DESCRIBED_IMAGES: MAX_DESCRIBED_IMAGES,
  tidyAltText: tidyAltText,
  savedAltTexts: savedAltTexts,
  altTextFor: altTextFor,
};
