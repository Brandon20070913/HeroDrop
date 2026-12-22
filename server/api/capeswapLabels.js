/**
 * CapeSwap labels: the server addresses (all under /api/capeswap/labels/).
 *
 * Every address answers 404 while the switch (CAPESWAP_LABELS_ENABLED) is off.
 *
 * Build 1: GET /api/capeswap/labels/status (admins only, ADMIN_USER_IDS): is it on, and if not,
 * why and how to fix it. Never the key.
 *
 * Build 2: POST /api/capeswap/labels/ship-from { name, street1, street2, city, state, zip,
 * phone }: the signed-in seller's private "Ship from" address. The label company checks that
 * it is a real US address first; only then is it saved in the seller's account (private data,
 * with the seller's own session), and never written to the log.
 *
 * Build 3, the seller of a paid order that hasn't shipped yet:
 *   POST /api/capeswap/labels/rates { transactionId, lengthIn, widthIn, heightIn, weightLb }:
 *     USPS and UPS prices for the box, only when the seller opens the label box (or asks again
 *     after changing the box); never on a page load. With them: pickId ("Our pick", the
 *     cheapest that fits the label rules), buyerPaidCents (what the buyer paid for shipping)
 *     and boxSaved (a listing with no box size and weight gets this box, once; a listing that
 *     has one keeps it)
 *   POST /api/capeswap/labels/buy { transactionId, rateId }: buys the TEST label and saves it
 *     on the order (metadata.capeswapLabel: carrier, service, tracking number, cost). It does
 *     NOT mark the order shipped, charge anyone or change a payout.
 *   GET /api/capeswap/labels/file?transactionId=...: the label file, for the seller of the order
 *     or an admin only. Fetched fresh from the label company each time; never saved.
 *
 * Answers: { ok: true, ... } or { ok: false, error, reason }. reason, for the page's message:
 *   field (with field: the form field), address-not-found, not-us, busy, no-answer, save,
 *   not-shipping, not-open, has-label, no-ship-from, no-ship-from-phone, buyer-address,
 *   ship-from-address, no-rates, rate-gone, label-refused, in-progress, too-valuable (Build 4:
 *   worth more than the insurance covers), no-signature-rates and extras-missing (Build 4)
 *
 * Build 6: with sellerAccounts on (src/config/configCapeSwapLabels.js), every label call goes
 * through the seller's own hidden label account (sellerAccounts.js), made the first time they
 * ask for prices. Off, labels are bought in CapeSwap's own account.
 *
 * Build 5, tracking (never starts an order step or a payout):
 *   POST /api/capeswap/labels/tracking { transactionId }: "Check for an update", for the buyer,
 *     the seller or an admin
 *   POST /api/capeswap/labels/test-tracking { transactionId, status }: admins, test labels only
 *   The label company's updates come to capeswapLabelsWebhook.js.
 *
 * Build 4: when the item price is over $500, the prices are only services with a signature
 * (STANDARD) and insurance for the full item price, each with what the signature and the
 * insurance add (signatureCents, insuranceCents). Buying checks the price really has both.
 *
 * Seller pays (December 16, 2026), only while CAPESWAP_LABELS_PAYOUT_DEDUCTION_ENABLED is on
 * (404 while it is off):
 *   GET /api/capeswap/labels/owed?transactionId=...: for the seller of the order, what they owe
 *     for CapeSwap labels in all (it comes off their next sale), any credit from a label refunded
 *     after a sale paid for it, what is still owed on this order's label and, when the label
 *     was cancelled, where its refund is. Cancelled labels still being decided are asked about
 *     again (at most every 6 hours); nothing else is asked of the label company.
 *   POST /api/capeswap/labels/cancel { transactionId }: the seller cancels the order's label,
 *     only while the order isn't marked shipped. The label can't be used after that; its cost
 *     isn't owed unless the carrier finds it was used. Saved on the order
 *     (metadata.capeswapLabelRefund).
 *   An order cancelled before it was marked shipped has its label cancelled by itself
 *   (capeswapLabels/cancelWatch.js, in the event watcher).
 *   Prices and buying answer 409 owed-limit while the seller owes $25 or more
 *   (configCapeSwapLabels.js owedLimitCents), and 409 owed-unknown when it can't be read.
 *   POST /api/capeswap/labels/extra-charge { transactionId, action, cents?, note?, id? }:
 *     admins only. Shows, adds or removes what the carrier charged after a label was bought,
 *     typed in from the label company's bill (metadata.capeswapLabelExtraCharges). The seller
 *     owes it; it comes out of their next sale like the label.
 */
const crypto = require('crypto');
const { isSwitchOn } = require('../api-util/capeswapLabels/settings');
const { isLabelsOn, labelsShippo, labelsStatus, log } = require('../api-util/capeswapLabels/setup');
const { confirmShipFrom } = require('../api-util/capeswapLabels/shipFrom');
const { itemPriceCentsOf } = require('../../src/util/capeswapShipPhotoCore');
const configLabels = require('../../src/config/configCapeSwapLabels');

const CARRIERS = configLabels.carriers;
const SIGNATURE_TYPE = configLabels.signatureType;

