/**
 * CapeSwap offers (Build 6, OFFERS): the server's part.
 *
 * Offers are steps of the purchase process on Sharetribe (ext/offers/default-purchase). Every
 * step that sets a price or holds stock is "privileged": Sharetribe runs it only for this
 * server. So the browser never names an amount's step itself. It sends the listing (or the
 * offer) and the amount, and this file:
 *
 *   - checks who is asking (signed in, email confirmed, not the seller, not paused, not blocked)
 *   - checks the listing (for sale, offers allowed, a unit in stock)
 *   - checks the amount and the buyer's limits (src/util/capeswapOffersCore.js)
 *   - reads the seller's hidden amounts (the listing's private data) and picks the step
 *   - builds the price lines at that amount (server/api-util/lineItems.js) and runs the step
 *
 * Money: the item's price is the amount, the shipping is the listing's own, and CapeSwap's fee
 * is worked out on the amount. A seller's own discounts (sale, code, bundle) never stack with
 * an offer. CapeSwap's own (Gold, the grand opening, a creator code, rewards) follow the
 * one-discount rule as on any order, when the buyer pays.
 *
 * Nothing here creates a payment, a refund or a payout: those are Sharetribe's own actions in
 * the process. The rules are in src/util/capeswapOffersCore.js.
 *
 * Build 6B (OFFERS_AUTOPAY), "Pay automatically if the seller accepts", is in autopay.js: this
 * file saves the buyer's choice with their amount, and calls it right after an accept step.
 */
const sharetribeSdk = require('sharetribe-flex-sdk');

const settings = require('../../../src/config/configCapeSwapBuying');
const core = require('../../../src/util/capeswapOffersCore');
const pauseCore = require('../../../src/util/capeswapBuyerPauseCore');
const { COLLECTION_LISTING_TYPE } = require('../../../src/util/capeswapValueCore');
const { isBuyingOn } = require('../capeswapBuying/switches');
const { isNew12On } = require('../capeswapNew12/switches');
const { isFeature22On } = require('../capeswapFeatures22/switches');
const capeswapBlocks = require('../capeswapSafety/blocks');
const capeswapDeals = require('../capeswapDeals');
const { transactionLineItems } = require('../lineItems');
const { fetchCommission } = require('../sdk');
const autopay = require('./autopay');
const sellerCaps = require('../capeswapProtection/sellerCaps');
// CapeSwap sealed item protection (SEALED_PROTECTION): new offers start on the claims process,
// and "Only sell to trusted buyers" is checked here too
const sealedCore = require('../../../src/util/capeswapSealedCore');
const sealedSwitches = require('../capeswapClaims/switches');

const { UUID } = sharetribeSdk.types;

const rules = () => settings.offers || {};
const PER_PAGE = 100;
const MAX_PAGES = 10;

const log = entry => {
  // What happened only. Never a person, a listing or an amount.
  console.log(`[capeswap-offers] ${JSON.stringify(entry)}`); // eslint-disable-line no-console
};

const isOffersOn = (env = process.env) => isBuyingOn('offers', env);

const idOf = ref =>
  (ref && typeof ref === 'object' ? ref.uuid || ref.id?.uuid || ref.id : ref) || null;

/**
 * An answer for the person, not a server problem. The pages read "problem".
 */
const createOfferError = (problem, status = 409, extra = {}) => {
  const error = new Error(`capeswapOffers/${problem}`);
  error.isCapeSwapOfferError = true;
  error.problem = problem;
  error.status = status;
  error.statusText = `capeswapOffers/${problem}`;
  error.data = { capeswapOffers: { problem, ...extra } };
  error.extra = extra;
  return error;
};
const isOfferError = error => !!error && error.isCapeSwapOfferError === true;

/**
 * Sharetribe's own refusals that have a plain answer: the unit went to someone else, or the
 * offer moved on while the page was open.
 */
