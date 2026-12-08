/**
 * CapeSwap 20 Firsts: the checks this server runs on a listing after it was saved. They run
 * inside the listing checks (capeswapReview/listingChecks.js): right after the seller saves,
 * and from the listing watcher, which reads Sharetribe's listing events every minute. So a
 * listing saved anywhere (the sell form, the API, Console) is checked.
 *
 * In-Hand Promise (8): CapeSwap lists only items that are in hand. The sell form already stops
 * a seller whose title or description says preorder, pre-order, presale, pre-sale or coming
 * soon. If such a listing is live anyway, this closes it and notes why in its metadata:
 *
 *   inHandBlock: { words: 'pre-order', at: ISO time, closed: true when this closed it }
 *
 * Once the words are gone, the note is removed and a listing this closed opens again (unless
 * a review on /admin/review keeps it closed).
 *
 * Changes are written with the Integration API, which the listing watcher skips, so a change
 * made here never sets off another check.
 */
const configFirsts = require('../../../src/config/configFirsts');
const { findPreorderWords } = require('../../../src/util/capeswapFirstsCore');
const flags = require('../capeswapReview/flags');
const { isFirstOn } = require('./switches');
const { updateListingMetadata } = require('./integration');

const IN_HAND_BLOCK = 'inHandBlock';
const LIVE_STATES = ['published', 'pendingApproval'];

// The features whose checks run here; the listing watcher starts while any of them is on
const GUARDED_FEATURES = ['inHand'];

const log = entry => {
  console.log(`[capeswap-firsts-guard] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

const blockOf = metadata => {
  const block = metadata?.[IN_HAND_BLOCK];
  return block && typeof block === 'object' && !Array.isArray(block) ? block : null;
};

/**
 * In-Hand Promise (8) on one listing.
 *
 * @param {Object} params
 * @param {Object} params.client the Integration API client
 * @param {string} params.listingId
 * @param {Object} params.listing the listing as listings/show returns it (data)
 * @returns {Promise<'closed'|'marked'|'cleared'|'reopened'|null>} what was done
 */
const inHandGuard = async ({ client, listingId, listing, env = process.env, now = Date.now() }) => {
  if (!isFirstOn('inHand', env)) {
    return null;
  }
  const { title = '', description = '', state, metadata = {} } = listing?.attributes || {};
  const words = findPreorderWords(`${title}\n${description || ''}`, configFirsts.preorderWords);
  const block = blockOf(metadata);

  if (words && LIVE_STATES.includes(state)) {
    const closing = state === 'published';
    await updateListingMetadata(
      listingId,
      {
        [IN_HAND_BLOCK]: {
          words: `${words}`.slice(0, 40),
          at: new Date(now).toISOString(),
          closed: closing || block?.closed === true,
        },
      },
      client
    );
    if (closing) {
      await client.post('listings/close', { id: listingId });
    }
    log({ action: closing ? 'closed' : 'marked', listingId });
    return closing ? 'closed' : 'marked';
  }

  if (!words && block) {
    await updateListingMetadata(listingId, { [IN_HAND_BLOCK]: null }, client);
    const reopen = state === 'closed' && block.closed === true && !flags.mustStayClosed(metadata);
    if (reopen) {
      await client.post('listings/open', { id: listingId });
    }
    log({ action: reopen ? 'reopened' : 'cleared', listingId });
    return reopen ? 'reopened' : 'cleared';
  }
  return null;
};

/**
 * Every Firsts check on one listing. A check that fails never stops the others.
 *
 * @returns {Promise<Object>} { inHand }
 */
const runFirstsListingGuards = async ({ client, listingId, listing, env, now }) => {
  const result = {};
  try {
    const inHand = await inHandGuard({ client, listingId, listing, env, now });
    if (inHand) {
      result.inHand = inHand;
    }
  } catch (e) {
    log({ action: 'in-hand-failed', listingId, status: e?.status || null });
  }
  return result;
};

/**
 * True while any feature with a check here is on (the listing watcher then runs).
 */
const anyGuardOn = (env = process.env) => GUARDED_FEATURES.some(id => isFirstOn(id, env));

module.exports = {
  IN_HAND_BLOCK,
  GUARDED_FEATURES,
  inHandGuard,
  runFirstsListingGuards,
  anyGuardOn,
};