// Build 6: seller accounts on or off, read on each request (tests change it)
const sellerAccountsOn = () => configLabels.sellerAccounts === true;
const {
  ensureSellerAccount,
  sealedAccountOf,
} = require('../api-util/capeswapLabels/sellerAccounts');
const {
  TEST_CARRIER,
  nextTracking,
  refreshTracking,
  saveTracking,
} = require('../api-util/capeswapLabels/tracking');
const {
  buyerPaidShippingCents,
  checkParcel,
  checkShipFrom,
  listingBoxData,
  listingHasBox,
  helperBoxOf,
  sameParcel,
  pickRate,
  isTooValuableToInsure,
  labelOf,
  labelTrackingOf,
  refundOf,
  PAID_TRANSITIONS,
  TRACKING_STATUSES,
  needsSignatureAndInsurance,
  labelOrderProblem,
  shipFromOf,
  hasShipFromPhone,
  SHIP_FROM_KEY,
  ESTIMATE_KEY,
  estimateKeyOf,
  estimatePlaceFor,
  savedEstimate,
} = require('../../src/util/capeswapLabelsCore');
const { getIntegrationClient } = require('../api-util/capeswapIntegration');
const { isLayerOn } = require('../api-util/capeswapAntiScam/switches');
const identifiers = require('../api-util/capeswapAntiScam/identifiers');
const { saveWeightReading } = require('../api-util/capeswapAntiScam/weights');
const { isDeductionOn, readOwed } = require('../api-util/capeswapLabels/owed');
const owedCore = require('../../src/util/capeswapLabelsOwedCore');
const labelsCore = require('../../src/util/capeswapLabelsCore');
const { askRefund, refreshOpenRefunds } = require('../api-util/capeswapLabels/refunds');
const { idOf } = require('../api-util/capeswapFirsts/integration');
const {
  buyerIdOf,
  fromAddressOf,
  loadOrder,
  orderNote,
  saveLabelOnOrder,
  sellerIdOf,
  toAddressOf,
} = require('../api-util/capeswapLabels/orders');
const guards = require('../api-util/capeswapProtection/orderGuards');
const { deliveryLockNote } = require('../api-util/capeswapProtection/deliveryLock');
const {
  buyLabelFor,
  carrierAccountIds,
  getRates,
  getRatesWithExtras,
  getRatesWithSignature,
} = require('../api-util/capeswapLabels/rates');
const {
  createUserLimit,
  isUuid,
  requireUser,
  sendError,
  sendOk,
} = require('../api-util/capeswapFirsts/routeHelpers');

const shipFromLimit = createUserLimit({ perMinute: 5, perDay: 30 });
const ratesLimit = createUserLimit({ perMinute: 10, perDay: 100 });
const estimateLimit = createUserLimit({ perMinute: 10, perDay: 100 });
const buyLimit = createUserLimit({ perMinute: 5, perDay: 50 });
const fileLimit = createUserLimit({ perMinute: 30, perDay: 300 });
const trackingLimit = createUserLimit({ perMinute: 6, perDay: 60 });
const testTrackingLimit = createUserLimit({ perMinute: 10, perDay: 100 });
const extraLimit = createUserLimit({ perMinute: 10, perDay: 100 });
const owedLimit = createUserLimit({ perMinute: 20, perDay: 300 });
const cancelLimit = createUserLimit({ perMinute: 5, perDay: 30 });

// "Check for an update" asks the label company at most this often per order
const TRACKING_FRESH_MS = 2 * 60 * 1000;

// Orders whose label is being bought right now (one at a time per order, on this server)
const buying = new Set();

// The key problems: the seller is told labels aren't available right now
const SETUP_CODES = ['no-key', 'live-key-refused', 'not-a-test-key', 'key-rejected', 'not-test'];

/**
 * Answers a label company failure. Nothing about the person is logged.
 */
const sendLabelError = (res, e, event) => {
  const code = e?.code || 'no-answer';
  log({ event, reason: code });
  if (SETUP_CODES.includes(code)) {
    return sendError(res, 'setup-needed');
  }
  return sendError(res, 'failed', { reason: code === 'busy' ? 'busy' : 'no-answer' });
};

/**
 * Answers 404 and false while the switch is off.
 */
const requireSwitch = (res, env = process.env) => {
  if (!isSwitchOn(env)) {
    sendError(res, 'not-found');
    return false;
  }
  return true;
};

const status = async (req, res, { env = process.env } = {}) => {
  if (!requireSwitch(res, env)) {
    return null;
  }
  const who = await requireUser(req, res, { admin: true });
  if (!who) {
    return null;
  }
  // Seller pays: the admin page shows the extra charges box only while the deduction is on
  return sendOk(res, { ...labelsStatus(env), deductionOn: isDeductionOn(env) });
};

/**
 * Answers 503 and false when the switch is on but the key can't be used.
 */
const requireReady = (res, env = process.env) => {
  if (!isLabelsOn(env)) {
    sendError(res, 'setup-needed');
    return false;
  }
  return true;
};

/**
 * Build 3: a listing with no box size and weight gets the box the seller just typed, so they
 * are asked only once. A listing that has one keeps it (a changed box is for this label only).
 * Only the box: nothing else on the listing changes. A failure doesn't stop the prices.
 *
 * @returns {Promise<boolean>} saved
 */
const saveBoxOnListing = async (client, listing, parcel) => {
  const listingId = idOf(listing?.id);
  const publicData = listing?.attributes?.publicData;
  // Not when the listing has a box, or when this is the Shipping price helper's box for the
  // listing as it is (the seller wasn't asked for anything)
  if (!listingId || listingHasBox(publicData) || sameParcel(parcel, helperBoxOf(publicData))) {
    return false;
  }
  try {
    await client.post('listings/update', { id: listingId, publicData: listingBoxData(parcel) });
    log({ event: 'box-saved' });
    return true;
  } catch (e) {
    log({ event: 'box-save-failed', status: e?.status || null });
    return false;
  }
};