const offerErrorOf = error => {
  if (isOfferError(error)) {
    return error;
  }
  const codes = (error?.data?.errors || []).map(e => e?.code);
  if (codes.includes('transaction-listing-insufficient-stock')) {
    return createOfferError('sold-out');
  }
  if (codes.includes('transaction-invalid-transition')) {
    return createOfferError('moved-on');
  }
  if (codes.includes('transaction-listing-not-found') || error?.status === 404) {
    return createOfferError('not-found', 404);
  }
  return null;
};

const includedOf = (included, type, ref) => {
  const id = idOf(ref);
  return (included || []).find(i => i?.type === type && !!id && idOf(i.id) === id) || null;
};

const usdCentsOf = money =>
  money && money.currency === 'USD' && Number.isInteger(money.amount) && money.amount > 0
    ? money.amount
    : null;

/**
 * The listing shipping a single item costs, or null when it does not ship.
 */
const shippingInCentsOf = listing => {
  const publicData = listing?.attributes?.publicData || {};
  const cents = publicData.shippingPriceInSubunitsOneItem;
  return publicData.shippingEnabled !== false && Number.isInteger(cents) && cents >= 0
    ? cents
    : null;
};

/**
 * A listing with its seller and its stock, read with the asker's own session.
 */
const loadListing = async (sdk, listingId) => {
  const response = await sdk.listings.show({
    id: new UUID(listingId),
    include: ['author', 'currentStock'],
  });
  const listing = response?.data?.data || null;
  const included = response?.data?.included || [];
  return {
    listing,
    author: includedOf(included, 'user', listing?.relationships?.author?.data?.id),
    stock: includedOf(included, 'stock', listing?.relationships?.currentStock?.data?.id),
  };
};

/**
 * An offer (an order) with its listing, read with the asker's own session. Only the buyer
 * and the seller of an order can read it.
 */
const loadOffer = async (sdk, transactionId) => {
  const response = await sdk.transactions.show({
    id: new UUID(transactionId),
    include: ['listing', 'listing.author', 'listing.currentStock', 'customer', 'provider'],
  });
  const tx = response?.data?.data || null;
  const included = response?.data?.included || [];
  const listing = includedOf(included, 'listing', tx?.relationships?.listing?.data?.id);
  return {
    tx,
    listing,
    author:
      includedOf(included, 'user', listing?.relationships?.author?.data?.id) ||
      includedOf(included, 'user', tx?.relationships?.provider?.data?.id),
    stock: includedOf(included, 'stock', listing?.relationships?.currentStock?.data?.id),
    customerId: idOf(tx?.relationships?.customer?.data?.id),
    providerId: idOf(tx?.relationships?.provider?.data?.id),
  };
};

/**
 * Why nobody can make an offer on this listing right now, or null.
 *
 * @returns {'not-found'|'closed'|'not-for-offers'|'offers-off'|'on-hold'|'sold-out'|null}
 */
const listingProblemOf = ({ listing, stock, now = Date.now() }) => {
  const attributes = listing?.attributes;
  if (!attributes || attributes.deleted) {
    return 'not-found';
  }
  if (attributes.state !== 'published') {
    return 'closed';
  }
  const publicData = attributes.publicData || {};
  if (
    publicData.unitType !== 'item' ||
    publicData.listingType === COLLECTION_LISTING_TYPE ||
    usdCentsOf(attributes.price) == null
  ) {
    return 'not-for-offers';
  }
  if (!core.offersAllowed(publicData)) {
    return 'offers-off';
  }
  const quantity = stock?.attributes?.quantity;
  if (!(Number.isInteger(quantity) && quantity > 0)) {
    return core.holdOf(attributes.metadata, now) ? 'on-hold' : 'sold-out';
  }
  return null;
};

/**
 * The asker's own orders as the buyer, each with its listing's ID.
 */
const fetchOwnOrders = async sdk => {
  const txs = [];
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const response = await sdk.transactions.query({
      only: 'order',
      include: ['listing'],
      'fields.listing': ['title'],
      perPage: PER_PAGE,
      page,
    });
    const data = response?.data?.data || [];
    data.forEach(tx => txs.push(tx));
    const meta = response?.data?.meta || {};
    const last = meta.paginationLimit
      ? Math.min(meta.totalPages || 1, meta.paginationLimit)
      : meta.totalPages || 1;
    if (page >= last || data.length === 0) {
      break;
    }
  }
  return txs;
};

