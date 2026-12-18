/**
 * CapeSwap offers (Build 6, OFFERS): what the pages ask for.
 *
 *   GET  /api/capeswap/offers/check?listingId=
 *     { ok, canOffer, problem, priceInCents, minInCents, minPercent, shippingInCents, picks,
 *       left, pausedUntil, autopay }
 *     For the offer sheet, before the buyer types. problem says why not: login, email, own,
 *     paused, already-open, limit-listing, limit-open, offers-off, on-hold, sold-out, closed,
 *     not-for-offers, not-found.
 *
 *   POST /api/capeswap/offers/make    { listingId, amountInCents }        a first offer
 *                                     { transactionId, amountInCents }    the next one, after a
 *                                                                         counter
 *     { ok, transactionId, state, auto, autopay }   auto: 'accept' or 'decline' when the
 *     seller's hidden amounts answered at once, else null
 *     Build 6B (OFFERS_AUTOPAY): the body may add autopay: true ("Pay automatically if the
 *     seller accepts"), with seenTotalInCents, the total the buyer was shown. The charge is
 *     never more than that total. The answer's autopay is 'paid' or 'failed' when a charge was tried.
 *
 *   POST /api/capeswap/offers/answer  { transactionId, action, amountInCents? }
 *     action: accept, decline, counter (the seller, with an amount), withdraw (the buyer)
 *     { ok, transactionId, state, autopay }
 *
 *   GET  /api/capeswap/offers/hearts?listingId=
 *     The seller: { ok, role: 'seller', canSend, nextAt, maxInCents, hearts, active }
 *     Anyone else: { ok, role: 'buyer', price: { priceInCents, until } | null }
 *   POST /api/capeswap/offers/hearts  { listingId, priceInCents }   the seller sends one
 *     { ok, until, hearts }
 *
 * The browser sends a listing or an offer and an amount. Every check, every price line and the
 * step itself are the server's (server/api-util/capeswapOffers/). An amount is whole US cents
 * of the item itself, without shipping. While OFFERS is off: 404.
 */
const settings = require('../../src/config/configCapeSwapBuying');
const core = require('../../src/util/capeswapOffersCore');
const offers = require('../api-util/capeswapOffers');
const { createCookieTokenStore, getSdk, getTrustedSdk } = require('../api-util/sdk');
const { getIntegrationClient } = require('../api-util/capeswapIntegration');
const { createLimiter, visitorKey } = require('../api-util/capeswapAi/limits');
const { listingStats } = require('../api-util/capeswapListingStats');
const { isUuid, send, sendError, sendOk } = require('../api-util/capeswapFirsts/routeHelpers');

const rules = () => settings.offers || {};
const ACTIONS = ['accept', 'decline', 'counter', 'withdraw'];
// The most one item can cost here (Sharetribe's own limit is far above)
const MAX_CENTS = 100000000;