const saveShipFrom = async (req, res, { env = process.env, transport } = {}) => {
  if (!requireSwitch(res, env) || !requireReady(res, env)) {
    return null;
  }
  const checked = checkShipFrom(req.body || {});
  if (!checked.ok) {
    return sendError(res, 'bad-request', { reason: 'field', field: checked.field });
  }
  const who = await requireUser(req, res);
  if (!who) {
    return null;
  }
  if (!shipFromLimit(res, who.userId)) {
    return null;
  }
  let result;
  try {
    result = await confirmShipFrom(labelsShippo({ env, transport }), checked.address);
  } catch (e) {
    return sendLabelError(res, e, 'ship-from-check-failed');
  }
  if (!result.ok) {
    log({ event: 'ship-from-refused', reason: result.reason });
    return sendError(res, 'bad-request', { reason: result.reason });
  }
  try {
    await who.sdk.currentUser.updateProfile({ privateData: { [SHIP_FROM_KEY]: result.address } });
  } catch (e) {
    log({ event: 'ship-from-save-failed', status: e?.status || null });
    return sendError(res, 'failed', { reason: 'save' });
  }
  log({ event: 'ship-from-saved' });
  return sendOk(res, { shipFrom: result.address });
};

/**
 * The seller's own paid, not yet shipped order, or null after an answer was sent.
 *
 * @returns {Promise<{ client, tx, listing }|null>}
 */
// Seller pays, Build 4: the most a seller can owe before "Buy a label" pauses (US cents)
const owedLimitCents = () => {
  const limit = configLabels.payoutDeduction.owedLimitCents;
  return Number.isInteger(limit) && limit > 0 ? limit : 0;
};

const sellersOpenOrder = async (res, txId, who, env = process.env) => {
  const client = getIntegrationClient();
  if (!client) {
    sendError(res, 'setup-needed');
    return null;
  }
  const { tx, listing } = await loadOrder(client, txId, 'customer,provider,listing');
  if (!tx || sellerIdOf(tx) !== who.userId) {
    // The same answer as for an order that doesn't exist
    sendError(res, 'not-found');
    return null;
  }
  const problem = labelOrderProblem(tx.attributes);
  if (problem) {
    sendError(res, 'conflict', { reason: problem });
    return null;
  }
  if (labelOf(tx.attributes?.metadata)) {
    sendError(res, 'conflict', { reason: 'has-label' });
    return null;
  }
  // Protection suite 2.3: no label for an order whose payment the buyer's bank is looking at
  if (guards.isFrozen(tx)) {
    sendError(res, 'conflict', { reason: 'bank-dispute' });
    return null;
  }
  // Anti-scam layer 3: no label for an order whose card, address or phone belongs to a banned
  // buyer (kept for review; the seller is told not to ship)
  if (identifiers.isMatchingOn(env)) {
    const kinds = await identifiers.orderMatches(tx, { env });
    if (kinds.length) {
      await identifiers.flagForReview(
        {
          buyerId: buyerIdOf(tx),
          transactionId: txId,
          listingId: idOf(listing?.id),
          kinds,
          stage: 'ship',
        },
        { env }
      );
      sendError(res, 'conflict', { reason: 'account-review' });
      return null;
    }
  }
  // Build 4: the item price (before discounts, without shipping) decides signature and insurance
  const itemPriceCents = itemPriceCentsOf(tx);
  if (isTooValuableToInsure(itemPriceCents)) {
    sendError(res, 'conflict', { reason: 'too-valuable' });
    return null;
  }
  // Seller pays, Build 4: paused while the seller owes the limit or more (or it can't be read)
  if (isDeductionOn(env)) {
    let owedCents;
    try {
      ({ owedCents } = await readOwed(client, who.userId));
    } catch (e) {
      log({ event: 'owed-unknown', reason: e?.code || null, status: e?.status || null });
      sendError(res, 'conflict', { reason: 'owed-unknown' });
      return null;
    }
    if (owedCents >= owedLimitCents()) {
      log({ event: 'owed-limit' });
      sendError(res, 'conflict', { reason: 'owed-limit' });
      return null;
    }
  }
  return {
    client,
    tx,
    listing,
    itemPriceCents,
    extras: needsSignatureAndInsurance(itemPriceCents),
    // Protection suite 3.2: a signature at delivery, without the insurance (which starts higher)
    signatureOnly:
      !needsSignatureAndInsurance(itemPriceCents) && guards.deliveryLockFor(tx, env).signature,
  };
};

