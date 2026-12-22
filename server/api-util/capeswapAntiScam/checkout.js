/**
 * CapeSwap anti-scam layers at checkout (server side). Nothing here changes a price, a fee or a
 * line item. While a layer is off it asks nothing.
 *
 *   Layer 3 (ANTI_SCAM_BURNER_BLOCK): before an order starts, its shipping address, its phone,
 *   the buyer's account phone and a saved card the buyer picked are checked against the hashed
 *   identifiers of banned buyers (identifiers.js). A match stops the checkout with a plain
 *   "account under review" message (never which identifier matched), and is kept for admins.
 *   A new card is only known after the buyer's bank says yes and before the payment is taken:
 *   the checkout page asks /api/capeswap/anti-scam/check-payment then (see the route).
 *
 *   Layer 5 (ANTI_SCAM_BUYER_ID_CHECK): a buyer with no completed purchase who buys an item of
 *   $250 or more (ANTI_SCAM_BUYER_ID_MIN_CENTS) checks their ID once with Stripe Identity first.
 *   A check the buyer finished in Stripe's window is read here and marked on their account
 *   (metadata capeswapBuyerIdVerified, which only this server writes).
 */
const config = require('../../../src/config/configAntiScam');
const sealedCore = require('../../../src/util/capeswapSealedCore');
const scamCore = require('../../../src/util/capeswapAntiScamCore');
const { fetchOwnOrders } = require('../capeswapNew12/buyerPause');
const { getIntegrationClient } = require('../capeswapIntegration');
const { PAYING_STEPS } = require('../capeswapClaims/checkout');
const { isLayerOn, identityKeyOf, buyerIdMinCents } = require('./switches');
const identifiers = require('./identifiers');
const stripe = require('./stripe');

const REVIEW_TEXT = 'capeswapAccountReview';
const ID_CHECK_PREFIX = 'capeswapBuyerIdCheck/';
// The user's private data key of an ID check the buyer started (written by this server)
const SESSION_KEY = 'capeswapIdCheckSession';
const VERIFIED_KEY = config.buyerId.verifiedKey;

const errorOf = (text, status, data) => {
  const error = new Error(text);
  error.status = status;
  error.statusText = text;
  error.data = data;
  error.isCapeSwapAntiScamError = true;
  return error;
};
const isAntiScamError = e => !!e && e.isCapeSwapAntiScamError === true;

const reviewError = () => errorOf(REVIEW_TEXT, 403, { capeswapAccountReview: true });
const idCheckError = (state, minCents) =>
  errorOf(`${ID_CHECK_PREFIX}${state}/${minCents}`, 403, { capeswapBuyerIdCheck: state });

/**
 * Is this account's ID checked? The mark on the account, or a check the buyer finished in
 * Stripe's window (read now, then marked). Answers 'verified', 'processing' or 'needed'.
 */
const idCheckStateOf = async (user, { env = process.env, transport, client } = {}) => {
  const profile = user?.attributes?.profile || {};
  if (profile.metadata?.[VERIFIED_KEY]?.verified === true) {
    return 'verified';
  }
  const sessionId = profile.privateData?.[SESSION_KEY]?.id;
  const key = identityKeyOf(env);
  if (!sessionId || !key) {
    return 'needed';
  }
  const userId = user?.id?.uuid || null;
  const { status, userId: sessionUser } = await stripe.readIdCheck({ key, sessionId, transport });
  if (!userId || sessionUser !== userId) {
    return 'needed';
  }
  if (status === 'verified') {
    await markVerified({ client: client || getIntegrationClient(), userId });
    return 'verified';
  }
  return status === 'processing' ? 'processing' : 'needed';
};

/**
 * Marks the account as ID checked (metadata: { verified: true, at }). Nothing about the ID.
 */
const markVerified = async ({ client, userId, now = new Date() }) => {
  if (!client || !userId) {
    return;
  }
  await client.post('users/update_profile', {
    id: userId,
    metadata: { [VERIFIED_KEY]: { verified: true, at: now.toISOString() } },
  });
  identifiers.log({ event: 'buyer-id-verified' });
};

const itemCentsOfCheckout = (listing, orderData) => {
  const price = listing?.attributes?.price;
  if (!price || price.currency !== 'USD' || !Number.isFinite(price.amount)) {
    return 0;
  }
  const quantity = Number.isInteger(orderData?.stockReservationQuantity)
    ? orderData.stockReservationQuantity
    : 1;
  return price.amount * Math.max(1, quantity);
};

/**
 * Checks a paying step. Throws a refusal for the buyer, or answers nothing.
 *
 * @param {Object} params
 * @param {Object} params.sdk the buyer's SDK
 * @param {Object} params.listing Marketplace API shape
 * @param {Object} params.bodyParams the request's body params (protectedData.shippingDetails,
 *   params.paymentMethod for a saved card)
 * @param {Object?} params.orderData
 * @param {string} params.transition
 * @param {boolean} params.isSpeculative a price preview: checked too, but never kept for review
 */
