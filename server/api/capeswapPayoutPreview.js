/**
 * CapeSwap trust rebuild (4-4): GET /api/capeswap/payout-preview?listingId=...&price=...
 *
 * On the sell form's price step, "You receive $481.00": what the seller would be paid if the
 * listing sold for the price they are typing, to one buyer, with the listing's saved delivery.
 *
 * Only for the signed-in seller's own listing. The price is the one being typed (it is not saved
 * yet); everything else is read here: Console's seller fee, the seller's own lower fee (the
 * invite reward, from the seller's metadata) and the saved shipping price. The numbers come from
 * the same price line code that checkout uses (server/api-util/lineItems.js).
 *
 * This only SHOWS a sum and saves nothing: what is charged is worked out again when an item
 * sells. Buyer discounts (Gold, the grand opening code) lower what the buyer pays, not the
 * seller's payout. The seller's own offers (a running shop sale, a shop code, a bundle) are left
 * out: they lower one order, not the listing's price.
 *
 * Answers { ok: true, currency, payoutInCents, itemInCents, feeInCents, feePercent,
 * shippingInCents, deliveryMethod, addsUp }, or { ok: false, error }.
 */
const { types } = require('sharetribe-flex-sdk');
const trust = require('../../src/config/configCapeSwapTrust');
const { getSdk, handleError, fetchCommission } = require('../api-util/sdk');
const { transactionLineItems } = require('../api-util/lineItems');
const { constructValidLineItems } = require('../api-util/lineItemHelpers');
const capeswapDeals = require('../api-util/capeswapDeals');

const { Money } = types;

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CURRENCY_PATTERN = /^[A-Z]{3}$/;
// $1,000,000: more than any price the sell form takes
const MAX_PRICE_IN_CENTS = 100000000;

const ITEM_LINE = 'line-item/item';
const SHIPPING_LINE = 'line-item/shipping-fee';
const SELLER_FEE_LINE = 'line-item/provider-commission';

const isOn = () => trust.switches?.payoutPreview === true;

/**
 * The delivery a buyer would get: shipping when the listing ships, else pickup, else none yet
 * (the Delivery step comes after the price).
 *
 * @param {Object?} publicData
 * @returns {string|null} 'shipping', 'pickup' or null
 */
const deliveryMethodOf = publicData =>
  publicData?.shippingEnabled ? 'shipping' : publicData?.pickupEnabled ? 'pickup' : null;

const sumOf = (lines, code) =>
  lines.filter(line => line.code === code).reduce((sum, line) => sum + line.lineTotal.amount, 0);

/**
 * What the seller receives for one item at a price, from the checkout price lines.
 *
 * @param {Object} params
 * @param {Object} params.listing the seller's own listing (attributes.publicData)
 * @param {number} params.priceInCents the price being typed
 * @param {string} params.currency
 * @param {Object?} params.providerCommission Console's seller fee
 * @param {Object?} params.customerCommission Console's buyer fee (none is made while it is 0)
 * @param {Object|null} params.deals from capeswapDeals.resolveDeals, or null
 * @returns {Object} the answer without ok
 */
const payoutPreviewFor = params => {
  const { listing, priceInCents, currency, providerCommission, customerCommission } = params;
  const publicData = listing?.attributes?.publicData || {};
  const deliveryMethod = deliveryMethodOf(publicData);
  const listingAtPrice = {
    ...listing,
    attributes: { ...listing.attributes, price: new Money(priceInCents, currency) },
  };
  const orderData = {
    stockReservationQuantity: 1,
    ...(deliveryMethod ? { deliveryMethod } : {}),
  };
  // Only the seller's own fee: no sale, code or bundle
  const deals = params.deals
    ? { ...params.deals, salePercents: {}, shopCode: null, creatorCode: null, bundle: null }
    : null;

  const lines = constructValidLineItems(
    transactionLineItems(listingAtPrice, orderData, providerCommission, customerCommission, {
      goldBuyer: false,
      ...(deals ? { deals } : {}),
    })
  ).filter(line => !line.reversal);

  const sellerLines = lines.filter(line => line.includeFor.includes('provider'));
  const payoutInCents = sellerLines.reduce((sum, line) => sum + line.lineTotal.amount, 0);
  const itemInCents = sumOf(sellerLines, ITEM_LINE);
  const shippingInCents = sumOf(sellerLines, SHIPPING_LINE);
  const feeInCents = -sumOf(sellerLines, SELLER_FEE_LINE);
  const feeLine = sellerLines.find(line => line.code === SELLER_FEE_LINE);
  // The line's percent is negative and may come as text ("-10")
  const percent = feeLine?.percentage != null ? Number(feeLine.percentage) : NaN;
  const feePercent = Number.isFinite(percent) ? Math.abs(percent) : feeLine ? null : 0;

  return {
    currency,
    payoutInCents,
    itemInCents,
    feeInCents,
    feePercent,
    shippingInCents,
    deliveryMethod,
    // false when another line (one the seller pays) is part of the payout: then the browser
    // shows the payout without "item − fee + shipping"
    addsUp: itemInCents - feeInCents + shippingInCents === payoutInCents,
  };
};

const fail = (res, status, error) =>
  res
    .status(status)
    .set('Cache-Control', 'no-store')
    .json({ ok: false, error });

const preview = async (req, res) => {
  if (!isOn()) {
    return fail(res, 404, 'off');
  }
  const listingId = `${req.query?.listingId || ''}`;
  const priceText = `${req.query?.price || ''}`;
  const priceInCents = /^\d{1,9}$/.test(priceText) ? Number(priceText) : null;
  const currencyText = `${req.query?.currency || ''}`;
  if (
    !UUID_PATTERN.test(listingId) ||
    priceInCents === null ||
    priceInCents <= 0 ||
    priceInCents > MAX_PRICE_IN_CENTS
  ) {
    return fail(res, 400, 'bad-request');
  }

  try {
    const sdk = getSdk(req, res);
    const [shown, me, commission] = await Promise.all([
      sdk.ownListings.show({ id: new types.UUID(listingId) }),
      sdk.currentUser.show(),
      fetchCommission(sdk),
    ]);
    const listing = shown?.data?.data;
    const seller = me?.data?.data;
    if (listing?.attributes?.publicData?.unitType !== 'item') {
      return fail(res, 400, 'not-item');
    }
    // The saved price's currency; a listing without a price yet uses the form's
    const currency =
      listing.attributes.price?.currency ||
      (CURRENCY_PATTERN.test(currencyText) ? currencyText : null);
    if (!currency) {
      return fail(res, 400, 'bad-request');
    }
    const commissionAsset = commission?.data?.data?.[0];
    const { providerCommission, customerCommission } =
      commissionAsset?.type === 'jsonAsset' ? commissionAsset.attributes.data : {};
    // The seller's own fee (invite reward), read from their metadata by the server
    const deals = await capeswapDeals.resolveDeals({
      sdk,
      listing,
      author: seller,
      orderData: {},
      code: null,
      allowBundle: false,
    });

    const answer = payoutPreviewFor({
      listing,
      priceInCents,
      currency,
      providerCommission,
      customerCommission,
      deals,
    });
    return res
      .status(200)
      .set('Cache-Control', 'no-store')
      .json({ ok: true, ...answer });
  } catch (e) {
    const status = e?.status;
    if (status === 401 || status === 403) {
      return fail(res, 401, 'login');
    }
    if (status === 404) {
      return fail(res, 404, 'not-found');
    }
    return handleError(res, e);
  }
};

module.exports = { preview, payoutPreviewFor, deliveryMethodOf };