const rates = async (req, res, { env = process.env, transport } = {}) => {
  if (!requireSwitch(res, env) || !requireReady(res, env)) {
    return null;
  }
  const { transactionId, ...box } = req.body || {};
  if (!isUuid(transactionId)) {
    return sendError(res, 'bad-request');
  }
  const parcel = checkParcel(box);
  if (!parcel.ok) {
    return sendError(res, 'bad-request', { reason: 'field', field: parcel.field });
  }
  const who = await requireUser(req, res);
  if (!who || !ratesLimit(res, who.userId)) {
    return null;
  }
  try {
    const order = await sellersOpenOrder(res, transactionId, who, env);
    if (!order) {
      return null;
    }
    const shipFrom = shipFromOf(who.user?.attributes?.profile?.privateData);
    if (!shipFrom) {
      return sendError(res, 'conflict', { reason: 'no-ship-from' });
    }
    // Saved before the phone was required: USPS refuses a sender with no phone
    if (!hasShipFromPhone(shipFrom)) {
      return sendError(res, 'conflict', { reason: 'no-ship-from-phone' });
    }
    // Build 6: the seller's own hidden label account, made the first time
    let account = null;
    if (sellerAccountsOn()) {
      try {
        account = await ensureSellerAccount({
          env,
          who,
          shippoFor: accountId => labelsShippo({ env, transport, accountId }),
          log,
        });
      } catch (e) {
        if (e?.code !== 'refused') {
          throw e;
        }
        log({
          event: 'off',
          reason: 'seller-account-refused',
          status: e.status || null,
          fix:
            'The label company refused to make a seller account. Ask it whether managed accounts work with this key.',
        });
        return sendError(res, 'setup-needed', { reason: 'seller-account' });
      }
    }
    const shippo = labelsShippo({ env, transport, accountId: account?.id || null });
    const carrierAccounts = await carrierAccountIds(shippo, account?.id || 'main');
    if (!carrierAccounts.length) {
      log({
        event: 'off',
        reason: 'no-carriers',
        fix: 'Turn on USPS and UPS in the label company account (Carriers).',
      });
      return sendError(res, 'setup-needed', { reason: 'no-carriers' });
    }
    const request = {
      shippo,
      txId: transactionId,
      from: fromAddressOf(shipFrom, { email: who.user?.attributes?.email }),
      to: toAddressOf(order.tx),
      parcel: parcel.parcel,
      carrierAccounts,
    };
    // Build 4: over $500, only prices with a signature and insurance for the full item price
    const result = order.extras
      ? await getRatesWithExtras({
          ...request,
          itemPriceCents: order.itemPriceCents,
          contents: order.listing?.attributes?.title,
        })
      : order.signatureOnly
      ? await getRatesWithSignature(request)
      : await getRates(request);
    if (result.problem) {
      log({ event: 'rates-refused', reason: result.problem, extras: order.extras });
      return sendError(res, 'bad-request', { reason: result.problem });
    }
    const pick = pickRate(result.rates);
    const boxSaved = await saveBoxOnListing(order.client, order.listing, parcel.parcel);
    log({ event: 'rates', count: result.rates.length, extras: order.extras, boxSaved });
    return sendOk(res, {
      rates: result.rates,
      pickId: pick ? pick.rateId : null,
      buyerPaidCents: buyerPaidShippingCents(order.tx.attributes?.lineItems),
      boxSaved,
      extras: order.extras
        ? { signature: SIGNATURE_TYPE, insuredCents: order.itemPriceCents }
        : order.signatureOnly
        ? { signature: SIGNATURE_TYPE, insuredCents: null }
        : null,
    });
  } catch (e) {
    if (e?.code === 'refused') {
      // The label company turned the box or an address down
      log({ event: 'rates-refused', reason: 'refused', status: e.status || null });
      return sendError(res, 'bad-request', { reason: 'no-rates' });
    }
    return sendLabelError(res, e, 'rates-failed');
  }
};

// ---------------------------------------------------------------------------------------------
// Shipping price helper: a CapeSwap label price for a listing's box, on the Delivery step

/**
 * The seller's own listing (any state, drafts too), read with the Integration API: the same
 * answer for a listing that isn't theirs as for one that doesn't exist.
 */
const sellersListing = async (client, listingId, who) => {
  try {
    const response = await client.get('listings/show', { id: listingId, include: 'author' });
    const listing = response?.data || null;
    const authorId = idOf(listing?.relationships?.author?.data?.id);
    return listing && authorId === who.userId ? listing : null;
  } catch (e) {
    if (e?.status === 404) {
      return null;
    }
    throw e;
  }
};

/**
 * POST /api/capeswap/labels/estimate { listingId, lengthIn, widthIn, heightIn, weightLb }
 *
 * What a CapeSwap label for this box costs, from the seller's Ship from ZIP to the far side of
 * the lower 48 states ("Our pick": the cheapest that fits the label rules; over $500 with
 * signature and insurance for the full listing price). Asked only when the seller asks for it,
 * and saved on the listing: the same box, weight, price and ZIP answer the saved price without
 * asking the label company again. Nothing is bought, and no address is logged.
 */