/**
 * Why this person can't make an offer at all, or null: the email must be confirmed.
 * (A banned member can't sign in, so Sharetribe never gets this far for one.)
 */
const personProblemOf = user => {
  if (!user?.id) {
    return 'login';
  }
  if (user.attributes?.banned || user.attributes?.deleted) {
    return 'not-allowed';
  }
  return user.attributes?.emailVerified === true ? null : 'email';
};

/**
 * A seller's own discounts never stack with an offer: the sale, the seller's code and the
 * bundle are taken out. The seller's own fee (the invite reward) and a creator code, which
 * CapeSwap pays, stay.
 */
const withoutSellerDeals = deals =>
  deals ? { ...deals, salePercents: {}, shopCode: null, bundle: null } : deals;

/**
 * The price lines for an amount on the table: the item at the amount, the listing's own
 * shipping, CapeSwap's fee on the amount. No discount: those are decided when the buyer pays.
 * (Build 6B: goldBuyer adds a Gold member's own savings, for a payment made without the
 * checkout page.)
 */
const linesForAmount = async params => {
  const { sdk, listing, author, amountInCents, goldBuyer = false, env = process.env } = params;
  const [assets, deals] = await Promise.all([
    fetchCommission(sdk),
    capeswapDeals.resolveDeals({
      sdk,
      listing,
      author,
      orderData: {},
      code: null,
      allowBundle: false,
      env,
    }),
  ]);
  const asset = assets?.data?.data?.[0];
  const { providerCommission, customerCommission } =
    asset?.type === 'jsonAsset' ? asset.attributes.data : {};
  return transactionLineItems(
    listing,
    {
      stockReservationQuantity: 1,
      deliveryMethod: shippingInCentsOf(listing) != null ? 'shipping' : 'pickup',
    },
    providerCommission,
    customerCommission,
    {
      offerPriceInCents: amountInCents,
      ...(deals ? { deals: withoutSellerDeals(deals) } : {}),
      ...(goldBuyer === true ? { goldBuyer: true } : {}),
      env,
    }
  );
};

/**
 * The listing's hold mark: its metadata says until when it is on hold. Never an amount or a
 * person. A failed write is not an error for the person: the event watcher sets it again.
 */
const setHold = async (client, listingId, until) => {
  if (!client || !listingId) {
    return false;
  }
  try {
    await client.post('listings/update', {
      id: listingId,
      metadata: { [rules().holdKey]: until ? { until } : null },
    });
    return true;
  } catch (e) {
    log({ event: 'hold-mark-failed', status: e?.status || null });
    return false;
  }
};

/**
 * The seller's hidden amounts. Only the seller and this server can read a listing's private
 * data; the server reads it with the Integration API.
 */
const hiddenAmountsOf = async (client, listingId, priceInCents) => {
  if (!client) {
    return null;
  }
  try {
    const shown = await client.get('listings/show', { id: listingId });
    return core.autoAmountsOf(shown?.data?.attributes?.privateData, priceInCents);
  } catch (e) {
    log({ event: 'hidden-amounts-failed', status: e?.status || null });
    return null;
  }
};

/**
 * What the offer sheet needs before the buyer types: can this person offer on this listing,
 * and the numbers.
 *
 * @returns {Promise<Object>} { canOffer, problem, priceInCents, minInCents, shippingInCents,
 *   picks, left, pausedUntil, autopay }
 *   autopay (Build 6B): null while that build is off, else what the buyer has saved for
 *   "Pay automatically": { ready, needs, card: { brand, last4 }, addressLines }
 */