const log = entry => {
  // What happened only. Never a person, a listing or an amount.
  console.log(`[capeswap-offers] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

const newLimiter = () =>
  createLimiter({ perMinute: rules().perMinute || 30, perDay: rules().perDay || 600 });
let limiter = newLimiter();

const isAmount = n => Number.isInteger(n) && n > 0 && n <= MAX_CENTS;

/**
 * The signed-in user with their own SDK, or { user: null } for a visitor.
 */
const whoAsks = async (req, res) => {
  const tokenStore = createCookieTokenStore(req, res);
  const sdk = getSdk(req, res, tokenStore);
  let user = null;
  try {
    user = (await sdk.currentUser.show())?.data?.data || null;
  } catch (e) {
    if (!(e && (e.status === 401 || e.status === 403))) {
      throw e;
    }
  }
  return { sdk, user, tokenStore };
};

const allowed = (req, res, userId) => {
  const taken = limiter.take(visitorKey(req, userId));
  if (!taken.ok) {
    sendError(res, `limit-${taken.reason}`, { retryAfterSeconds: taken.retryAfterSeconds });
    return false;
  }
  return true;
};

/**
 * An answer for the person ("your offer is too low") or a real failure.
 */
const sendProblem = (res, error, where) => {
  const known = offers.offerErrorOf(error);
  if (known) {
    return send(res, known.status || 409, { ok: false, error: known.problem, ...known.extra });
  }
  if (error && (error.status === 401 || error.status === 403)) {
    return sendError(res, error.status === 401 ? 'login' : 'not-allowed');
  }
  log({ event: 'failed', where, status: error?.status || null });
  return sendError(res, 'failed');
};

const heartsCountOf = listingId => {
  try {
    const counts = listingStats().heartsFor([listingId]);
    return counts && Number.isInteger(counts[listingId]) ? counts[listingId] : null;
  } catch (e) {
    return null;
  }
};

// The counter reads everyone's hearts once an hour. A seller who is told "no hearts" gets one
// fresh read (at most one a minute for the whole server), so a new heart counts right away.
const FRESH_HEARTS_MS = 60 * 1000;

const freshHeartsCountOf = async listingId => {
  const known = heartsCountOf(listingId);
  // 0 may be up to an hour old; null is a server that has not read the hearts yet
  if (known !== 0 && known !== null) {
    return known;
  }
  try {
    const stats = listingStats();
    const asOf = Date.parse(stats.heartsAsOf() || '') || 0;
    if (Date.now() - asOf > FRESH_HEARTS_MS) {
      await stats.readHearts();
    }
  } catch (e) {
    // The earlier count stands
  }
  return heartsCountOf(listingId);
};

const check = async (req, res) => {
  if (!offers.isOffersOn()) {
    return sendError(res, 'not-found');
  }
  const listingId = `${req.query?.listingId || ''}`;
  if (!isUuid(listingId)) {
    return sendError(res, 'bad-request');
  }
  try {
    const { sdk, user } = await whoAsks(req, res);
    if (!allowed(req, res, user?.id?.uuid)) {
      return undefined;
    }
    return sendOk(res, await offers.checkListing({ sdk, user, listingId }));
  } catch (e) {
    return sendProblem(res, e, 'check');
  }
};

const make = async (req, res) => {
  if (!offers.isOffersOn()) {
    return sendError(res, 'not-found');
  }
  const { listingId, transactionId, amountInCents, autopay, seenTotalInCents } = req.body || {};
  const hasListing = isUuid(listingId);
  const hasOffer = isUuid(transactionId);
  if (
    hasListing === hasOffer ||
    !isAmount(amountInCents) ||
    (autopay != null && typeof autopay !== 'boolean') ||
    (seenTotalInCents != null && !isAmount(seenTotalInCents))
  ) {
    return sendError(res, 'bad-request');
  }
  try {
    const { sdk, user, tokenStore } = await whoAsks(req, res);
    if (!user) {
      return sendError(res, 'login');
    }
    if (!allowed(req, res, user.id.uuid)) {
      return undefined;
    }
    const made = await offers.makeOffer({
      sdk,
      getTrustedSdk: () => getTrustedSdk(req, res, tokenStore),
      client: getIntegrationClient(),
      user,
      ...(hasOffer ? { transactionId } : { listingId }),
      amountInCents,
      autopay: autopay === true,
      seenTotalInCents: isAmount(seenTotalInCents) ? seenTotalInCents : null,
    });
    return sendOk(res, made);
  } catch (e) {
    return sendProblem(res, e, 'make');
  }
};

const answer = async (req, res) => {
  if (!offers.isOffersOn()) {
    return sendError(res, 'not-found');
  }
  const { transactionId, action, amountInCents } = req.body || {};
  const needsAmount = action === 'counter';
  if (
    !isUuid(transactionId) ||
    !ACTIONS.includes(action) ||
    (needsAmount && !isAmount(amountInCents))
  ) {
    return sendError(res, 'bad-request');
  }
  try {
    const { sdk, user, tokenStore } = await whoAsks(req, res);
    if (!user) {
      return sendError(res, 'login');
    }
    if (!allowed(req, res, user.id.uuid)) {
      return undefined;
    }
    const done = await offers.answerOffer({
      sdk,
      getTrustedSdk: () => getTrustedSdk(req, res, tokenStore),
      client: getIntegrationClient(),
      user,
      transactionId,
      action,
      ...(needsAmount ? { amountInCents } : {}),
    });
    return sendOk(res, done);
  } catch (e) {
    return sendProblem(res, e, 'answer');
  }
};

const hearts = async (req, res) => {
  if (!offers.isOffersOn()) {
    return sendError(res, 'not-found');
  }
  const listingId = `${req.query?.listingId || ''}`;
  if (!isUuid(listingId)) {
    return sendError(res, 'bad-request');
  }
  try {
    const { sdk, user } = await whoAsks(req, res);
    if (!allowed(req, res, user?.id?.uuid)) {
      return undefined;
    }
    const client = getIntegrationClient();
    const { listing, author } = await offers.loadListing(sdk, listingId);
    const isSeller = !!user && author?.id?.uuid === user.id.uuid;
    if (!isSeller) {
      const price = await offers.heartsPriceFor({ sdk, client, user, listing });
      return sendOk(res, { role: 'buyer', price });
    }
    const listPriceInCents = offers.usdCentsOf(listing?.attributes?.price);
    const shown = client ? await client.get('listings/show', { id: listingId }) : null;
    const allowedNow = core.canSendHeartsOffer(shown?.data?.attributes?.metadata);
    const active = core.heartsOfferOf(shown?.data?.attributes?.privateData, { listPriceInCents });
    return sendOk(res, {
      role: 'seller',
      canSend: !!client && allowedNow.ok,
      nextAt: allowedNow.nextAt,
      maxInCents: core.maxHeartsPriceInCents(listPriceInCents),
      hearts: await freshHeartsCountOf(listingId),
      active: active?.priceInCents
        ? { priceInCents: active.priceInCents, until: active.until }
        : null,
    });
  } catch (e) {
    return sendProblem(res, e, 'hearts');
  }
};

const sendHearts = async (req, res) => {
  if (!offers.isOffersOn()) {
    return sendError(res, 'not-found');
  }
  const { listingId, priceInCents } = req.body || {};
  if (!isUuid(listingId) || !isAmount(priceInCents)) {
    return sendError(res, 'bad-request');
  }
  try {
    const { sdk, user } = await whoAsks(req, res);
    if (!user) {
      return sendError(res, 'login');
    }
    if (!allowed(req, res, user.id.uuid)) {
      return undefined;
    }
    const sent = await offers.sendHeartsOffer({
      sdk,
      client: getIntegrationClient(),
      user,
      listingId,
      priceInCents,
      hearts: await freshHeartsCountOf(listingId),
    });
    return sendOk(res, sent);
  } catch (e) {
    return sendProblem(res, e, 'send-hearts');
  }
};

const resetForTests = () => {
  limiter = newLimiter();
};

module.exports = { check, make, answer, hearts, sendHearts, resetForTests };