const estimate = async (req, res, { env = process.env, transport, now = new Date() } = {}) => {
  if (!requireSwitch(res, env) || !requireReady(res, env)) {
    return null;
  }
  const { listingId, ...box } = req.body || {};
  if (!isUuid(listingId)) {
    return sendError(res, 'bad-request');
  }
  const parcel = checkParcel(box);
  if (!parcel.ok) {
    return sendError(res, 'bad-request', { reason: 'field', field: parcel.field });
  }
  const who = await requireUser(req, res);
  if (!who || !estimateLimit(res, who.userId)) {
    return null;
  }
  const client = getIntegrationClient();
  if (!client) {
    return sendError(res, 'setup-needed');
  }
  try {
    const listing = await sellersListing(client, listingId, who);
    if (!listing) {
      return sendError(res, 'not-found');
    }
    const shipFrom = shipFromOf(who.user?.attributes?.profile?.privateData);
    if (!shipFrom) {
      return sendError(res, 'conflict', { reason: 'no-ship-from' });
    }
    if (!hasShipFromPhone(shipFrom)) {
      return sendError(res, 'conflict', { reason: 'no-ship-from-phone' });
    }
    const price = listing.attributes?.price;
    const itemPriceCents =
      price && price.currency === 'USD' && Number.isInteger(price.amount) ? price.amount : null;
    if (isTooValuableToInsure(itemPriceCents)) {
      return sendError(res, 'conflict', { reason: 'too-valuable' });
    }
    const extras = needsSignatureAndInsurance(itemPriceCents);
    const key = estimateKeyOf({
      parcel: parcel.parcel,
      insuredCents: extras ? itemPriceCents : null,
      zip: shipFrom.zip,
    });
    const saved = savedEstimate(listing.attributes?.privateData, key);
    if (saved) {
      log({ event: 'estimate', saved: true });
      return sendOk(res, { estimate: saved });
    }
    // Always CapeSwap's own label account: a price, nothing bought
    const shippo = labelsShippo({ env, transport });
    const carrierAccounts = await carrierAccountIds(shippo, 'main');
    if (!carrierAccounts.length) {
      log({
        event: 'off',
        reason: 'no-carriers',
        fix: 'Turn on USPS and UPS in the label company account (Carriers).',
      });
      return sendError(res, 'setup-needed', { reason: 'no-carriers' });
    }
    const place = estimatePlaceFor(shipFrom.zip);
    const request = {
      shippo,
      note: `capeswap-estimate:${listingId}`,
      checkTo: false,
      from: fromAddressOf(shipFrom, { email: who.user?.attributes?.email }),
      to: configLabels.estimateTo[place],
      parcel: parcel.parcel,
      carrierAccounts,
    };
    const result = extras
      ? await getRatesWithExtras({
          ...request,
          itemPriceCents,
          contents: listing.attributes?.title,
        })
      : await getRates(request);
    if (result.problem) {
      log({ event: 'estimate-refused', reason: result.problem, extras });
      return sendError(res, 'bad-request', { reason: result.problem });
    }
    const pick = pickRate(result.rates);
    if (!pick) {
      log({ event: 'estimate-refused', reason: 'no-pick', count: result.rates.length });
      return sendError(res, 'bad-request', { reason: 'no-rates' });
    }
    const answer = {
      cents: pick.amountCents,
      carrier: pick.carrier,
      service: pick.service,
      days: Number.isInteger(pick.days) ? pick.days : null,
      place,
      extras: extras
        ? {
            signatureCents: pick.signatureCents,
            insuranceCents: pick.insuranceCents,
            insuredCents: itemPriceCents,
          }
        : null,
      key,
      at: now.toISOString(),
    };
    let savedNow = true;
    try {
      await client.post('listings/update', {
        id: listingId,
        privateData: { [ESTIMATE_KEY]: answer },
      });
    } catch (e) {
      savedNow = false;
      log({ event: 'estimate-save-failed', status: e?.status || null });
    }
    log({ event: 'estimate', count: result.rates.length, extras, saved: false, savedNow });
    return sendOk(res, { estimate: answer });
  } catch (e) {
    if (e?.code === 'refused') {
      log({ event: 'estimate-refused', reason: 'refused', status: e.status || null });
      return sendError(res, 'bad-request', { reason: 'no-rates' });
    }
    return sendLabelError(res, e, 'estimate-failed');
  }
};