const checkListing = async ({ sdk, user, listingId, env = process.env, now = Date.now() }) => {
  const { listing, author, stock } = await loadListing(sdk, listingId);
  const priceInCents = usdCentsOf(listing?.attributes?.price);
  const minPercent = core.minPercentOf(env);
  const numbers = {
    priceInCents,
    minPercent,
    minInCents: core.minOfferInCents(priceInCents, minPercent),
    shippingInCents: shippingInCentsOf(listing),
    picks: core.quickPicksOf(priceInCents, minPercent),
    left: null,
  };
  const refuse = (problem, extra = {}) => ({ canOffer: false, problem, ...numbers, ...extra });
  const listingProblem = listingProblemOf({ listing, stock, now });
  if (listingProblem) {
    return refuse(listingProblem);
  }
  const personProblem = personProblemOf(user);
  if (personProblem) {
    return refuse(personProblem);
  }
  if (idOf(author?.id) === idOf(user.id)) {
    return refuse('own');
  }
  const txs = await fetchOwnOrders(sdk);
  if (isNew12On('buyerPause', env)) {
    const pause = pauseCore.pauseStateOf(pauseCore.notesOfOrders(txs), { now });
    if (pause.paused) {
      return refuse('paused', { pausedUntil: pause.until });
    }
  }
  const counts = core.buyerCountsOf(txs, listingId, { now });
  const left = Math.max(0, (rules().maxPerListing || 3) - counts.onListing);
  const limit = core.buyerLimitProblem(counts);
  // Build 6B: also for a buyer whose offer is open, who may name their next amount
  const autopayInfo = await autopay.sheetInfoFor({ sdk, listing, env });
  return limit
    ? refuse(limit, { left, autopay: autopayInfo })
    : { canOffer: true, problem: null, ...numbers, left, autopay: autopayInfo };
};

/**
 * A buyer names an amount: a first offer on a listing, or the next offer after the seller's
 * counter (transactionId).
 *
 * @param {Object} params
 * @param {Object} params.sdk the buyer's own SDK
 * @param {Function} params.getTrustedSdk () => Promise of the SDK that may run privileged steps
 * @param {Object|null} params.client the Integration API client
 * @param {Object} params.user the signed-in user
 * @param {string?} params.listingId for a first offer
 * @param {string?} params.transactionId for the next offer of a thread
 * @param {number} params.amountInCents
 * @param {boolean?} params.autopay Build 6B: the buyer ticked "Pay automatically if the seller
 *   accepts" for this amount
 * @returns {Promise<{ transactionId: string, state: string, auto: 'accept'|'decline'|null,
 *   autopay: 'paid'|'failed'|null }>}
 */
