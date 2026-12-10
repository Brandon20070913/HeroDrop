/**
 * CapeSwap Send as a gift (22 features, 10): the small rules the website and the server share.
 *
 * At checkout a buyer can tick "This is a gift" and write a short message. Both are saved on
 * the order (its protectedData: gift, giftMessage), where the buyer and the seller can read
 * them and nobody else.
 *
 * It is a plain "module.exports" file with no imports, so the server can read it too.
 */

// Line breaks and tabs are fine in a message; other control characters are not
const CONTROL_CHARACTERS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

/**
 * A gift message as it is saved: tidy spaces, at most two line breaks in a row, and no longer
 * than "max" characters (an emoji counts as one).
 *
 * @param {*} text what the buyer typed
 * @param {number} max the longest message (configFeatures22.giftMessageMax)
 * @returns {string} '' when there is no message
 */
const cleanGiftMessage = (text, max) => {
  if (typeof text !== 'string') {
    return '';
  }
  const tidy = text
    .replace(/\r\n?/g, '\n')
    .replace(CONTROL_CHARACTERS, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return Array.from(tidy)
    .slice(0, Math.max(0, max))
    .join('')
    .trim();
};

/**
 * What an order says about being a gift.
 *
 * @param {Object?} protectedData the order's protectedData
 * @returns {{ isGift: boolean, message: string }}
 */
const giftOf = protectedData => {
  const isGift = !!protectedData && protectedData.gift === true;
  const message =
    isGift && typeof protectedData.giftMessage === 'string' ? protectedData.giftMessage : '';
  return { isGift, message };
};

module.exports = { cleanGiftMessage, giftOf };