const buy = async (req, res, { env = process.env, transport, now = new Date() } = {}) => {
  if (!requireSwitch(res, env) || !requireReady(res, env)) {
    return null;
  }
  const { transactionId, rateId } = req.body || {};
  if (
    !isUuid(transactionId) ||
    typeof rateId !== 'string' ||
    !/^[A-Za-z0-9_-]{8,64}$/.test(rateId)
  ) {
    return sendError(res, 'bad-request');
  }
  const who = await requireUser(req, res);
  if (!who || !buyLimit(res, who.userId)) {
    return null;
  }
  if (buying.has(transactionId)) {
    return sendError(res, 'conflict', { reason: 'in-progress' });
  }
  buying.add(transactionId);
  try {
    const order = await sellersOpenOrder(res, transactionId, who, env);
    if (!order) {
      return null;
    }
    // Build 6: bought in the seller's own label account (where the prices were made)
    const accountsOn = sellerAccountsOn();
    const account = accountsOn
      ? sealedAccountOf(env, who.userId, who.user?.attributes?.profile?.privateData)
      : null;
    if (accountsOn && !account) {
      return sendError(res, 'bad-request', { reason: 'rate-gone' });
    }
    const shippo = labelsShippo({ env, transport, accountId: account?.id || null });
    const result = await buyLabelFor({
      shippo,
      txId: transactionId,
      rateId,
      now,
      // Build 4: over $500, the price must include a signature and the full insurance
      extras: order.extras,
      signatureOnly: order.signatureOnly,
      itemPriceCents: order.itemPriceCents,
    });
    if (result.problem) {
      log({ event: 'buy-refused', reason: result.problem, status: result.status || null });
      return sendError(res, 'bad-request', { reason: result.problem });
    }
    if (account) {
      result.label.account = account.id;
    }
    const saved = await saveLabelOnOrder(order.client, transactionId, result.label);
    if (!saved) {
      // The label is bought but not on the order: the ids let CapeSwap put it there by hand.
      // (Ids only: no person, no address, no tracking number.)
      log({ event: 'label-save-failed', order: transactionId, label: result.label.labelId });
      return sendError(res, 'failed', { reason: 'save' });
    }
    log({ event: 'label-bought', carrier: result.label.carrier, test: result.label.test });
    // Protection suite 3.2: what the label really asks the carrier for. Buying doesn't depend on
    // this note being saved.
    const lock = deliveryLockNote(order.tx, result.label, { env, now });
    if (lock) {
      try {
        await order.client.post('transactions/update_metadata', {
          id: transactionId,
          metadata: lock,
        });
      } catch (e) {
        log({ event: 'delivery-lock-save-failed', status: e?.status || null });
      }
    }
    // Anti-scam layer 1: the label's parcel weight is the outbound weight (unless the seller
    // types the drop-off receipt's). Buying doesn't depend on it.
    if (isLayerOn('weightMatch', env) && result.label.parcel?.weightOz) {
      try {
        await saveWeightReading({
          client: order.client,
          tx: order.tx,
          reading: {
            side: 'outbound',
            source: 'label',
            oz: result.label.parcel.weightOz,
            by: 'label',
          },
          env,
        });
      } catch (e) {
        log({ event: 'label-weight-save-failed', status: e?.status || null });
      }
    }
    // Build 5: tracking updates for this number come to CapeSwap's tracking address with a note
    // saying which order it is. Buying doesn't depend on it.
    try {
      await shippo.registerTrack({
        carrier: CARRIERS[result.label.carrier],
        number: result.label.trackingNumber,
        metadata: orderNote(transactionId),
      });
    } catch (e) {
      log({ event: 'track-register-failed', reason: e?.code || 'no-answer' });
    }
    return sendOk(res, { label: result.label });
  } catch (e) {
    if (e?.code === 'refused') {
      // Turned down, so nothing was bought
      log({ event: 'buy-refused', reason: 'refused', status: e.status || null });
      return sendError(res, 'bad-request', { reason: 'label-refused' });
    }
    return sendLabelError(res, e, 'buy-failed');
  } finally {
    buying.delete(transactionId);
  }
};

// A plain page for a label that can't be opened (the label opens in its own tab)
const sendFileProblem = (res, status) =>
  res
    .status(status)
    .set('Cache-Control', 'no-store')
    .type('text/plain; charset=utf-8')
    .send(
      status === 404
        ? 'This label could not be found. Go back to the order page and try again.'
        : 'This label could not be opened right now. Go back to the order page and try again in a few minutes.'
    );

const file = async (req, res, { env = process.env, transport } = {}) => {
  if (!requireSwitch(res, env)) {
    return null;
  }
  if (!isLabelsOn(env)) {
    return sendFileProblem(res, 503);
  }
  const transactionId = req.query?.transactionId;
  if (!isUuid(transactionId)) {
    return sendFileProblem(res, 404);
  }
  const who = await requireUser(req, res);
  if (!who || !fileLimit(res, who.userId)) {
    return null;
  }
  try {
    const client = getIntegrationClient();
    if (!client) {
      return sendFileProblem(res, 503);
    }
    const { tx } = await loadOrder(client, transactionId);
    const label = labelOf(tx?.attributes?.metadata);
    // Only the seller of the order, or an admin
    if (!tx || !label || !(sellerIdOf(tx) === who.userId || who.isAdmin)) {
      return sendFileProblem(res, 404);
    }
    const shippo = labelsShippo({ env, transport, accountId: label.account });
    const fresh = await shippo.getLabel(label.labelId);
    const { contentType, bytes } = await shippo.fetchLabelFile(fresh?.label_url);
    const type = contentType.startsWith('image/png') ? 'image/png' : 'application/pdf';
    const name = type === 'image/png' ? 'capeswap-label.png' : 'capeswap-label.pdf';
    // The label opens in the browser's own viewer: no page rules (CSP) for it
    res.removeHeader('Content-Security-Policy');
    res.removeHeader('Content-Security-Policy-Report-Only');
    log({ event: 'file', by: who.isAdmin && sellerIdOf(tx) !== who.userId ? 'admin' : 'seller' });
    return res
      .status(200)
      .set({
        'Content-Type': type,
        'Content-Disposition': `inline; filename="${name}"`,
        'Cache-Control': 'private, no-store',
        'X-Content-Type-Options': 'nosniff',
      })
      .send(bytes);
  } catch (e) {
    log({ event: 'file-failed', reason: e?.code || 'no-answer' });
    return sendFileProblem(res, 502);
  }
};

/**
 * Build 5: the order's label and saved tracking, for its buyer, its seller or an admin, or null
 * after an answer was sent.
 */
const labelOrderFor = async (res, txId, who) => {
  const client = getIntegrationClient();
  if (!client) {
    sendError(res, 'setup-needed');
    return null;
  }
  const { tx } = await loadOrder(client, txId, 'provider,customer');
  const isParty = !!tx && (sellerIdOf(tx) === who.userId || buyerIdOf(tx) === who.userId);
  const label = labelOf(tx?.attributes?.metadata);
  if (!tx || !(isParty || who.isAdmin) || !label) {
    sendError(res, 'not-found');
    return null;
  }
  return { client, tx, label, saved: labelTrackingOf(tx.attributes.metadata) };
};