const makeOffer = async params => {
  const { sdk, getTrustedSdk, client, user, transactionId, amountInCents } = params;
  const { env = process.env, now = Date.now() } = params;
  const personProblem = personProblemOf(user);
  if (personProblem) {
    throw createOfferError(personProblem, personProblem === 'login' ? 401 : 403);
  }
  const buyerId = idOf(user.id);
  const found = transactionId
    ? await loadOffer(sdk, transactionId)
    : { tx: null, ...(await loadListing(sdk, params.listingId)) };
  const { tx, listing, author, stock } = found;
  if (transactionId && (!tx || found.customerId !== buyerId)) {
    throw createOfferError('not-allowed', 403);
  }
  const listingId = idOf(listing?.id);
  const listingProblem = listingProblemOf({ listing, stock, now });
  if (listingProblem) {
    throw createOfferError(listingProblem, listingProblem === 'not-found' ? 404 : 409);
  }
  if (idOf(author?.id) === buyerId) {
    throw createOfferError('own', 403);
  }
  const lastStep = tx?.attributes?.lastTransition || null;
  if (tx && !core.buyerOfferStep(lastStep)) {
    throw createOfferError('moved-on');
  }

  const priceInCents = usdCentsOf(listing.attributes.price);
  const minPercent = core.minPercentOf(env);
  const note = core.offerNoteOf(tx?.attributes?.metadata);
  const amountProblem = tx
    ? core.nextOfferProblem({
        amountInCents,
        priceInCents,
        minPercent,
        ownInCents: core.lastAmountBy(note, core.CUSTOMER)?.inCents,
        counterInCents: core.lastAmountBy(note, core.PROVIDER)?.inCents,
      })
    : core.offerProblem({ amountInCents, priceInCents, minPercent });
  if (amountProblem) {
    throw createOfferError(amountProblem, 400, {
      minInCents: core.minOfferInCents(priceInCents, minPercent),
    });
  }

  // The buyer's own orders, read from Sharetribe with their own session: the pause and the
  // limits. Nothing the browser sent decides them.
  const txs = await fetchOwnOrders(sdk);
  if (isNew12On('buyerPause', env)) {
    const pause = pauseCore.pauseStateOf(pauseCore.notesOfOrders(txs), { now });
    if (pause.paused) {
      throw createOfferError('paused', 403, { pausedUntil: pause.until });
    }
  }
  const limit = core.buyerLimitProblem(core.buyerCountsOf(txs, listingId, { now }), {
    isNextRound: !!tx,
  });
  if (limit) {
    throw createOfferError(limit);
  }
  // Sealed item protection: a listing for trusted buyers only ($500 and up, or $150 and up
  // while ANTI_SWAP_PLUS is on) takes offers from trusted buyers only (3 completed purchases,
  // no lost claims), from the same orders
  if (
    sealedSwitches.isSealedProtectionOn(env) &&
    sealedCore.trustedOnlyApplies(listing.attributes, {
      antiSwap: sealedSwitches.isAntiSwapOn(env),
    }) &&
    !sealedCore.isTrustedRecord(sealedCore.buyerRecordOf(txs))
  ) {
    throw createOfferError('trusted-only', 403, {
      capeswapTrustedOnly: sealedCore.trustedGapOf(sealedCore.buyerRecordOf(txs)),
    });
  }
  // A buyer the seller blocked can't make an offer either (while Block is on)
  try {
    await capeswapBlocks.assertBuyerNotBlocked({
      sdk,
      client: isFeature22On('blockReport', env) ? client : null,
      listingId,
      isOn: isFeature22On('blockReport', env),
    });
  } catch (e) {
    if (capeswapBlocks.isBlockedError(e)) {
      throw createOfferError('blocked', 403);
    }
    throw e;
  }

  // Build 6B: a new offer starts on the process version that can pay automatically while
  // that build is on; an offer that started earlier keeps its own version
  const canAutopay = tx ? note.autopayOk : autopay.isAutopayOn(env);
  const linesFor = ({ goldBuyer = false } = {}) =>
    linesForAmount({ sdk, listing, author, amountInCents, goldBuyer, env });
  const choice =
    params.autopay === true
      ? await autopay.choiceFor({
          sdk,
          listing,
          amountInCents,
          orderCanRunIt: canAutopay,
          linesFor,
          seenTotalInCents: params.seenTotalInCents,
          fail: createOfferError,
          env,
          now,
        })
      : null;

  const wanted = core.autoAnswerOf(
    amountInCents,
    await hiddenAmountsOf(client, listingId, priceInCents)
  );
  // Protection suite 4.2: a new seller with no room for another order answers it later, by hand
  const hasRoom =
    wanted !== 'accept' ||
    (await sellerCaps.sellerRoom({
      client,
      sellerId: idOf(author?.id),
      addCents: amountInCents,
      env,
    })).hasRoom;
  const auto = hasRoom ? wanted : null;
  const transition = core.buyerOfferStep(lastStep, auto);
  const at = new Date(now).toISOString();
  const named = core.noteWithAmount(
    { ...note, autopayOk: canAutopay },
    { by: core.CUSTOMER, inCents: amountInCents, at },
    { autopay: choice }
  );
  const savedNote = auto === 'accept' ? core.noteAccepted(named, at) : named;
  const lineItems = await linesFor();
  const stepParams = {
    lineItems,
    metadata: { [rules().orderKey]: savedNote },
    ...(auto === 'accept' ? { stockReservationQuantity: 1 } : {}),
  };

  const trustedSdk = await getTrustedSdk();
  let response = null;
  try {
    response = tx
      ? await trustedSdk.transactions.transition({
          id: tx.id,
          transition,
          params: stepParams,
        })
      : await trustedSdk.transactions.initiate({
          processAlias: sealedSwitches.startAliasFor(autopay.processAliasFor(env), env),
          transition,
          params: { listingId: listing.id, ...stepParams },
        });
  } catch (e) {
    throw offerErrorOf(e) || e;
  }
  const newId = idOf(response?.data?.data?.id) || idOf(tx?.id);
  let paid = null;
  if (auto === 'accept') {
    // Build 6B: the seller's hidden amount accepted it, and the buyer chose to pay now
    paid = await autopay.payAccepted({
      client,
      transactionId: newId,
      buyerId,
      sellerId: idOf(author?.id),
      listing,
      note: savedNote,
      linesFor,
      env,
      now,
    });
    if (paid !== 'paid') {
      await setHold(client, listingId, core.holdUntilOf(at));
    }
  }
  log({ event: 'offer-made', round: core.standingOf(transition)?.round || null, auto });
  return {
    transactionId: newId,
    state: paid === 'paid' ? core.STATES.PURCHASED : core.STEPS[transition].to,
    auto,
    autopay: paid,
  };
};