const assertCheckoutAllowed = async ({
  sdk,
  listing,
  bodyParams,
  orderData,
  transition,
  isSpeculative,
  env = process.env,
  transport,
  ownOrders = fetchOwnOrders,
}) => {
  if (!PAYING_STEPS.includes(transition)) {
    return;
  }
  // Layer 3, or the protection suite's ban list (PROTECT_BAN_GRAPH: also the email address, and
  // the account itself)
  const burnerOn = identifiers.isMatchingOn(env);
  const idCheckOn = isLayerOn('buyerIdCheck', env);
  if (!burnerOn && !idCheckOn) {
    return;
  }
  const shown = await sdk.currentUser.show();
  const user = shown?.data?.data || null;
  const buyerId = user?.id?.uuid || null;

  if (burnerOn) {
    const params = bodyParams?.params || {};
    const details = params.protectedData?.shippingDetails || {};
    const fingerprint = await identifiers.fingerprintOfPaymentMethod(params.paymentMethod, {
      env,
      transport,
    });
    const kinds = await identifiers.matchingKinds(
      {
        addresses: details.address ? [details.address] : [],
        phones: [details.phoneNumber, user?.attributes?.profile?.protectedData?.phoneNumber],
        fingerprints: fingerprint ? [fingerprint] : [],
        emails: [user?.attributes?.email],
        userId: buyerId,
      },
      { env, transport }
    );
    if (kinds.length) {
      if (!isSpeculative) {
        await identifiers.flagForReview(
          { buyerId, listingId: listing?.id?.uuid || null, kinds, stage: 'checkout' },
          { env, transport }
        );
      }
      identifiers.log({ event: 'checkout-stopped', speculative: !!isSpeculative });
      throw reviewError();
    }
  }

  if (idCheckOn) {
    const minCents = buyerIdMinCents(env);
    const itemCents = itemCentsOfCheckout(listing, orderData);
    if (itemCents < minCents) {
      return;
    }
    const txs = await ownOrders(sdk);
    const record = sealedCore.buyerRecordOf(txs);
    const firstTime = !(record.completedPurchases > 0);
    if (!firstTime) {
      return;
    }
    let state;
    try {
      state = await idCheckStateOf(user, { env, transport });
    } catch (e) {
      identifiers.log({ event: 'id-check-read-failed', status: e?.status || null });
      state = 'needed';
    }
    const needed = scamCore.buyerIdCheckNeeded({
      on: true,
      itemCents,
      completedPurchases: record.completedPurchases,
      verified: state === 'verified',
      minCents,
    });
    if (needed) {
      identifiers.log({ event: 'id-check-needed', state, speculative: !!isSpeculative });
      throw idCheckError(state === 'processing' ? 'processing' : 'needed', minCents);
    }
  }
};

/**
 * Layer 5: starts an ID check for the signed-in buyer. Answers Stripe's page address.
 *
 * @returns {Promise<{ url: string }|{ verified: true }>}
 */
const startIdCheck = async ({ user, returnUrl, env = process.env, transport, client }) => {
  const key = identityKeyOf(env);
  const userId = user?.id?.uuid;
  if (user?.attributes?.profile?.metadata?.[VERIFIED_KEY]?.verified === true) {
    return { verified: true };
  }
  const session = await stripe.createIdCheck({ key, userId, returnUrl, transport });
  const integration = client || getIntegrationClient();
  await integration.post('users/update_profile', {
    id: userId,
    privateData: { [SESSION_KEY]: { id: session.id, at: new Date().toISOString() } },
  });
  identifiers.log({ event: 'id-check-started' });
  return { url: session.url };
};

/**
 * The checkout page reads a refusal from its statusText:
 *   { kind: 'review' } | { kind: 'idCheck', state: 'needed'|'processing', minCents } | null
 */
const refusalOfText = text => {
  const value = `${text || ''}`;
  if (value === REVIEW_TEXT) {
    return { kind: 'review' };
  }
  if (value.indexOf(ID_CHECK_PREFIX) === 0) {
    const [state, cents] = value.slice(ID_CHECK_PREFIX.length).split('/');
    return { kind: 'idCheck', state, minCents: parseInt(cents, 10) || null };
  }
  return null;
};

module.exports = {
  REVIEW_TEXT,
  ID_CHECK_PREFIX,
  SESSION_KEY,
  assertCheckoutAllowed,
  idCheckStateOf,
  isAntiScamError,
  markVerified,
  refusalOfText,
  reviewError,
  startIdCheck,
};