/**
 * Build 5: POST /api/capeswap/labels/tracking { transactionId }: "Check for an update" on the
 * order page. Asks the label company (at most every 2 minutes per order) and saves the status.
 * Never starts an order step or a payout.
 */
const checkTracking = async (req, res, { env = process.env, transport, now = new Date() } = {}) => {
  if (!requireSwitch(res, env) || !requireReady(res, env)) {
    return null;
  }
  const { transactionId } = req.body || {};
  if (!isUuid(transactionId)) {
    return sendError(res, 'bad-request');
  }
  const who = await requireUser(req, res);
  if (!who || !trackingLimit(res, who.userId)) {
    return null;
  }
  try {
    const order = await labelOrderFor(res, transactionId, who);
    if (!order) {
      return null;
    }
    const fresh =
      order.saved?.updatedAt &&
      now.getTime() - Date.parse(order.saved.updatedAt) < TRACKING_FRESH_MS;
    if (fresh) {
      return sendOk(res, { tracking: order.saved });
    }
    const result = await refreshTracking({
      shippo: labelsShippo({ env, transport, accountId: order.label.account }),
      client: order.client,
      txId: transactionId,
      label: order.label,
      saved: order.saved,
      now,
    });
    log({
      event: 'tracking-checked',
      status: result.tracking?.status || null,
      saved: result.saved,
    });
    return sendOk(res, { tracking: result.tracking });
  } catch (e) {
    return sendLabelError(res, e, 'tracking-failed');
  }
};

/**
 * Build 5: POST /api/capeswap/labels/test-tracking { transactionId, status }: admins only, for a
 * TEST label. Follows the label company's test number for that status (SHIPPO_TRANSIT,
 * SHIPPO_DELIVERED, ...) instead of the label's, and saves what it answers, to prove the
 * tracking works before February. Later updates for that test number arrive the same way as
 * real ones. Never starts an order step or a payout.
 */
const testTracking = async (req, res, { env = process.env, transport, now = new Date() } = {}) => {
  if (!requireSwitch(res, env) || !requireReady(res, env)) {
    return null;
  }
  const { transactionId, status } = req.body || {};
  if (!isUuid(transactionId) || !TRACKING_STATUSES.includes(status)) {
    return sendError(res, 'bad-request');
  }
  const who = await requireUser(req, res, { admin: true });
  if (!who || !testTrackingLimit(res, who.userId)) {
    return null;
  }
  try {
    const order = await labelOrderFor(res, transactionId, who);
    if (!order) {
      return null;
    }
    if (!order.label.test) {
      return sendError(res, 'conflict', { reason: 'not-test-label' });
    }
    const testNumber = `SHIPPO_${status}`;
    const track = await labelsShippo({
      env,
      transport,
      accountId: order.label.account,
    }).registerTrack({
      carrier: TEST_CARRIER,
      number: testNumber,
      metadata: orderNote(transactionId),
    });
    const next = nextTracking(order.saved, track, { now, testNumber }) || order.saved;
    const saved =
      next === order.saved ? true : await saveTracking(order.client, transactionId, next);
    if (!saved) {
      log({ event: 'test-tracking-save-failed', order: transactionId });
      return sendError(res, 'failed', { reason: 'save' });
    }
    log({ event: 'test-tracking', status: next?.status || null });
    return sendOk(res, { tracking: next });
  } catch (e) {
    return sendLabelError(res, e, 'test-tracking-failed');
  }
};

/**
 * Seller pays: answers 404 and false while the payout deduction is switched off.
 */
const requireDeduction = (res, env = process.env) => {
  if (!isDeductionOn(env)) {
    sendError(res, 'not-found');
    return false;
  }
  return true;
};

/**
 * Seller pays: what the seller of this order owes for CapeSwap labels, and what is still owed on
 * this order's label (null when it has none).
 */
const owed = async (req, res, { env = process.env, transport } = {}) => {
  if (!requireSwitch(res, env) || !requireDeduction(res, env)) {
    return null;
  }
  const transactionId = req.query?.transactionId;
  if (!isUuid(transactionId)) {
    return sendError(res, 'bad-request');
  }
  const who = await requireUser(req, res);
  if (!who || !owedLimit(res, who.userId)) {
    return null;
  }
  const client = getIntegrationClient();
  if (!client) {
    return sendError(res, 'setup-needed');
  }
  try {
    const { tx } = await loadOrder(client, transactionId, 'provider');
    if (!tx || sellerIdOf(tx) !== who.userId) {
      return sendError(res, 'not-found');
    }
    // Cancelled labels still being decided are asked about again (only with a usable key)
    const refresh = isLabelsOn(env)
      ? sales =>
          refreshOpenRefunds({
            sales,
            client,
            shippoFor: accountId => labelsShippo({ env, transport, accountId }),
            log,
          })
      : null;
    const result = await readOwed(client, who.userId, { refresh });
    const mine = owedCore.labelOwedOn(result, transactionId);
    const fresh = result.sales.find(sale => idOf(sale?.id) === transactionId) || tx;
    log({ event: 'owed', labels: result.labels.length });
    return sendOk(res, {
      owedCents: result.owedCents,
      creditCents: result.creditCents,
      thisLabel: mine
        ? { chargeCents: mine.chargeCents, remainingCents: mine.remainingCents }
        : null,
      thisRefund: refundOf(fresh?.attributes?.metadata),
    });
  } catch (e) {
    const reason = e?.code === 'owed-unknown' ? 'owed-unknown' : 'no-answer';
    log({ event: 'owed-failed', reason, status: e?.status || null });
    return sendError(res, 'failed', { reason });
  }
};