/**
 * One side answers: the seller accepts, counters or declines; the buyer withdraws, or accepts
 * or declines the seller's counter. (The buyer's next amount is makeOffer.)
 *
 * @param {Object} params
 * @param {string} params.transactionId
 * @param {'accept'|'counter'|'decline'|'withdraw'} params.action
 * @param {number?} params.amountInCents for a counter
 * @returns {Promise<{ transactionId: string, state: string, autopay: 'paid'|'failed'|null }>}
 */
const answerOffer = async params => {
  const { sdk, getTrustedSdk, client, user, transactionId, action, amountInCents } = params;
  const { env = process.env, now = Date.now() } = params;
  const userId = idOf(user?.id);
  if (!userId) {
    throw createOfferError('login', 401);
  }
  const { tx, listing, author, stock, customerId, providerId } = await loadOffer(
    sdk,
    transactionId
  );
  const role = userId === customerId ? core.CUSTOMER : userId === providerId ? core.PROVIDER : null;
  if (!tx || !role) {
    throw createOfferError('not-allowed', 403);
  }
  const transition = core.stepFor(tx.attributes.lastTransition, role, action);
  if (!transition || action === 'pay') {
    throw createOfferError('moved-on');
  }
  const note = core.offerNoteOf(tx.attributes.metadata);
  const at = new Date(now).toISOString();
  const listingId = idOf(listing?.id);
  const priceInCents = usdCentsOf(listing?.attributes?.price);

  let run = null;
  if (action === 'decline' || action === 'withdraw') {
    // No price and no stock: the person's own session runs the step
    run = () => sdk.transactions.transition({ id: tx.id, transition, params: {} });
  } else {
    // A price is agreed or named: the listing must still be for sale with a unit to hold
    const listingProblem = listingProblemOf({ listing, stock, now });
    if (listingProblem && listingProblem !== 'offers-off') {
      throw createOfferError(listingProblem);
    }
    // The buyer accepting the seller's counter is buying: a paused buyer can't, the same as
    // their next offer. (Paying for an offer accepted before the pause is still allowed.)
    if (action === 'accept' && role === core.CUSTOMER && isNew12On('buyerPause', env)) {
      const pause = pauseCore.pauseStateOf(pauseCore.notesOfOrders(await fetchOwnOrders(sdk)), {
        now,
      });
      if (pause.paused) {
        throw createOfferError('paused', 403, { pausedUntil: pause.until });
      }
    }
    if (action === 'accept') {
      const agreed = core.lastAmountOf(note)?.inCents;
      // The price went down below the amount since: nobody should pay more than the price
      if (!agreed || !priceInCents || agreed >= priceInCents) {
        throw createOfferError('price-changed');
      }
      // Protection suite 4.2: an accepted offer is an open order. The seller reads their own
      // limit; the buyer reads only that the seller can't take another order right now.
      const room = await sellerCaps.sellerRoom({
        client,
        sellerId: providerId,
        addCents: agreed,
        env,
      });
      if (!room.hasRoom) {
        throw createOfferError(role === core.PROVIDER ? 'seller-limit' : 'seller-busy');
      }
      run = trustedSdk =>
        trustedSdk.transactions.transition({
          id: tx.id,
          transition,
          params: {
            stockReservationQuantity: 1,
            metadata: { [rules().orderKey]: core.noteAccepted(note, at) },
          },
        });
    } else {
      const problem = core.counterProblem({
        amountInCents,
        priceInCents,
        offerInCents: core.lastAmountBy(note, core.CUSTOMER)?.inCents,
      });
      if (problem) {
        throw createOfferError(problem, 400);
      }
      const lineItems = await linesForAmount({ sdk, listing, author, amountInCents, env });
      run = trustedSdk =>
        trustedSdk.transactions.transition({
          id: tx.id,
          transition,
          params: {
            lineItems,
            metadata: {
              [rules().orderKey]: core.noteWithAmount(note, {
                by: core.PROVIDER,
                inCents: amountInCents,
                at,
              }),
            },
          },
        });
    }
  }

  try {
    await run(action === 'decline' || action === 'withdraw' ? null : await getTrustedSdk());
  } catch (e) {
    throw offerErrorOf(e) || e;
  }
  let paid = null;
  if (action === 'accept') {
    // Build 6B: the buyer chose "Pay automatically if the seller accepts" for this amount
    const agreed = core.lastAmountOf(note)?.inCents;
    paid = await autopay.payAccepted({
      client,
      transactionId: idOf(tx.id),
      buyerId: customerId,
      sellerId: providerId,
      listing,
      note: core.noteAccepted(note, at),
      linesFor: ({ goldBuyer = false } = {}) =>
        linesForAmount({ sdk, listing, author, amountInCents: agreed, goldBuyer, env }),
      env,
      now,
    });
    if (paid !== 'paid') {
      await setHold(client, listingId, core.holdUntilOf(at));
    }
  }
  log({ event: `offer-${action}`, by: role });
  return {
    transactionId: idOf(tx.id),
    state: paid === 'paid' ? core.STATES.PURCHASED : core.STEPS[transition].to,
    autopay: paid,
  };
};

