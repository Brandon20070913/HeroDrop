/**
 * CapeSwap protection suite, Phase 2.2: what the comparison of the two factory stamps said.
 *
 * An order's metadata can be read by its buyer and its seller, so the answer isn't kept there: the
 * buyer would learn that their return was noticed, and what the seller's photo of the stamp says.
 * It is one small file in private storage for each order. The order only says that the buyer's
 * photo arrived.
 *
 * It belongs to one photo. Without a file for that photo (or when it can't be read) the answer
 * counts as "unsure": a person looks at the two photos.
 */
const suite = require('../../../src/config/configProtectionSuite');
const storage = require('../capeswapFirsts/privateStorage');

const fileOf = transactionId => `stamp-check-${`${transactionId}`.toLowerCase()}`;
const photoKeyOf = metadata => metadata?.[suite.lotCode.returnKey]?.photo?.photoKey || null;

const log = entry => {
  // What happened only. Never an order or a stamp.
  console.log(`[capeswap-protection] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

const saveStampCheck = ({ transactionId, photoKey, check, env = process.env, transport }) =>
  storage.putPrivateJson(fileOf(transactionId), { ...check, photoKey }, { env, transport });

/**
 * @param {Object} params { transactionId, metadata: the order's metadata }
 * @returns {Promise<{ result, why, reason, beforeCode, afterCode, at }|null>} never throws
 */
const readStampCheck = async ({ transactionId, metadata, env = process.env, transport }) => {
  const photoKey = photoKeyOf(metadata);
  if (!photoKey) {
    return null;
  }
  try {
    const saved = await storage.getPrivateJson(fileOf(transactionId), { env, transport });
    return saved?.photoKey === photoKey ? saved : null;
  } catch (e) {
    log({ event: 'stamp-check-unread' });
    return null;
  }
};

module.exports = { saveStampCheck, readStampCheck, fileOf };