/**
 * Seller pays: the seller cancels the order's label (one they didn't use).
 */
const cancelLabel = async (req, res, { env = process.env, transport, now = new Date() } = {}) => {
  if (!requireSwitch(res, env) || !requireDeduction(res, env) || !requireReady(res, env)) {
    return null;
  }
  const { transactionId } = req.body || {};
  if (!isUuid(transactionId)) {
    return sendError(res, 'bad-request');
  }
  const who = await requireUser(req, res);
  if (!who || !cancelLimit(res, who.userId)) {
    return null;
  }
  const client = getIntegrationClient();
  if (!client) {
    return sendError(res, 'setup-needed');
  }
  if (buying.has(transactionId)) {
    return sendError(res, 'conflict', { reason: 'in-progress' });
  }
  buying.add(transactionId);
  try {
    const { tx } = await loadOrder(client, transactionId, 'provider');
    const metadata = tx?.attributes?.metadata;
    const label = labelOf(metadata);
    if (!tx || sellerIdOf(tx) !== who.userId || !label) {
      return sendError(res, 'not-found');
    }
    if (refundOf(metadata)) {
      return sendError(res, 'conflict', { reason: 'already-cancelled' });
    }
    // Only before the order is marked shipped
    if (!PAID_TRANSITIONS.includes(tx.attributes?.lastTransition)) {
      return sendError(res, 'conflict', { reason: 'not-open' });
    }
    // Protection suite 3.1: this order can only ship on this label, and an order has one label
    if (guards.shipsOnCapeswapLabel(tx, env)) {
      return sendError(res, 'conflict', { reason: 'label-only' });
    }
    const { refund, saved } = await askRefund({
      shippo: labelsShippo({ env, transport, accountId: label.account }),
      client,
      txId: transactionId,
      label,
      by: 'seller',
      now,
      log,
    });
    if (!saved) {
      return sendError(res, 'failed', { reason: 'save' });
    }
    log({ event: 'label-cancelled', by: 'seller', status: refund.status });
    return sendOk(res, { refund });
  } catch (e) {
    if (e?.code === 'refused') {
      // The label company won't take it back (used, or too old): nothing changed
      log({ event: 'cancel-refused', status: e.status || null });
      return sendError(res, 'bad-request', { reason: 'cancel-refused' });
    }
    return sendLabelError(res, e, 'cancel-failed');
  } finally {
    buying.delete(transactionId);
  }
};

const EXTRA_ACTIONS = ['show', 'add', 'remove'];
const newExtraId = () => crypto.randomBytes(6).toString('hex');
// One line, at most 200 characters
const cleanNote = note =>
  typeof note === 'string'
    ? note
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, labelsCore.EXTRA_NOTE_MAX)
    : '';

/**
 * Seller pays, Build 5: what the carrier charged after a label was bought (admins only).
 */
const extraCharge = async (
  req,
  res,
  { env = process.env, now = new Date(), makeId = newExtraId } = {}
) => {
  if (!requireSwitch(res, env) || !requireDeduction(res, env)) {
    return null;
  }
  const { transactionId, action, cents, note, id } = req.body || {};
  if (!isUuid(transactionId) || !EXTRA_ACTIONS.includes(action)) {
    return sendError(res, 'bad-request');
  }
  if (
    action === 'add' &&
    !(Number.isInteger(cents) && cents > 0 && cents <= labelsCore.EXTRA_MAX_CENTS)
  ) {
    return sendError(res, 'bad-request', { reason: 'amount' });
  }
  if (action === 'add' && note != null && typeof note !== 'string') {
    return sendError(res, 'bad-request');
  }
  if (action === 'remove' && !(typeof id === 'string' && /^[a-z0-9]{6,32}$/.test(id))) {
    return sendError(res, 'bad-request');
  }
  const who = await requireUser(req, res, { admin: true });
  if (!who || !extraLimit(res, who.userId)) {
    return null;
  }
  try {
    const order = await labelOrderFor(res, transactionId, who);
    if (!order) {
      return null;
    }
    let extras = labelsCore.extraChargesOf(order.tx.attributes?.metadata);
    if (action === 'add') {
      if (extras.length >= labelsCore.EXTRA_MAX_COUNT) {
        return sendError(res, 'conflict', { reason: 'too-many' });
      }
      extras = [...extras, { id: makeId(), cents, note: cleanNote(note), at: now.toISOString() }];
    }
    if (action === 'remove') {
      if (!extras.some(e => e.id === id)) {
        return sendError(res, 'conflict', { reason: 'gone' });
      }
      extras = extras.filter(e => e.id !== id);
    }
    if (action !== 'show') {
      await order.client.post('transactions/update_metadata', {
        id: transactionId,
        metadata: { [labelsCore.EXTRA_KEY]: extras },
      });
      log({ event: 'extra-charge', action, count: extras.length });
    }
    return sendOk(res, { extras, labelCents: order.label.costCents });
  } catch (e) {
    return sendLabelError(res, e, 'extra-charge-failed');
  }
};

module.exports = {
  estimate,
  owed,
  cancelLabel,
  extraCharge,
  requireDeduction,
  status,
  checkTracking,
  testTracking,
  saveShipFrom,
  rates,
  buy,
  file,
  requireSwitch,
  requireReady,
  sendLabelError,
  SETUP_CODES,
};
