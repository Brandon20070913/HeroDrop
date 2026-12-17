/**
 * CapeSwap Apple Pay and Google Pay (Build 2): the seller's payment account, for the wallet
 * button at checkout.
 *
 * POST /api/capeswap/checkout/wallet-account { listingId }
 *
 * Stripe's wallet button has to be told on whose behalf the payment is made ("onBehalfOf"), and
 * that has to be the same seller account Sharetribe puts on the payment. Only Sharetribe's
 * Integration API knows a seller's account, so the browser asks here. This is the server address
 * of Sharetribe's guide:
 * https://www.sharetribe.com/docs/how-to/payments/payment-request-button/
 *
 * For a signed-in buyer, while CHECKOUT_WALLETS is on (404 while it is off). The buyer names the
 * listing they are buying, not a person, so the address answers only for sellers with something
 * for sale, and never for the asker's own listing.
 *
 * Answers:
 *   { ok: true, account: 'acct_…' }   the seller's Stripe account id, and nothing else
 *   { ok: true, account: null }       no wallet button for this listing (closed listing, a seller
 *                                     without a payment account, or Sharetribe did not answer).
 *                                     Checkout goes on with the card form.
 *
 * It creates nothing and changes nothing: no payment, no charge, no transfer.
 */
const configBuying = require('../../src/config/configCapeSwapBuying');
const { isBuyingOn } = require('../api-util/capeswapBuying/switches');
const { getIntegrationClient } = require('../api-util/capeswapIntegration');
const {
  createUserLimit,
  isUuid,
  requireUser,
  sendError,
  sendOk,
} = require('../api-util/capeswapFirsts/routeHelpers');

const lookupLimit = createUserLimit(configBuying.wallets.accountLookup);

// What a Stripe account id looks like
const ACCOUNT_ID_PATTERN = /^acct_[A-Za-z0-9]{8,64}$/;
const CACHE_MAX = 500;

// listing id -> { sellerId, account, at }. A seller's account does not change from one minute
// to the next, and the Integration API allows about one read a second.
const cache = new Map();

const log = entry => {
  console.log(`[capeswap-checkout] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

// Sharetribe's ids come as plain text here, or as { uuid }
const idOf = id => (id && typeof id === 'object' ? id.uuid : id) || null;

/**
 * The seller and their payment account, from "listings/show" with the author and the author's
 * Stripe account included.
 *
 * @param {Object} shown the Integration API's answer
 * @returns {{ sellerId: string|null, account: string|null }}
 */
const sellerAccountOf = shown => {
  const listing = shown?.data;
  const included = shown?.included || [];
  const sellerId = idOf(listing?.relationships?.author?.data?.id);
  const nothing = { sellerId, account: null };
  if (!listing || !sellerId) {
    return nothing;
  }
  const { state, deleted } = listing.attributes || {};
  if (deleted || state !== 'published') {
    return nothing;
  }
  const seller = included.find(r => r?.type === 'user' && idOf(r.id) === sellerId);
  if (!seller || seller.attributes?.banned || seller.attributes?.deleted) {
    return nothing;
  }
  const accountRef = idOf(seller.relationships?.stripeAccount?.data?.id);
  const stripeAccount = accountRef
    ? included.find(r => r?.type === 'stripeAccount' && idOf(r.id) === accountRef)
    : null;
  const account = stripeAccount?.attributes?.stripeAccountId;
  return seller.attributes?.stripeConnected && ACCOUNT_ID_PATTERN.test(`${account || ''}`)
    ? { sellerId, account }
    : nothing;
};

const walletAccount = async (req, res, options = {}) => {
  const { env = process.env, now = Date.now } = options;
  if (!isBuyingOn('checkoutWallets', env)) {
    return sendError(res, 'not-found');
  }
  const listingId = req.body?.listingId;
  if (!isUuid(listingId)) {
    return sendError(res, 'bad-request');
  }
  const who = await requireUser(req, res);
  if (!who) {
    return null;
  }
  if (!lookupLimit(res, who.userId)) {
    return null;
  }

  const answer = found =>
    // A member's own listing cannot be bought, so there is nothing to tell
    sendOk(res, {
      account: found.sellerId && found.sellerId !== who.userId ? found.account : null,
    });

  const cacheMs = configBuying.wallets.accountCacheMinutes * 60 * 1000;
  const remembered = cache.get(listingId);
  if (remembered && now() - remembered.at < cacheMs) {
    return answer(remembered);
  }

  const client = 'client' in options ? options.client : getIntegrationClient();
  if (!client) {
    return sendOk(res, { account: null });
  }
  let found;
  try {
    const shown = await client.get('listings/show', {
      id: listingId,
      include: 'author.stripeAccount',
    });
    found = sellerAccountOf(shown);
  } catch (e) {
    // The wallet button stays away and the card form works as always. No ids in the log.
    log({ event: 'wallet-account-failed', status: e?.status || null });
    return sendOk(res, { account: null });
  }
  if (cache.size >= CACHE_MAX) {
    cache.clear();
  }
  cache.set(listingId, { ...found, at: now() });
  return answer(found);
};

// Tests only
const resetWalletAccountsForTests = () => cache.clear();

module.exports = { walletAccount, sellerAccountOf, resetWalletAccountsForTests };
