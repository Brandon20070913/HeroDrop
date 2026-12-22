/**
 * CapeSwap protection suite, the handwritten code photo: a photo that fails the check can be
 * tried again, and after a few fails in a row the next failed photo goes to the admin review
 * queue with the reason, so an honest seller is never stuck and a dishonest one is looked at.
 *
 * Kept in the listing's metadata (only this server writes it): { n: fails in a row, at }.
 */
const config = require('../../../src/config/configProtectionSuite');

const { failsKey, failsBeforeReview } = config.proof;

const failsOf = metadata => {
  const n = metadata?.[failsKey]?.n;
  return Number.isInteger(n) && n > 0 ? n : 0;
};

/**
 * Notes one more failed photo.
 *
 * @returns {Promise<boolean>} true when this one goes to the review queue
 */
const failedProof = async ({ client, listingId, metadata, now = Date.now() }) => {
  const fails = failsOf(metadata) + 1;
  if (client) {
    try {
      await client.post('listings/update', {
        id: listingId,
        metadata: { [failsKey]: { n: fails, at: new Date(now).toISOString() } },
      });
    } catch (e) {
      // Not counted this time: the seller can still try again
    }
  }
  return fails > failsBeforeReview;
};

/**
 * The metadata change that forgets the fails, or {} when there are none.
 */
const noFails = metadata => (failsOf(metadata) ? { [failsKey]: null } : {});

module.exports = { failedProof, failsOf, noFails };
