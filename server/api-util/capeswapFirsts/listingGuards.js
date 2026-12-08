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
 * Family Mode (10): when a live listing's title, description or first photo changed and the
 * seller did not say it is mature, the AI looks at it (matureCheck.js). If the AI thinks it is
 * likely mature, the listing goes to the Mature flags queue on /admin/review:
 *
 *   matureFlag: 'pending', matureReview: { at, reason }
 *
 * Approve there sets 'confirmed' (treated as mature), Reject sets 'cleared'. While the daily AI
 * budget is used up, the AI is skipped and the listing goes to the queue for a person to look.
 * What was looked at is noted as a short fingerprint, so the same content is never sent twice:
 *
 *   matureCheck: { hash, at }
 *
 * Edition Number Guard (6): editionGuard.js closes the newer of two listings with the same
 * edition number and sends both to the Edition duplicates queue.
 *
 * Receipt on File (7): a receipt saved on a draft (privateData.receipt) joins the Receipts queue
 * once the listing is live: receipt: { status: 'pending', at }. A receipt that is no longer on
 * the listing leaves the queue and the listing.
 *
 * Changes are written with the Integration API, which the listing watcher skips, so a change
 * made here never sets off another check.
 */
const configFirsts = require('../../../src/config/configFirsts');
const { findPreorderWords } = require('../../../src/util/capeswapFirstsCore');
const flags = require('../capeswapReview/flags');
const { isFirstOn } = require('./switches');
const { updateListingMetadata } = require('./integration');
const budget = require('../capeswapAi/budget');
const aiSettings = require('../capeswapAi/settings');
const { askAboutMature, contentHash, firstPhotoOf } = require('./matureCheck');
const { editionGuard } = require('./editionGuard');

const IN_HAND_BLOCK = 'inHandBlock';
const MATURE_CHECK = 'matureCheck';
const LIVE_STATES = ['published', 'pendingApproval'];
// Mature flags that already hide a listing: waiting for the team, or the team agreed
const MATURE_HIDDEN_FLAGS = ['pending', 'confirmed'];
const BUDGET_REASON =
  'The daily AI budget was used up, so the AI did not look at this listing. Please check it by eye.';
const AI_SAID_MATURE = 'The AI thinks this listing is likely mature.';

// The features whose checks run here; the listing watcher starts while any of them is on
const GUARDED_FEATURES = ['inHand', 'familyMode', 'editionGuard', 'receiptOnFile'];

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
 * Family Mode (10) on one listing.
 *
 * @param {Object} params
 * @param {Object} params.client the Integration API client
 * @param {string} params.listingId
 * @param {Object} params.listing the listing as listings/show returns it (data)
 * @param {Object?} params.deps tests: { ask, budgetReached, keySet, photoOf }
 * @returns {Promise<'flagged'|'queued'|'checked'|null>} what was done
 */
const matureGuard = async ({
  client,
  listingId,
  listing,
  env = process.env,
  now = Date.now(),
  deps = {},
}) => {
  if (!isFirstOn('familyMode', env)) {
    return null;
  }
  const { title = '', description = '', state, publicData = {}, metadata = {} } =
    listing?.attributes || {};
  // Only live listings. A listing the seller called mature, or one the team has, needs no look.
  if (
    !LIVE_STATES.includes(state) ||
    publicData.mature === true ||
    MATURE_HIDDEN_FLAGS.includes(metadata.matureFlag)
  ) {
    return null;
  }
  const {
    ask = askAboutMature,
    budgetReached = () => budget.isReached(env),
    keySet = () => aiSettings.hasKey(env),
    photoOf = firstPhotoOf,
  } = deps;

  const photo = await photoOf(client, listingId);
  const hash = contentHash({ title, description, imageId: photo.imageId });
  if (metadata[MATURE_CHECK]?.hash === hash) {
    return null;
  }
  const at = new Date(now).toISOString();
  const toQueue = reason =>
    updateListingMetadata(
      listingId,
      { matureFlag: 'pending', matureReview: { at, reason }, [MATURE_CHECK]: { hash, at } },
      client
    );

  if (budgetReached()) {
    await toQueue(BUDGET_REASON);
    log({ action: 'mature-queued-no-ai', listingId });
    return 'queued';
  }
  if (!keySet()) {
    // No AI key on this server: nothing is sent, and the listing is looked at once there is one
    log({ action: 'mature-skipped-no-key', listingId });
    return null;
  }

  let answer;
  try {
    answer = await ask({ title, description, photoUrl: photo.url });
  } catch (e) {
    if (e?.code === 'budget') {
      await toQueue(BUDGET_REASON);
      log({ action: 'mature-queued-no-ai', listingId });
      return 'queued';
    }
    // Looked at again on the next change
    log({ action: 'mature-ai-failed', listingId, code: e?.code || null });
    return null;
  }

  if (answer?.likelyMature) {
    await toQueue(answer.reason || AI_SAID_MATURE);
    log({ action: 'mature-flagged', listingId });
    return 'flagged';
  }
  await updateListingMetadata(listingId, { [MATURE_CHECK]: { hash, at } }, client);
  return 'checked';
};

/**
 * Every Firsts check on one listing. A check that fails never stops the others.
 *
 * @returns {Promise<Object>} { inHand, mature, edition }
 */
/**
 * Receipt on File (7): the queue follows the receipt saved on the listing.
 *
 * @returns {Promise<'queued'|'removed'|null>}
 */
const receiptGuard = async ({
  client,
  listingId,
  listing,
  env = process.env,
  now = Date.now(),
}) => {
  if (!isFirstOn('receiptOnFile', env)) {
    return null;
  }
  const { state, privateData = {}, metadata = {} } = listing?.attributes || {};
  const hasReceipt = typeof privateData.receipt?.photoKey === 'string';
  if (hasReceipt && !metadata.receipt && LIVE_STATES.includes(state)) {
    const at = new Date(now).toISOString();
    await updateListingMetadata(listingId, { receipt: { status: 'pending', at } }, client);
    return 'queued';
  }
  if (!hasReceipt && metadata.receipt) {
    await updateListingMetadata(listingId, { receipt: null }, client);
    return 'removed';
  }
  return null;
};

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
  try {
    const mature = await matureGuard({ client, listingId, listing, env, now });
    if (mature) {
      result.mature = mature;
    }
  } catch (e) {
    log({ action: 'mature-failed', listingId, status: e?.status || null });
  }
  try {
    const receipt = await receiptGuard({ client, listingId, listing, env, now });
    if (receipt) {
      result.receipt = receipt;
    }
  } catch (e) {
    log({ action: 'receipt-failed', listingId, status: e?.status || null });
  }
  try {
    const edition = await editionGuard({ client, listingId, listing, env, now });
    if (edition) {
      result.edition = edition;
    }
  } catch (e) {
    log({ action: 'edition-failed', listingId, status: e?.status || null });
  }
  return result;
};

/**
 * True while any feature with a check here is on (the listing watcher then runs).
 */
const anyGuardOn = (env = process.env) => GUARDED_FEATURES.some(id => isFirstOn(id, env));

module.exports = {
  IN_HAND_BLOCK,
  MATURE_CHECK,
  GUARDED_FEATURES,
  inHandGuard,
  matureGuard,
  runFirstsListingGuards,
  receiptGuard,
  anyGuardOn,
};