/**
 * Paying an accepted offer (transition/request-payment-for-offer, through
 * /api/transition-privileged): the item's price is the accepted amount the server saved on the
 * order. It must match the order's own item line, which only the server could set. Once the
 * hold's time is up, no payment starts: Sharetribe ends the hold within a minute or so, and a
 * payment started in that minute would be stopped and refunded at once.
 *
 * @param {Object} transaction the order, as Sharetribe gave it to the server
 * @param {Object?} options
 * @param {number?} options.now
 * @returns {{ offerPriceInCents: number }}
 */
const paymentOptionsOf = (transaction, { now = Date.now() } = {}) => {
  const until = Date.parse(core.deadlineOf(transaction) || '');
  if (Number.isFinite(until) && now >= until) {
    throw createOfferError('moved-on');
  }
  const note = core.offerNoteOf(transaction?.attributes?.metadata);
  const itemLine = (transaction?.attributes?.lineItems || []).find(
    line => line?.code === 'line-item/item' && !line.reversal
  );
  const onLine = usdCentsOf(itemLine?.unitPrice);
  if (!note.acceptedInCents || note.acceptedInCents !== onLine) {
    throw createOfferError('moved-on');
  }
  return { offerPriceInCents: note.acceptedInCents };
};

// ================ Send offer to Hearts ================ //

/**
 * The seller sends one private lower price to everyone who hearted the listing.
 *
 * The price is kept in the listing's private data (only the seller and this server read it);
 * the listing's metadata gets the times only, so a page knows when to ask.
 *
 * @returns {Promise<{ until: string, hearts: number|null }>}
 */
const sendHeartsOffer = async params => {
  const { sdk, client, user, listingId, priceInCents, hearts = null, now = Date.now() } = params;
  if (!client) {
    throw createOfferError('setup-needed', 503);
  }
  const { listing, author, stock } = await loadListing(sdk, listingId);
  if (!listing || idOf(author?.id) !== idOf(user?.id)) {
    throw createOfferError('not-allowed', 403);
  }
  const listingProblem = listingProblemOf({ listing, stock, now });
  if (listingProblem && listingProblem !== 'offers-off') {
    throw createOfferError(listingProblem);
  }
  const problem = core.heartsPriceProblem({
    priceInCents,
    listPriceInCents: usdCentsOf(listing.attributes.price),
  });
  if (problem) {
    throw createOfferError(problem, 400, {
      maxInCents: core.maxHeartsPriceInCents(usdCentsOf(listing.attributes.price)),
    });
  }
  // Read fresh with the Integration API: the metadata only this server writes
  const shown = await client.get('listings/show', { id: listingId });
  const allowed = core.canSendHeartsOffer(shown?.data?.attributes?.metadata, now);
  if (!allowed.ok) {
    throw createOfferError('too-soon', 409, { nextAt: allowed.nextAt });
  }
  if (hearts === 0) {
    throw createOfferError('no-hearts');
  }
  const record = core.heartsRecordOf(priceInCents, now);
  const key = rules().hearts.key;
  await client.post('listings/update', {
    id: listingId,
    privateData: { [key]: record },
    metadata: { [key]: { sentAt: record.sentAt, until: record.until } },
  });
  log({ event: 'hearts-offer-sent' });
  return { until: record.until, hearts };
};

/**
 * The private price for this buyer, or null: the price runs, and the buyer has the listing in
 * their hearts. The buyer's own hearts are read with their own session.
 *
 * @returns {Promise<{ priceInCents: number, until: string }|null>}
 */
const heartsPriceFor = async ({ sdk, client, user, listing, now = Date.now() }) => {
  const listingId = idOf(listing?.id);
  const listPriceInCents = usdCentsOf(listing?.attributes?.price);
  if (!client || !listingId || !listPriceInCents || !user?.id) {
    return null;
  }
  // The cheap look first: the listing's metadata says whether a private price runs at all
  if (!core.heartsOfferOf(listing.attributes.metadata, { now })) {
    return null;
  }
  if (!core.heartedIdsOf(user.attributes?.profile?.privateData).includes(listingId.toLowerCase())) {
    return null;
  }
  const shown = await client.get('listings/show', { id: listingId });
  const offer = core.heartsOfferOf(shown?.data?.attributes?.privateData, { now, listPriceInCents });
  return offer?.priceInCents ? { priceInCents: offer.priceInCents, until: offer.until } : null;
};

/**
 * A new order that asks for the private price (orderData.capeswapHeartsPrice === true, through
 * /api/initiate-privileged or the price preview): the server reads the price and who may have
 * it. Throws when it no longer runs for this buyer, so nobody pays a price they did not see.
 *
 * @returns {Promise<{ offerPriceInCents: number }|null>} null: the order did not ask
 */
const heartsOrderOptions = async ({ sdk, client, listing, orderData, env = process.env, now }) => {
  if (orderData?.capeswapHeartsPrice !== true) {
    return null;
  }
  if (!isOffersOn(env)) {
    throw createOfferError('hearts-ended');
  }
  let user = null;
  try {
    user = (await sdk.currentUser.show())?.data?.data || null;
  } catch (e) {
    if (!(e && (e.status === 401 || e.status === 403))) {
      throw e;
    }
  }
  const found = await heartsPriceFor({ sdk, client, user, listing, now });
  if (!found) {
    throw createOfferError('hearts-ended');
  }
  return { offerPriceInCents: found.priceInCents };
};

module.exports = {
  isOffersOn,
  createOfferError,
  isOfferError,
  offerErrorOf,
  shippingInCentsOf,
  usdCentsOf,
  loadListing,
  loadOffer,
  listingProblemOf,
  fetchOwnOrders,
  personProblemOf,
  withoutSellerDeals,
  linesForAmount,
  setHold,
  hiddenAmountsOf,
  checkListing,
  makeOffer,
  answerOffer,
  paymentOptionsOf,
  sendHeartsOffer,
  heartsPriceFor,
  heartsOrderOptions,
};
